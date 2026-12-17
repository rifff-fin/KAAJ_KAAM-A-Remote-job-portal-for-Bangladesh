/** @type {import('tailwindcss').Config} */
// KAAJ KAAM design tokens. Brand green and accent red come from the Bangladesh flag
// (#006A4E, #F42A41). Use `brand` for primary actions, `accent` only for small
// highlights and destructive states, `ink` for text and `line` for borders.
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#E8F5EF',
          100: '#C9E8D9',
          200: '#96D2B6',
          300: '#5DB88F',
          400: '#2C9C6E',
          500: '#0E8259',
          600: '#006A4E',
          700: '#00573F',
          800: '#064533',
          900: '#0A3A2C',
          950: '#032019',
        },
        accent: {
          50: '#FEECEE',
          100: '#FDD0D5',
          200: '#FAA3AD',
          300: '#F77382',
          400: '#F54A5E',
          500: '#F42A41',
          600: '#D81B31',
          700: '#B31428',
          800: '#8F1324',
          900: '#761424',
        },
        ink: {
          DEFAULT: '#14201A',
          muted: '#4B5A52',
          subtle: '#7A8981',
        },
        surface: {
          DEFAULT: '#FFFFFF',
          muted: '#F6F7F4',
          sunken: '#EDF0EB',
        },
        line: {
          DEFAULT: '#E3E7E1',
          strong: '#CBD2C9',
        },
      },
      fontFamily: {
        sans: ['Inter', '"Hind Siliguri"', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', '"Hind Siliguri"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(20, 32, 26, 0.04), 0 1px 3px rgba(20, 32, 26, 0.06)',
        raised: '0 4px 12px rgba(20, 32, 26, 0.08), 0 2px 4px rgba(20, 32, 26, 0.04)',
        overlay: '0 20px 40px rgba(20, 32, 26, 0.16)',
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem',
      },
      // Short, calm entrance animations. Use with `motion-safe:` so they are
      // skipped for people who ask for reduced motion.
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'scale-in': {
          from: { opacity: '0', transform: 'translateY(6px) scale(0.98)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-right': {
          from: { opacity: '0', transform: 'translateX(24px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        'slide-in-panel': {
          from: { transform: 'translateX(100%)' },
          to: { transform: 'translateX(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 150ms ease-out',
        'scale-in': 'scale-in 180ms cubic-bezier(0.16, 1, 0.3, 1)',
        'slide-up': 'slide-up 240ms cubic-bezier(0.16, 1, 0.3, 1)',
        'slide-in-right': 'slide-in-right 240ms cubic-bezier(0.16, 1, 0.3, 1)',
        'slide-in-panel': 'slide-in-panel 260ms cubic-bezier(0.16, 1, 0.3, 1)',
      },
      backgroundImage: {
        // Faint dot grid for hero / CTA backgrounds.
        'dot-grid': 'radial-gradient(rgba(0, 106, 78, 0.12) 1px, transparent 1px)',
      },
      backgroundSize: {
        'dot-grid': '22px 22px',
      },
    },
  },
  plugins: [],
  corePlugins: {
    preflight: true,
  },
}
