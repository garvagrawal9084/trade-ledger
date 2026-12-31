const typeScale = require("./src/theme/type-scale.json");

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: require("./src/theme/palette.json"),
      fontSize: Object.fromEntries(
        Object.entries(typeScale).map(([role, spec]) => [
          role,
          [`${spec.size}px`, { lineHeight: `${spec.lineHeight}px` }],
        ]),
      ),
    },
  },
  plugins: [],
};
