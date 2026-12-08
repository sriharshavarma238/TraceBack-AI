import { expect, test } from "@playwright/test";
import sharp from "sharp";

test("files a found photo and matches it to a later lost report", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start with empty reports" }).click();
  await page.getByRole("button", { name: /switch role/ }).click();
  const fillReport = async (kind: "lost" | "found") => {
    await page.getByRole("button", { name: "Report " + kind }).click();
    await page.getByLabel("Item name").fill("Green insulated trail bottle");
    await page.getByLabel("Category").selectOption("Bottle");
    await page.getByLabel("Location").fill("Library reading room");
    await page.getByLabel("Date and time").fill("2026-01-01T10:00");
    await page
      .getByLabel("Description")
      .fill("Green insulated trail bottle with a white circle.");
    await page
      .getByLabel("Private identifying feature")
      .fill("Copper bird sticker underneath");
  };
  await fillReport("found");
  const upload = page.getByLabel("Item photo");
  const submit = page.getByRole("button", { name: "Submit report" });
  await submit.click();
  expect(
    await upload.evaluate(
      (element: HTMLInputElement) => element.validity.valueMissing,
    ),
  ).toBe(true);
  await upload.setInputFiles({
    name: "note.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("test"),
  });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText(
    "Choose a PNG, JPEG, or WebP photo",
  );
  const photo = await sharp({
    create: { width: 32, height: 32, channels: 3, background: "#28514a" },
  })
    .jpeg()
    .toBuffer();
  await upload.setInputFiles({
    name: "bottle.jpg",
    mimeType: "image/jpeg",
    buffer: photo,
  });
  await submit.click();
  await expect(page.getByText(/Report saved/)).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Green insulated trail bottle", { exact: true }),
  ).toBeVisible();
  await page.getByText("Report details", { exact: true }).click();
  await page.getByRole("button", { name: "View my report photo" }).click();
  const ownPhoto = page.getByRole("img", {
    name: "Item photo attached to your report",
  });
  await expect(ownPhoto).toBeVisible();
  await expect
    .poll(() =>
      ownPhoto.evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: /switch role/ }).click();
  await expect(ownPhoto).toHaveCount(0);
  await fillReport("lost");
  await submit.click();
  await expect(page.getByText(/Report saved/)).toBeVisible();
  await page
    .getByRole("button", { name: "Investigations", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Green insulated trail bottle/ }),
  ).toBeVisible();
});
