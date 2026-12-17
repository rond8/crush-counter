// request-payout
// ---------------------------------------------------------------------------
// Authenticated cash-out endpoint. Verifies the caller's Supabase session and
// forwards the request to create_payout_request(), which performs the balance
// check, duplicate-pending check, ledger debit, and payout row insert in one
// transaction.
//
// Deploy with JWT verification ON (the default):
//   supabase functions deploy request-payout
// ---------------------------------------------------------------------------

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const MIN_DIAMONDS = 5000
const DIAMOND_BLOCK = 1000
const METHODS: Record<string, string> = {
  gcash: 'GCash',
  maya: 'Maya',
  bank: 'Bank',
  'bank transfer': 'Bank',
  banktransfer: 'Bank',
}
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return json({ ok: false, error: 'Use POST' }, 405)
  }

  const authorization = req.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return json({ ok: false, error: 'Sign in is required' }, 401)
  }
  const accessToken = authorization.slice('Bearer '.length).trim()
  if (!accessToken) {
    return json({ ok: false, error: 'Sign in is required' }, 401)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey =
    Deno.env.get('SUPABASE_ANON_KEY') ??
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY')

  if (!supabaseUrl || !anonKey) {
    console.error('Missing Supabase environment variables')
    return json({ ok: false, error: 'Server is not configured' }, 500)
  }

  // User-scoped client: auth.uid() inside create_payout_request() comes from
  // the verified JWT, never from a client-supplied user id.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser(accessToken)

  if (authError || !user || !UUID_PATTERN.test(user.id)) {
    return json({ ok: false, error: 'Invalid or expired session' }, 401)
  }

  let body: Record<string, unknown>
  try {
    const parsed = await req.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ ok: false, error: 'Invalid JSON body' }, 400)
    }
    body = parsed as Record<string, unknown>
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400)
  }

  const diamonds = Number(body.diamonds)
  const rawMethod = String(body.method ?? '').trim()
  const method = METHODS[rawMethod.toLowerCase()]
  const accountName = String(body.account_name ?? '').trim()
  const accountNumber = String(body.account_number ?? '').trim()
  const ageConfirmed = body.age_confirmed === true

  if (
    !Number.isInteger(diamonds) ||
    diamonds < MIN_DIAMONDS ||
    diamonds % DIAMOND_BLOCK !== 0
  ) {
    return json(
      {
        ok: false,
        error:
          'Cash-out starts at 5,000 Reward Diamonds and uses 1,000-Diamond increments.',
      },
      400,
    )
  }

  if (!method) {
    return json({ ok: false, error: 'Choose GCash, Maya, or Bank Transfer.' }, 400)
  }

  if (accountName.length < 2 || accountName.length > 120) {
    return json({ ok: false, error: 'Enter the full account name.' }, 400)
  }

  if (accountNumber.length < 4 || accountNumber.length > 64) {
    return json({ ok: false, error: 'Enter a valid mobile or account number.' }, 400)
  }

  if (!ageConfirmed) {
    return json(
      {
        ok: false,
        error:
          'You must confirm that you are 18 or older and accept the Rewards Terms of Service.',
      },
      400,
    )
  }

  const { data, error } = await userClient.rpc('create_payout_request', {
    p_diamonds: diamonds,
    p_method: method,
    p_account_name: accountName,
    p_account_number: accountNumber,
    p_age_confirmed: true,
  })

  if (error) {
    const message = error.message || 'Could not create the cash-out request.'
    const status = error.code === '23505' ? 409 : 400
    console.warn('create_payout_request rejected:', message)
    return json({ ok: false, error: message }, status)
  }

  return json({ ok: true, payout: data }, 201)
})
