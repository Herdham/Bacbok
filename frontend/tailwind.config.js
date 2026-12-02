// Every colour points at a CSS variable (see src/index.css), so switching
// data-theme="light" / "dark" on <html> restyles the whole app with no component changes.
const c = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        usmo: {
          bg: c("bg-primary"),        // page background
          soft: c("bg-secondary"),
          surface: c("bg-card"),      // cards, rows
          raised: c("bg-elevated"),   // hover / selected
          field: c("bg-input"),       // text fields
          red: c("primary"),          // brand red (buttons, fills)
          "red-hover": c("primary-hover"),
          deep: c("primary-active"),
          burgundy: c("burgundy"),
          line: c("border-subtle"),   // quiet dividers and borders
          border: c("border"),        // wine outline on cards / secondary buttons
          active: c("border-active"),
          text: c("text-primary"),
          secondary: c("text-secondary"),
          muted: c("text-muted"),
          accent: c("accent-text"),   // red used for small text and links
          highlight: c("highlight"),  // bright pop colour: unread badges only
          "bubble-out": c("bubble-out"),
          "bubble-in": c("bubble-in"),
          tick: c("tick-read"),
          success: c("success"),
          error: c("error"),
          warning: c("warning"),
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      borderRadius: {
        usmo: "14px",
        "usmo-sm": "6px",
        "usmo-md": "10px",
        "usmo-xl": "20px",
      },
      boxShadow: {
        red: "var(--shadow-red)",
        card: "var(--shadow-card)",
      },
    },
  },
  plugins: [],
};
