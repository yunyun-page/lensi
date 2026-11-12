/** @type {import('tailwindcss').Config} */
module.exports = {
  // NativeWind v4 content configuration
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
    "./lib/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        lensi: {
          bg: "#FAF7F2",
          card: "#FFFFFF",
          ink: "#1C1917",
          muted: "#78716C",
          gold: "#D97706",
          goldLight: "#FEF3C7",
          terracotta: "#EA580C",
          sage: "#059669",
          ocean: "#0284C7",
        },
      },
    },
  },
  plugins: [],
};
