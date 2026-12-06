/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "#0d0f12", panel: "#14171c", panel2: "#191d23", line: "#252a32", line2: "#2f3540",
        fg: "#e6e8eb", muted: "#8a93a2", dim: "#5d6674",
        accent: { DEFAULT: "#4c8dff", soft: "#1b2a44", fg: "#9cc0ff" },
        ok: "#3ecf8e", warn: "#f0b429", bad: "#f2555a",
      },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui"], mono: ["JetBrains Mono", "ui-monospace", "monospace"] },
      keyframes: { in: { from: { opacity: 0, transform: "translateY(4px)" }, to: { opacity: 1, transform: "none" } } },
      animation: { in: "in .25s ease-out both" },
    },
  },
  plugins: [],
};
