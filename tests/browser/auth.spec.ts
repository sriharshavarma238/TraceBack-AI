import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("auth modal keeps focus, fits every target viewport, and requests a password reset", async ({
  page,
}) => {
  await page.route("**/api/config", (route) =>
    route.fulfill({
      json: {
        firebase: {
          apiKey: "test-key",
          authDomain: "test.firebaseapp.com",
          projectId: "test",
          appId: "test-app",
        },
      },
    }),
  );
  await page.route(
    "https://identitytoolkit.googleapis.com/**",
    async (route) => {
      const data = route.request().postDataJSON();
      expect(data.requestType).toBe("PASSWORD_RESET");
      expect(data.email).toBe("review@example.com");
      await route.fulfill({ json: { email: data.email } });
    },
  );
  await page.goto("/");
  const opener = page.getByRole("button", { name: "Sign in", exact: true });
  await opener.click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  await expect(dialog.getByLabel("Email")).toBeFocused();
  await expect(
    dialog.getByRole("button", { name: "Continue with Google" }),
  ).toBeEnabled();
  for (const width of [1440, 1280, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 640 });
    expect(
      await dialog.evaluate((el) => ({
        width: el.getBoundingClientRect().width,
        overflow: el.scrollWidth - el.clientWidth,
      })),
    ).toEqual({ width: Math.min(440, width - 28), overflow: 0 });
  }
  expect(await page.evaluate(() => document.body.style.overflow)).toBe(
    "hidden",
  );
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await dialog
    .getByLabel("Password", { exact: true })
    .fill("synthetic password");
  await dialog.getByRole("button", { name: "Show password" }).click();
  await expect(dialog.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await dialog.getByRole("button", { name: "Create an account" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Create your account" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Back to sign in" }).click();
  await dialog.getByRole("button", { name: "Forgot password?" }).click();
  await dialog.getByLabel("Email").fill("review@example.com");
  await dialog.getByRole("button", { name: "Send reset link" }).click();
  await expect(dialog.getByRole("status")).toContainText("password reset link");
  await expect(
    dialog.getByRole("button", { name: "Send reset link" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
  await opener.click();
  await page.mouse.click(3, 3);
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Try the guided demo" }).click();
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
});
