import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { flagTagMeta, getFlagHistory, reportFlag } from '../lib/flags'
import { timeAgo } from '../lib/time'
import ReportModal from './ReportModal'

/**
 * Flag history list with a Report button on every received flag.
 * Anonymous senders stay anonymous; only their tag and score effect show.
 */
export default function FlagHistory({
  userId = null,
  title = 'Flag history',
  limit = 50,
  refreshKey = 0,
  className = '',
}) {
  const { profile } = useAuth() || {}
  const [flags, setFlags] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reporting, setReporting] = useState(null)

  const refresh = useCallback(async () => {
    setError('')
    try {
      const rows = await getFlagHistory(userId, limit)
      setFlags(rows)
    } catch (err) {
      setError(err.message || 'Could not load flag history.')
    } finally {
      setLoading(false)
    }
  }, [userId, limit])

  useEffect(() => {
    setLoading(true)
    refresh()
  }, [refresh, refreshKey])

  return (
    <section className={`space-y-3 ${className}`}>
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-bold uppercase tracking-widest text-muted">{title}</h2>
        <span className="text-[10px] font-bold text-muted">{flags.length} shown</span>
      </div>

      {error && <p className="text-heart-red text-xs">{error}</p>}

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card p-3 animate-pulse flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-white/5" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-1/3 rounded bg-white/5" />
                <div className="h-2 w-2/3 rounded bg-white/5" />
              </div>
            </div>
          ))}
        </div>
      ) : flags.length === 0 ? (
        <div className="card p-4 text-sm text-muted">
          No flags yet. Green and Red Flags other people send you will show up here.
        </div>
      ) : (
        <div className="space-y-2">
          {flags.map((flag) => {
            const meta = flagTagMeta(flag.tag)
            const isGreen = flag.type === 'green'
            const isMine = Boolean(profile?.username && flag.sender_username === profile.username)
            const delta = Number(flag.score_delta ?? 0)
            return (
              <div
                key={flag.id}
                className="card p-3.5 flex items-center gap-3 border border-white/5 bg-white/[0.02]"
              >
                <span
                  className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center text-lg border"
                  style={{
                    backgroundColor: isGreen ? 'rgba(63,191,110,0.12)' : 'rgba(255,59,92,0.12)',
                    borderColor: isGreen ? 'rgba(63,191,110,0.3)' : 'rgba(255,59,92,0.3)',
                  }}
                >
                  {meta.emoji}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-ink truncate">
                    <span style={{ color: isGreen ? '#5FD68A' : '#FF7D95' }}>{meta.label}</span>
                    <span className="text-muted font-medium"> · {isGreen ? 'Green Flag' : 'Red Flag'}</span>
                  </p>
                  <p className="text-[10px] text-muted mt-0.5 truncate">
                    {flag.sender_username ? `@${flag.sender_username}` : 'Anonymous'}
                    {' · '}
                    {timeAgo(flag.created_at)}
                    {flag.is_hidden ? ' · hidden for review' : ''}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span
                    className="text-[11px] font-black tabular-nums"
                    style={{ color: delta >= 0 ? '#5FD68A' : '#FF7D95' }}
                  >
                    {delta >= 0 ? '+' : ''}
                    {delta}
                  </span>
                  {flag.report_count > 0 && (
                    <span className="text-[9px] text-muted">{flag.report_count} report{flag.report_count === 1 ? '' : 's'}</span>
                  )}
                  {!isMine && (
                    <button
                      type="button"
                      onClick={() => setReporting(flag)}
                      className="text-[9px] font-bold text-muted/80 hover:text-heart-red transition-colors"
                    >
                      🚩 Report
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <p className="text-[10px] text-muted/80 px-1 leading-relaxed">
        Flags with 3 reports are hidden automatically while our team reviews them. There is no free-text
        flagging — only the tags above.
      </p>

      {reporting && (
        <ReportModal
          title="Report this flag"
          onSubmit={async (reason, details) => {
            await reportFlag(reporting.id, reason, details)
            await refresh()
          }}
          onClose={() => setReporting(null)}
        />
      )}
    </section>
  )
}
