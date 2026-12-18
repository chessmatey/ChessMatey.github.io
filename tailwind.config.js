/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: {
          50: '#f6f5f3',
          100: '#ebe9e5',
          200: '#d9d6d0',
          300: '#b6b2aa',
          400: '#8d8982',
          500: '#6b6862',
          600: '#524f4a',
          700: '#3d3b37',
          800: '#312e2b',
          900: '#262421',
          950: '#1c1b19',
        },
        grass: {
          300: '#a8d86f',
          400: '#92c85a',
          500: '#81b64c',
          600: '#6a9f3a',
          700: '#4f7d2b',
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
        display: ['"Bricolage Grotesque"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(10,14,28,.05), 0 10px 30px -12px rgba(10,14,28,.16)',
        lift: '0 2px 4px rgba(10,14,28,.06), 0 18px 40px -14px rgba(10,14,28,.28)',
      },
    },
  },
  plugins: [],
}
