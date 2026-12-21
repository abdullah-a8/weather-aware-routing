import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { ThemeProvider, useAppTheme } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { RouterContext } from "../router";

import "../styles.css";

const Devtools = import.meta.env.DEV ? lazy(() => import("../devtools")) : null;

/** Long enough that passing over a button shows nothing, short enough to feel quick. */
const TOOLTIP_DELAY_MS = 300;

export const Route = createRootRouteWithContext<RouterContext>()({
	component: RootComponent,
});

function RootComponent() {
	return (
		<ThemeProvider>
			{/* One shared delay: once a tooltip shows, its neighbours show at once. */}
			<TooltipProvider delay={TOOLTIP_DELAY_MS}>
				<Outlet />
			</TooltipProvider>
			<ThemedToaster />
			{Devtools && (
				<Suspense>
					<Devtools />
				</Suspense>
			)}
		</ThemeProvider>
	);
}

function ThemedToaster() {
	const { theme } = useAppTheme();
	return <Toaster theme={theme} position="top-center" />;
}
