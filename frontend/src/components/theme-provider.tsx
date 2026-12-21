import { type ReactNode, useLayoutEffect, useSyncExternalStore } from "react";
import type { Theme } from "@/lib/risk";

/**
 * Must match the inline script in index.html, which applies the stored theme
 * before first paint so a light-theme visitor never sees a dark flash.
 */
export const THEME_STORAGE_KEY = "theme";

const listeners = new Set<() => void>();

function readTheme(): Theme {
	try {
		return localStorage.getItem(THEME_STORAGE_KEY) === "light"
			? "light"
			: "dark";
	} catch {
		return "dark";
	}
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
	listeners.add(notify);
	window.addEventListener("storage", notify); // other tabs
	return () => {
		listeners.delete(notify);
		window.removeEventListener("storage", notify);
	};
}

/** Dark unless the visitor chose light; the choice persists in localStorage. */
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
