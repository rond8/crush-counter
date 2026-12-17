import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {Bg, Heart, Title, Sub, useFadeOut} from '../components/ui';

const STATUS = [
  {variant: 'pink', label: 'I have a crush'},
  {variant: 'relationship', label: 'In a relationship'},
  {variant: 'black', label: 'Locked heart'},
  {variant: 'messy', label: 'Not sure yet'},
];

const SPECIAL = [
  {variant: 'green', label: 'Competition'},
  {variant: 'attractive', label: 'Attractive'},
  {variant: 'golden', label: 'Best friend'},
  {variant: 'blue', label: 'Blue word'},
  {variant: 'missyou', label: 'I miss you'},
];

export const Feelings = () => {
  const frame = useCurrentFrame();
  // Phase 1 (0-300): status wheel. Phase 2 (300-600): special hearts.
  const phase2 = frame > 300;
  const f = phase2 ? frame - 300 : frame;
  return (
    <Bg>
      <AbsoluteFill style={{opacity: useFadeOut(frame, 600)}}>
        <Title frame={f} top={48} size={58}>
          {phase2 ? 'Nine hearts, every feeling' : 'How is your heart?'}
        </Title>
        {!phase2 ? (
          <div style={{position: 'absolute', top: 190, width: '100%', display: 'flex', justifyContent: 'center', gap: 48}}>
            {STATUS.map((s, i) => {
              const d = 20 + i * 26;
              const opacity = interpolate(frame, [d, d + 16], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
              const y = interpolate(frame, [d, d + 20], [60, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
              return (
                <div key={s.variant} style={{opacity, transform: `translateY(${y}px)`, textAlign: 'center'}}>
                  <Heart variant={s.variant} size={130} id={`st${i}`} />
                  <div style={{color: '#F4E9FF', fontSize: 24, fontWeight: 800, fontFamily: 'Verdana, sans-serif', marginTop: 14}}>{s.label}</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{position: 'absolute', top: 190, width: '100%', display: 'flex', justifyContent: 'center', gap: 36}}>
            {SPECIAL.map((s, i) => {
              const d = 20 + i * 24;
              const opacity = interpolate(f, [d, d + 16], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
              const y = interpolate(f, [d, d + 20], [60, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
              return (
                <div key={s.variant} style={{opacity, transform: `translateY(${y}px)`, textAlign: 'center'}}>
                  <Heart variant={s.variant} size={104} id={`sp${i}`} />
                  <div style={{color: '#F4E9FF', fontSize: 21, fontWeight: 800, fontFamily: 'Verdana, sans-serif', marginTop: 12}}>{s.label}</div>
                </div>
              );
            })}
          </div>
        )}
        <Sub frame={f} top={560} size={27}>
          {phase2 ? 'Green, attractive, golden, blue — and the moonlit miss-you heart.' : 'Spin the wheel. Pick a status. Save your heart.'}
        </Sub>
      </AbsoluteFill>
    </Bg>
  );
};

export const MatchScene = () => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 9) * 0.07;
  const rays = interpolate(frame, [10, 60], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <Bg>
      <AbsoluteFill style={{opacity: useFadeOut(frame, 300), alignItems: 'center', justifyContent: 'center'}}>
        <div style={{opacity: rays, transform: `scale(${pulse})`, marginTop: -70}}>
          <Heart variant="purple" size={260} id="match" />
        </div>
        <Title frame={frame} top={440} size={72}>
          It's mutual 💜
        </Title>
        <Sub frame={frame} top={550} size={28}>
          The Admirers radar is where the magic lands.
        </Sub>
      </AbsoluteFill>
    </Bg>
  );
};
