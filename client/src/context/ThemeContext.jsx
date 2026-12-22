import { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext(null);

const THEME_KEY = "studyai_theme";

function getSystemTheme() {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "system");

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const active = theme === "system" ? getSystemTheme() : theme;
      root.classList.toggle("dark", active === "dark");
      root.style.colorScheme = active;
    };
    apply();
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (theme === "system" && mq?.addEventListener) {
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [theme]);

  const set = (value) => {
    localStorage.setItem(THEME_KEY, value);
    setTheme(value);
  };

  return (
    <ThemeContext.Provider
      value={{ theme, setTheme: set, resolvedTheme: theme === "system" ? getSystemTheme() : theme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}
