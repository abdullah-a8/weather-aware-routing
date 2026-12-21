import { TanStackDevtools } from "@tanstack/react-devtools";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

/** Router and Query devtools. Loaded lazily, and only by the dev server. */
export default function Devtools() {
	return (
		<TanStackDevtools
			config={{ position: "bottom-left", hideUntilHover: true }}
			plugins={[
				{ name: "TanStack Router", render: <TanStackRouterDevtoolsPanel /> },
				{ name: "TanStack Query", render: <ReactQueryDevtoolsPanel /> },
			]}
		/>
	);
}
