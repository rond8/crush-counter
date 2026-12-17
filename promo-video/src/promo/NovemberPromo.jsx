import React from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  Series,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {useBrandFonts} from '../teaser/fonts';
import {CrushMark} from '../teaser/CrushMark';

/* ------------------------------------------------------------------ */
/* Design tokens                                                       */
/* ------------------------------------------------------------------ */

const C = {
  bg: '#160C22',
  deep: '#0B0512',
  ink: '#F6ECFF',
  muted: '#B6A2CE',
  dim: '#8C77A4',
  line: 'rgba(246,236,255,0.14)',
  pink: '#FF9AD4',
  violet: '#B57BFF',
};

const GRAD =
  'linear-gradient(102deg, #FFD3E8 0%, #FF9AD4 26%, #DA7CFF 58%, #8B5CF6 100%)';

const CLAMP = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};
const SOFT = Easing.bezier(0.22, 1, 0.36, 1);

const t = (frame, delay, duration = 20) =>
  interpolate(frame, [delay, delay + duration], [0, 1], {
    ...CLAMP,
    easing: SOFT,
  });

const fadeOut = (frame, start, duration = 12) =>
  interpolate(frame, [start, start + duration], [1, 0], CLAMP);

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

const Backdrop = ({intensity = 1}) => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 110) * 26;
  const driftB = Math.cos(frame / 130) * 30;

  return (
    <AbsoluteFill style={{backgroundColor: C.bg, overflow: 'hidden'}}>
      <div
        style={{
          position: 'absolute',
          left: -260 + drift,
          top: -300,
          width: 1100,
          height: 1100,
          borderRadius: '50%',
          background: `radial-gradient(circle, rgba(181,123,255,${0.34 * intensity}) 0%, rgba(139,92,246,${0.12 * intensity}) 46%, transparent 70%)`,
          filter: 'blur(24px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: -330 + driftB,
          bottom: -280,
          width: 1050,
          height: 1050,
          borderRadius: '50%',
          background: `radial-gradient(circle, rgba(255,92,154,${0.2 * intensity}) 0%, rgba(255,92,154,${0.06 * intensity}) 48%, transparent 72%)`,
          filter: 'blur(28px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse at 50% 44%, transparent 30%, rgba(6,2,10,0.7) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

const Rise = ({children, delay = 0, duration = 22, style}) => {
  const frame = useCurrentFrame();
  const p = t(frame, delay, duration);
  return (
    <div style={{overflow: 'hidden', paddingBottom: 8, ...style}}>
      <div
        style={{
          opacity: p,
          transform: `translateY(${(1 - p) * 110}%)`,
        }}
      >
        {children}
      </div>
    </div>
  );
};

const Kicker = ({children, delay = 0, size = 26, color = C.muted}) => {
  const frame = useCurrentFrame();
  const p = t(frame, delay, 18);
  return (
    <div
      style={{
        fontFamily: '"Plus Jakarta Sans", sans-serif',
        fontWeight: 800,
        fontSize: size,
        letterSpacing: '0.42em',
        paddingLeft: '0.42em',
        textTransform: 'uppercase',
        color,
        opacity: p,
        transform: `translateY(${(1 - p) * 14}px)`,
      }}
    >
      {children}
    </div>
  );
};

const GradientText = ({children, style}) => (
  <span
    style={{
      backgroundImage: GRAD,
      WebkitBackgroundClip: 'text',
      backgroundClip: 'text',
      color: 'transparent',
      ...style,
    }}
  >
    {children}
  </span>
);

/* ------------------------------------------------------------------ */
/* Scene 1 — cold open                                                 */
/* ------------------------------------------------------------------ */

const STATEMENTS = [
  {text: 'EVERY HEART.', start: 0, end: 30},
  {text: 'EVERY CRUSH.', start: 30, end: 60},
  {text: 'EVERYTHING.', start: 60, end: 96},
];

const ColdOpen = () => {
  const frame = useCurrentFrame();
  const {width} = useVideoConfig();

  const flash = interpolate(frame, [88, 93, 102], [0, 0.92, 0], CLAMP);
  const beat = 1 + Math.sin(frame / 5) * 0.012;

  return (
    <AbsoluteFill style={{backgroundColor: C.deep}}>
      <Backdrop intensity={0.65} />

      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 72px',
        }}
      >
        {STATEMENTS.map((s, i) => {
          const local = frame - s.start;
          const len = s.end - s.start;
          const enter = t(local, 0, 12);
          const exit = interpolate(local, [len - 7, len], [1, 0], CLAMP);
          const lift = interpolate(local, [0, 12], [46, 0], {
            ...CLAMP,
            easing: SOFT,
          });

          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                opacity: enter * exit,
                transform: `translateY(${lift}px) scale(${beat})`,
              }}
            >
              <div
                style={{
                  fontFamily: 'Fraunces, serif',
                  fontWeight: 900,
                  fontSize: width * 0.108,
                  lineHeight: 1,
                  letterSpacing: '-0.03em',
                  textAlign: 'center',
                  color: C.ink,
                }}
              >
                <GradientText>{s.text}</GradientText>
              </div>
            </div>
          );
        })}
      </AbsoluteFill>

      <AbsoluteFill style={{backgroundColor: '#FFFFFF', opacity: flash}} />
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* Scene 2 — the reveal                                                */
/* ------------------------------------------------------------------ */

const NewLook = () => {
  const frame = useCurrentFrame();
  const {fps, width, durationInFrames} = useVideoConfig();

  const markIn = spring({
    frame: frame - 4,
    fps,
    config: {damping: 14, mass: 0.9, stiffness: 80},
  });
  const ring = interpolate(frame, [12, 74], [0, 1], {
    ...CLAMP,
    easing: Easing.inOut(Easing.cubic),
  });
  const halo = 0.5 + Math.sin(frame / 20) * 0.1;
  const whiteFlash = interpolate(frame, [0, 12], [1, 0], CLAMP);

  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 64px',
          opacity: fadeOut(frame, durationInFrames - 12, 12),
        }}
      >
        <div
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: interpolate(frame, [4, 20], [0, 1], CLAMP),
            transform: `translateY(${(1 - markIn) * 30}px) scale(${0.88 + markIn * 0.12})`,
            marginBottom: 56,
          }}
        >
          <div
            style={{
              position: 'absolute',
              width: 500,
              height: 500,
              borderRadius: '50%',
              background:
                'radial-gradient(circle, rgba(181,123,255,0.34) 0%, rgba(181,123,255,0.1) 46%, transparent 70%)',
              filter: 'blur(20px)',
              opacity: halo,
            }}
          />
          <CrushMark size={320} ringProgress={ring} />
        </div>

        <Kicker delay={34} size={28}>
          This November
        </Kicker>

        <Rise delay={46} duration={24} style={{marginTop: 26, width: '100%', textAlign: 'center'}}>
          <div
            style={{
              fontFamily: 'Fraunces, serif',
              fontStyle: 'italic',
              fontWeight: 700,
              fontSize: width * 0.086,
              lineHeight: 1,
              letterSpacing: '-0.02em',
              whiteSpace: 'nowrap',
              backgroundImage: GRAD,
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
              paddingRight: '0.04em',
            }}
          >
            Crush Counter
          </div>
        </Rise>

        <div
          style={{
            marginTop: 30,
            width: interpolate(frame, [74, 104], [0, 180], {
              ...CLAMP,
              easing: SOFT,
            }),
            height: 1,
            background: 'rgba(246,236,255,0.4)',
          }}
        />

        <Rise delay={88} duration={26} style={{marginTop: 30, width: '100%', textAlign: 'center'}}>
          <div
            style={{
              fontFamily: 'Fraunces, serif',
              fontWeight: 600,
              fontStyle: 'italic',
              fontSize: width * 0.125,
              lineHeight: 0.96,
              letterSpacing: '-0.035em',
              color: C.ink,
            }}
          >
            a new look
          </div>
        </Rise>

        <div
          style={{
            marginTop: 36,
            fontFamily: '"Plus Jakarta Sans", sans-serif',
            fontWeight: 600,
            fontSize: 30,
            color: C.muted,
            opacity: t(frame, 116, 22),
            transform: `translateY(${(1 - t(frame, 116, 22)) * 12}px)`,
            textAlign: 'center',
          }}
        >
          Same hearts. Sharper everything.
        </div>
      </AbsoluteFill>

      <AbsoluteFill style={{backgroundColor: '#FFFFFF', opacity: whiteFlash * 0.9}} />
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* Scene 3 — what's changing                                           */
/* ------------------------------------------------------------------ */

const HeartIcon = ({size = 56}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{overflow: 'visible'}}>
    <defs>
      <linearGradient id="promo-heart" x1="4" y1="4" x2="20" y2="21" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FFD3E8" />
        <stop offset="0.5" stopColor="#F07BE8" />
        <stop offset="1" stopColor="#8B5CF6" />
      </linearGradient>
    </defs>
    <path
      d="M12 21s-7-4.5-9.5-9C1 8.5 3 5 6.5 5c2 0 3.5 1 5.5 3 2-2 3.5-3 5.5-3C21 5 23 8.5 21.5 12 19 16.5 12 21 12 21z"
      fill="url(#promo-heart)"
    />
    <ellipse cx="8" cy="8.7" rx="2.5" ry="1.3" fill="#FFFFFF" opacity="0.4" transform="rotate(-30 8 8.7)" />
  </svg>
);

const GridIcon = ({size = 46}) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
    <defs>
      <linearGradient id="grid-a" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FFD3E8" />
        <stop offset="0.55" stopColor="#DA7CFF" />
        <stop offset="1" stopColor="#8B5CF6" />
      </linearGradient>
    </defs>
    <rect x="4" y="4" width="17" height="17" rx="5" stroke="url(#grid-a)" strokeWidth="3" />
    <rect x="27" y="4" width="17" height="17" rx="5" fill="url(#grid-a)" opacity="0.9" />
    <rect x="4" y="27" width="17" height="17" rx="5" fill="url(#grid-a)" opacity="0.45" />
    <rect x="27" y="27" width="17" height="17" rx="5" stroke="url(#grid-a)" strokeWidth="3" />
  </svg>
);

const FlagIcon = ({size = 46}) => (
  <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
    <defs>
      <linearGradient id="flag-a" x1="10" y1="6" x2="40" y2="30" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FFD3E8" />
        <stop offset="0.55" stopColor="#DA7CFF" />
        <stop offset="1" stopColor="#8B5CF6" />
      </linearGradient>
    </defs>
    <path d="M12 6V43" stroke="url(#flag-a)" strokeWidth="3.4" strokeLinecap="round" />
    <path
      d="M14 9C19 5.5 24 12.5 30 9C33.4 7 36.5 7 39 8.5V25.5C36.5 24 33.4 24 30 26C24 29.5 19 22.5 14 26V9Z"
      fill="url(#flag-a)"
      opacity="0.92"
    />
  </svg>
);

const CARDS = [
  {
    key: 'face',
    title: 'A fresh face',
    desc: 'New icon, richer colors, sharper type.',
    icon: <HeartIcon />,
  },
  {
    key: 'screens',
    title: 'Redesigned screens',
    desc: 'A cleaner home and a faster everything.',
    icon: <GridIcon />,
  },
  {
    key: 'flag',
    title: 'Living Flag',
    desc: 'Your reputation now flies in full color.',
    icon: <FlagIcon />,
  },
];

const WhatsNew = () => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();

  return (
    <AbsoluteFill>
      <Backdrop intensity={0.85} />
      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          opacity: fadeOut(frame, durationInFrames - 12, 12),
        }}
      >
        <Kicker delay={4} size={24}>
          What&apos;s changing
        </Kicker>

        <Rise delay={14} duration={22} style={{marginTop: 22, textAlign: 'center'}}>
          <div
            style={{
              fontFamily: 'Fraunces, serif',
              fontWeight: 900,
              fontSize: 74,
              lineHeight: 1,
              letterSpacing: '-0.035em',
              color: C.ink,
            }}
          >
            A whole new feel.
          </div>
        </Rise>

        <div
          style={{
            marginTop: 58,
            display: 'flex',
            flexDirection: 'column',
            gap: 22,
            width: 900,
          }}
        >
          {CARDS.map((card, i) => {
            const delay = 34 + i * 20;
            const p = t(frame, delay, 22);
            const exit = interpolate(
              frame,
              [durationInFrames - 34, durationInFrames - 12],
              [1, 0],
              CLAMP,
            );

            return (
              <div
                key={card.key}
                style={{
                  opacity: p * exit,
                  transform: `translateY(${(1 - p) * 46}px)`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 28,
                  padding: '26px 30px',
                  borderRadius: 28,
                  background:
                    'linear-gradient(135deg, rgba(44,26,64,0.92) 0%, rgba(30,17,45,0.92) 100%)',
                  border: '1px solid rgba(246,236,255,0.1)',
                  boxShadow: '0 24px 60px rgba(8,3,14,0.45)',
                }}
              >
                <div
                  style={{
                    width: 92,
                    height: 92,
                    flexShrink: 0,
                    borderRadius: 26,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background:
                      'radial-gradient(circle at 30% 20%, rgba(181,123,255,0.34), rgba(139,92,246,0.08) 70%)',
                    border: '1px solid rgba(181,123,255,0.22)',
                  }}
                >
                  {card.icon}
                </div>

                <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
                  <div
                    style={{
                      fontFamily: '"Plus Jakarta Sans", sans-serif',
                      fontWeight: 800,
                      fontSize: 34,
                      color: C.ink,
                      letterSpacing: '-0.01em',
                    }}
                  >
                    {card.title}
                  </div>
                  <div
                    style={{
                      fontFamily: '"Plus Jakarta Sans", sans-serif',
                      fontWeight: 600,
                      fontSize: 24,
                      lineHeight: 1.35,
                      color: C.muted,
                    }}
                  >
                    {card.desc}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* Scene 4 — same energy                                               */
/* ------------------------------------------------------------------ */

const SameEnergy = () => {
  const frame = useCurrentFrame();
  const {width, durationInFrames} = useVideoConfig();

  const sweep = interpolate(frame, [0, durationInFrames], [-40, 140], CLAMP);
  const lineOne = t(frame, 6, 24);
  const lineTwo = t(frame, 26, 26);
  const sub = t(frame, 66, 22);

  return (
    <AbsoluteFill>
      <Backdrop intensity={0.9} />

      <div
        style={{
          position: 'absolute',
          top: '-20%',
          bottom: '-20%',
          left: `${sweep}%`,
          width: '46%',
          transform: 'rotate(14deg)',
          background:
            'linear-gradient(90deg, transparent, rgba(181,123,255,0.16), rgba(255,154,212,0.12), transparent)',
          filter: 'blur(6px)',
        }}
      />

      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 64px',
          opacity: fadeOut(frame, durationInFrames - 12, 12),
        }}
      >
        <div
          style={{
            fontFamily: 'Fraunces, serif',
            fontWeight: 900,
            fontSize: width * 0.118,
            lineHeight: 1,
            letterSpacing: '-0.04em',
            color: C.ink,
            opacity: lineOne,
            transform: `translateY(${(1 - lineOne) * 50}px)`,
          }}
        >
          SAME APP.
        </div>

        <div
          style={{
            marginTop: 18,
            fontFamily: 'Fraunces, serif',
            fontStyle: 'italic',
            fontWeight: 700,
            fontSize: width * 0.118,
            lineHeight: 1,
            letterSpacing: '-0.04em',
            opacity: lineTwo,
            transform: `translateY(${(1 - lineTwo) * 50}px)`,
          }}
        >
          <GradientText>NEW ENERGY.</GradientText>
        </div>

        <div
          style={{
            marginTop: 54,
            fontFamily: '"Plus Jakarta Sans", sans-serif',
            fontWeight: 600,
            fontSize: 30,
            lineHeight: 1.45,
            color: C.muted,
            textAlign: 'center',
            maxWidth: 720,
            opacity: sub,
            transform: `translateY(${(1 - sub) * 18}px)`,
          }}
        >
          Everything you love about Crush Counter, turned all the way up.
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* Scene 5 — November                                                  */
/* ------------------------------------------------------------------ */

const November = () => {
  const frame = useCurrentFrame();
  const {width, fps} = useVideoConfig();

  const markIn = spring({
    frame: frame - 2,
    fps,
    config: {damping: 15, mass: 0.8, stiffness: 90},
  });

  const month = t(frame, 14, 26);
  const year = t(frame, 34, 28);
  const pill = t(frame, 64, 22);
  const sub = t(frame, 84, 22);
  const pulse = 0.55 + Math.sin(frame / 16) * 0.12;

  return (
    <AbsoluteFill>
      <Backdrop intensity={1} />

      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 56px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 24,
            opacity: interpolate(frame, [0, 16], [0, 1], CLAMP),
            transform: `translateY(${(1 - markIn) * 24}px)`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              width: 260,
              height: 260,
              borderRadius: '50%',
              background:
                'radial-gradient(circle, rgba(181,123,255,0.3), transparent 70%)',
              filter: 'blur(16px)',
              opacity: pulse,
              marginLeft: -40,
            }}
          />
          <CrushMark size={128} glow={0.6} />
          <div
            style={{
              fontFamily: '"Plus Jakarta Sans", sans-serif',
              fontWeight: 800,
              fontSize: 28,
              letterSpacing: '0.34em',
              paddingLeft: '0.34em',
              color: C.ink,
              textTransform: 'uppercase',
            }}
          >
            Crush Counter
          </div>
        </div>

        <div
          style={{
            marginTop: 74,
            fontFamily: 'Fraunces, serif',
            fontWeight: 900,
            fontSize: width * 0.112,
            lineHeight: 1,
            letterSpacing: '0.06em',
            paddingLeft: '0.06em',
            color: C.ink,
            opacity: month,
            transform: `translateY(${(1 - month) * 40}px)`,
            textTransform: 'uppercase',
          }}
        >
          November
        </div>

        <div
          style={{
            marginTop: 6,
            fontFamily: 'Fraunces, serif',
            fontStyle: 'italic',
            fontWeight: 700,
            fontSize: width * 0.225,
            lineHeight: 0.9,
            letterSpacing: '-0.04em',
            opacity: year,
            transform: `translateY(${(1 - year) * 46}px) scale(${0.94 + year * 0.06})`,
          }}
        >
          <GradientText>2026</GradientText>
        </div>

        <div
          style={{
            marginTop: 62,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '16px 30px',
            borderRadius: 999,
            border: '1px solid rgba(246,236,255,0.2)',
            background: 'rgba(246,236,255,0.05)',
            opacity: pill,
            transform: `translateY(${(1 - pill) * 18}px)`,
          }}
        >
          <div
            style={{
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: GRAD,
              boxShadow: '0 0 12px rgba(255,154,212,0.9)',
            }}
          />
          <div
            style={{
              fontFamily: '"Plus Jakarta Sans", sans-serif',
              fontWeight: 800,
              fontSize: 22,
              letterSpacing: '0.26em',
              paddingLeft: '0.26em',
              color: C.ink,
              textTransform: 'uppercase',
            }}
          >
            New look is coming
          </div>
        </div>

        <div
          style={{
            marginTop: 34,
            fontFamily: '"Plus Jakarta Sans", sans-serif',
            fontWeight: 600,
            fontSize: 27,
            lineHeight: 1.45,
            color: C.muted,
            textAlign: 'center',
            maxWidth: 760,
            opacity: sub,
            transform: `translateY(${(1 - sub) * 14}px)`,
          }}
        >
          Turn on notifications so you don&apos;t miss the drop.
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* Composition                                                         */
/* ------------------------------------------------------------------ */

export const NovemberPromo = () => {
  useBrandFonts();

  return (
    <AbsoluteFill style={{backgroundColor: C.bg}}>
      <Series>
        <Series.Sequence durationInFrames={102} name="Cold open">
          <ColdOpen />
        </Series.Sequence>
        <Series.Sequence durationInFrames={180} name="Reveal">
          <NewLook />
        </Series.Sequence>
        <Series.Sequence durationInFrames={180} name="What's changing">
          <WhatsNew />
        </Series.Sequence>
        <Series.Sequence durationInFrames={150} name="Same energy">
          <SameEnergy />
        </Series.Sequence>
        <Series.Sequence durationInFrames={138} name="November">
          <November />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */
/* Square end-card still                                               */
/* ------------------------------------------------------------------ */

export const NovemberPoster = () => {
  useBrandFonts();
  return (
    <AbsoluteFill>
      <Backdrop intensity={1} />
      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 72px',
        }}
      >
        <CrushMark size={220} />
        <div
          style={{
            marginTop: 42,
            fontFamily: '"Plus Jakarta Sans", sans-serif',
            fontWeight: 800,
            fontSize: 24,
            letterSpacing: '0.34em',
            paddingLeft: '0.34em',
            color: C.ink,
            textTransform: 'uppercase',
          }}
        >
          Crush Counter
        </div>
        <div
          style={{
            marginTop: 34,
            fontFamily: 'Fraunces, serif',
            fontWeight: 600,
            fontStyle: 'italic',
            fontSize: 82,
            lineHeight: 0.98,
            letterSpacing: '-0.035em',
            color: C.ink,
          }}
        >
          a new look
        </div>
        <div
          style={{
            marginTop: 26,
            fontFamily: '"Plus Jakarta Sans", sans-serif',
            fontWeight: 800,
            fontSize: 30,
            letterSpacing: '0.28em',
            paddingLeft: '0.28em',
            textTransform: 'uppercase',
          }}
        >
          <GradientText>November 2026</GradientText>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
