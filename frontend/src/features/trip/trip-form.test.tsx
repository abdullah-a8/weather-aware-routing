import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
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
const sampleTrip = (name: RegExp) =>
	within(screen.getByRole("group", { name: "Sample Trips" })).getByRole(
		"button",
		{ name },
	);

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
		vi.fn(async () => new Response('{"suggestions":[]}')),
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	process.env.TZ = browserZone;
});

describe("TripForm", () => {
	it("fills the Trip from a Sample Trip", async () => {
		const { user } = renderForm();

		await user.click(sampleTrip(/Chicago, IL to Dallas, TX/));

		expect(origin()).toHaveValue("Chicago, IL");
		expect(destination()).toHaveValue("Dallas, TX");
		expect(loadWeight()).toHaveValue("28,000");
	});

	it("submits the Trip as a plan request, departing at the next full hour", async () => {
		const { user, onSubmit } = renderForm();

		await user.click(sampleTrip(/Denver, CO to Salt Lake City, UT/));
		await user.click(submit());

		expect(onSubmit).toHaveBeenCalledWith({
			origin: { label: "Denver, CO", lat: 39.7392, lng: -104.9903 },
			destination: { label: "Salt Lake City, UT", lat: 40.7608, lng: -111.891 },
			departure_time: "2026-12-21T13:00",
			load_weight_lb: 42_000,
			tare_weight_lb: 35_000,
			sampling_interval_mi: 25,
			hours_of_service: true,
		});
	});

	describe("default Departure Time", () => {
		const departureTime = () => screen.getByLabelText("Departure Time");

		it("is tomorrow at 08:00 before an Origin is chosen, early enough for no US zone to refuse", () => {
			browserAt("America/Los_Angeles", [2026, 12, 21, 23, 30]);
			renderForm();

			expect(departureTime()).toHaveValue("2026-12-22T08:00");
		});

		it("is the next full hour in Chicago for the Chicago Sample Trip from a Pacific browser", async () => {
			browserAt("America/Los_Angeles", [2026, 12, 21, 10, 30]);
			const { user } = renderForm();

			await user.click(sampleTrip(/Chicago, IL to Dallas, TX/));

			expect(departureTime()).toHaveValue("2026-12-21T13:00");
		});

		it("is the next full hour in Seattle for the Seattle Sample Trip from an Eastern browser", async () => {
			browserAt("America/New_York", [2026, 12, 21, 12, 30]);
			const { user } = renderForm();

			await user.click(sampleTrip(/Seattle, WA to Billings, MT/));

			expect(departureTime()).toHaveValue("2026-12-21T10:00");
		});

		it("skips the hour the Origin's clocks jump over in spring", async () => {
			browserAt("America/Denver", [2026, 3, 8, 1, 30]);
			const { user } = renderForm();

			await user.click(sampleTrip(/Denver, CO to Salt Lake City, UT/));

			expect(departureTime()).toHaveValue("2026-03-08T03:00");
		});

		it("is not overwritten by a Sample Trip once the driver set it", async () => {
			const { user } = renderForm();

			fireEvent.change(departureTime(), {
				target: { value: "2026-12-23T06:00" },
			});
			await user.click(sampleTrip(/Chicago, IL to Dallas, TX/));

			expect(departureTime()).toHaveValue("2026-12-23T06:00");
		});
	});

	it("explains every missing field instead of submitting", async () => {
		const { user, onSubmit } = renderForm();

		await user.click(submit());

		expect(
			await screen.findByText("Choose an Origin from the list."),
		).toBeInTheDocument();
		expect(
			screen.getByText("Choose a Destination from the list."),
		).toBeInTheDocument();
		expect(
			screen.getByText("Enter the Load Weight in pounds."),
		).toBeInTheDocument();
		expect(origin()).toHaveAttribute("aria-invalid", "true");
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("clears the errors of a failed submit once a Sample Trip fills the fields", async () => {
		const { user } = renderForm();
		await user.click(submit());
		expect(
			await screen.findByText("Choose an Origin from the list."),
		).toBeInTheDocument();

		await user.click(sampleTrip(/Chicago, IL to Dallas, TX/));

		await waitFor(() =>
			expect(origin()).not.toHaveAttribute("aria-invalid", "true"),
		);
		expect(destination()).not.toHaveAttribute("aria-invalid", "true");
		expect(loadWeight()).not.toHaveAttribute("aria-invalid", "true");
		expect(
			screen.queryByText("Choose an Origin from the list."),
		).not.toBeInTheDocument();
		expect(
			screen.queryByText("Choose a Destination from the list."),
		).not.toBeInTheDocument();
		expect(
			screen.queryByText("Enter the Load Weight in pounds."),
		).not.toBeInTheDocument();
	});

	it("clears a Gross Weight error once a Sample Trip with a lighter Load fills the form", async () => {
		const { user } = renderForm();
		await user.click(sampleTrip(/Denver/));
		await user.clear(loadWeight());
		await user.type(loadWeight(), "50000");
		await user.click(submit());
		expect(
			await screen.findByText(/^Load \+ Tare is 85,000 lb/),
		).toBeInTheDocument();

		await user.click(sampleTrip(/Chicago, IL to Dallas, TX/));

		await waitFor(() =>
			expect(screen.queryByText(/^Load \+ Tare is/)).not.toBeInTheDocument(),
		);
		expect(loadWeight()).not.toHaveAttribute("aria-invalid", "true");
	});

	it("formats the Load Weight with thousands separators", async () => {
		const { user } = renderForm();

		await user.type(loadWeight(), "42000");

		expect(loadWeight()).toHaveValue("42,000");
	});

	it("takes a pasted Load Weight with thousands separators and spaces", async () => {
		const { user, onSubmit } = renderForm();
		await user.click(sampleTrip(/Denver/));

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
		await user.click(sampleTrip(/Denver/));

		await user.clear(loadWeight());
		await user.paste(pasted);
		expect(loadWeight()).toHaveValue(pasted);
		await user.click(submit());

		expect(await screen.findByText("Whole pounds only.")).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("refuses a Gross Weight over 80,000 lb, naming the hidden Tare Weight", async () => {
		const { user, onSubmit } = renderForm();

		await user.click(sampleTrip(/Denver/));
		await user.clear(loadWeight());
		await user.type(loadWeight(), "50000");
		await user.click(submit());

		expect(
			await screen.findByText(
				"Load + Tare is 85,000 lb; the limit is 80,000 lb. Lower the Load Weight or the Tare Weight under Advanced.",
			),
		).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
		expect(loadWeight()).toHaveFocus();
		expect(screen.getByRole("textbox", { name: "Tare Weight" })).toBeVisible();
	});

	it("tells how heavy the Load Weight may be with the Tare Weight set", async () => {
		const { user } = renderForm();

		expect(loadWeight()).toHaveAccessibleDescription(
			expect.stringContaining(
				"Up to 45,000 lb with the 35,000 lb Tare Weight.",
			),
		);

		await user.click(screen.getByRole("button", { name: /Advanced/ }));
		const tare = screen.getByRole("textbox", { name: "Tare Weight" });
		await user.clear(tare);
		await user.type(tare, "30000");

		expect(loadWeight()).toHaveAccessibleDescription(
			expect.stringContaining(
				"Up to 50,000 lb with the 30,000 lb Tare Weight.",
			),
		);
	});

	it("refuses a Departure Time more than an hour ago", async () => {
		const { user, onSubmit } = renderForm();

		await user.click(sampleTrip(/Denver/));
		fireEvent.change(screen.getByLabelText("Departure Time"), {
			target: { value: "2026-12-20T09:00" },
		});
		await user.click(submit());

		expect(
			await screen.findByText("Departure Time can't be more than an hour ago."),
		).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("swaps Origin and Destination", async () => {
		const { user } = renderForm();

		await user.click(sampleTrip(/Seattle/));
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

		await user.click(sampleTrip(/Chicago/));
		await user.click(screen.getByRole("button", { name: "50 mi" }));
		await user.click(screen.getByRole("button", { name: /Advanced/ }));
		const tare = screen.getByRole("textbox", { name: "Tare Weight" });
		await user.clear(tare);
		await user.type(tare, "31000");
		await user.click(screen.getByRole("switch", { name: "Hours of Service" }));
		await user.click(submit());

		expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({
				sampling_interval_mi: 50,
				tare_weight_lb: 31_000,
				hours_of_service: false,
			}),
		);
	});

	it("opens Advanced to show a Tare Weight problem", async () => {
		const { user } = renderForm();

		await user.click(sampleTrip(/Chicago/));
		await user.click(screen.getByRole("button", { name: /Advanced/ }));
		await user.clear(screen.getByRole("textbox", { name: "Tare Weight" }));
		await user.click(screen.getByRole("button", { name: /Advanced/ }));
		await user.click(submit());

		expect(
			await screen.findByText("Enter the Tare Weight in pounds."),
		).toBeVisible();
	});

	it("reports the chosen places so the map can show them", async () => {
		const onPlacesChange = vi.fn();
		const { user } = renderForm({ onPlacesChange });

		await user.click(sampleTrip(/Seattle/));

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
		expect(screen.getByLabelText("Departure Time")).toHaveAttribute(
			"aria-invalid",
			"true",
		);
	});
});
