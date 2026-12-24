import { useEffect, useState } from "react";
import { Palette, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type AppTheme = "dark" | "light" | "emerald" | "sunset";

const THEME_KEY = "pf_theme";

const THEMES: { id: AppTheme; label: string; swatch: string }[] = [
  { id: "dark", label: "Midnight Dark", swatch: "#3b82f6" },
  { id: "light", label: "Clean Light", swatch: "#f8fafc" },
  { id: "emerald", label: "Emerald Forest", swatch: "#10b981" },
  { id: "sunset", label: "Sunset Amber", swatch: "#f97316" },
];

export function applySavedTheme() {
  const saved = (localStorage.getItem(THEME_KEY) as AppTheme) || "dark";
  document.documentElement.setAttribute("data-theme", saved);
}

export function ThemeSwitcher() {
  const [theme, setTheme] = useState<AppTheme>(() => {
    return (localStorage.getItem(THEME_KEY) as AppTheme) || "dark";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs font-medium"
          title="Change theme"
        >
          <Palette className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel className="text-xs">Select Theme</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {THEMES.map((t) => (
          <DropdownMenuItem
            key={t.id}
            onClick={() => setTheme(t.id)}
            className="flex items-center justify-between cursor-pointer text-xs"
          >
            <span className="flex items-center gap-2">
              <span
                className="w-3.5 h-3.5 rounded-full border border-border shrink-0"
                style={{ backgroundColor: t.swatch }}
              />
              {t.label}
            </span>
            {theme === t.id && <Check className="w-3.5 h-3.5 text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
