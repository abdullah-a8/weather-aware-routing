import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Dot, Dotted } from "./dot";

describe("Dot", () => {
	it("draws a dot screen readers skip, and reads as a plain middle dot", () => {
		const { container } = render(
			<p>
				Mile 474
				<Dot />
				30 min
			</p>,
		);
		const paragraph = screen.getByText(/Mile 474/);
		expect(paragraph).toHaveTextContent("Mile 474 · 30 min");
		expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1);
	});
});

describe("Dotted", () => {
	it("puts a dot between the facts of a line written with middle dots", () => {
		const { container } = render(
			<p data-testid="line">
				<Dotted text="Wind 40 mph, gusts 67 · load rule · 53°F" />
			</p>,
		);
		expect(screen.getByTestId("line")).toHaveTextContent(
			"Wind 40 mph, gusts 67 · load rule · 53°F",
		);
		expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2);
		expect(container).not.toHaveTextContent(/·\s*·/);
	});

	it("leaves a line without middle dots as it is", () => {
		const { container } = render(<Dotted text="Only route found" />);
		expect(container).toHaveTextContent("Only route found");
		expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
	});
});
