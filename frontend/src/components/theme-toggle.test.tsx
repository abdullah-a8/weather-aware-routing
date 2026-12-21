import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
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

/** A system colour scheme the test can change, as the OS setting would. */
function systemScheme(initial: "light" | "dark") {
	let dark = initial === "dark";
	const listeners = new Set<() => void>();
	vi.stubGlobal(
		"matchMedia",
		vi.fn((query: string) => ({
			get matches() {
				return query === "(prefers-color-scheme: dark)" && dark;
			},
			addEventListener: (_: string, listener: () => void) =>
				listeners.add(listener),
			removeEventListener: (_: string, listener: () => void) =>
				listeners.delete(listener),
		})),
	);
	return {
		change(next: "light" | "dark") {
			dark = next === "dark";
			act(() => {
				for (const listener of listeners) listener();
			});
		},
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
	document.documentElement.className = "";
	document.documentElement.style.colorScheme = "";
});

describe("ThemeToggle", () => {
	it("follows a light system on a first visit", () => {
		systemScheme("light");
		renderToggle();

		expect(document.documentElement).toHaveClass("light");
		expect(document.documentElement.style.colorScheme).toBe("light");
		expect(
			screen.getByRole("button", { name: "Switch to dark theme" }),
		).toBeInTheDocument();
	});

	it("follows a dark system on a first visit", () => {
		systemScheme("dark");
		renderToggle();

		expect(document.documentElement).toHaveClass("dark");
		expect(
			screen.getByRole("button", { name: "Switch to light theme" }),
		).toBeInTheDocument();
	});

	it("starts dark where the system's preference can't be read", () => {
		vi.stubGlobal("matchMedia", undefined);
		renderToggle();

		expect(document.documentElement).toHaveClass("dark");
	});

	it("changes with the system while the driver hasn't picked a theme", () => {
		const system = systemScheme("dark");
		renderToggle();

		system.change("light");

		expect(document.documentElement).toHaveClass("light");
		expect(document.documentElement).not.toHaveClass("dark");
		expect(
			screen.getByRole("button", { name: "Switch to dark theme" }),
		).toBeInTheDocument();
	});

	it("keeps the driver's pick over the system's, and remembers it", async () => {
		const system = systemScheme("dark");
		const user = userEvent.setup();
		const { unmount } = renderToggle();

		await user.click(
			screen.getByRole("button", { name: "Switch to light theme" }),
		);
		expect(document.documentElement).toHaveClass("light");
		expect(localStorage.getItem("theme")).toBe("light");

		system.change("dark");
		expect(document.documentElement).toHaveClass("light");
		unmount();

		renderToggle();
		expect(document.documentElement).toHaveClass("light");
		expect(
			screen.getByRole("button", { name: "Switch to dark theme" }),
		).toBeInTheDocument();
	});

	it("names the switch in a tooltip, not a native title", async () => {
		systemScheme("dark");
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
