/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#fbf8f1',
        forest: '#173d32',
        sage: '#dce7df',
        orange: '#ef8b3a',
        ink: '#18312a',
      },
      boxShadow: {
        soft: '0 12px 35px rgba(27, 61, 50, 0.08)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
