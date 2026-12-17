import { useEffect, useRef, useState } from 'react'
import { searchUsernames } from '../lib/profile'

/**
 * Text input with a live dropdown of matching registered usernames,
 * so the person can confirm they've got the right account before
 * sending a heart.
 */
export default function UsernameSearchInput({
  value,
  onChange,
  excludeUsername,
  autoFocus,
  placeholder = 'username',
  className = '',
  inputClassName = '',
}) {
  const [results, setResults] = useState([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    const clean = value.replace(/^@/, '').trim()
    if (!clean) {
      setResults([])
      setOpen(false)
      return
    }

    let cancelled = false
    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        const data = await searchUsernames(clean, excludeUsername)
        if (!cancelled) {
          setResults(data)
          setOpen(true)
        }
      } catch {
        if (!cancelled) setResults([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [value, excludeUsername])

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelect = (username) => {
    onChange(username)
    setOpen(false)
  }

  return (
    <div className={`relative w-full ${className}`} ref={containerRef}>
      <div className="relative w-full">
        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted font-bold text-sm pointer-events-none">
          @
        </span>
        <input
          type="text"
          placeholder={placeholder}
          className={`mf-input input-field font-semibold pl-8 w-full ${inputClassName}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          autoFocus={autoFocus}
          autoComplete="off"
        />
      </div>

      {open && (results.length > 0 || loading) && (
        <div className="absolute left-0 right-0 z-50 mt-1 w-full rounded-2xl border border-midnight-border bg-midnight-surface/95 backdrop-blur-md p-1.5 max-h-52 overflow-y-auto shadow-2xl">
          {loading && results.length === 0 ? (
            <p className="text-muted text-xs font-semibold px-3 py-2">searching…</p>
          ) : results.length === 0 ? (
            <p className="text-muted text-xs px-3 py-2">No matching accounts.</p>
          ) : (
            results.map((r) => (
              <button
                key={r.username}
                type="button"
                onClick={() => handleSelect(r.username)}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-heart-purple/15 text-left transition-colors"
              >
                {r.avatar_url ? (
                  <img src={r.avatar_url} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
                ) : (
                  <span className="w-7 h-7 rounded-full bg-heart-purple/20 text-heart-purple flex items-center justify-center text-xs font-bold shrink-0">
                    {r.username[0]?.toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <span className="block font-bold text-xs text-ink truncate">@{r.username}</span>
                  {r.display_name && (
                    <span className="block text-[10px] text-muted truncate">{r.display_name}</span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
