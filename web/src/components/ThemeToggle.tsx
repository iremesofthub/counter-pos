"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/lib/theme";
import { useCurrent } from "./useMe";

export function ThemeToggle() {
  const me = useCurrent();
  const [, setTheme] = useTheme(me?.userId ?? "");
  function toggle() {
    const dark = !document.documentElement.classList.contains("dark");
    setTheme(dark ? "dark" : "light");
  }
  return (
    <button className="btn" onClick={toggle} aria-label="Switch light or dark theme">
      <Sun size={16} className="hidden dark:block" />
      <Moon size={16} className="dark:hidden" />
    </button>
  );
}
