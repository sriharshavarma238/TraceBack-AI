import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("keyboard-accessible landing and mobile report to handover", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const skipLink = page.getByRole("link", { name: "Skip to content" });
  await expect(skipLink).toBeAttached();
  await page.keyboard.press("Tab");
  await expect(skipLink).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Try the guided demo" }).click();
  await page.getByRole("button", { name: /Blue trail bottle/ }).click();
  await expect(page).toHaveURL(/view=investigations&case=/);
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: /distinctive private/ }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.goForward();
  await page
    .getByRole("textbox", { name: /distinctive private/ })
    .fill("silver star under cap");
  await page.getByRole("button", { name: "Submit ownership answer" }).click();
  await page.getByRole("button", { name: "Generate handover code" }).click();
  const code = await page.locator(".handover").textContent();
  expect(code).toMatch(/^\d{8}$/);
  await page.getByRole("button", { name: /switch role/ }).click();
  await page.reload();
  await page
    .getByRole("textbox", { name: "Owner’s handover code" })
    .fill(code!);
  await page.getByRole("button", { name: "Confirm handover" }).click();
  await expect(
    page.getByText("Handover confirmed. This case is closed."),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
test("routes an ambiguous scenario to review and declines a false claim", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Ambiguous evidence" }).click();
  await page.getByRole("button", { name: /Blue trail bottle/ }).click();
  await expect(page.getByText("Reported colors differ")).toBeVisible();
  await page
    .getByRole("textbox", { name: /distinctive private/ })
    .fill("gold crescent");
  await page.getByRole("button", { name: "Submit ownership answer" }).click();
  await expect(
    page.getByText("The finder will review your submitted evidence."),
  ).toBeVisible();
  await page.getByRole("button", { name: /switch role/ }).click();
  await page.getByRole("button", { name: "Decline claim" }).click();
  await expect(page.getByText("This claim was declined.")).toBeVisible();
});
