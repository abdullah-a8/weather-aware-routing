import { TruckIcon } from "@hugeicons/core-free-icons";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Icon } from "./icon";

function svgOf(container: HTMLElement) {
	const svg = container.querySelector("svg");
	if (!svg) throw new Error("no svg drawn");
	return svg;
}

describe("Icon", () => {
	it("draws a decorative 16 px glyph with a 1.5 stroke", () => {
		const { container } = render(<Icon icon={TruckIcon} />);
		const svg = svgOf(container);

		expect(svg).toHaveAttribute("aria-hidden", "true");
		expect(svg).toHaveAttribute("width", "16");
		expect(svg).toHaveClass("size-4");
		expect(svg).toHaveAttribute("stroke-width", "1.5");
	});

	it("draws at 20 px when asked, keeping the caller's classes", () => {
		const { container } = render(
			<Icon icon={TruckIcon} size={20} className="text-primary" />,
		);
		const svg = svgOf(container);

		expect(svg).toHaveAttribute("width", "20");
		expect(svg).toHaveClass("size-5", "text-primary");
	});
});
