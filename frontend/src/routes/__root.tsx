import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { ThemeProvider, useAppTheme } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import type { RouterContext } from "../router";

import "../styles.css";

const Devtools = import.meta.env.DEV ? lazy(() => import("../devtools")) : null;

export const Route = createRootRouteWithContext<RouterContext>()({
	component: RootComponent,
});

function RootComponent() {
	return (
		<ThemeProvider>
			<Outlet />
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
