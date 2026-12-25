import { expect, test } from "@playwright/test"

test("live office keeps the floor stable and hands focus back after desk details", async ({ page }) => {
  await page.context().addCookies([{
    name: "fz_local", value: "synthetic-mock-cookie", url: "http://127.0.0.1:5173",
    httpOnly: true, sameSite: "Strict",
  }])
  await page.goto("/office")

  const floor = page.getByTestId("office-room")
  const details = page.locator("[data-office-desk-details]")
  const rail = page.getByRole("complementary", { name: "Live office", exact: true })
  await rail.getByRole("button", { name: "Team", exact: true }).click()
  const desktopDesk = rail.getByRole("button", { name: /^Coder\b/ })
  const floorWidth = await floor.evaluate((element) => element.clientWidth)

  await desktopDesk.press("Enter")
  await expect(details.getByRole("button", { name: "Close", exact: true })).toBeFocused()
  await expect(rail).toBeHidden()
  expect(await floor.evaluate((element) => element.clientWidth)).toBe(floorWidth)
  await page.keyboard.press("Escape")
  await expect(desktopDesk).toBeFocused()

  await page.setViewportSize({ width: 390, height: 700 })
  const live = page.getByRole("button", { name: "Live office", exact: true })
  const dialog = page.getByRole("dialog", { name: "Live office", exact: true })
  await live.press("Enter")
  await dialog.getByRole("button", { name: /^Coder\b/ }).press("Enter")
  await expect(dialog).toBeHidden()
  await expect(details.getByRole("button", { name: "Close", exact: true })).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(live).toBeFocused()

  await live.press("Enter")
  await expect(dialog).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(rail).toBeVisible()
  await page.setViewportSize({ width: 390, height: 700 })
  await expect(live).toBeVisible()
  await expect(dialog).toBeHidden()
})
