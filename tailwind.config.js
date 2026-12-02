/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        sans: ['"Be Vietnam Pro"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      keyframes: {
        floatUp: {
          '0%': { opacity: '1', transform: 'translate(-50%, 0) scale(0.85)' },
          '20%': { opacity: '1', transform: 'translate(-50%, -14px) scale(1.12)' },
          '100%': { opacity: '0', transform: 'translate(-50%, -52px) scale(0.95)' },
        },
        levelBanner: {
          '0%': { opacity: '0', transform: 'translate(-50%, 10px) scale(0.85)' },
          '18%': { opacity: '1', transform: 'translate(-50%, 0px) scale(1.05)' },
          '80%': { opacity: '1', transform: 'translate(-50%, -8px) scale(1)' },
          '100%': { opacity: '0', transform: 'translate(-50%, -26px) scale(0.95)' },
        },
      },
      animation: {
        'float-up': 'floatUp 0.9s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'level-banner': 'levelBanner 2.2s ease-out forwards',
      },
    },
  },
  plugins: [],
};
