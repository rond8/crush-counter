# Living Flag — API and deployment

Everything runs on Supabase. The client calls PostgREST RPCs through
`src/lib/flags.js`; the SQL implementation lives in
`supabase/migrations/20261022_living_flag.sql`.

## 1. Run the migration

Open **Supabase → SQL Editor → New query**, paste the contents of
`supabase/migrations/20261022_living_flag.sql`, and run it. It is safe to
re-run.

The migration adds:

| Object | Purpose |
| --- | --- |
| `profiles.flag_score` | 0-100 reputation score, default 50 |
| `profiles.flag_color` | `full_red`, `half_red`, `neutral`, `half_green`, `full_green` |
| `profiles.flag_decayed_at` | last decay checkpoint (24h buckets) |
| `profiles.flag_ad_credits` | rewarded-ad credits for Red Flags |
| `flags` | every Green/Red Flag + tag, anonymity, cost, report state |
| `flag_reports` | one report per user per flag |
| `flag_color_for_score(int)` | score → colour band |
| `apply_flag_decay(uuid)` | 1 point towards 50 per full day |
| `decay_flag_scores()` | pg_cron entry point for every profile |
| `get_flag_score(uuid)` | score + colour + counts for a profile |
| `get_my_flag_score()` | same, for the caller |
| `get_flag_usage()` | free flags left today, coins, ad credits, shields |
| `get_flag_history(uuid, int)` | received flags, anonymity-safe |
| `send_flag(...)` | all send rules in one transaction |
| `report_flag(...)` | auto-hides at 3 reports |

It also recreates `get_leaderboard()` (adds `flag_score`/`flag_color`) and
`get_my_messages()` (adds `sender_flag_score`/`sender_flag_color`).

## 2. Conceptual endpoint → Supabase RPC

| Requested endpoint | PostgREST call used by the app |
| --- | --- |
| `POST /flag/send` | `POST /rest/v1/rpc/send_flag` with `{ p_receiver_id, p_type, p_tag, p_is_anonymous, p_use_ad }` |
| `GET /flag/my_score` | `POST /rest/v1/rpc/get_my_flag_score` (PostgREST RPCs use POST) |
| `GET /flag/history?user_id=` | `POST /rest/v1/rpc/get_flag_history` with `{ p_user_id, p_limit }` |

All three require a signed-in Supabase session (`Authorization: Bearer <jwt>`).

Example with `curl`:

```bash
curl -X POST "$SUPABASE_URL/rest/v1/rpc/send_flag" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/json" \
  -d '{"p_receiver_id":"<uuid>","p_type":"green","p_tag":"kind","p_is_anonymous":true}'
```

```bash
curl -X POST "$SUPABASE_URL/rest/v1/rpc/get_my_flag_score" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/json" \
  -d '{}'
```

```bash
curl -X POST "$SUPABASE_URL/rest/v1/rpc/get_flag_history" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $USER_JWT" \
  -H "Content-Type: application/json" \
  -d '{"p_user_id":"<uuid>","p_limit":50}'
```

## 3. Server-enforced rules

- Score starts at 50 and is clamped to 0-100.
- Green Flag: `+2`.
- Red Flag: `-3`, but `-1` when the sender's own score is below 30.
- One sender can only flag the same receiver once per 72 hours.
- 1 free Green + 1 free Red per day per sender. Extra flags cost 5 coins.
- Every Red Flag consumes one unused `shield` inventory item. If none is
  available the sender must have a rewarded-ad credit (`p_use_ad = true`).
- Only the predefined tags are accepted; the tag must match the type.
- 3 unique reports set `flags.is_hidden`, so the flag disappears from
  history while it is reviewed.
- Every received flag creates a `notifications` row of type `flag`.
- Turning FULL GREEN creates the "top 5% in your area" notification.

## 4. Decay scheduling

A Capacitor app has no Kotlin `WorkManager` process, so decay runs in two
layers:

1. **pg_cron** — the migration schedules `decay_flag_scores()` daily at
   00:17 when the `pg_cron` extension is available.
2. **Lazy catch-up** — every `get_flag_score()` / `get_my_flag_score()`
   call applies whole missed days. The app calls this on launch and when a
   profile opens, so decay still works on projects without pg_cron.

The fading notification ("Your flag is fading to yellow...") is inserted
once, when the score crosses out of the green bands.

## 5. Client surface

- `src/lib/flags.js` — tier data, colour blending, all RPC wrappers.
- `src/components/LivingFlag.jsx` — 2-second score morph, crossfaded flag
  tiers, waving cloth, FULL GREEN sparkles.
- `src/components/FlagBadge.jsx` — small dot for leaderboard and inbox.
- `src/components/SendFlagModal.jsx` — tag picker, anonymity, price,
  Shield/ad handling.
- `src/components/FlagHistory.jsx` — history + report button per flag.
- `src/pages/Profile.jsx` — big flag + "72% Green Flag" + own history.
- `src/pages/UserProfile.jsx` — big flag + Send Flag + history.
- `src/pages/Featured.jsx` — dot next to Fame.
- `src/pages/Messages.jsx` — sender flag dot, priority ordering.
