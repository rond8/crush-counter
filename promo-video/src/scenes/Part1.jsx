import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Bg, Heart, Title, Sub, useFadeOut} from '../components/ui';

export const Hook = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const pop = spring({frame, fps, config: {damping: 9, stiffness: 120}});
  const scale = interpolate(pop, [0, 1], [0.6, 1]);
  return (
    <Bg>
      <AbsoluteFill style={{opacity: useFadeOut(frame, 360), alignItems: 'center'}}>
        <div style={{position: 'absolute', top: 120, transform: `scale(${scale})`}}>
          <Heart variant="pink" size={170} id="hook" />
        </div>
        <Title frame={frame} top={320} size={92}>
          crush<span style={{color: '#B57BFF'}}>counter</span>
        </Title>
        <Sub frame={frame} top={450} size={32}>
          Anonymous, until it's mutual.
        </Sub>
      </AbsoluteFill>
    </Bg>
  );
};

export const Concept = () => {
  const frame = useCurrentFrame();
  // Two hearts slide in, merge into a purple mutual heart.
  const merge = interpolate(frame, [150, 210], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const leftX = interpolate(merge, [0, 1], [-190, 0]);
  const rightX = interpolate(merge, [0, 1], [190, 0]);
  const soloOpacity = interpolate(merge, [0.55, 0.9], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const mutualScale = interpolate(merge, [0.6, 1], [0.4, 1.15], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <Bg>
      <AbsoluteFill style={{opacity: useFadeOut(frame, 360), alignItems: 'center', justifyContent: 'center'}}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: -60}}>
          <div style={{transform: `translateX(${leftX}px)`, opacity: soloOpacity}}>
            <Heart variant="pink" size={130} id="c1" />
          </div>
          <div style={{transform: `scale(${mutualScale})`, opacity: merge > 0.6 ? 1 : 0, position: 'absolute'}}>
            <Heart variant="purple" size={200} id="c2" />
          </div>
          <div style={{transform: `translateX(${rightX}px)`, opacity: soloOpacity}}>
            <Heart variant="pink" size={130} id="c3" />
          </div>
        </div>
        <Title frame={frame} top={430} size={56}>
          {merge < 0.6 ? "You like them. They'll never know…" : "…unless they like you too 💜"}
        </Title>
        <Sub frame={frame} delay={200} top={530} size={28}>
          One anonymous heart. A mutual match changes everything.
        </Sub>
      </AbsoluteFill>
    </Bg>
  );
};

export const DashboardScene = () => {
  const frame = useCurrentFrame();
  const cards = [
    {emoji: '💞', title: 'My feelings', desc: 'Set your heart status'},
    {emoji: '❤️', title: '2 secret admirers', desc: 'Someone picked you'},
    {emoji: '💜', title: '@crush_99 matched', desc: "It's mutual!"},
    {emoji: '🐾', title: 'Virtual pet', desc: 'Raise & play'},
  ];
  return (
    <Bg>
      <AbsoluteFill style={{opacity: useFadeOut(frame, 360)}}>
        <Title frame={frame} top={60} size={60}>
          Home base
        </Title>
        <div style={{position: 'absolute', top: 190, width: '100%', display: 'flex', flexDirection: 'column', gap: 18, alignItems: 'center'}}>
          {cards.map((c, i) => {
            const d = 20 + i * 22;
            const opacity = interpolate(frame, [d, d + 16], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            const x = interpolate(frame, [d, d + 20], [70, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            return (
              <div
                key={i}
                style={{
                  opacity,
                  transform: `translateX(${x}px)`,
                  width: 760,
                  background: 'rgba(36,22,53,0.92)',
                  border: '1px solid #3A2650',
                  borderRadius: 22,
                  padding: '20px 28px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 22,
                }}
              >
                <span style={{fontSize: 52}}>{c.emoji}</span>
                <span>
                  <span style={{display: 'block', color: '#F4E9FF', fontSize: 30, fontWeight: 800, fontFamily: 'Verdana, sans-serif'}}>{c.title}</span>
                  <span style={{display: 'block', color: '#B6A2CE', fontSize: 22, fontFamily: 'Verdana, sans-serif'}}>{c.desc}</span>
                </span>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </Bg>
  );
};
