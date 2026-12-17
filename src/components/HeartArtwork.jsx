import { useId } from 'react'

const P = 'M12 21s-7-4.5-9.5-9C1 8.5 3 5 6.5 5c2 0 3.5 1 5.5 3 2-2 3.5-3 5.5-3C21 5 23 8.5 21.5 12 19 16.5 12 21 12 21z'

const ART = {
  messy: { fill: '#b4b2a9', stroke: '#5f5e5a', dashed: true, swirl: true, glow: '#b4b2a9', gid: 'm' },
  attractive: { stroke: '#8f2f57', shade: ['#ffc7da', '#e8608f', '#a83262'], glow: '#ff9fc4', gid: 'a' },
  golden: { stroke: '#8a5a10', shade: ['#fff1b8', '#ffc93c', '#b8801a'], glow: '#ffd35c', gid: 'g' },
  blue: { stroke: '#174a9c', shade: ['#b9dcff', '#4f9df3', '#2364c7'], glow: '#69adff', gid: 'b' },
  // Question heart: warm curious amber with a bold "?" mark.
  question: { stroke: '#7a3a1a', shade: ['#ffe0bd', '#f4905c', '#b34a22'], glow: '#ffab6b', gid: 'q', quest: true },
  // "I miss you": lonely rainy-night heart — desaturated slate-blue,
  // dim crescent moon, and a single falling tear.
  missyou: { stroke: '#35465f', shade: ['#ccd9ee', '#8298bc', '#4b5f82'], glow: '#93b4d9', gid: 'y', moon: true, tear: true },
}

export default function HeartArtwork({ kind, size = 32, className = '', glow = true, dim = false, outline = false, shine = false, gid }) {
  const reactId = useId().replace(/:/g, '')
  const art = ART[kind]
  const id = `${art.gid}${gid || reactId}`
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{
        overflow: 'visible',
        opacity: dim ? 0.35 : undefined,
        filter: glow && art.glow ? `drop-shadow(0 0 8px ${art.glow}) drop-shadow(0 0 14px ${art.glow})` : undefined,
      }}
    >
      <defs>
        {art.shade && (
          <linearGradient id={`g${id}`} x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0" stopColor={art.shade[0]} />
            <stop offset="0.55" stopColor={art.shade[1]} />
            <stop offset="1" stopColor={art.shade[2]} />
          </linearGradient>
        )}
        {(art.swirl || shine) && (
          <clipPath id={`c${id}`}>
            <path d={P} />
          </clipPath>
        )}
      </defs>
      <path
        d={P}
        fill={outline ? 'none' : art.shade ? `url(#g${id})` : art.fill}
        stroke={art.stroke}
        strokeWidth={outline ? 1.5 : 1.1}
        strokeDasharray={outline || art.dashed ? '2.5 2' : undefined}
        strokeLinejoin="round"
      />
      {art.shade && <ellipse cx="8" cy="8.7" rx="2.7" ry="1.4" fill="#fff" opacity=".55" transform="rotate(-32 8 8.7)" />}
      {art.quest && (
        <text x="12" y="17" textAnchor="middle" fontSize="11.5" fontWeight="900" fontFamily="Verdana, sans-serif" fill="#fff" stroke="rgba(122,58,26,.45)" strokeWidth="0.4">
          ?
        </text>
      )}
      {art.moon && (
        <g>
          {/* Crescent moon: two circles with even-odd cutout */}
          <path
            fillRule="evenodd"
            fill="#f2ecd8"
            opacity=".8"
            d="M 15.5 4.5 A 4 4 0 1 0 15.5 12.5 A 4 4 0 1 0 15.5 4.5 Z
               M 17.2 4.6 A 3.2 3.2 0 1 0 17.2 10.4 A 3.2 3.2 0 1 0 17.2 4.6 Z"
          />
          {/* Faint distant stars */}
          <path d="M7.2 5.2 L7.7 6.9 L9.4 7.4 L7.7 7.9 L7.2 9.6 L6.7 7.9 L5 7.4 L6.7 6.9 Z" fill="#fff7dd" opacity=".55" />
        </g>
      )}
      {art.tear && (
        <g>
          {/* A single tear sliding down the heart's cheek */}
          <path
            fill="#d6ecff"
            opacity=".92"
            d="M 15.5 12.8 C 15.5 12.8 13.7 14.9 13.7 16.1 a 1.8 1.8 0 0 0 3.6 0 C 17.3 14.9 15.5 12.8 15.5 12.8 Z"
          />
          <ellipse cx="14.9" cy="16" rx="0.42" ry="0.85" fill="#fff" opacity=".7" transform="rotate(-12 14.9 16)" />
        </g>
      )}
      {art.swirl && (
        <g clipPath={`url(#c${id})`}>
          <g className="swirl">
            <path d="M12 12.5 a1 1 0 0 1 2 0 a2.5 2.5 0 0 1 -5 0 a4 4 0 0 1 8 0 a5.5 5.5 0 0 1 -11 0" fill="none" stroke="#5f5e5a" strokeWidth="1.1" strokeLinecap="round" />
          </g>
        </g>
      )}
      {shine && (
        <g clipPath={`url(#c${id})`}>
          <g transform="skewX(-20)">
            <rect className="glint" x="-8" y="0" width="4" height="24" fill="#fff" opacity=".65" />
          </g>
        </g>
      )}
    </svg>
  )
}

export function HeartSparkles() {
  return (
    <>
      {[0, 1, 2, 3, 4].map((n) => (
        <svg key={n} className="sp" style={{ left: ['8%', '78%', '88%', '15%', '50%'][n], top: ['20%', '16%', '58%', '68%', '8%'][n], animationDelay: `${n * 0.22}s` }} width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2 L14 10 L22 12 L14 14 L12 22 L10 14 L2 12 L10 10 Z" fill="#ffd35c" />
        </svg>
      ))}
    </>
  )
}
