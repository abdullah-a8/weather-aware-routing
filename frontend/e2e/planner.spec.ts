import { expect, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
	await page.goto("/");
	await expect(
		page.getByRole("heading", { level: 1, name: "Plan a trip" }),
	).toBeVisible();
});

test("explains every missing field instead of planning", async ({ page }) => {
	await page.getByRole("button", { name: "Plan routes" }).click();

	await expect(page.getByText("Choose an Origin from the list.")).toBeVisible();
	await expect(
		page.getByText("Choose a Destination from the list."),
	).toBeVisible();
	await expect(
		page.getByText("Enter the Load Weight in pounds."),
	).toBeVisible();
	await expect(page).toHaveURL(/\/$/);
});

test("a Sample Trip fills the form", async ({ page }) => {
	await page
		.getByRole("button", {
			name: "Denver, CO to Salt Lake City, UT, 42,000 lb",
		})
		.click();

	await expect(page.getByRole("combobox", { name: "Origin" })).toHaveValue(
		"Denver, CO",
	);
	await expect(page.getByRole("combobox", { name: "Destination" })).toHaveValue(
		"Salt Lake City, UT",
	);
	await expect(page.getByRole("textbox", { name: "Load Weight" })).toHaveValue(
		"42,000",
	);
});

test("refuses a Gross Weight over 80,000 lb", async ({ page }) => {
	await page
		.getByRole("button", {
			name: "Denver, CO to Salt Lake City, UT, 42,000 lb",
		})
		.click();
	const load = page.getByRole("textbox", { name: "Load Weight" });
	await load.fill("50000");
	await page.getByRole("button", { name: "Plan routes" }).click();

	await expect(load).toHaveAttribute("aria-invalid", "true");
	await expect(load).toHaveAccessibleDescription(
		/Load \+ Tare is 85,000 lb; the limit is 80,000 lb\. Lower the Load Weight or the Tare Weight under Advanced\./,
	);
	await expect(load).toBeFocused();
	await expect(
		page.getByRole("textbox", { name: "Tare Weight" }),
	).toBeVisible();
	await expect(page).toHaveURL(/\/$/);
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
