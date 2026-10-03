'use client';

import { useLayoutEffect } from 'react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const APP_ACCENT_COLORS = [
  { id: 'coral', label: 'Coral', light: 'oklch(0.725 0.125 32)', dark: 'oklch(0.755 0.115 30)' },
  { id: 'blue', label: 'Blue', light: '#1d4ed8', dark: '#93c5fd' },
  { id: 'teal', label: 'Teal', light: '#0f766e', dark: '#5eead4' },
  { id: 'purple', label: 'Purple', light: '#6d28d9', dark: '#c4b5fd' },
  { id: 'slate', label: 'Slate', light: '#475569', dark: '#cbd5e1' },
] as const;

type AccentColor = typeof APP_ACCENT_COLORS[number]['id'];

export const useAccentColor = create<{
  accentColor: AccentColor;
  setAccentColor: (accentColor: AccentColor) => void;
}>()(persist(
  (set) => ({
    accentColor: 'coral',
    setAccentColor: (accentColor) => set({ accentColor }),
  }),
  { name: 'structure-planner-accent-color' },
));

function ApplyAccentColor() {
  const accentColor = useAccentColor((state) => state.accentColor);
  const { resolvedTheme } = useTheme();

  useLayoutEffect(() => {
    const accent = APP_ACCENT_COLORS.find(({ id }) => id === accentColor) ?? APP_ACCENT_COLORS[0];
    const color = resolvedTheme === 'dark' ? accent.dark : accent.light;
    const root = document.documentElement;
    root.dataset.appAccent = accent.id;
    root.style.setProperty('--primary', color);
    root.style.setProperty('--ring', color);
    root.style.setProperty('--chart-1', color);
  }, [accentColor, resolvedTheme]);

  return null;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
      <ApplyAccentColor />
      {children}
    </NextThemesProvider>
  );
}
