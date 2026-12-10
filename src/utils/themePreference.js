// Appearance preference: colour theme (light, dark or match the system) and
// an opt-in colour-blind-friendly palette. Stored in localStorage and applied
// as data-theme / data-cvd on <html>, which src/styles/themes.css keys off.

export const THEME_OPTIONS = ["light", "dark", "system"];
const THEME_KEY = "docket.appearance.theme";
const CVD_KEY = "docket.appearance.colorblind";

const listeners = new Set();
let mediaQuery = null;

const readStorage = (key) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorage = (key, value) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or storage disabled: the choice still applies for this session.
  }
};

export const getThemePreference = () => {
  const stored = readStorage(THEME_KEY);
  return THEME_OPTIONS.includes(stored) ? stored : "light";
};

export const getColorblindPreference = () => readStorage(CVD_KEY) === "on";

const systemPrefersDark = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-color-scheme: dark)").matches;

export const resolveTheme = (preference = getThemePreference()) =>
  preference === "system" ? (systemPrefersDark() ? "dark" : "light") : preference;

let snapshot = null;
const buildSnapshot = () => ({
  theme: getThemePreference(),
  resolvedTheme: resolveTheme(),
  colorblind: getColorblindPreference(),
});

export const getAppearance = () => {
  if (!snapshot) snapshot = buildSnapshot();
  return snapshot;
};

export const applyAppearance = () => {
  snapshot = buildSnapshot();
  const root = document.documentElement;
  root.dataset.theme = snapshot.resolvedTheme;
  if (snapshot.colorblind) root.dataset.cvd = "on";
  else delete root.dataset.cvd;
  root.style.colorScheme = snapshot.resolvedTheme;
  listeners.forEach((listener) => listener());
  return snapshot;
};

export const setThemePreference = (theme) => {
  if (!THEME_OPTIONS.includes(theme)) return;
  writeStorage(THEME_KEY, theme);
  applyAppearance();
};

export const setColorblindPreference = (enabled) => {
  writeStorage(CVD_KEY, enabled ? "on" : "off");
  applyAppearance();
};

export const subscribeAppearance = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// Call once before the first render so the page never flashes the wrong theme.
export const initAppearance = () => {
  if (typeof window !== "undefined" && typeof window.matchMedia === "function" && !mediaQuery) {
    mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    mediaQuery.addEventListener?.("change", () => {
      if (getThemePreference() === "system") applyAppearance();
    });
  }
  return applyAppearance();
};

export const isColorblindActive = () =>
  typeof document !== "undefined" && document.documentElement.dataset.cvd === "on";
