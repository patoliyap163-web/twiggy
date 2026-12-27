/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        twiggy: {
          50: "#fff5e8",
          100: "#ffe3c3",
          200: "#ffc78f",
          300: "#ffa65b",
          400: "#f9822c",
          500: "#ea580c",
          600: "#c94a0a",
          700: "#9e3b10",
          800: "#71301a",
          900: "#48251c",
        },
        ink: "#2b211b",
        muted: "#75695f",
        cardamom: "#059669",
        sandstone: "#f3eadb",
      },
      boxShadow: {
        card: "0 16px 40px rgba(52, 34, 24, 0.09)",
        lift: "0 24px 55px rgba(52, 34, 24, 0.17)",
      },
      fontFamily: {
        sans: ["Plus Jakarta Sans", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["Fraunces", "Georgia", "serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
