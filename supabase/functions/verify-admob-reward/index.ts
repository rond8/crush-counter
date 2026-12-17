// verify-admob-reward
// ---------------------------------------------------------------------------
// Receives Google AdMob server-side verification (SSV) callbacks, verifies the
// ECDSA signature against Google's rotating public keys, and atomically grants
// +5 Reward Diamonds through the service-role-only apply_admob_reward() RPC.
//
// Deploy with JWT verification OFF:
//   supabase functions deploy verify-admob-reward --no-verify-jwt
//
// AdMob SSV callback URL (configure on the rewarded ad unit):
//   https://<project-ref>.supabase.co/functions/v1/verify-admob-reward
//
// The callback is signed by Google. We never trust reward_amount, custom_data,
// user_id, or transaction_id until the signature has been validated.
// ---------------------------------------------------------------------------

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const VERIFIER_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json'
const KEYS_TTL_MS = 24 * 60 * 60 * 1000
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type VerifierKey = {
  keyId: string
  pem?: string
  base64?: string
}

let keyCache: { fetchedAt: number; keys: VerifierKey[] } | null = null

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function base64ToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Copy into a plain ArrayBuffer so WebCrypto's BufferSource typings accept it. */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function pemToDer(pem: string): Uint8Array {
  const body = pem
    .replace(/-{3,5}BEGIN [^-]+-{3,5}/g, '')
    .replace(/-{3,5}END [^-]+-{3,5}/g, '')
    .replace(/\\n/g, '')
    .replace(/\s+/g, '')
  return base64ToBytes(body)
}

/**
 * WebCrypto's ECDSA verify expects the IEEE P1363 form (r || s), while AdMob
 * signs with SHA256withECDSA, which produces an ASN.1 DER sequence. Convert
 * the DER signature to 64-byte raw form before calling crypto.subtle.verify.
 */
function derSignatureToRaw(der: Uint8Array): Uint8Array {
  let offset = 0

  const readLength = () => {
    let length = der[offset++]
    if (length & 0x80) {
      const byteCount = length & 0x7f
      length = 0
      for (let i = 0; i < byteCount; i += 1) length = (length << 8) | der[offset++]
    }
    return length
  }

  if (der[offset++] !== 0x30) throw new Error('Not a DER sequence')
  readLength()

  if (der[offset++] !== 0x02) throw new Error('Missing DER integer r')
  const rLength = readLength()
  let r = der.slice(offset, offset + rLength)
  offset += rLength

  if (der[offset++] !== 0x02) throw new Error('Missing DER integer s')
  const sLength = readLength()
  let s = der.slice(offset, offset + sLength)

  while (r.length > 32 && r[0] === 0) r = r.slice(1)
  while (s.length > 32 && s[0] === 0) s = s.slice(1)
  if (r.length > 32 || s.length > 32) throw new Error('Invalid ECDSA signature length')

  const raw = new Uint8Array(64)
  raw.set(r, 32 - r.length)
  raw.set(s, 64 - s.length)
  return raw
}

async function loadVerifierKeys(forceRefresh = false): Promise<VerifierKey[]> {
  if (!forceRefresh && keyCache && Date.now() - keyCache.fetchedAt < KEYS_TTL_MS) {
    return keyCache.keys
  }

  const response = await fetch(VERIFIER_KEYS_URL, {
    headers: { 'cache-control': 'no-cache' },
  })
  if (!response.ok) {
    throw new Error(`Could not fetch AdMob verifier keys (${response.status})`)
  }

  const payload = await response.json()
  const keys: VerifierKey[] = Array.isArray(payload?.keys)
    ? payload.keys
        .map((key: Record<string, unknown>) => ({
          keyId: String(key.keyId ?? ''),
          pem: typeof key.pem === 'string' ? key.pem : undefined,
          base64: typeof key.base64 === 'string' ? key.base64 : undefined,
        }))
        .filter((key: VerifierKey) => key.keyId && (key.pem || key.base64))
    : []

  if (keys.length === 0) throw new Error('AdMob returned no verifier keys')
  keyCache = { fetchedAt: Date.now(), keys }
  return keys
}

function signedContent(rawQuery: string): string {
  // Google appends `signature` then `key_id` as the last two parameters and
  // signs everything before `&signature=`. Do not re-encode or reorder.
  const marker = '&signature='
  const markerIndex = rawQuery.indexOf(marker)
  if (markerIndex < 0) throw new Error('Missing signature parameter')
  if (rawQuery.indexOf('&key_id=', markerIndex + marker.length) < 0) {
    throw new Error('Missing key_id parameter')
  }
  return rawQuery.slice(0, markerIndex)
}

async function verifySsvSignature(
  rawQuery: string,
  signature: string,
  keyId: string,
): Promise<boolean> {
  const keys = await loadVerifierKeys()
  let key = keys.find((candidate) => candidate.keyId === String(keyId))
  if (!key) {
    // Key rotation can happen before our 24h cache expires. Refetch once.
    const refreshed = await loadVerifierKeys(true)
    key = refreshed.find((candidate) => candidate.keyId === String(keyId))
  }
  if (!key) throw new Error(`Unknown AdMob key id ${keyId}`)

  const pem =
    key.pem ??
    `-----BEGIN PUBLIC KEY-----\n${key.base64}\n-----END PUBLIC KEY-----`
  const der = pemToDer(pem)
  const cryptoKey = await crypto.subtle.importKey(
    'spki',
    toArrayBuffer(der),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  )

  const signatureBytes = base64ToBytes(signature)
  let verifiableSignature = signatureBytes
  try {
    verifiableSignature = derSignatureToRaw(signatureBytes)
  } catch {
    // Some proxies hand back an already-raw signature. Verify it as-is.
  }

  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    cryptoKey,
    toArrayBuffer(verifiableSignature),
    toArrayBuffer(new TextEncoder().encode(signedContent(rawQuery))),
  )
}

function parseCustomData(value: string | null): Record<string, unknown> {
  if (!value) return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'GET') {
    return json({ ok: false, error: 'AdMob SSV callbacks must use GET' }, 405)
  }

  const url = new URL(req.url)
  const rawQuery = url.search.startsWith('?') ? url.search.slice(1) : url.search
  const params = url.searchParams

  const signature = params.get('signature')
  const keyId = params.get('key_id')

  if (!rawQuery || !signature || !keyId) {
    return json({ ok: false, error: 'Missing SSV signature parameters' }, 400)
  }

  try {
    const valid = await verifySsvSignature(rawQuery, signature, keyId)
    if (!valid) {
      return json({ ok: false, error: 'Invalid SSV signature' }, 401)
    }
  } catch (error) {
    console.error('AdMob SSV signature verification failed:', error)
    return json({ ok: false, error: 'SSV signature verification failed' }, 401)
  }

  const customData = parseCustomData(params.get('custom_data'))
  const ssvUserId = (params.get('user_id') || '').trim()
  const customUserId =
    typeof customData.user_id === 'string' ? customData.user_id.trim() : ''

  if (ssvUserId && customUserId && ssvUserId !== customUserId) {
    return json({ ok: false, error: 'SSV user id mismatch' }, 400)
  }

  const userId = customUserId || ssvUserId
  if (!UUID_PATTERN.test(userId)) {
    return json({ ok: false, error: 'Missing or invalid user id' }, 400)
  }

  const transactionId = (params.get('transaction_id') || '').trim()
  if (!transactionId) {
    return json({ ok: false, error: 'Missing transaction id' }, 400)
  }

  const adUnit = (params.get('ad_unit') || '').trim()
  const allowedAdUnits = (Deno.env.get('ADMOB_REWARDED_AD_UNIT_IDS') || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)

  if (allowedAdUnits.length > 0 && !allowedAdUnits.includes(adUnit)) {
    return json({ ok: false, error: 'Unexpected ad unit' }, 400)
  }

  const deviceId =
    typeof customData.device_id === 'string'
      ? customData.device_id.trim().slice(0, 128)
      : null

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
    return json({ ok: false, error: 'Server is not configured' }, 500)
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data, error } = await admin.rpc('apply_admob_reward', {
    p_user_id: userId,
    p_device_id: deviceId,
    p_reference_id: `admob:${transactionId}`,
  })

  if (error) {
    console.error('apply_admob_reward failed:', error)
    return json({ ok: false, error: 'Could not apply reward' }, 500)
  }

  const result = data as Record<string, unknown> | null
  const status = String(result?.status ?? 'unknown')

  // Google expects HTTP 200 once the callback has been accepted. Duplicate,
  // cooldown, and daily-limit callbacks are acknowledged so Google does not
  // retry them; only `credited` changes a balance.
  return json({
    ok: status === 'credited' || status === 'duplicate',
    status,
    ...(result ?? {}),
  })
})
