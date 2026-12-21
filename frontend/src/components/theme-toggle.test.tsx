import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "./theme-provider";
import { ThemeToggle } from "./theme-toggle";

function renderToggle() {
	return render(
		<ThemeProvider>
			<ThemeToggle />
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
});
