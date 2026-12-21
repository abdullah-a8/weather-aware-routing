import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { ThemeProvider } from "@/components/theme-provider";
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
			<Toaster position="top-center" />
			{Devtools && (
				<Suspense>
					<Devtools />
				</Suspense>
			)}
		</ThemeProvider>
	);
}
