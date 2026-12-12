/** @type {import('tailwindcss').Config} */

// Palet dikemas ulang menjadi tema gelap tanpa mengubah nama kelas di App.jsx:
//  - stone   = skala netral (dibalik: 50 = kanvas gelap, 900 = teks terang)
//  - amber   = warna aksen merek (violet)
//  - emerald = status sukses, red = galat, sky = info
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Geist', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Instrument Serif"', 'ui-serif', 'Georgia', 'serif']
      },
      colors: {
        stone: {
          50: '#0a0a0e',
          100: '#16161d',
          200: '#23232d',
          300: '#30303c',
          400: '#8a8a97',
          500: '#a0a0ac',
          600: '#b5b5c0',
          700: '#cfcfd8',
          800: '#e6e6ec',
          900: '#f5f5f7',
          950: '#ffffff'
        },
        amber: {
          50: '#15112b',
          100: '#1d1840',
          200: '#34296b',
          300: '#5a49b8',
          400: '#b0a3ff',
          500: '#8f7bff',
          600: '#7c5cff',
          700: '#6c4bf0',
          800: '#5a3ee0',
          900: '#6a47f2',
          950: '#0a0a0e'
        },
        emerald: {
          50: '#0b1f18',
          100: '#0f2b21',
          200: '#14503b',
          300: '#34d399',
          400: '#34d399',
          500: '#10b981',
          600: '#05835f',
          700: '#047857',
          800: '#065f46',
          900: '#064e3b',
          950: '#022c22'
        },
        red: {
          50: '#2a1015',
          100: '#3a141b',
          200: '#6b2430',
          300: '#f87171',
          400: '#f87171',
          500: '#ef4444',
          600: '#dc2626',
          700: '#b91c1c',
          800: '#991b1b',
          900: '#7f1d1d'
        },
        sky: {
          100: '#0c2a3a',
          400: '#38bdf8',
          800: '#075985'
        }
      }
    }
  },
  plugins: []
};
