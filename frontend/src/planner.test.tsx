import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { routeTree } from "./routeTree.gen";

// MapLibre needs WebGL, which jsdom lacks: stand the map in with plain markup.
vi.mock("@/components/ui/map", () => ({
	Map: ({ children }: { children: ReactNode }) => (
		<div data-testid="map">{children}</div>
	),
	MapControls: () => null,
	MapMarker: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	MarkerContent: ({ children }: { children: ReactNode }) => <>{children}</>,
	MarkerLabel: ({ children }: { children: ReactNode }) => (
		<span data-testid="marker-label">{children}</span>
	),
	useMap: () => ({ map: null, isLoaded: false }),
}));
vi.mock("./devtools", () => ({ default: () => null }));

type Handler = (body: unknown) => Response | Promise<Response>;

function renderPlanner(onPlan: Handler) {
	const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
		if (input === "/api/plans" && init?.method === "POST") {
			return onPlan(JSON.parse(String(init.body)));
		}
		return Response.json({ suggestions: [] });
	});
	vi.stubGlobal("fetch", fetchMock);

	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const router = createRouter({
		routeTree,
		history: createMemoryHistory({ initialEntries: ["/"] }),
		context: { queryClient },
	});
	render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return { router, fetchMock, user: userEvent.setup() };
}

async function planSampleTrip(user: ReturnType<typeof userEvent.setup>) {
	await user.click(
		await screen.findByRole("button", { name: /Denver, CO to Salt Lake City/ }),
	);
	await user.click(screen.getByRole("button", { name: "Plan routes" }));
}

afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe("Planner", () => {
	it("shows the chosen places on the map", async () => {
		const { user } = renderPlanner(() => Response.json({}));

		await user.click(
			await screen.findByRole("button", { name: /Chicago, IL to Dallas/ }),
		);

		const labels = screen.getAllByTestId("marker-label");
		expect(labels.map((label) => label.textContent)).toEqual([
			"Chicago, IL",
			"Dallas, TX",
		]);
	});

	it("creates a Plan and opens it", async () => {
		let sent: unknown;
		const { router, user } = renderPlanner((body) => {
			sent = body;
			return Response.json({ id: "pln_1" }, { status: 201 });
		});

		await planSampleTrip(user);

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/plan/pln_1"),
		);
		expect(await screen.findByText("Loading the Plan…")).toBeInTheDocument();
		expect(sent).toMatchObject({
			origin: { label: "Denver, CO" },
			destination: { label: "Salt Lake City, UT" },
			load_weight_lb: 42_000,
			scenario: null,
		});
	});

	it("shows what it is doing while the Plan is built", async () => {
		const { user } = renderPlanner(() => new Promise<Response>(() => {}));

		await planSampleTrip(user);

		expect(await screen.findByRole("status")).toHaveTextContent(
			"Finding routes",
		);
		expect(screen.getByRole("button", { name: "Plan routes" })).toBeDisabled();
	});

	it("explains a rate limit beside the button", async () => {
		const { user } = renderPlanner(() =>
			Response.json(
				{ code: "rate_limited", message: "Too many requests." },
				{ status: 429, headers: { "Retry-After": "40" } },
			),
		);

		await planSampleTrip(user);

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent("Too many plans in a short time");
		expect(alert).toHaveTextContent("Try again in 40 seconds.");
	});

	it("marks the field the API rejected", async () => {
		const { user } = renderPlanner(() =>
			Response.json(
				{
					code: "validation_error",
					message: "Load Weight exceeds this route's limit.",
					field: "load_weight_lb",
				},
				{ status: 422 },
			),
		);

		await planSampleTrip(user);

		const input = screen.getByRole("textbox", { name: "Load Weight" });
		await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
		expect(input).toHaveAccessibleDescription(
			expect.stringContaining("Load Weight exceeds this route's limit."),
		);
	});
});
