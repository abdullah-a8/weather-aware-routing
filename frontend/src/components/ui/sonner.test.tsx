import { act, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "./sonner";

function renderToaster() {
	render(
		<ThemeProvider>
			<Toaster />
		</ThemeProvider>,
	);
}

afterEach(() => {
	act(() => toast.dismiss());
	localStorage.clear();
	document.documentElement.className = "";
});

describe("Toaster", () => {
	it("stacks toasts top-centre in the app's theme, three at most, on neutral cards", async () => {
		localStorage.setItem("theme", "light");
		renderToaster();

		act(() => {
			toast.success("Link copied");
			toast.error("Couldn't plan this trip");
			toast("Forecast refreshed");
			toast.error("Too many requests");
		});

		const newest = await screen.findByText("Too many requests");
		const toaster = newest.closest("[data-sonner-toaster]");
		expect(toaster).toHaveAttribute("data-sonner-theme", "light");
		expect(toaster).toHaveAttribute("data-y-position", "top");
		expect(toaster).toHaveAttribute("data-x-position", "center");
		const shown = document.querySelectorAll(
			'[data-sonner-toast][data-visible="true"]',
		);
		expect(shown).toHaveLength(3);
		for (const card of shown) {
			expect(card).not.toHaveAttribute("data-rich-colors", "true");
		}
	});

	it("takes the app's dark theme", async () => {
		localStorage.setItem("theme", "dark");
		renderToaster();

		act(() => {
			toast("Link copied");
		});

		const card = await screen.findByText("Link copied");
		expect(card.closest("[data-sonner-toaster]")).toHaveAttribute(
			"data-sonner-theme",
			"dark",
		);
	});
});
