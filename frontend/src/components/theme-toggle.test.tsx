import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "./theme-provider";
import { ThemeToggle } from "./theme-toggle";
import { TooltipProvider } from "./ui/tooltip";

function renderToggle() {
	return render(
		<ThemeProvider>
			<TooltipProvider delay={0}>
				<ThemeToggle />
			</TooltipProvider>
		</ThemeProvider>,
	);
}

afterEach(() => {
	localStorage.clear();
	document.documentElement.className = "";
});

describe("ThemeToggle", () => {
	it("starts dark on a first visit", () => {
		renderToggle();

		expect(document.documentElement).toHaveClass("dark");
		expect(
			screen.getByRole("button", { name: "Switch to light theme" }),
		).toBeInTheDocument();
	});

	it("switches to light and remembers the choice", async () => {
		const user = userEvent.setup();
		const { unmount } = renderToggle();

		await user.click(
			screen.getByRole("button", { name: "Switch to light theme" }),
		);

		expect(document.documentElement).toHaveClass("light");
		expect(document.documentElement).not.toHaveClass("dark");
		unmount();

		renderToggle();
		expect(document.documentElement).toHaveClass("light");
		expect(
			screen.getByRole("button", { name: "Switch to dark theme" }),
		).toBeInTheDocument();
	});

	it("names the switch in a tooltip, not a native title", async () => {
		const user = userEvent.setup();
		renderToggle();
		const toggle = screen.getByRole("button", {
			name: "Switch to light theme",
		});

		await user.hover(toggle);

		expect(await screen.findByText("Switch to light theme")).toBeVisible();
		expect(toggle).not.toHaveAttribute("title");
	});
});
