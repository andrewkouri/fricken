import { test, expect } from "./fixture";
test("register, allocation, report detail, export and repeat statement", async ({
  page,
  ledger,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  const capture = (name: string) =>
    page.screenshot({ path: ".tools/" + name + ".png" });
  await expect(button("Explore sample portfolio")).toBeVisible();
  await capture("welcome");
  await button("Explore sample portfolio").click();
  await expect(page.locator(".ledger tbody tr").first()).toBeVisible();
  await capture("register");
  await button("New transaction").click();
  const form = page.locator(".editor");
  await form.getByPlaceholder("Payee name").fill("Bridge Plumbing");
  await form.getByPlaceholder("-0.00").fill("-300");
  await button("Split").click();
  await button("Percentages").click();
  const lines = form.locator(".fields").filter({ hasText: "Share (%)" });
  for (let i = 0; i < 2; i++) {
    await lines.nth(i).locator("select").nth(0).selectOption("repairs");
    await lines
      .nth(i)
      .locator("select")
      .nth(1)
      .selectOption("p" + i);
    await lines
      .nth(i)
      .locator("input")
      .fill(i ? "40" : "60");
  }
  await capture("editor");
  await button("Save").click();
  await expect(page.locator(".ledger")).toContainText("Bridge Plumbing");
  await button("Reports").click();
  await page.setViewportSize({ width: 1340, height: 980 });
  await button("Dismiss").click();
  await capture("report");
  await button("Filters").click();
  await page
    .getByLabel("Payee", { exact: true })
    .selectOption("Bridge Plumbing");
  await page.getByText("$180.00", { exact: true }).first().click();
  await expect(page.getByRole("dialog")).toContainText("Bridge Plumbing");
  await button("Back to report").click();
  await button("Save report").click();
  await page.getByLabel("Report name").fill("One repair");
  await button("Save").click();
  await expect(page.locator(".report-head")).toContainText("One repair");
  for (const type of ["CSV", "Excel workbook", "PDF"]) {
    await button("Export").click();
    await button(type).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  expect(ledger.exports.map((e) => e.ext)).toEqual(["csv", "xlsx", "pdf"]);
  for (const args of ledger.exports) {
    expect(args.bytes.length || args.rows.length).toBeGreaterThan(1);
    if (args.ext === "pdf")
      expect(Buffer.from(args.bytes).subarray(0, 5).toString()).toBe("%PDF-");
    if (args.ext === "csv")
      expect(Buffer.from(args.bytes).toString()).toContain(
        "Repairs,180,120,300",
      );
    if (args.ext === "xlsx")
      expect(args.rows).toContainEqual(["Repairs", 180, 120, 300]);
  }
  await button("All Transactions").click();
  const statement = {
    name: "sample.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Date,Payee,Amount\n01/03/2026,Test vendor,-43.11"),
  };
  await button("Import").click();
  await page.locator("input[type=file]").setInputFiles(statement);
  await button("Confirm import (1)").click();
  await expect(page.locator(".ledger")).toContainText("Test vendor");
  await button("Import").click();
  await page.locator("input[type=file]").setInputFiles(statement);
  await expect(page.getByRole("dialog")).toContainText("Duplicate");
  await button("Cancel").click();
  await page.setViewportSize({ width: 1020, height: 660 });
  await button("Dismiss").click();
  await capture("compact");
  await page
    .getByRole("button", { name: /Main checking/ })
    .first()
    .click();
  await button("Reconcile").click();
  await expect(page.getByRole("dialog")).toContainText("Difference");
  await button("Cancel").click();
  await button("Add account").click();
  await page.getByLabel("Account name").fill("Fresh start");
  await page.getByLabel("Opening balance").fill("250.00");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add account" })
    .click();
  await expect(page.locator("main")).toContainText("$250.00");
  await button("New transaction").click();
  await form.getByPlaceholder("Payee name").fill("Garden supplies");
  await form.getByPlaceholder("-0.00").fill("-50");
  await button("Save").click();
  await expect(page.locator(".ledger")).toContainText("$200.00");
  await page.getByText("Garden supplies", { exact: true }).dblclick();
  await form.getByPlaceholder("-0.00").fill("-49.99");
  await button("Save").click();
  await expect(page.locator(".ledger")).toContainText("$200.01");
  await button("Reconcile").click();
  await page.getByLabel("Closing balance").fill("200.01");
  await expect(button("Finish reconciliation")).toBeDisabled();
  await page.getByLabel("Clear Garden supplies").check();
  await button("Finish reconciliation").click();
  await expect(page.getByLabel("Reconciled", { exact: true })).toBeVisible();
});
