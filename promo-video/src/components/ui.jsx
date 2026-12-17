import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';

export const P =
  'M12 21s-7-4.5-9.5-9C1 8.5 3 5 6.5 5c2 0 3.5 1 5.5 3 2-2 3.5-3 5.5-3C21 5 23 8.5 21.5 12 19 16.5 12 21 12 21z';

// Gradient presets matching the app's hearts.
const VARIANTS = {
  pink: {stops: ['#ff8ab5', '#ff5c93', '#d63a72'], stroke: '#ff5c93', glow: '#ff5c93'},
  messy: {fill: '#b4b2a9', stroke: '#5f5e5a', glow: '#b4b2a9'},
  black: {fill: '#241d2e', stroke: '#9d8cff', glow: '#9d8cff'},
  relationship: {fill: '#e24b4a', stroke: '#ffd65c', glow: '#ff6b5e', ring: true},
  green: {fill: '#639922', stroke: '#639922', glow: '#8bd13f'},
  purple: {fill: '#7f77dd', stroke: '#7f77dd', glow: '#a79dff'},
  attractive: {stops: ['#ffc7da', '#e8608f', '#a83262'], stroke: '#8f2f57', glow: '#ff9fc4'},
  golden: {stops: ['#fff1b8', '#ffc93c', '#b8801a'], stroke: '#8a5a10', glow: '#ffd35c'},
  blue: {stops: ['#b9dcff', '#4f9df3', '#2364c7'], stroke: '#174a9c', glow: '#69adff'},
  missyou: {stops: ['#ccd9ee', '#8298bc', '#4b5f82'], stroke: '#35465f', glow: '#93b4d9', moon: true, tear: true},
};

export const Heart = ({variant = 'pink', size = 120, glow = true, id = 'h'}) => {
  const v = VARIANTS[variant];
  const gid = `g${id}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{
        overflow: 'visible',
        filter:
          glow && v.glow
            ? `drop-shadow(0 0 18px ${v.glow}) drop-shadow(0 0 42px ${v.glow})`
            : undefined,
      }}
    >
      <defs>
        {v.stops ? (
          <linearGradient id={gid} x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0" stopColor={v.stops[0]} />
            <stop offset="0.55" stopColor={v.stops[1]} />
            <stop offset="1" stopColor={v.stops[2]} />
          </linearGradient>
        ) : null}
      </defs>
      <path
        d={P}
        fill={v.stops ? `url(#${gid})` : v.fill}
        stroke={v.stroke}
        strokeWidth={v.ring ? 2 : 1.1}
        strokeLinejoin="round"
      />
      {v.stops ? (
        <ellipse cx="8" cy="8.7" rx="2.7" ry="1.4" fill="#fff" opacity=".55" transform="rotate(-32 8 8.7)" />
      ) : null}
      {v.moon ? (
        <g>
          <path
            fillRule="evenodd"
            fill="#f2ecd8"
            opacity=".8"
            d="M 15.5 4.5 A 4 4 0 1 0 15.5 12.5 A 4 4 0 1 0 15.5 4.5 Z
               M 17.2 4.6 A 3.2 3.2 0 1 0 17.2 10.4 A 3.2 3.2 0 1 0 17.2 4.6 Z"
          />
          <path d="M7.2 5.2 L7.7 6.9 L9.4 7.4 L7.7 7.9 L7.2 9.6 L6.7 7.9 L5 7.4 L6.7 6.9 Z" fill="#fff7dd" opacity=".55" />
        </g>
      ) : null}
      {v.tear ? (
        <g>
          <path
            fill="#d6ecff"
            opacity=".92"
            d="M 15.5 12.8 C 15.5 12.8 13.7 14.9 13.7 16.1 a 1.8 1.8 0 0 0 3.6 0 C 17.3 14.9 15.5 12.8 15.5 12.8 Z"
          />
          <ellipse cx="14.9" cy="16" rx="0.42" ry="0.85" fill="#fff" opacity=".7" transform="rotate(-12 14.9 16)" />
        </g>
      ) : null}
    </svg>
  );
};

// Dark ambient background with slowly rising hearts.
const FLOATERS = [
  {left: '8%', size: 34, dur: 260, delay: -40, color: 'pink'},
  {left: '20%', size: 22, dur: 320, delay: -150, color: 'purple'},
  {left: '33%', size: 44, dur: 280, delay: -90, color: 'pink'},
  {left: '47%', size: 26, dur: 340, delay: -210, color: 'blue'},
  {left: '60%', size: 36, dur: 250, delay: -20, color: 'attractive'},
  {left: '72%', size: 24, dur: 310, delay: -120, color: 'golden'},
  {left: '84%', size: 40, dur: 270, delay: -180, color: 'purple'},
  {left: '93%', size: 26, dur: 330, delay: -60, color: 'missyou'},
];

export const Bg = ({children}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        background:
          'radial-gradient(circle at 20% 0%, rgba(181,123,255,0.16), transparent 45%), radial-gradient(circle at 85% 15%, rgba(255,92,122,0.12), transparent 40%), #160C22',
      }}
    >
      {FLOATERS.map((f, i) => {
        const t = ((frame + -f.delay) % f.dur) / f.dur;
        const y = 780 - t * 900;
        const opacity = t < 0.1 ? t * 4 : t > 0.85 ? (1 - t) * 6 : 0.4;
        return (
          <div key={i} style={{position: 'absolute', left: f.left, top: y, opacity}}>
            {/* No glow on background floaters: SVG drop-shadows are the
                most expensive thing per frame in software rendering. */}
            <Heart variant={f.color} size={f.size} glow={false} id={`bg${i}`} />
          </div>
        );
      })}
      {children}
    </AbsoluteFill>
  );
};

// Big + small caption text.
export const Title = ({frame, children, top = 200, size = 76}) => {
  const opacity = interpolate(frame, [0, 18], [0, 1], {extrapolateRight: 'clamp'});
  const y = interpolate(frame, [0, 22], [34, 0], {extrapolateRight: 'clamp'});
  return (
    <div
      style={{
        position: 'absolute',
        top,
        width: '100%',
        textAlign: 'center',
        opacity,
        transform: `translateY(${y}px)`,
        fontFamily: 'Georgia, serif',
        fontWeight: 900,
        fontSize: size,
        color: '#F4E9FF',
        letterSpacing: '-0.02em',
      }}
    >
      {children}
    </div>
  );
};

export const Sub = ({frame, delay = 14, children, top = 320, color = '#B6A2CE', size = 30}) => {
  const opacity = interpolate(frame, [delay, delay + 18], [0, 1], {extrapolateRight: 'clamp'});
  const y = interpolate(frame, [delay, delay + 22], [26, 0], {extrapolateRight: 'clamp'});
  return (
    <div
      style={{
        position: 'absolute',
        top,
        width: '100%',
        textAlign: 'center',
        opacity,
        transform: `translateY(${y}px)`,
        fontFamily: 'Verdana, sans-serif',
        fontSize: size,
        color,
        padding: '0 140px',
        lineHeight: 1.45,
      }}
    >
      {children}
    </div>
  );
};

// Fade out the last 15 frames of a scene of known length.
export const useFadeOut = (frame, durationInFrames) => {
  return interpolate(frame, [durationInFrames - 15, durationInFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
};
