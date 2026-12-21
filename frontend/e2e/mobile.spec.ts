import { expect, test } from "./fixtures";

test("on a phone: replay a Scenario, pick a Route, lower the sheet and change the layer", async ({
	page,
}) => {
	await page.goto("/");
	await page.getByRole("button", { name: /High wind on I-80/ }).click();

	await expect(page).toHaveURL(/\/plan\/[\w-]+$/);
	const sheet = page.getByRole("region", { name: "Plan" });
	await expect(
		sheet.getByRole("heading", { level: 1, name: /Denver, CO/ }),
	).toBeVisible();
	await expect(sheet.getByRole("article")).toHaveCount(3);
	await expect(
		page.getByRole("region", { name: "Recommendation" }),
	).toContainText(/I.70 W avoids 75 No Travel miles on I.80 W/);

	const i80 = sheet.getByRole("article", { name: /via I-80 W/ });
	await i80.getByRole("button", { name: /via I-80 W/ }).click();
	await expect(page).toHaveURL(/\?route=route-1$/);
	await expect(
		sheet
			.getByRole("region", { name: "Checkpoint timeline for via I-80 W" })
			.getByRole("button", { name: /^Mile / }),
	).toHaveCount(23);

	await page.getByRole("button", { name: "Lower the panel" }).click();
	await expect(
		page.getByRole("button", { name: "Raise the panel" }),
	).toHaveAttribute("aria-expanded", "false");

	// On a narrow map the layer choice is a native select.
	const layer = page.getByRole("combobox", { name: "Heatmap layer" });
	await expect(layer).toBeEnabled();
	await layer.selectOption("wind");
	await expect(layer).toHaveValue("wind");
});
