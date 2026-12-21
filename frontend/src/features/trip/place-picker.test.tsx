import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Place } from "@/api/types";
import { PlacePicker } from "./place-picker";

const DENVER = {
	id: "here:denver",
	label: "Denver, CO, United States",
	lat: 39.7392,
	lng: -104.9903,
};
const DENTON = {
	id: "here:denton",
	label: "Denton, TX, United States",
	lat: 33.2148,
	lng: -97.1331,
};

const DALLAS = {
	id: "here:dallas",
	label: "Dallas, TX, United States",
	lat: 32.7767,
	lng: -96.797,
};

let fetchMock: ReturnType<typeof vi.fn>;

function respondWith(handler: (q: string) => Response | Promise<Response>) {
	fetchMock = vi.fn(async (request: Request) => {
		const q = new URL(request.url).searchParams.get("q") ?? "";
		return handler(q);
	});
	vi.stubGlobal("fetch", fetchMock);
}

const suggestions = () =>
	new Response(JSON.stringify({ suggestions: [DENVER, DENTON] }), {
		headers: { "Content-Type": "application/json" },
	});

function Harness({ onChange }: { onChange: (place: Place | null) => void }) {
	const [value, setValue] = useState<Place | null>(null);
	return (
		<>
			<label htmlFor="origin">Origin</label>
			<PlacePicker
				id="origin"
				value={value}
				onChange={(place) => {
					setValue(place);
					onChange(place);
				}}
			/>
		</>
	);
}

function renderPicker(onChange = vi.fn()) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<QueryClientProvider client={client}>
			<Harness onChange={onChange} />
		</QueryClientProvider>,
	);
	return { onChange, input: screen.getByRole("combobox", { name: "Origin" }) };
}

beforeEach(() => respondWith(suggestions));
afterEach(() => vi.unstubAllGlobals());

describe("PlacePicker", () => {
	it("waits for three characters before searching", async () => {
		const user = userEvent.setup();
		const { input } = renderPicker();

		await user.type(input, "De");

		expect(await screen.findByText("Type 3+ characters")).toBeInTheDocument();
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("debounces typing into a single search for the settled text", async () => {
		const user = userEvent.setup();
		const { input } = renderPicker();

		await user.type(input, "Denv");

		expect(
			await screen.findByRole("option", { name: /Denver, CO/ }),
		).toBeInTheDocument();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const url = new URL(fetchMock.mock.calls[0][0].url);
		expect(url.pathname + url.search).toBe("/api/places/suggest?q=Denv");
	});

	it("stores the chosen place's label and coordinates", async () => {
		const user = userEvent.setup();
		const { input, onChange } = renderPicker();

		await user.type(input, "Den");
		await user.click(await screen.findByRole("option", { name: /Denton/ }));

		expect(onChange).toHaveBeenLastCalledWith({
			label: "Denton, TX, United States",
			lat: 33.2148,
			lng: -97.1331,
		});
		expect(input).toHaveValue("Denton, TX, United States");
	});

	it("can be chosen with the keyboard", async () => {
		const user = userEvent.setup();
		const { input, onChange } = renderPicker();

		await user.type(input, "Den");
		await screen.findByRole("option", { name: /Denver/ });
		await user.keyboard("{ArrowDown}{Enter}");

		expect(onChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ label: "Denver, CO, United States" }),
		);
	});

	it("drops the choice as soon as the text is edited", async () => {
		const user = userEvent.setup();
		const { input, onChange } = renderPicker();

		await user.type(input, "Den");
		await user.click(await screen.findByRole("option", { name: /Denver/ }));
		await user.type(input, "{Backspace}");

		expect(onChange).toHaveBeenLastCalledWith(null);
		expect(input).toHaveValue("Denver, CO, United State");
	});

	it("never offers the previous text's places while the new text is searched", async () => {
		let answerDallas = () => {};
		respondWith((q) =>
			q === "Dallas"
				? new Promise<Response>((resolve) => {
						answerDallas = () =>
							resolve(
								new Response(JSON.stringify({ suggestions: [DALLAS] }), {
									headers: { "Content-Type": "application/json" },
								}),
							);
					})
				: suggestions(),
		);
		const user = userEvent.setup();
		const { input, onChange } = renderPicker();

		await user.type(input, "Denv");
		await screen.findByRole("option", { name: /Denver/ });
		await user.clear(input);
		await user.type(input, "Dallas");

		// While typing settles and while Dallas loads: no Denver, a loading row.
		expect(screen.queryByRole("option")).not.toBeInTheDocument();
		expect(screen.getByText("Searching…")).toBeInTheDocument();
		await waitFor(() =>
			expect(fetchMock).toHaveBeenCalledWith(
				expect.objectContaining({ url: expect.stringContaining("q=Dallas") }),
			),
		);
		expect(screen.queryByRole("option")).not.toBeInTheDocument();
		await user.keyboard("{ArrowDown}{Enter}");
		expect(onChange).not.toHaveBeenCalledWith(
			expect.objectContaining({ label: DENVER.label }),
		);
		// Enter closed the list without a choice; the typed text stays.
		expect(input).toHaveValue("Dallas");

		answerDallas();
		await user.keyboard("{ArrowDown}");
		await user.click(await screen.findByRole("option", { name: /Dallas/ }));
		expect(onChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ label: DALLAS.label }),
		);
	});

	it("says when nothing matches", async () => {
		respondWith(
			() =>
				new Response(JSON.stringify({ suggestions: [] }), {
					headers: { "Content-Type": "application/json" },
				}),
		);
		const user = userEvent.setup();
		const { input } = renderPicker();

		await user.type(input, "Zzyzx");

		expect(
			await screen.findByText("No US places match “Zzyzx”"),
		).toBeInTheDocument();
	});

	it("explains when place search fails", async () => {
		respondWith(() => new Response("oops", { status: 503 }));
		const user = userEvent.setup();
		const { input } = renderPicker();

		await user.type(input, "Denver");

		await waitFor(() =>
			expect(screen.getByText("Place search unavailable")).toBeInTheDocument(),
		);
	});

	it("asks the driver to wait when place search is rate limited", async () => {
		respondWith(() =>
			Response.json(
				{ code: "rate_limited", message: "Too many requests.", field: null },
				{ status: 429 },
			),
		);
		const user = userEvent.setup();
		const { input } = renderPicker();

		await user.type(input, "Denver");

		expect(
			await screen.findByText("Too many searches — wait a moment"),
		).toBeInTheDocument();
	});
});
