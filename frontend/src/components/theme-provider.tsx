import { type ReactNode, useLayoutEffect, useSyncExternalStore } from "react";
import type { Theme } from "@/lib/risk";

/**
 * Must match the inline script in index.html, which applies the theme before
 * first paint so the page never flashes the other one.
 */
export const THEME_STORAGE_KEY = "theme";

const DARK_SYSTEM = "(prefers-color-scheme: dark)";

const listeners = new Set<() => void>();

/** The driver's own pick, if they made one. */
function readStoredTheme(): Theme | null {
	try {
		const stored = localStorage.getItem(THEME_STORAGE_KEY);
		return stored === "light" || stored === "dark" ? stored : null;
	} catch {
		return null;
	}
}

/** The system's colour scheme; dark where it can't be read. */
function systemQuery(): MediaQueryList | undefined {
	return typeof window.matchMedia === "function"
		? window.matchMedia(DARK_SYSTEM)
		: undefined;
}

function readTheme(): Theme {
	const query = systemQuery();
	return readStoredTheme() ?? (!query || query.matches ? "dark" : "light");
}

function setTheme(theme: Theme) {
	try {
		localStorage.setItem(THEME_STORAGE_KEY, theme);
	} catch {
		// Storage can be unavailable (private mode); the choice lasts this visit.
	}
	for (const notify of listeners) notify();
}

function subscribe(notify: () => void) {
	const system = systemQuery();
	listeners.add(notify);
	window.addEventListener("storage", notify); // other tabs
	// Only matters while nothing is stored; readTheme then follows it.
	system?.addEventListener?.("change", notify);
	return () => {
		listeners.delete(notify);
		window.removeEventListener("storage", notify);
		system?.removeEventListener?.("change", notify);
	};
}

/**
 * The system's theme until the driver picks one with the toggle; the pick
 * persists in localStorage and from then on wins over the system's.
 */
export function useAppTheme(): {
	theme: Theme;
	setTheme: (theme: Theme) => void;
} {
	const theme = useSyncExternalStore(subscribe, readTheme, (): Theme => "dark");
	return { theme, setTheme };
}

/** Keeps the `<html>` class and color-scheme in step with the chosen theme. */
export function ThemeProvider({ children }: { children: ReactNode }) {
	const { theme } = useAppTheme();

	useLayoutEffect(() => {
		const root = document.documentElement;
		root.classList.remove(theme === "dark" ? "light" : "dark");
		root.classList.add(theme);
		root.style.colorScheme = theme;
	}, [theme]);

	return children;
}
