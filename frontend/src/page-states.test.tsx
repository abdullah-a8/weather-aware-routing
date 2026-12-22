import { screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { renderApp } from "@/test/render-app";

vi.mock("@/features/trip/trip-map", () => ({
	TripMap: () => {
		throw new TypeError("Cannot read properties of undefined");
	},
}));

afterEach(() => {
	vi.restoreAllMocks();
});

it("says a crashed page stopped working, and offers a reload and a fresh start, without the raw error", async () => {
	// React and the router both log what was caught.
	vi.spyOn(console, "error").mockImplementation(() => {});
	vi.spyOn(console, "warn").mockImplementation(() => {});
	await renderApp("/");

	const message = await screen.findByRole("alert");
	expect(
		within(message).getByRole("heading", {
			level: 1,
			name: "Something went wrong",
		}),
	).toBeVisible();
	expect(within(message).getByRole("button", { name: "Reload" })).toBeVisible();
	expect(
		within(message).getByRole("link", { name: "Plan a trip" }),
	).toHaveAttribute("href", "/");
	// Its outline is the variant's, not the transparent one every button starts with.
	expect(
		within(message).getByRole("link", { name: "Plan a trip" }),
	).not.toHaveClass("border-transparent");
	expect(document.body).not.toHaveTextContent("Cannot read properties");
	expect(document.title).toBe("Something went wrong · Weather-Aware Routing");
});

it("says so when no page has the address, and leads to the planner", async () => {
	await renderApp("/no/such/page");

	expect(
		await screen.findByRole("heading", { level: 1, name: "Page not found" }),
	).toBeVisible();
	expect(screen.getByRole("link", { name: "Plan a trip" })).toHaveAttribute(
		"href",
		"/",
	);
	expect(document.title).toBe("Page not found · Weather-Aware Routing");
});
