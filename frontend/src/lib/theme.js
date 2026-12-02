// The theme choice: "dark" (default), "light", or "system" (follow the phone).
const KEY = "usmo_theme";
const media = window.matchMedia("(prefers-color-scheme: dark)");

export const getThemeChoice = () => localStorage.getItem(KEY) || "dark";

function resolve(choice) {
  return choice === "system" ? (media.matches ? "dark" : "light") : choice;
}

// Puts data-theme="dark|light" on <html> (the CSS variables react to it)
// and colours the phone's browser bar to match.
export function applyTheme(choice = getThemeChoice()) {
  const theme = resolve(choice);
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? "#0D0306" : "#FBF6F7");
}

export function setThemeChoice(choice) {
  localStorage.setItem(KEY, choice);
  applyTheme(choice);
}

// Call once at startup. Also follows the phone if the choice is "system".
export function initTheme() {
  applyTheme();
  media.addEventListener("change", () => {
    if (getThemeChoice() === "system") applyTheme("system");
  });
}
