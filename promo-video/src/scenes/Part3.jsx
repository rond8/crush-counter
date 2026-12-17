import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {Bg, Heart, Title, Sub, useFadeOut} from '../components/ui';

const bubble = (bg, border) => ({
  background: bg,
  border: `1px solid ${border}`,
  borderRadius: 20,
  padding: '18px 26px',
  fontFamily: 'Verdana, sans-serif',
});

export const Social = () => {
  const frame = useCurrentFrame();
  const rows = [
    {left: true, emoji: '💬', text: 'Random Chat — meet someone new', bg: 'rgba(36,22,53,0.92)', bd: '#3A2650'},
    {left: false, emoji: '🌙', text: 'Whisper Wall — anonymous confessions', bg: 'rgba(36,22,53,0.92)', bd: '#3A2650'},
    {left: true, emoji: '💭', text: 'Thoughts — the community feed', bg: 'rgba(36,22,53,0.92)', bd: '#3A2650'},
    {left: false, emoji: '📊', text: 'Polls — vote on everything', bg: 'rgba(36,22,53,0.92)', bd: '#3A2650'},
  ];
  return (
    <Bg>
      <AbsoluteFill style={{opacity: useFadeOut(frame, 360)}}>
        <Title frame={frame} top={56} size={60}>
          Talk & belong
        </Title>
        <div style={{position: 'absolute', top: 190, width: '100%', display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center'}}>
          {rows.map((r, i) => {
            const d = 20 + i * 26;
            const opacity = interpolate(frame, [d, d + 16], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            const x = interpolate(frame, [d, d + 20], [r.left ? -80 : 80, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            return (
              <div key={i} style={{...bubble(r.bg, r.bd), opacity, transform: `translateX(${x}px)`, width: 720, display: 'flex', gap: 18, alignItems: 'center'}}>
                <span style={{fontSize: 44}}>{r.emoji}</span>
                <span style={{color: '#F4E9FF', fontSize: 27, fontWeight: 700}}>{r.text}</span>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </Bg>
  );
};

export const Play = () => {
  const frame = useCurrentFrame();
  const tiles = [
    {emoji: '🎡', label: 'Daily spin'},
    {emoji: '🎯', label: 'Missions'},
    {emoji: '🛍️', label: 'Shop & items'},
    {emoji: '♟️', label: 'Chess club'},
    {emoji: '💘', label: 'Heart-match'},
    {emoji: '🧠', label: 'Think-same'},
  ];
  return (
    <Bg>
      <AbsoluteFill style={{opacity: useFadeOut(frame, 360)}}>
        <Title frame={frame} top={56} size={60}>
          Play & earn
        </Title>
        <div style={{position: 'absolute', top: 200, width: '100%', display: 'flex', justifyContent: 'center', gap: 24}}>
          {tiles.map((t, i) => {
            const d = 20 + i * 20;
            const opacity = interpolate(frame, [d, d + 16], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            const s = interpolate(frame, [d, d + 20], [0.6, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            return (
              <div
                key={i}
                style={{
                  opacity,
                  transform: `scale(${s})`,
                  width: 168,
                  background: 'rgba(36,22,53,0.92)',
                  border: '1px solid #3A2650',
                  borderRadius: 22,
                  padding: '26px 0',
                  textAlign: 'center',
                }}
              >
                <div style={{fontSize: 56}}>{t.emoji}</div>
                <div style={{color: '#F4E9FF', fontSize: 22, fontWeight: 800, fontFamily: 'Verdana, sans-serif', marginTop: 10}}>{t.label}</div>
              </div>
            );
          })}
        </div>
        <Sub frame={frame} delay={150} top={560} size={27}>
          Coins, fame, rewards — boredom not included.
        </Sub>
      </AbsoluteFill>
    </Bg>
  );
};

export const Clubs = () => {
  const frame = useCurrentFrame();
  const clubs = [
    {emoji: '🎬', label: 'Movies'},
    {emoji: '⛩️', label: 'Anime'},
    {emoji: '🎵', label: 'Music'},
    {emoji: '📚', label: 'Study'},
    {emoji: '🎨', label: 'Art corner'},
    {emoji: '🐾', label: 'Pet'},
  ];
  return (
    <Bg>
      <AbsoluteFill style={{opacity: useFadeOut(frame, 300)}}>
        <Title frame={frame} top={56} size={60}>
          Find your people
        </Title>
        <div style={{position: 'absolute', top: 210, width: '100%', display: 'flex', justifyContent: 'center', gap: 26}}>
          {clubs.map((c, i) => {
            const d = 20 + i * 18;
            const opacity = interpolate(frame, [d, d + 14], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            const y = interpolate(frame, [d, d + 18], [50, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            const bob = Math.sin((frame + i * 14) / 16) * 8;
            return (
              <div key={i} style={{opacity, transform: `translateY(${y + bob}px)`, textAlign: 'center', width: 150}}>
                <div style={{fontSize: 64}}>{c.emoji}</div>
                <div style={{color: '#F4E9FF', fontSize: 23, fontWeight: 800, fontFamily: 'Verdana, sans-serif', marginTop: 8}}>{c.label}</div>
              </div>
            );
          })}
        </div>
        <Sub frame={frame} delay={130} top={560} size={27}>
          Clubs, leaderboards, floating hearts to catch for fame.
        </Sub>
      </AbsoluteFill>
    </Bg>
  );
};

export const CTA = () => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 12) * 0.05;
  return (
    <Bg>
      <AbsoluteFill style={{opacity: useFadeOut(frame, 300), alignItems: 'center'}}>
        <div style={{position: 'absolute', top: 110, transform: `scale(${pulse})`}}>
          <Heart variant="purple" size={150} id="cta" />
        </div>
        <Title frame={frame} top={300} size={88}>
          crush<span style={{color: '#B57BFF'}}>counter</span>
        </Title>
        <Sub frame={frame} top={440} size={32}>
          Anonymous, until it's mutual.
        </Sub>
        <Sub frame={frame} delay={40} top={540} size={26} color="#F4E9FF">
          You must be 18 or older to join.
        </Sub>
      </AbsoluteFill>
    </Bg>
  );
};
