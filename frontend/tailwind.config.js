/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f5f7fa",
          600: "#4a5568",
          700: "#334155",
        },
      },
    },
  },
  plugins: [],
};
