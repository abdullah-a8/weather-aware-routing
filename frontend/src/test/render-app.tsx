import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pageStates } from "@/router";
import { routeTree } from "@/routeTree.gen";

/**
 * Renders the app at `path` once the router has matched it and loaded its
 * route's code (split into its own chunk), so a test never races the first
 * import of a route on a busy machine.
 */
export async function renderApp(path: string) {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const router = createRouter({
		routeTree,
		...pageStates,
		history: createMemoryHistory({ initialEntries: [path] }),
		context: { queryClient },
	});
	await act(() => router.load());
	render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return { router, queryClient, user: userEvent.setup() };
}
