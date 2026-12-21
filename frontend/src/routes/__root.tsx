import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import type { RouterContext } from "../router";

import "../styles.css";

const Devtools = import.meta.env.DEV ? lazy(() => import("../devtools")) : null;

export const Route = createRootRouteWithContext<RouterContext>()({
	component: RootComponent,
});

function RootComponent() {
	return (
		<>
			<Outlet />
			{Devtools && (
				<Suspense>
					<Devtools />
				</Suspense>
			)}
		</>
	);
}
