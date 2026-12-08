import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("mobile menu, report filters, evidence coverage and bulk notification read state", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try the guided demo" }).click();
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  const nav = page.getByRole("navigation", { name: "Workspace" });
  await expect(nav).toBeHidden();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await nav.getByRole("button", { name: "Reports", exact: true }).click();
  await expect(nav).toBeHidden();
  await page.getByLabel("Search reports").fill("missing report");
  await expect(page.getByText("No reports match these filters.")).toBeVisible();
  await page.getByLabel("Search reports").fill("bottle");
  await expect(
    page.getByText("Blue trail bottle", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Report type").selectOption("found");
  await expect(page.getByText("No reports match these filters.")).toBeVisible();
  await menu.click();
  await nav.getByRole("button", { name: /Notifications/ }).click();
  await page.getByRole("button", { name: "Mark all as read" }).click();
  await expect(
    page.getByRole("button", { name: "Mark all as read" }),
  ).toBeDisabled();
  await menu.click();
  await nav.getByRole("button", { name: "Reports", exact: true }).click();
  await expect(page.getByLabel("Search reports")).toHaveValue("bottle");
  await expect(page.getByLabel("Report type")).toHaveValue("found");
  await menu.click();
  await nav.getByRole("button", { name: /Notifications/ }).click();
  await page.getByRole("button", { name: /Potential match/ }).click();
  await expect(page.getByText("67% evidence coverage.")).toBeVisible();
  await expect(
    page.getByText("Appearance: insufficient comparable evidence."),
  ).toBeVisible();
  await menu.click();
  await nav.getByRole("button", { name: "Activity", exact: true }).click();
  await expect(
    page
      .getByRole("list", { name: "Latest recorded stage execution" })
      .getByText("Recovery", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
});
