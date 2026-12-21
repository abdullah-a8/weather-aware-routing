import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";
import type { ReactNode } from "react";
import type { Theme } from "@/lib/risk";

/**
 * Must match the inline script in index.html, which applies the stored theme
 * before first paint so a light-theme visitor never sees a dark flash.
 */
export const THEME_STORAGE_KEY = "theme";

/** Dark by default; the visitor's choice persists in localStorage. */
export function ThemeProvider({ children }: { children: ReactNode }) {
	return (
		<NextThemesProvider
			attribute="class"
			defaultTheme="dark"
			enableSystem={false}
			storageKey={THEME_STORAGE_KEY}
			disableTransitionOnChange
		>
			{children}
		</NextThemesProvider>
	);
}

export function useAppTheme(): {
	theme: Theme;
	setTheme: (theme: Theme) => void;
} {
	const { resolvedTheme, setTheme } = useTheme();
	return { theme: resolvedTheme === "light" ? "light" : "dark", setTheme };
}
