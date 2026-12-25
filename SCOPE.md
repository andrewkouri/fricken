# Fricken · First release

Fricken is a free, open-source desktop app for tracking rental income and expenses on macOS, Windows, and Linux. Its two main workspaces are the transaction register and reports.

## Technology

- Tauri provides the desktop app with a Rust backend.
- React and TypeScript power the register and reports. Use Bun for frontend development and dependency management.
- SQLite stores each set of financial records in a single portable `.fricken` file.

## A typical month

1. Import the bank and credit card statements you downloaded. Review possible duplicates and matches before adding anything.
2. In All Transactions, assign categories for what the money was for and tags for which property it belongs to. Split a shared charge across properties.
3. Reconcile each account against its statement.
4. Open a saved income and expense report. Compare properties side by side, then select one property and switch the columns to months. Open any amount to check the underlying transactions.
5. At year-end, group the same entries by Schedule E line and property. Review missing assignments before exporting.

## What belongs in the first release

### Local files

Start fresh. Create accounts manually and enter opening balances. Each independent `.fricken` file holds its accounts, transactions, categories, tags, saved reports, import mappings and file settings. Users can close, copy, back up and reopen the file on another supported desktop. No bank login or cloud account is required.

### Register

- Switch between an individual bank or credit card account and All Transactions. Show the account on combined rows and the running balance in the individual account.
- Create and edit transactions inline. Keep date, payee, category, property tag, memo, amount and clearing status accessible in the table. Support search, sorting and filters.
- Manage categories and subcategories, tag transactions, and split a transaction by dollar amount or percentage. Each line has its own category and property tag.
- Link transfers between accounts, including credit card payments. Show both sides in their respective registers and keep them out of income and spending totals.
- Distinguish uncleared, cleared and reconciled entries. For a statement, enter the closing date and balance, check off matching entries, see the remaining difference and finish reconciliation when the balance agrees.

The register and reports support [keyboard navigation](README.md#keyboard-workflow). Keep the active row or amount in view and return focus to it after closing an editor or detail dialog.

### Manual statement imports

Support QFX, QBO, OFX and CSV. Choose the destination account, map CSV columns if needed, and remember settings per account. Preview new entries, potential matches, duplicates and unreadable rows before confirming. Matching an existing entry should preserve manual categories, tags and splits. Canceling the preview leaves the register unchanged.

### Reports

| Report | What it answers |
| --- | --- |
| Spending by category | Which types of expenses drove spending? |
| Spending by payee | How much went to each vendor? |
| Spending by tag | How much was spent on each property? |
| Income and expenses | What was the net income by property or period? |
| Tax summary and detail | Which amounts and entries map to each tax form line? |
| Schedule E by property | How do the mapped amounts break down by property and line? |

- Use property tags as columns, or use months, quarters or years with a property filter. Expand category hierarchies, show subtotals and totals, and drill into any amount. Returning from detail should preserve filters and expanded rows.
- Support preset and custom dates, filters for accounts, categories, tags and payees, and individual transaction inclusions and exclusions. Changes in report membership leave the register intact.
- Compare periods, show percentage breakdowns, save and duplicate custom reports, export CSV and Excel files, print and save as PDF.
- Let the user map categories to tax form lines. Use these mappings for the tax summary, detail and Schedule E views. Show entries missing a property or mapping for review. The report summarizes recorded transactions and does not calculate depreciation or file taxes.

## Design direction

Use Quicken Classic for Mac as a workflow reference. Give Fricken its own modern visual design. Keep the register compact enough to scan many entries and give report tables room for multiple properties. Use aligned amounts, clear selection and visible filters in both workspaces.

| Reference pattern | Proposed Fricken interaction |
| --- | --- |
| [Account navigation and inline editing](https://info.quicken.com/mac/using-registers) | Choose an account or All Transactions in the sidebar. Click to select a row and double-click to edit it in place. |
| [Register filters and actions](https://info.quicken.com/mac/learning-about-registers) | Keep search and filters above the table. Offer quick access to Import, New, Split and Reconcile without leaving the register. |
| [Statement reconciliation](https://info.quicken.com/mac/reconcile-an-account-mac) | Keep the difference visible as the user checks entries. Mark the checked entries reconciled together on completion. |
| [Report customization](https://info.quicken.com/mac/create-and-customize-reports) | Place the property or period selector and date range directly above the report. Keep saved reports accessible alongside standard reports. |

These references come from Quicken's published Mac guides. The installed app did not expose a window for direct inspection.

## Shared expenses

Keep one transaction in the register for each charge. A single-property charge needs no split. For a shared bill, assign a category and up to one property tag per line. Show amounts without a property in an **Untagged** column when viewing all properties.

- **Dollars** — Enter each property's share. Show the remaining balance and require the amounts to match the transaction total before saving.
- **Percentages** — Enter each property's percentage. Calculate and preview the dollar amounts as the user types. Require the percentages to total 100% before saving.

The saved amounts must add up to the original charge to the cent. Use those same amounts in the register, reports and exports.

**Rounding rule** — Round each share down to whole cents, then distribute leftover cents to the lines with the largest fractional remainders. Break ties in entry order. For example, a 50/50 split of $100.01 gives the first line $50.01 and the second $50.00.

### Example

For a $300 repair charge, entering $180 for Oak and $120 for Pine produces the same result as entering 60% and 40%. The card register shows one $300 charge. With two rent deposits and no other activity, the report reads as follows.

| January | Oak | Pine | Total |
| --- | ---: | ---: | ---: |
| Rent | $2,000 | $1,800 | $3,800 |
| Repairs | $180 | $120 | $300 |
| **Net income** | **$1,820** | **$1,680** | **$3,500** |

Opening the $180 cell should highlight Oak's split within the $300 charge. Paying the card from checking or importing the same statement twice must leave these totals unchanged. Switching to monthly columns with only Pine selected should show $120 of January repairs. A saved copy and its exports should show the same figures.

## Outside the first release

- Bank connections, cloud sync, collaboration, mobile apps, multiple currencies and Quicken history migration.
- QIF, Excel, TSV and PDF statement imports. Excel and PDF remain available as report outputs.
- Saved allocation presets for shared expenses.
- Scheduled transactions, payee renaming rules, automatic categorization rules, bulk edits, configurable register columns and full Quicken keyboard shortcut parity.
- Investments, budgets, bill payment, loan amortization, retirement planning, credit scores, asset and depreciation tracking, and AI features.
- Standalone cash flow, net worth, balance history and custom transaction report builders. The selected reports retain period comparisons, customization and transaction detail.

## Implementation choices still open

Automatic local backups are still a proposal. The backup policy and open-source license remain open.
