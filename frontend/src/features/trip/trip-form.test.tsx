import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { fillTrip, PLACES, placeSuggestions } from "@/test/places";
import { TripForm } from "./trip-form";

function renderForm(props: Partial<ComponentProps<typeof TripForm>> = {}) {
	const onSubmit = vi.fn();
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<QueryClientProvider client={client}>
			<TooltipProvider delay={0}>
				<TripForm onSubmit={onSubmit} {...props} />
			</TooltipProvider>
		</QueryClientProvider>,
	);
	return { onSubmit, user: userEvent.setup() };
}

const origin = () => screen.getByRole("combobox", { name: "Origin" });
const destination = () => screen.getByRole("combobox", { name: "Destination" });
const loadWeight = () => screen.getByRole("textbox", { name: "Load Weight" });
const submit = () => screen.getByRole("button", { name: "Plan routes" });
const settings = () => screen.getByRole("button", { name: "Trip settings" });
const tareWeight = () => screen.getByRole("textbox", { name: "Tare weight" });
const departureTime = () =>
	screen.getByRole("combobox", { name: "Departure Time" });

/** Opens the Departure Time picker, picks a day, then types a time. */
async function pickDeparture(
	user: ReturnType<typeof userEvent.setup>,
	day: string,
	time: string,
) {
	await user.click(departureTime());
	await user.click(screen.getByRole("button", { name: new RegExp(day) }));
	await user.clear(screen.getByLabelText("Time"));
	await user.type(screen.getByLabelText("Time"), `${time}{Enter}`);
}

/** A tooltip on screen, by its text (a hidden copy may describe the control). */
const findTooltip = (text: string) =>
	screen.findByText(text, { selector: "[data-slot=tooltip-content]" });

const browserZone = process.env.TZ;

/** Puts the browser in `timeZone` with its clock at `wallClock` there. */
function browserAt(
	timeZone: string,
	wallClock: [number, number, number, number, number],
) {
	process.env.TZ = timeZone;
	const [year, month, day, hour, minute] = wallClock;
	vi.setSystemTime(new Date(year, month - 1, day, hour, minute));
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	browserAt("America/Denver", [2026, 12, 21, 12, 30]);
	vi.stubGlobal(
		"fetch",
		vi.fn(async (request: Request) =>
			placeSuggestions(new URL(request.url).searchParams.get("q") ?? ""),
		),
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	process.env.TZ = browserZone;
});

describe("TripForm", () => {
	it("labels the places by placeholder, From and To, keeping Origin and Destination as their names", () => {
		renderForm();

		expect(origin()).toHaveAttribute(
			"placeholder",
			"From — city, address or ZIP",
		);
		expect(destination()).toHaveAttribute(
			"placeholder",
			"To — city, address or ZIP",
		);
		// The names are for screen readers; nothing labels the inputs on screen.
		expect(screen.getByText("Origin")).toHaveClass("sr-only");
		expect(screen.getByText("Destination")).toHaveClass("sr-only");
	});

	it("shows a place's error under it, as its description", async () => {
		const { user } = renderForm();

		await user.click(origin());
		await user.tab();

		expect(origin()).toHaveAccessibleDescription("Pick a start from the list");
	});

	it("submits the Trip as a plan request, departing tomorrow at 08:00 by default", async () => {
		const { user, onSubmit } = renderForm();

		await fillTrip(user, {
			from: "Denver",
			to: "Salt Lake City",
			load: "42000",
		});
		await user.click(submit());

		expect(onSubmit).toHaveBeenCalledWith({
			origin: { label: "Denver, CO", lat: 39.7392, lng: -104.9903 },
			destination: { label: "Salt Lake City, UT", lat: 40.7608, lng: -111.891 },
			departure_time: "2026-12-22T08:00",
			load_weight_lb: 42_000,
			tare_weight_lb: 35_000,
			sampling_interval_mi: 25,
			hours_of_service: true,
		});
	});

	it("departs tomorrow at 08:00 before an Origin is chosen, early enough for no US zone to refuse", () => {
		browserAt("America/Los_Angeles", [2026, 12, 21, 23, 30]);
		renderForm();

		expect(departureTime()).toHaveTextContent("Tue 22 Dec, 8:00 AM");
	});

	it("submits the Departure Time picked, as the Origin's wall clock", async () => {
		const { user, onSubmit } = renderForm();

		await fillTrip(user, {
			from: "Denver",
			to: "Salt Lake City",
			load: "42000",
		});
		await pickDeparture(user, "December 23rd", "14:45");
		expect(departureTime()).toHaveTextContent("Wed 23 Dec, 2:45 PM");
		await user.click(submit());

		expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({ departure_time: "2026-12-23T14:45" }),
		);
	});

	it("explains every missing field instead of submitting", async () => {
		const { user, onSubmit } = renderForm();

		await user.click(submit());

		expect(
			await screen.findByText("Pick a start from the list"),
		).toBeInTheDocument();
		expect(
			screen.getByText("Pick a destination from the list"),
		).toBeInTheDocument();
		expect(screen.getByText("Enter the load")).toBeInTheDocument();
		expect(origin()).toHaveAttribute("aria-invalid", "true");
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("checks a field when the driver leaves it, then again as it changes", async () => {
		const { user } = renderForm();

		await user.click(loadWeight());
		expect(screen.queryByText("Enter the load")).toBeNull();
		await user.tab();

		expect(await screen.findByText("Enter the load")).toBeVisible();
		expect(loadWeight()).toHaveAttribute("aria-invalid", "true");
		// Not the untouched fields.
		expect(screen.queryByText("Pick a start from the list")).toBeNull();

		await user.type(loadWeight(), "42000");
		await waitFor(() =>
			expect(screen.queryByText("Enter the load")).toBeNull(),
		);
	});

	it("keeps focus in the field while Plan routes is pressed, so its error can't move the button away mid-click", async () => {
		const { user } = renderForm();
		await user.click(loadWeight());

		// A prevented mousedown is what keeps the field from blurring.
		expect(fireEvent.mouseDown(submit())).toBe(false);
		expect(loadWeight()).toHaveFocus();
	});

	it("focuses the first invalid field on submit", async () => {
		const { user } = renderForm();

		await user.click(submit());

		await waitFor(() => expect(origin()).toHaveFocus());
	});

	it("clears the errors of a failed submit as the fields are filled", async () => {
		const { user } = renderForm();
		await user.click(submit());
		expect(
			await screen.findByText("Pick a start from the list"),
		).toBeInTheDocument();

		await fillTrip(user, { from: "Chicago", to: "Dallas", load: "28000" });

		await waitFor(() =>
			expect(origin()).not.toHaveAttribute("aria-invalid", "true"),
		);
		expect(destination()).not.toHaveAttribute("aria-invalid", "true");
		expect(loadWeight()).not.toHaveAttribute("aria-invalid", "true");
		expect(
			screen.queryByText("Pick a start from the list"),
		).not.toBeInTheDocument();
		expect(
			screen.queryByText("Pick a destination from the list"),
		).not.toBeInTheDocument();
		expect(screen.queryByText("Enter the load")).not.toBeInTheDocument();
	});

	it("clears a Gross Weight error once the Load is lightened", async () => {
		const { user } = renderForm();
		await fillTrip(user, {
			from: "Denver",
			to: "Salt Lake City",
			load: "50000",
		});
		await user.click(submit());
		expect(
			await screen.findByText(/^85,000 lb gross is over/),
		).toBeInTheDocument();

		await user.clear(loadWeight());
		await user.type(loadWeight(), "28000");

		await waitFor(() =>
			expect(screen.queryByText(/lb gross is over/)).not.toBeInTheDocument(),
		);
		expect(loadWeight()).not.toHaveAttribute("aria-invalid", "true");
	});

	it("clears a Gross Weight error once the Tare is lowered in the settings", async () => {
		const { user } = renderForm();
		await fillTrip(user, {
			from: "Denver",
			to: "Salt Lake City",
			load: "50000",
		});
		await user.click(submit());
		expect(
			await screen.findByText(/^85,000 lb gross is over/),
		).toBeInTheDocument();

		// The settings opened beside the error, on the Tare.
		await user.clear(tareWeight());
		await user.type(tareWeight(), "30000");

		await waitFor(() =>
			expect(screen.queryByText(/lb gross is over/)).not.toBeInTheDocument(),
		);
		expect(loadWeight()).not.toHaveAttribute("aria-invalid", "true");
	});

	it("leaves an untouched Load alone while the Tare changes before a submit", async () => {
		const { user } = renderForm();

		await user.click(settings());
		await user.clear(tareWeight());
		await user.type(tareWeight(), "30000");

		expect(loadWeight()).not.toHaveAttribute("aria-invalid", "true");
		expect(screen.queryByText("Enter the load")).not.toBeInTheDocument();
	});

	it("formats the Load Weight with thousands separators", async () => {
		const { user } = renderForm();

		await user.type(loadWeight(), "42000");

		expect(loadWeight()).toHaveValue("42,000");
	});

	it("takes a pasted Load Weight with thousands separators and spaces", async () => {
		const { user, onSubmit } = renderForm();
		await fillTrip(user, {
			from: "Denver",
			to: "Salt Lake City",
			load: "42000",
		});

		await user.clear(loadWeight());
		await user.paste("4, 250");
		expect(loadWeight()).toHaveValue("4,250");
		await user.click(submit());

		expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({ load_weight_lb: 4_250 }),
		);
	});

	it.each([
		"4,250.0",
		"-5000",
		"42k",
	])("refuses a pasted Load Weight of %s instead of changing its meaning", async (pasted) => {
		const { user, onSubmit } = renderForm();
		await fillTrip(user, {
			from: "Denver",
			to: "Salt Lake City",
			load: "42000",
		});

		await user.clear(loadWeight());
		await user.paste(pasted);
		expect(loadWeight()).toHaveValue(pasted);
		await user.click(submit());

		expect(await screen.findByText("Whole pounds only")).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("refuses a Gross Weight over 80,000 lb, naming the hidden Tare Weight", async () => {
		const { user, onSubmit } = renderForm();

		await fillTrip(user, {
			from: "Denver",
			to: "Salt Lake City",
			load: "50000",
		});
		await user.click(submit());

		expect(
			await screen.findByText(
				"85,000 lb gross is over the 80,000 lb limit. Lower the load or the tare.",
			),
		).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
		expect(loadWeight()).toHaveFocus();
		// The Tare behind it is in the trip settings: they open to show it.
		expect(tareWeight()).toBeVisible();
	});

	it("on a phone, leaves a Gross Weight error and the Load in view, the trip settings closed over neither", async () => {
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: query === "(max-width: 767px)",
			addEventListener: () => {},
			removeEventListener: () => {},
		}));
		const { user } = renderForm();
		await fillTrip(user, {
			from: "Denver",
			to: "Salt Lake City",
			load: "50000",
		});

		await user.click(submit());

		expect(await screen.findByText(/^85,000 lb gross is over/)).toBeVisible();
		expect(loadWeight()).toHaveFocus();
		expect(settings()).toHaveAttribute("aria-expanded", "false");
	});

	it("tells how heavy the Load may be with the Tare set, in a tooltip", async () => {
		const { user } = renderForm();
		expect(loadWeight()).toHaveAttribute("placeholder", "Load");
		expect(loadWeight()).toHaveAccessibleDescription(
			"Cargo only. Up to 45,000 lb with a 35,000 lb tare. Heavier loads raise wind risk.",
		);

		await user.hover(loadWeight());
		expect(
			await findTooltip(
				"Cargo only. Up to 45,000 lb with a 35,000 lb tare. Heavier loads raise wind risk.",
			),
		).toBeVisible();

		await user.click(settings());
		await user.clear(tareWeight());
		await user.type(tareWeight(), "30000");

		expect(loadWeight()).toHaveAccessibleDescription(
			"Cargo only. Up to 50,000 lb with a 30,000 lb tare. Heavier loads raise wind risk.",
		);
	});

	it("keeps the Load's tooltip out of the way while the driver types in it", async () => {
		renderForm();
		act(() => loadWeight().focus());
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(loadWeight()).toHaveFocus();
		expect(
			screen.queryByText(/^Cargo only/, {
				selector: "[data-slot=tooltip-content]",
			}),
		).toBeNull();
	});

	it("says the Departure Time is in the Origin's local time, in a tooltip", async () => {
		const { user } = renderForm();
		expect(departureTime()).toHaveAccessibleDescription(
			"In the Origin's local time",
		);

		await user.hover(departureTime());

		expect(await findTooltip("In the Origin's local time")).toBeVisible();
	});

	it("shows the Departure Time and Load errors under their row, each describing its field", async () => {
		const { user } = renderForm();

		await pickDeparture(user, "December 21st", "06:30");
		// Two hours later, with the form still open, 6:30 AM is too long ago.
		browserAt("America/Denver", [2026, 12, 21, 14, 30]);
		await user.click(submit());

		expect(departureTime()).toHaveAccessibleDescription(
			"In the Origin's local time Can't be more than an hour ago",
		);
		expect(loadWeight()).toHaveAccessibleDescription(
			expect.stringMatching(/Enter the load$/),
		);
	});

	it("refuses a Departure Time that has slipped more than an hour into the past", async () => {
		const { user, onSubmit } = renderForm();

		await fillTrip(user, {
			from: "Denver",
			to: "Salt Lake City",
			load: "42000",
		});
		await pickDeparture(user, "December 21st", "06:30");
		browserAt("America/Denver", [2026, 12, 21, 14, 30]);
		await user.click(submit());

		expect(
			await screen.findByText("Can't be more than an hour ago"),
		).toBeInTheDocument();
		expect(departureTime()).toHaveAttribute("aria-invalid", "true");
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("refuses a Departure Time the clocks skip at a known Origin, under the field, until that Origin changes", async () => {
		browserAt("America/Denver", [2027, 3, 10, 12, 0]);
		const { user, onSubmit } = renderForm({
			prefill: {
				origin: PLACES.Denver,
				destination: PLACES["Salt Lake City"],
				load_weight_lb: 42_000,
			},
			knownZone: { origin: PLACES.Denver, zone: "America/Denver" },
		});
		await pickDeparture(user, "March 14th", "02:30");
		await user.click(submit());

		expect(departureTime()).toHaveAccessibleDescription(
			"In the Origin's local time Clocks skip this time that day",
		);
		expect(departureTime()).toHaveTextContent("Sun 14 Mar, 2:30 AM");
		expect(onSubmit).not.toHaveBeenCalled();

		// Salt Lake City's zone isn't known here: the API judges the time.
		await user.click(
			screen.getByRole("button", { name: "Swap Origin and Destination" }),
		);
		await waitFor(() => expect(departureTime()).toBeValid());
		expect(departureTime()).toHaveAccessibleDescription(
			"In the Origin's local time",
		);
		await user.click(submit());
		expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({ departure_time: "2027-03-14T02:30" }),
		);
	});

	it("goes from the Origin over the swap between them to the Destination by Tab, as they stand on screen", async () => {
		const { user } = renderForm();

		await user.click(origin());
		await user.tab();
		expect(
			screen.getByRole("button", { name: "Swap Origin and Destination" }),
		).toHaveFocus();
		await user.tab();
		expect(destination()).toHaveFocus();
		await user.tab();
		expect(departureTime()).toHaveFocus();
	});

	it("swaps Origin and Destination", async () => {
		const { user } = renderForm();

		await fillTrip(user, { from: "Seattle", to: "Billings", load: "35000" });
		await user.click(
			screen.getByRole("button", { name: "Swap Origin and Destination" }),
		);

		expect(origin()).toHaveValue("Billings, MT");
		expect(destination()).toHaveValue("Seattle, WA");
	});

	it("names the swap in a tooltip, not a native title", async () => {
		const { user } = renderForm();
		const swap = screen.getByRole("button", {
			name: "Swap Origin and Destination",
		});

		await user.hover(swap);

		expect(
			await screen.findByText("Swap Origin and Destination"),
		).toBeVisible();
		expect(swap).not.toHaveAttribute("title");
	});

	it("sends the Sampling Interval, Tare Weight and Hours of Service choices", async () => {
		const { user, onSubmit } = renderForm();

		await fillTrip(user, { from: "Chicago", to: "Dallas", load: "28000" });
		await user.click(settings());
		await user.click(screen.getByRole("button", { name: "50 mi" }));
		await user.clear(tareWeight());
		await user.type(tareWeight(), "31000");
		await user.click(screen.getByRole("switch", { name: "Hours of service" }));
		await user.click(submit());

		expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({
				sampling_interval_mi: 50,
				tare_weight_lb: 31_000,
				hours_of_service: false,
			}),
		);
	});

	it("opens the trip settings on a Tare weight problem and focuses it", async () => {
		const { user } = renderForm();
		await fillTrip(user, { from: "Chicago", to: "Dallas", load: "28000" });
		await user.click(settings());
		await user.clear(tareWeight());
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByRole("textbox", { name: "Tare weight" })).toBeNull(),
		);

		await user.click(submit());

		expect(await screen.findByText("Enter the tare weight")).toBeVisible();
		await waitFor(() => expect(tareWeight()).toHaveFocus());
		expect(tareWeight()).toHaveAttribute("aria-invalid", "true");
	});

	it("opens the trip settings on a Tare weight error from the API", async () => {
		renderForm({
			fieldError: {
				field: "tare_weight_lb",
				message: "Tare Weight is too light for this truck.",
			},
		});

		expect(
			await screen.findByText("Tare Weight is too light for this truck."),
		).toBeVisible();
		await waitFor(() => expect(tareWeight()).toHaveFocus());
	});

	it("marks the trip settings while any differs from its default", async () => {
		const { user } = renderForm();
		expect(settings()).not.toHaveAccessibleDescription();

		await user.click(settings());
		await user.click(screen.getByRole("button", { name: "10 mi" }));
		expect(settings()).toHaveAccessibleDescription("Changed from the defaults");
		await user.click(screen.getByRole("button", { name: "25 mi" }));
		expect(settings()).not.toHaveAccessibleDescription();

		await user.click(screen.getByRole("switch", { name: "Hours of service" }));
		expect(settings()).toHaveAccessibleDescription("Changed from the defaults");
		await user.click(screen.getByRole("switch", { name: "Hours of service" }));

		await user.clear(tareWeight());
		await user.type(tareWeight(), "30000");
		expect(settings()).toHaveAccessibleDescription("Changed from the defaults");
		await user.clear(tareWeight());
		await user.type(tareWeight(), "35000");
		expect(settings()).not.toHaveAccessibleDescription();
	});

	it("explains each trip setting in a tooltip on its name, pointed at or focused, and to screen readers with its control", async () => {
		const { user } = renderForm();
		await user.hover(settings());
		expect(await screen.findByText("Trip settings")).toBeVisible();
		await user.click(settings());
		// No icon stands beside a name to be asked about.
		expect(screen.queryByRole("button", { name: /^About/ })).toBeNull();

		await user.hover(screen.getByText("Sampling interval"));
		expect(
			await findTooltip("Road distance between checkpoints"),
		).toBeVisible();
		expect(
			screen.getByRole("group", { name: "Sampling interval" }),
		).toHaveAccessibleDescription("Road distance between checkpoints");

		await user.hover(screen.getByText("Tare weight"));
		expect(await findTooltip("The empty truck and trailer")).toBeVisible();
		expect(tareWeight()).toHaveAccessibleDescription(
			"The empty truck and trailer",
		);

		await user.unhover(screen.getByText("Tare weight"));
		act(() => screen.getByText("Hours of service").focus());
		const rules =
			"Adds the 30-minute breaks and 10-hour rests federal limits require";
		expect(await findTooltip(rules)).toBeVisible();
		expect(
			screen.getByRole("switch", { name: "Hours of service" }),
		).toHaveAccessibleDescription(rules);
	});

	it("opens the trip settings on the interval chosen, not on a name's tooltip", async () => {
		const { user } = renderForm();

		await user.click(settings());

		await waitFor(() =>
			expect(screen.getByRole("button", { name: "25 mi" })).toHaveFocus(),
		);
	});

	it("reports the chosen places so the map can show them", async () => {
		const onPlacesChange = vi.fn();
		const { user } = renderForm({ onPlacesChange });

		await fillTrip(user, { from: "Seattle", to: "Billings", load: "35000" });

		expect(onPlacesChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ label: "Seattle, WA" }),
			expect.objectContaining({ label: "Billings, MT" }),
		);
	});

	it("shows an error the API reported on the field it names", async () => {
		renderForm({
			fieldError: {
				field: "departure_time",
				message: "Departure Time is outside the forecast range.",
			},
		});

		expect(
			await screen.findByText("Departure Time is outside the forecast range."),
		).toBeInTheDocument();
		expect(departureTime()).toHaveAttribute("aria-invalid", "true");
	});
});
