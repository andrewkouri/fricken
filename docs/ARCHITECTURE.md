# Desktop architecture

The [scope](../SCOPE.md) defines what users can do. The [schema](../src-tauri/migrations/001.sql) is the executable file format for version 1.

## Boundaries

- A React and TypeScript webview holds the active view, filters, editing drafts and import preview. Bun runs the frontend tooling and pure calculation tests. Tauri packages local assets. No service, browser storage or bank credentials are needed to run the app.
- A Rust command layer owns native file dialogs and one SQLite connection at a time. It accepts domain operations, never arbitrary SQL. Opening a file checks its application identifier and schema version before replacing the active connection. A sample ledger can run in memory for exploration.
- The UI reads a consistent snapshot and receives a refreshed snapshot after a successful write. Each write checks a revision and file identity, validates inputs and commits in a transaction. Stale edits fail instead of overwriting a newer file. A future large-file implementation can page reads without changing the file format.
- Each .fricken file is an independent SQLite database. Foreign keys protect references. Use rollback journaling so closed files travel as one unit. A manual backup uses SQLite to copy a consistent snapshot. Files are local and unencrypted. Automatic backups and the distribution license remain decisions for the owner.

## Money and records

Use signed integer cents, ISO calendar dates and stable text IDs. Positive amounts increase the account balance. A card balance below zero represents money owed. Opening balances belong to accounts and never enter rental income. Compute running balances in posting date and insertion order before filtering or sorting.

A regular transaction has one or more ordered allocations. Their signed amounts must total the parent amount. Each points to an optional category and property. Preserve unassigned amounts. Convert percentages to hundredths of a percent, allocate whole cents first and assign any residual by largest fractional remainder, with stable input order for ties. Persist the resulting cents. The same lines feed drill-downs, subtotals and exports.

A transfer has a second account and no allocations. The second account sees the opposite amount. Clearing and reconciliation are independent for each side. A completed reconciliation records the account, closing date and balance. Protect reconciled entries against inadvertent changes. A transfer never contributes to spending or income reports.

## File and statement workflows

1. Create an empty file, open an existing one or explore the temporary sample. Choose a local destination through the desktop dialog for a new file or copy. Never overwrite a ledger to create a new one.
2. Parse each statement locally into a review draft. Normalize dates, signed amounts and description. Scope bank IDs to each account and distinguish repeated identical rows without IDs. Suggest possible manual matches. Require confirmation before writing.
3. Commit additions, matches, import identities and the account's column map together. Matching attaches an identity to the original entry and leaves the allocations intact. Canceling a preview writes nothing.
4. Reconcile against a closing date and amount. Check the difference again in Rust inside the commit. Do not silently insert adjustments.
5. Aggregate filtered allocations by category, payee, property, period or user-assigned tax line. Saved reports contain filters and layout. Excluding an entry from a report never edits its ledger row.

## Verification

Exercise money rounding, repeat imports and reporting with deterministic examples. Test the migration against SQLite and run Rust tests for file operations, rollback and ledger invariants. Run a native macOS build and inspect the actual register and reports using synthetic data. Packaging and smoke checks on Windows and Linux remain separate release gates.
