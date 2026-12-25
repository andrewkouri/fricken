import { test, expect } from "./fixture";
import type { Page } from "@playwright/test";
const cmd = process.platform === "darwin" ? "Meta" : "Control";
async function keys(page: Page, ...list: string[]) {
  for (const key of list)
    await page.keyboard.press(key.replace("Mod+", cmd + "+"));
}
async function start(page: Page) {
  await expect(
    page.getByRole("button", { name: "Create a new file" }),
  ).toBeFocused();
  await keys(page, "Tab", "Tab");
  await expect(
    page.getByRole("button", { name: "Explore sample portfolio" }),
  ).toBeFocused();
  await keys(page, "Enter");
  await expect(page.locator(".ledger tbody tr").first()).toBeVisible();
}
test.beforeEach(async ({ page, ledger }) => {
  expect(ledger.exports.length).toEqual(0);
  await start(page);
});

test("register traversal, search, clearing, guarded edits and deletion", async ({
  page,
}) => {
  const rows = page.locator(".ledger tbody tr");
  const search = page.getByRole("searchbox");
  await keys(page, "Mod+f");
  await expect(search).toBeFocused();
  await page.keyboard.type("Oak & Iron");
  await keys(page, "ArrowDown");
  await expect(rows.first()).toBeFocused();
  await keys(page, "ArrowDown");
  await expect(rows.nth(1)).toBeFocused();
  await keys(page, "End");
  await expect(rows.last()).toBeFocused();
  await keys(page, "Home");
  await expect(rows.first()).toBeFocused();
  await keys(page, "Space");
  await expect(
    rows.first().getByRole("button", { name: "Uncleared" }),
  ).toBeVisible();
  await keys(page, "Space");
  await expect(
    rows.first().getByRole("button", { name: "Cleared" }),
  ).toBeVisible();
  await keys(page, "Enter");
  const payee = page.getByPlaceholder("Payee name");
  await expect(payee).toBeFocused();
  await keys(page, "Mod+a");
  await page.keyboard.type("Draft ?");
  await keys(page, "Backspace", "Mod+2");
  await expect(payee).toHaveValue("Draft ");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await keys(page, "Escape");
  await expect(rows.first()).toBeFocused();
  await keys(page, "Mod+e");
  await expect(payee).toHaveValue("Oak & Iron Plumbing");
  await keys(page, "Escape", "Delete");
  const modal = page.getByRole("dialog");
  await expect(modal.getByText("Cancel")).toBeFocused();
  await keys(page, "Shift+Tab", "Shift+Tab");
  await expect(modal.getByRole("button", { name: "Delete" })).toBeFocused();
  await keys(page, "Escape");
  await expect(rows.first()).toBeFocused();
  await keys(page, "Mod+f", "Escape");
  await expect(search).toHaveValue("");
  await keys(page, "Escape");
  await expect(page.locator("tr.focus")).toBeFocused();
  await keys(page, "End", "PageUp");
  await expect(rows.last()).not.toBeFocused();
  await keys(page, "Tab");
  await expect(
    page.getByRole("button", { name: "Edit selected" }),
  ).toBeFocused();
});
test("keyboard-only entry, percentage split, save, and cancel a nested confirmation", async ({
  page,
}) => {
  await keys(page, "Mod+n");
  const payee = page.getByPlaceholder("Payee name");
  await expect(payee).toBeFocused();
  await page.keyboard.type("Keyboard repair");
  await keys(page, "Tab");
  await page.keyboard.type("-300");
  await keys(page, "Mod+Alt+s");
  const shares = page.locator(".share input");
  await expect(shares.first()).toBeFocused();
  // Move backwards through property, category and memo to the percentages button.
  await keys(page, "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab");
  await expect(page.getByRole("button", { name: "Percentages" })).toBeFocused();
  await keys(page, "Enter", "Tab", "Tab", "r", "Tab", "o", "Tab");
  await expect(shares.first()).toBeFocused();
  await page.keyboard.type("60");
  await keys(page, "Tab", "r", "Tab", "p", "Tab");
  await expect(shares.last()).toBeFocused();
  await page.keyboard.type("40");
  await expect(page.locator(".editor")).toContainText("-$180.00");
  await keys(page, "Mod+Enter");
  const row = page.locator(".ledger tr").filter({ hasText: "Keyboard repair" });
  await expect(row).toBeFocused();
  await expect(row).toContainText("Multiple");
  await keys(page, "Enter");
  await expect(payee).toBeFocused();
  await keys(page, "Shift+Tab", "Shift+Tab");
  // Leave the date fields to their native keyboard editor. Use forward Tab to reach Delete.
  await keys(page, "Tab", "Tab");
  for (
    let n = 0;
    n < 23 && !(await page.locator(".editor button.danger:focus").count());
    n++
  )
    await keys(page, "Tab");
  await expect(page.locator(".editor button.danger")).toBeFocused();
  await keys(page, "Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await keys(page, "Escape");
  await expect(page.locator(".editor button.danger")).toBeFocused();
  await keys(page, "Mod+s");
  await expect(row).toBeFocused();
  await keys(page, "Backspace", "Tab", "Enter");
  await expect(row).toHaveCount(0);
  await expect(page.locator("tr.focus")).toBeFocused();
});
test("report navigation, drill-down, shortcuts guide, saving and export", async ({
  page,
  ledger,
  browserName,
}) => {
  await keys(page, "Mod+2");
  await expect(page.getByLabel("Report", { exact: true })).toBeFocused();
  await keys(page, "Mod+g");
  const cells = page.locator(".report .group-row").first().getByRole("button");
  await expect(cells.first()).toBeFocused();
  await keys(page, "ArrowRight");
  await expect(cells.nth(1)).toBeFocused();
  await keys(page, "End");
  await expect(cells.last()).toBeFocused();
  await keys(page, "Enter");
  await expect(
    page.getByRole("button", { name: "Back to report" }),
  ).toBeFocused();
  await keys(page, "Mod+1", "Escape");
  await expect(cells.last()).toBeFocused();
  await keys(page, "ArrowDown");
  await expect(
    page.locator(".report .subtotal").first().getByRole("button").last(),
  ).toBeFocused();
  await keys(page, "Mod+s");
  await expect(page.getByLabel("Report name")).toBeFocused();
  await page.keyboard.type("Rental comparison");
  await keys(page, "Enter");
  await expect(page.locator(".report-head h2")).toHaveText("Rental comparison");
  await keys(page, "Mod+Shift+e");
  await expect(page.getByRole("button", { name: "CSV" })).toBeFocused();
  await keys(page, "Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(ledger.exports[0].ext).toBe("csv");
  await keys(page, "Mod+1");
  await expect(page.locator(".ledger")).toBeVisible();
  await keys(page, "Mod+g", "Mod+/");
  const guide = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(guide).toBeVisible();
  await page.setViewportSize({ width: 1020, height: 660 });
  await page.screenshot({ path: ".tools/shortcuts-" + browserName + ".png" });
  await keys(page, "Escape");
  await expect(page.locator(".ledger tr.focus")).toBeFocused();
  for (const key of ["Shift+/", "?"]) {
    await keys(page, key);
    await expect(guide).toBeVisible();
    await keys(page, "Escape");
  }
});
test("account switching, keyboard statement preview, cancellation and reconciliation", async ({
  page,
}) => {
  // Keep interception active across both chooser openings.
  const dialogs: import("@playwright/test").FileChooser[] = [];
  page.on("filechooser", (chooser) => dialogs.push(chooser));
  await keys(page, "Mod+]");
  await expect(page.locator("main h1")).toHaveText("Main checking");
  await keys(page, "Mod+Shift+r");
  await expect(
    page.getByLabel("Closing balance", { exact: true }),
  ).toBeFocused();
  await keys(page, "Enter");
  const checks = page.getByRole("dialog").getByRole("checkbox");
  await expect(checks.first()).toBeFocused();
  await keys(page, "ArrowDown", "Space");
  await expect(checks.nth(1)).toBeFocused();
  await expect(checks.nth(1)).not.toBeChecked();
  await keys(page, "Mod+Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await keys(page, "Escape", "Mod+[");
  await expect(page.locator("main h1")).toHaveText("All Transactions");
  for (const action of ["Escape", "Mod+Enter"]) {
    await keys(page, "Mod+i");
    const input = page.locator("input[type=file]");
    await expect(input).toBeFocused();
    const n = dialogs.length;
    await keys(page, "Enter");
    await expect
      .poll(() => dialogs.length, {
        message: "File chooser activation for " + action,
      })
      .toBe(n + 1);
    await dialogs[n].setFiles({
      name: "office.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "Date,Payee,Amount\n01/04/2026,Keyboard import,-56.19",
      ),
    });
    await expect(page.getByRole("dialog")).toContainText("Keyboard import");
    await keys(page, action);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.locator(".ledger tr").filter({ hasText: "Keyboard import" }),
    ).toHaveCount(action === "Escape" ? 0 : 1);
  }
});

test("reconcile entirely with the keyboard and protect the locked entries", async ({
  page,
}) => {
  await keys(page, "Mod+]", "Mod+Shift+r");
  const modal = page.getByRole("dialog");
  const balance = modal.getByLabel("Closing balance", { exact: true });
  await expect(balance).toBeFocused();
  const shown = await modal.locator(".summary b").nth(1).innerText();
  await page.keyboard.type(shown.replace(/[$,]/g, ""));
  await expect(
    modal.getByRole("button", { name: "Finish reconciliation" }),
  ).toBeEnabled();
  await keys(page, "Enter", "Space");
  await expect(
    modal.getByRole("button", { name: "Finish reconciliation" }),
  ).toBeDisabled();
  await keys(page, "Space", "Mod+Enter");
  await expect(modal).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reconciled", exact: true }).first(),
  ).toBeVisible();
  await keys(page, "Mod+g", "End", "Enter", "Delete", "Space");
  await expect(page.locator(".editor")).toHaveCount(0);
  await expect(modal).toHaveCount(0);
  await expect(
    page.locator(".ledger tbody tr").last().getByRole("button"),
  ).toBeDisabled();
});
