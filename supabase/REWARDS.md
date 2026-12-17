# Reward Diamonds — setup and operations

Reward Diamonds are a **loyalty-only** currency. They are intentionally kept
apart from coins, gems, premium purchases, and every other paid in-app balance:

- They cannot be purchased.
- They cannot be transferred between users.
- They cannot be used in chance/gacha mechanics.
- The only debit is a verified cash-out request.
- The only credits are verified AdMob SSV, the deterministic daily check-in,
  and trusted referral-milestone code.

## 1. Apply the migration

Run `supabase/migrations/20261203_reward_diamonds.sql` in the Supabase SQL
Editor, or apply it with the CLI:

```bash
supabase db push
```

The migration is idempotent. It adds:

| Object | Purpose |
| --- | --- |
| `user_wallets` | One Reward Diamond balance per user (SELECT-only for clients) |
| `diamond_ledger` | Append-only earn/debit history; `reference_id` is unique |
| `payout_requests` | Cash-out requests with status and rejection reason |
| `apply_admob_reward(...)` | Service-role-only atomic +5 credit with cooldown/limit |
| `claim_daily_checkin()` | Deterministic 7-day check-in credit |
| `get_reward_dashboard(...)` | Server-owned snapshot used by the UI |
| `create_payout_request(...)` | Atomic cash-out debit + pending payout row |
| `refund_payout_request(...)` | Service-only refund for a rejected cash-out |

RLS allows users to `SELECT` only their own rows. All INSERT/UPDATE/DELETE
grants are revoked from `anon` and `authenticated`; only server-side functions
change balances. The `service_role` is the only role that can call
`apply_admob_reward`.

## 2. Deploy the Edge Functions

```bash
supabase functions deploy verify-admob-reward --no-verify-jwt
supabase functions deploy request-payout
```

`supabase/config.toml` already contains those JWT settings. If you deploy from
the dashboard instead, make sure `verify-admob-reward` is configured with JWT
verification **off** and `request-payout` with it **on**.

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are provided
by the Supabase Edge Runtime. Optionally set:

```bash
# Comma-separated allowlist. Leave empty to accept any SSV ad unit.
supabase secrets set ADMOB_REWARDED_AD_UNIT_IDS="ca-app-pub-3066204861051598/3668335151"
```

## 3. Configure AdMob SSV

In the AdMob console, open the rewarded ad unit used by the app and enable
**Server-side verification**. Set the callback URL to:

```text
https://ifhtaieggnvoaeuecuxd.supabase.co/functions/v1/verify-admob-reward
```

The client passes the Supabase user id and a locally generated device id as
JSON `custom_data` plus the AdMob `user_id` field. The function verifies the
ECDSA signature over AdMob's raw query string using the current key from
`https://www.gstatic.com/admob/reward/verifier-keys.json`, then:

1. Rejects invalid signatures before reading any identity fields.
2. Checks `transaction_id` uniqueness through the ledger's unique
   `reference_id` (`admob:<transaction_id>`).
3. Enforces a 30-second cooldown per user/device.
4. Enforces 15 rewarded ads per user/device per Asia/Manila calendar day.
5. Inserts the +5 ledger row and increments the wallet atomically.

A replayed callback returns `status: "duplicate"` without crediting again.
Cooldown and daily-limit callbacks return HTTP 200 with a non-credit status so
Google stops retrying them.

## 4. Cash-out rules

- Fixed rate: **1,000 Diamonds = PHP 10.00**.
- Minimum: **5,000 Diamonds = PHP 50.00**.
- Requests use whole 1,000-Diamond blocks.
- One open (`pending` or `processing`) request per user, enforced by a partial
  unique index in addition to the function check.
- The server requires the 18+ / Terms confirmation flag; the client checkbox is
  not the only enforcement.
- The debit ledger row (`payout_request`) and pending payout row are created in
  one transaction. If either fails, both roll back.
- Manual processing target: **3–7 business days**.
- To reject a request, an administrator updates the row's `status` to
  `rejected`, optionally sets `rejection_reason`, then calls
  `refund_payout_request(payout_id, reason)` with the service-role key. The
  refund is idempotent and uses the `payout_refund` ledger source.

## 5. Frontend

Open `/rewards` in the app. The page uses:

- `get_reward_dashboard()` for the wallet, PHP equivalent, progress, ad limits,
  cooldown, and check-in state.
- `claim_daily_checkin()` for the deterministic 7-day tracker.
- `verify-admob-reward` indirectly through AdMob SSV (the client never grants).
- `request-payout` for cash-out.
- Direct SELECTs on `payout_requests` (protected by RLS) for payout history.

After watching an ad, the UI polls the dashboard briefly because Google's SSV
callback is server-to-server and can arrive a few seconds after the ad closes.

## 6. Compliance checklist

This implementation enforces the product rules technically, but it is not a
substitute for legal review. Before launch, confirm:

- your Philippine promotional/rewards terms and privacy notice are reviewed by
  counsel, including tax reporting for cash payouts;
- payouts are reviewed for fraud and identity/account ownership;
- account numbers are handled under a documented retention and access policy;
- AdMob SSV is enabled and the callback URL is verified in the AdMob console;
- test ads are not used to grant production rewards; and
- the admin procedure for `processing`, `completed`, `rejected`, and
  `refund_payout_request()` is staffed.
