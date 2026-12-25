import { test, expect } from "./fixture";

test("Control shortcuts on a non-Mac platform and help while editing", async ({
  page,
  ledger,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { value: "Win32" });
  });
  await page.reload();
  const press = (key: string) => page.keyboard.press(key);
  await expect(
    page.getByRole("button", { name: "Create a new file" }),
  ).toBeFocused();
  await press("Tab");
  await press("Tab");
  await press("Enter");
  await expect(page.locator(".ledger")).toBeVisible();
  await press("Control+f");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await press("Control+n");
  await expect(page.getByPlaceholder("Payee name")).toBeFocused();
  await page.keyboard.type("Unsaved item");
  await press("Control+/");
  await expect(page.getByRole("dialog")).toContainText("Ctrl+N");
  await press("Escape");
  await expect(page.getByPlaceholder("Payee name")).toBeFocused();
  await expect(page.getByPlaceholder("Payee name")).toHaveValue("Unsaved item");
  await press("Escape");
  await press("Control+2");
  await expect(page.getByLabel("Report", { exact: true })).toBeFocused();
  await press("Control+g");
  await expect(page.locator(".report td.num button:focus")).toBeVisible();
  expect(ledger.exports.length).toEqual(0);
});
