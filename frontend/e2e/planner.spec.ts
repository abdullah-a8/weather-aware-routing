import { createScenarioPlan, expect, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
	await page.goto("/");
	// Named for screen readers; the card shows no title.
	await expect(
		page.getByRole("heading", { level: 1, name: "Plan a trip" }),
	).toBeAttached();
});

test("explains every missing field instead of planning", async ({ page }) => {
	await page.getByRole("button", { name: "Plan routes" }).click();

	await expect(page.getByText("Pick a start from the list")).toBeVisible();
	await expect(
		page.getByText("Pick a destination from the list"),
	).toBeVisible();
	await expect(page.getByText("Enter the load in pounds")).toBeVisible();
	await expect(page).toHaveURL(/\/$/);
});

test("refuses a Gross Weight over 80,000 lb", async ({ page, request }) => {
	// The Trip of an earlier Plan (no place search runs without a HERE key).
	const id = await createScenarioPlan(request, "wyoming-high-wind");
	await page.goto(`/?from=${id}`);
	await expect(page.getByRole("combobox", { name: "Origin" })).toHaveValue(
		"Denver, CO",
	);
	const load = page.getByRole("textbox", { name: "Load Weight" });
	await expect(load).toHaveValue("45,000");
	await load.fill("50000");
	await page.getByRole("button", { name: "Plan routes" }).click();

	await expect(load).toHaveAttribute("aria-invalid", "true");
	await expect(load).toHaveAccessibleDescription(
		/85,000 lb gross is over the 80,000 lb limit\. Lower the load or the tare\./,
	);
	await expect(load).toBeFocused();
	await expect(
		page.getByRole("textbox", { name: "Tare weight" }),
	).toBeVisible();
	await expect(page).toHaveURL(/\/\?from=/);
});

test.describe("on a light system", () => {
	test.use({ colorScheme: "light" });

	test("the theme follows the system until the driver picks one, and the pick survives a reload", async ({
		page,
	}) => {
		const html = page.locator("html");
		await expect(html).toHaveClass(/\blight\b/);
		await page.emulateMedia({ colorScheme: "dark" });
		await expect(html).toHaveClass(/\bdark\b/);
		await page.emulateMedia({ colorScheme: "light" });
		await expect(html).toHaveClass(/\blight\b/);

		await page.getByRole("button", { name: "Switch to dark theme" }).click();
		await expect(html).toHaveClass(/\bdark\b/);
		// Picked: the system no longer decides.
		await page.emulateMedia({ colorScheme: "light" });
		await page.reload();

		await expect(html).toHaveClass(/\bdark\b/);
		await expect(
			page.getByRole("button", { name: "Switch to light theme" }),
		).toBeVisible();
	});
});
