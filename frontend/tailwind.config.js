/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        page: '#0B1220',
        card: '#111B2E',
        border: '#334155',
        accent: '#22D3EE',
        success: '#34D399',
        warning: '#FBBF24',
        danger: '#F87171',
        'danger-btn': '#B91C1C',
        info: '#38BDF8',
      },
      animation: {
        'slide-in': 'slide-in 150ms ease-out',
      },
      keyframes: {
        'slide-in': {
          '0%': { opacity: '0', transform: 'translateY(-10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
