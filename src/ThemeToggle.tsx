import React, { useEffect, useState } from "react";

const THEMES = ["theme-blueprint", "theme-concrete", "theme-sunset"] as const;

function applyTheme(theme: (typeof THEMES)[number], dark: boolean) {
  const root = document.documentElement;
  root.classList.remove(...THEMES);
  root.classList.add(theme);
  root.classList.toggle("dark", dark);
  localStorage.setItem("crm-theme", theme);
  localStorage.setItem("crm-dark", dark ? "1" : "0");
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<(typeof THEMES)[number]>("theme-blueprint");
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const savedTheme = (localStorage.getItem("crm-theme") as any) || THEMES[0];
    const savedDark = localStorage.getItem("crm-dark") === "1";
    setTheme(savedTheme);
    setDark(savedDark);
    applyTheme(savedTheme, savedDark);
  }, []);

  const cycleTheme = () => {
    const i = THEMES.indexOf(theme);
    const next = THEMES[(i + 1) % THEMES.length];
    setTheme(next);
    applyTheme(next, dark);
  };

  const toggleDark = () => {
    const nd = !dark;
    setDark(nd);
    applyTheme(theme, nd);
  };

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={cycleTheme}
        className="rounded-md border px-3 py-1.5 text-xs bg-white dark:bg-[var(--card)]"
        title="Trocar paleta"
      >
        Paleta
      </button>
      <button
        onClick={toggleDark}
        className="rounded-md border px-3 py-1.5 text-xs bg-white dark:bg-[var(--card)]"
        title="Alternar claro/escuro"
      >
        {dark ? "☀︎ Claro" : "☾ Escuro"}
      </button>
    </div>
  );
}
