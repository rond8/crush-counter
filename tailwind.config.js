/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        midnight: {
          DEFAULT: 'var(--color-midnight)',
          surface: 'var(--color-midnight-surface)',
          border: 'var(--color-midnight-border)',
        },
        ink: 'var(--color-ink)',
        muted: 'var(--color-muted)',
        heart: {
          purple: 'var(--color-heart-purple)',
          green: 'var(--color-heart-green)',
          red: 'var(--color-heart-red)',
          yellow: 'var(--color-heart-yellow)',
        },
      },
      fontFamily: {
        display: ['"Fraunces"', 'serif'],
        body: ['"Plus Jakarta Sans"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 40px -8px rgba(181, 123, 255, 0.45)',
      },
      keyframes: {
        floatUp: {
          '0%': { transform: 'translateY(200px) scale(1)', opacity: '0' },
          '10%': { opacity: '0.4' },
          '100%': { transform: 'translateY(-130vh) scale(1.5)', opacity: '0' },
        },
        pulseGlow: {
          '0%, 100%': { transform: 'scale(1)', opacity: '1' },
          '50%': { transform: 'scale(1.06)', opacity: '0.85' },
        },
        pageIn: {
          '0%': { opacity: '0', transform: 'translateY(14px) scale(0.995)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        riseIn: {
          '0%': { opacity: '0', transform: 'translateY(18px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        popIn: {
          '0%': { opacity: '0', transform: 'scale(0.94) translateY(10px)' },
          '60%': { opacity: '1', transform: 'scale(1.015) translateY(0)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        tabPop: {
          '0%': { transform: 'scale(0.7)' },
          '55%': { transform: 'scale(1.18)' },
          '100%': { transform: 'scale(1.05)' },
        },
        heartBeat: {
          '0%, 100%': { transform: 'scale(1)' },
          '25%': { transform: 'scale(1.12)' },
          '50%': { transform: 'scale(0.96)' },
          '75%': { transform: 'scale(1.06)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        floatSoft: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        spinOnce: {
          '0%': { transform: 'rotate(-30deg) scale(0.9)', opacity: '0' },
          '100%': { transform: 'rotate(0) scale(1)', opacity: '1' },
        },
      },
      animation: {
        floatUp: 'floatUp 14s linear infinite',
        pulseGlow: 'pulseGlow 2.4s ease-in-out infinite',
        pageIn: 'pageIn 0.35s cubic-bezier(0.22, 1, 0.36, 1) both',
        fadeIn: 'fadeIn 0.25s ease-out both',
        riseIn: 'riseIn 0.45s cubic-bezier(0.22, 1, 0.36, 1) both',
        popIn: 'popIn 0.32s cubic-bezier(0.22, 1, 0.36, 1) both',
        tabPop: 'tabPop 0.28s cubic-bezier(0.22, 1, 0.36, 1) both',
        heartBeat: 'heartBeat 1.6s ease-in-out infinite',
        shimmer: 'shimmer 1.6s linear infinite',
        floatSoft: 'floatSoft 5s ease-in-out infinite',
        spinOnce: 'spinOnce 0.4s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
}
