import React from 'react';
import {AbsoluteFill} from 'remotion';

/**
 * The new Crush Counter mark: glossy gradient heart inside an open
 * "counter" ring. Same geometry as resources/logo-mark.svg.
 */
export const CrushMark = ({size = 480, ringProgress = 1, glow = 0.55}) => {
  const heart = 'M50 88.49C50 63.35 70.35 43 95.5 43C114 43 130 54 137 70C144 54 160 43 178.5 43C203.65 43 224 63.35 224 88.49C224 130 137 190 137 190C137 190 50 130 50 88.49Z';

  return (
    <div
      style={{
        width: size,
        height: size,
        filter: `drop-shadow(0 24px 60px rgba(139,92,246,${glow})) drop-shadow(0 0 28px rgba(255,154,212,0.28))`,
      }}
    >
      <svg width={size} height={size} viewBox="0 0 1024 1024" style={{overflow: 'visible'}}>
        <defs>
          <linearGradient id="teaser-heart" x1="0.42" y1="0.02" x2="0.62" y2="1">
            <stop offset="0" stopColor="#FFA3DA" />
            <stop offset="0.3" stopColor="#EE7DF5" />
            <stop offset="0.65" stopColor="#B366FA" />
            <stop offset="1" stopColor="#7E44E4" />
          </linearGradient>
          <linearGradient id="teaser-ring" x1="140" y1="180" x2="900" y2="900" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#FFB8DF" />
            <stop offset="0.52" stopColor="#C77DFF" />
            <stop offset="1" stopColor="#7648DA" />
          </linearGradient>
          <radialGradient id="teaser-gloss" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.5" />
            <stop offset="0.55" stopColor="#FFFFFF" stopOpacity="0.18" />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </radialGradient>
          <clipPath id="teaser-hclip">
            <path d={heart} />
          </clipPath>
        </defs>

        <circle
          cx="512"
          cy="512"
          r="386"
          fill="none"
          stroke="url(#teaser-ring)"
          strokeWidth="26"
          strokeLinecap="round"
          transform="rotate(8 512 512)"
          pathLength={1}
          strokeDasharray={`${0.681 * ringProgress} 1`}
        />

        <g transform="translate(512 528) scale(3.02) translate(-137 -116.5)">
          <path d={heart} fill="url(#teaser-heart)" />
          <g clipPath="url(#teaser-hclip)">
            <ellipse cx="98" cy="76" rx="66" ry="46" fill="url(#teaser-gloss)" transform="rotate(-26 98 76)" />
            <ellipse cx="164" cy="150" rx="80" ry="58" fill="#FFFFFF" opacity="0.07" transform="rotate(-20 164 150)" />
          </g>
        </g>
      </svg>
    </div>
  );
};

const PETALS = [
  {x: 92, y: 240, s: 34, drift: 26, speed: 0.5, o: 0.18, hue: '#FF9AD4'},
  {x: 958, y: 420, s: 24, drift: -18, speed: 0.36, o: 0.14, hue: '#C77DFF'},
  {x: 128, y: 1350, s: 22, drift: 30, speed: 0.42, o: 0.12, hue: '#C77DFF'},
  {x: 930, y: 1520, s: 38, drift: -24, speed: 0.3, o: 0.16, hue: '#FF9AD4'},
  {x: 500, y: 1760, s: 20, drift: 14, speed: 0.44, o: 0.1, hue: '#B57BFF'},
];

const SmallHeart = ({size, color, opacity, style}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{overflow: 'visible', opacity, ...style}}>
    <path
      d="M12 21s-7-4.5-9.5-9C1 8.5 3 5 6.5 5c2 0 3.5 1 5.5 3 2-2 3.5-3 5.5-3C21 5 23 8.5 21.5 12 19 16.5 12 21 12 21z"
      fill={color}
    />
  </svg>
);

export const TeaserBackdrop = ({frame, width, height}) => {
  return (
    <AbsoluteFill style={{backgroundColor: '#160C22'}}>
      <div
        style={{
          position: 'absolute',
          left: -width * 0.35,
          top: -height * 0.18,
          width: width * 1.1,
          height: width * 1.1,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(181,123,255,0.30) 0%, rgba(139,92,246,0.10) 45%, transparent 70%)',
          filter: 'blur(10px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: -width * 0.4,
          bottom: -height * 0.1,
          width: width * 1.05,
          height: width * 1.05,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,92,154,0.20) 0%, rgba(255,92,154,0.06) 48%, transparent 72%)',
          filter: 'blur(12px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse at 50% 42%, transparent 35%, rgba(9,4,15,0.55) 100%)`,
        }}
      />
      {PETALS.map((p, i) => (
        <SmallHeart
          key={i}
          size={p.s}
          color={p.hue}
          opacity={p.o}
          style={{
            position: 'absolute',
            left: p.x * (width / 1080) + Math.sin((frame * p.speed + i * 40) / 50) * p.drift,
            top: p.y * (height / 1920) - ((frame * p.speed * 0.5) % 120),
          }}
        />
      ))}
    </AbsoluteFill>
  );
};
