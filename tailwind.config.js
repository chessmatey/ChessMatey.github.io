/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: {
          50: '#f4f6fb',
          100: '#e6eaf3',
          200: '#c9d1e3',
          300: '#9aa6c4',
          400: '#6b7a9f',
          500: '#4a5878',
          600: '#364260',
          700: '#262f48',
          800: '#1a2136',
          900: '#121829',
          950: '#0b0f1c',
        },
        gold: {
          300: '#ffd978',
          400: '#fbc54a',
          500: '#f2ad1c',
          600: '#d18d0c',
        },
        mint: {
          400: '#4fd6a8',
          500: '#2fbf8f',
          600: '#22a075',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(10,14,28,.05), 0 10px 30px -12px rgba(10,14,28,.16)',
        lift: '0 2px 4px rgba(10,14,28,.06), 0 18px 40px -14px rgba(10,14,28,.28)',
      },
    },
  },
  plugins: [],
}
