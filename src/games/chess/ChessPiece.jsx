const PIECE_ART = {
  p: (
    <>
      <circle cx="50" cy="29" r="13" />
      <path d="M40 44h20c0 9-6 16-7 26h-6c-1-10-7-17-7-26Z" />
      <path d="M32 72h36l5 12H27Z" />
    </>
  ),
  r: (
    <>
      <path d="M28 17h11v9h7v-9h8v9h7v-9h11v20l-6 6v28h8v11H26V71h8V43l-6-6Z" />
      <path className="chess-piece__detail-line" d="M35 47h30M35 60h30" />
    </>
  ),
  n: (
    <>
      <path d="M34 84V66c0-9 5-16 13-20l-3-9 8 2 6-13 6 11c12 3 20 13 20 27v20Z" />
      <circle className="chess-piece__detail" cx="62" cy="39" r="2.6" />
      <path className="chess-piece__detail-line" d="M55 30c-1-4 1-7 4-9M34 66c8-2 15-1 21 3" />
      <path d="M27 83h47l6 9H21Z" />
    </>
  ),
  b: (
    <>
      <circle cx="50" cy="13" r="6" />
      <path d="M50 22c12 6 18 18 15 31H35c-3-13 3-25 15-31Z" />
      <path className="chess-piece__detail-line" d="M50 27v21M42 40h16" />
      <path d="M37 55h26l3 10H34Z" />
      <path d="M30 68h40l5 16H25Z" />
    </>
  ),
  q: (
    <>
      <circle cx="24" cy="27" r="5" />
      <circle cx="38" cy="18" r="5" />
      <circle cx="50" cy="13" r="5.5" />
      <circle cx="62" cy="18" r="5" />
      <circle cx="76" cy="27" r="5" />
      <path d="M24 31l7 22h38l7-22-12 11-7-17-7 17-7-17-7 17Z" />
      <path className="chess-piece__detail-line" d="M35 59h30" />
      <path d="M33 55h34l4 14H29Z" />
      <path d="M27 69h46l5 15H22Z" />
    </>
  ),
  k: (
    <>
      <path d="M46 9h8v9h9v8h-9v9h-8v-9h-9v-8h9Z" />
      <path d="M28 60c0-11 10-19 22-19s22 8 22 19Z" />
      <path className="chess-piece__detail-line" d="M36 47c4-4 9-6 14-6s10 2 14 6" />
      <path d="M33 62h34l4 14H29Z" />
      <path d="M25 76h50l5 14H20Z" />
    </>
  ),
}

export default function ChessPiece({ type, color = 'w', className = '' }) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={`chess-piece chess-piece--${color} ${className}`.trim()}
      aria-hidden="true"
      focusable="false"
    >
      {PIECE_ART[type] || PIECE_ART.p}
    </svg>
  )
}
