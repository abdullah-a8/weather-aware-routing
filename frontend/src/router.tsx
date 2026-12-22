import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { PageCrashed, PageNotFound } from "@/components/page-states";
import { routeTree } from "./routeTree.gen";

export interface RouterContext {
	queryClient: QueryClient;
}

/** What stands in for a page that crashed, or that doesn't exist. */
export const pageStates = {
	defaultErrorComponent: PageCrashed,
	defaultNotFoundComponent: PageNotFound,
};

export function getRouter() {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { staleTime: 60_000, refetchOnWindowFocus: false },
		},
	});

	const router = createTanStackRouter({
		routeTree,
		...pageStates,
		context: { queryClient },
		scrollRestoration: true,
		defaultPreload: "intent",
		// Let TanStack Query own caching; the router always defers to it.
		defaultPreloadStaleTime: 0,
		Wrap: ({ children }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
	});

	return router;
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
