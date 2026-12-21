import { screen } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import type { PlaceSuggestion } from "@/api/types";

type User = ReturnType<typeof userEvent.setup>;

/** US places the stubbed place search knows, by city name. */
export const PLACES = {
	Denver: { label: "Denver, CO", lat: 39.7392, lng: -104.9903 },
	"Salt Lake City": {
		label: "Salt Lake City, UT",
		lat: 40.7608,
		lng: -111.891,
	},
	Chicago: { label: "Chicago, IL", lat: 41.8781, lng: -87.6298 },
	Dallas: { label: "Dallas, TX", lat: 32.7767, lng: -96.797 },
	Seattle: { label: "Seattle, WA", lat: 47.6062, lng: -122.3321 },
	Billings: { label: "Billings, MT", lat: 45.7833, lng: -108.5007 },
} as const;

export type City = keyof typeof PLACES;

/** The `/api/places/suggest` answer for `q`: the known places it starts. */
export function placeSuggestions(q: string): Response {
	const suggestions: PlaceSuggestion[] = Object.entries(PLACES)
		.filter(([city]) => city.toLowerCase().startsWith(q.toLowerCase()))
		.map(([city, place]) => ({ id: `here:${city}`, ...place }));
	return Response.json({ suggestions });
}

/** Types a city into a place picker and chooses it from the list. */
export async function pickPlace(
	user: User,
	name: "Origin" | "Destination",
	city: City,
) {
	const input = screen.getByRole("combobox", { name });
	await user.clear(input);
	await user.type(input, city);
	await user.click(
		await screen.findByRole("option", { name: PLACES[city].label }),
	);
}

/** Fills Origin, Destination and Load Weight as a driver would. */
export async function fillTrip(
	user: User,
	trip: { from: City; to: City; load: string },
) {
	await pickPlace(user, "Origin", trip.from);
	await pickPlace(user, "Destination", trip.to);
	const load = screen.getByRole("textbox", { name: "Load Weight" });
	await user.clear(load);
	await user.type(load, trip.load);
}
