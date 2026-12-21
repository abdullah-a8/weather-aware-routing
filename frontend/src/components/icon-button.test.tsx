import { ArrowUpDownIcon } from "@hugeicons/core-free-icons";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Icon } from "./icon";
import { IconButton } from "./icon-button";
import { TooltipProvider } from "./ui/tooltip";

function renderButton(onClick = () => {}) {
	return render(
		<TooltipProvider delay={0}>
			<IconButton label="Swap Origin and Destination" onClick={onClick}>
				<Icon icon={ArrowUpDownIcon} />
			</IconButton>
		</TooltipProvider>,
	);
}

describe("IconButton", () => {
	// Base UI keeps a tooltip visual only (no role, no aria-describedby): the
	// label already names the button, so the tooltip is the only text.
	it("is named by its label, with no native title", () => {
		renderButton();

		const button = screen.getByRole("button", {
			name: "Swap Origin and Destination",
		});
		expect(button).not.toHaveAttribute("title");
	});

	it("shows the label in a tooltip on hover", async () => {
		const user = userEvent.setup();
		renderButton();

		await user.hover(screen.getByRole("button"));

		expect(
			await screen.findByText("Swap Origin and Destination"),
		).toBeVisible();
	});

	it("shows the label in a tooltip on keyboard focus", async () => {
		const user = userEvent.setup();
		renderButton();

		await user.tab();

		expect(screen.getByRole("button")).toHaveFocus();
		expect(
			await screen.findByText("Swap Origin and Destination"),
		).toBeVisible();
	});

	it("acts on a click", async () => {
		const user = userEvent.setup();
		const onClick = vi.fn();
		renderButton(onClick);

		await user.click(screen.getByRole("button"));

		expect(onClick).toHaveBeenCalledTimes(1);
	});
});
