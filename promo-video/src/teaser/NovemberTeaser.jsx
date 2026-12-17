import React from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {useBrandFonts} from './fonts';
import {CrushMark, TeaserBackdrop} from './CrushMark';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};

const rise = (frame, start, duration = 26) => {
  const p = interpolate(frame, [start, start + duration], [0, 1], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });
  return {opacity: p, transform: `translateY(${(1 - p) * 110}%)`};
};

const fade = (frame, start, duration = 24) =>
  interpolate(frame, [start, start + duration], [0, 1], clamp);

const LINES = {
  kicker: 'NOVEMBER IS',
  brand: 'CRUSH COUNTER',
  look: 'NEW LOOK',
};

const Teaser = ({variant}) => {
  useBrandFonts();
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();

  const story = variant === 'story';
  const markSize = story ? 500 : 316;
  const kickerSize = story ? 40 : 30;
  const brandSize = story ? 108 : 84;
  const lookSize = story ? 152 : 118;

  const markIn = spring({
    frame: frame - 6,
    fps,
    config: {damping: 13, mass: 0.8, stiffness: 90},
  });
  const markOpacity = fade(frame, 6, 22);
  const ringProgress = interpolate(frame, [14, 62], [0, 1], {
    ...clamp,
    easing: Easing.inOut(Easing.cubic),
  });
  const haloPulse = 0.55 + Math.sin(frame / 18) * 0.12;
  const zoom = interpolate(frame, [120, 210], [1, 1.02], clamp);

  const kicker = rise(frame, 44);
  const brand = rise(frame, 58);
  const look = rise(frame, 74);
  const footer = rise(frame, 96, 24);

  return (
    <AbsoluteFill style={{backgroundColor: '#160C22', fontFamily: '"Plus Jakarta Sans", sans-serif'}}>
      <TeaserBackdrop frame={frame} width={width} height={height} />

      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          transform: `scale(${zoom})`,
        }}
      >
        <div
          style={{
            marginTop: 0,
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: markOpacity,
            transform: `scale(${0.86 + markIn * 0.14}) translateY(${(1 - markIn) * 34}px)`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              width: markSize * 1.45,
              height: markSize * 1.45,
              borderRadius: '50%',
              background:
                'radial-gradient(circle, rgba(181,123,255,0.34) 0%, rgba(181,123,255,0.10) 45%, transparent 70%)',
              filter: 'blur(18px)',
              opacity: haloPulse,
            }}
          />
          <CrushMark size={markSize} ringProgress={ringProgress} />
        </div>

        <div
          style={{
            marginTop: story ? 96 : 64,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: '100%',
            padding: '0 32px',
            boxSizing: 'border-box',
          }}
        >
          <div style={{overflow: 'hidden', paddingBottom: 6, width: '100%', textAlign: 'center'}}>
            <div
              style={{
                ...kicker,
                fontFamily: '"Plus Jakarta Sans", sans-serif',
                fontWeight: 800,
                fontSize: kickerSize,
                letterSpacing: '0.46em',
                paddingLeft: '0.46em',
                color: '#C3B0DC',
                textTransform: 'uppercase',
              }}
            >
              {LINES.kicker}
            </div>
          </div>

          <div style={{overflow: 'hidden', paddingBottom: 10, marginTop: story ? 22 : 14, width: '100%', textAlign: 'center'}}>
            <div
              style={{
                ...brand,
                fontFamily: 'Fraunces, serif',
                fontStyle: 'italic',
                fontWeight: 700,
                fontSize: brandSize,
                letterSpacing: '-0.015em',
                lineHeight: 1,
                whiteSpace: 'nowrap',
                backgroundImage:
                  'linear-gradient(102deg, #FFD3E8 0%, #FF9AD4 26%, #DA7CFF 58%, #8B5CF6 100%)',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                paddingRight: '0.04em',
              }}
            >
              {LINES.brand}
            </div>
          </div>

          <div style={{overflow: 'hidden', paddingBottom: 10, width: '100%', textAlign: 'center'}}>
            <div
              style={{
                ...look,
                fontFamily: 'Fraunces, serif',
                fontWeight: 600,
                fontSize: lookSize,
                letterSpacing: '-0.03em',
                lineHeight: 0.98,
                whiteSpace: 'nowrap',
                color: '#F4E9FF',
              }}
            >
              {LINES.look}
            </div>
          </div>
        </div>

        <div
          style={{
            position: 'absolute',
            bottom: story ? 100 : 46,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 22,
            opacity: footer.opacity,
            transform: footer.transform,
          }}
        >
          <div
            style={{
              width: 90,
              height: 1,
              background: 'linear-gradient(90deg, transparent, rgba(244,233,255,0.45), transparent)',
            }}
          />
          <div
            style={{
              fontFamily: '"Plus Jakarta Sans", sans-serif',
              fontWeight: 600,
              fontSize: story ? 26 : 21,
              letterSpacing: '0.55em',
              paddingLeft: '0.55em',
              color: '#A28CB9',
            }}
          >
            11 / 2026
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const NovemberTeaser = () => <Teaser variant="story" />;
export const NovemberSquare = () => <Teaser variant="square" />;
