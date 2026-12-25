# Fricken

A local desktop register and reporting app for rental properties. This is an early development build for evaluating the workflows in [the scope](SCOPE.md). It has no bank connection or cloud service.

[Register](docs/screens/register.png) · [Split editor](docs/screens/editor.png) · [Property report](docs/screens/report.png) · [Keyboard guide](docs/screens/shortcuts.png)

## Try it

The local Apple Silicon build is in `build/Fricken.app`. Open **Explore sample portfolio** for temporary, synthetic rental data. Closing the sample discards changes. To keep a copy, select the file name at the bottom of the sidebar and choose **Save a copy**. Open that copy to keep working in it.

1. Select **Create a new file** and choose a new filename. Add a checking, savings or credit card account. Start with the balance immediately before the first import. Enter money owed as a negative balance.
2. Add a **Property tag** for each property. Use **Categories & tax lines** to edit categories and subcategories. Tax line mappings start blank. Enter your own labels beginning with “Schedule E” for the property tax view. Subcategories inherit the parent's line unless overridden.
3. Select **Import**. Choose a single-account QFX, QBO, OFX or CSV statement. CSV needs column headers. Verify dates and signs, including card charges. Review skipped rows and possible matches. Confirm to write the batch. Keep the original statement files.
4. Double-click a row to edit. For a shared charge, choose **Split** and enter positive dollar shares or percentages. Enter a negative total for an expense. Record a credit card payment as a transfer and match the second statement to the linked side.
5. Choose an individual account to reconcile. Check the statement date, balance and included rows. Finalizing locks those transactions. Verify categories, tags and splits first.
6. Under **Reports**, select a report and columns. Click a figure to see its allocations. Use **Save report** to store settings in the open file. Use **Export** for CSV, Excel, PDF or print.

## Keyboard workflow

Open the keyboard guide with **⌘/**, or press **?** outside an input. Windows and Linux use **Ctrl** in place of **⌘** and **Alt** in place of **⌥**. The Mac menu bar shows which commands are available in the current view.

| Task | Mac keys |
| --- | --- |
| Create or open a file | ⇧⌘N or ⌘O |
| All Transactions or Reports | ⌘1 or ⌘2 |
| Previous or next account | ⌘[ or ⌘] |
| Find a transaction | ⌘F, type, then ↓ or Enter |
| Focus the register or report | ⌘G |
| Move in the register | ↑, ↓, Home, End, Page Up, Page Down |
| Add, edit or split a transaction | ⌘N, Enter or ⌘E, ⌥⌘S |
| Toggle cleared on a row | Space |
| Review a deletion | Delete or Backspace, then confirm or cancel |
| Save an edit or report | ⌘S |
| Open import or reconcile an individual account | ⌘I or ⇧⌘R |
| Check statement entries | ↑ and ↓ to move, Space to toggle |
| Submit a valid form | ⌘Enter |
| Move between report amounts and open detail | Arrow keys, then Enter |
| Export or print a report | ⇧⌘E or ⌘P |

Tab and Shift+Tab move through controls. Escape closes the current dialog or cancels an edit. Escape inside a delete confirmation keeps your draft. From a report detail it returns to the original figure. In search, Escape clears the query first.

## Local data and limitations

Each file is unencrypted SQLite. **Save a copy** creates a manual backup under a new name. There are no automatic backups. Use test data or copies while evaluating this build. The statement parsers have synthetic coverage. Bank-specific variations can require additional handling. The reporting views use assigned mappings and have no tax filing or depreciation engine.

The desktop bundle was built for Apple Silicon and signed locally for development. It has no distribution signature or notarization. The keyboard and pointer tests run in isolated Chrome and WebKit profiles against a Rust ledger with synthetic data. A separate hidden Tauri webview runs the release frontend with real IPC and checks native Mac menu availability. Its keyboard events are generated inside the test window. Physical OS shortcut routing, native file and print dialogs, and Windows and Linux builds still need hands-on verification.

## Development

**Before committing in a new clone**, run `bun run privacy:install` and configure your GitHub no-reply address for Git. Keep real ledgers, imports, exports, backups and screenshots outside this public project. Use synthetic data in tests, documentation and issue reports.

The [privacy checks](docs/PRIVACY.md) run locally. Reinstall them after reviewing changes to the checks or moving Bun.

Use Bun, stable Rust and the platform prerequisites for Tauri 2. The desktop runner detects a workspace-local toolchain in `.tools` if present. Other checkouts can use Cargo on PATH.

| Command | Purpose |
| --- | --- |
| `bun install --frozen-lockfile` | Install frontend dependencies |
| `bun run dev` | Build the frontend and launch Tauri in development mode |
| `bun run build` | Rebuild frontend assets after changes |
| `bun run check` | Type-check the app, scripts and tests |
| `bun run test` | Run calculation, parser and Rust persistence tests |
| `bun run test:ui` | Run the UI tests with local Chrome and Playwright WebKit (install with `bunx playwright install webkit`) |
| `bun run test:webview` | Run the release-mode Tauri test with a hidden window and temporary sample |
| `bun run desktop:mac` | Create and verify an ad hoc signed macOS build |
| `bun run desktop` | Build the platform's standard Tauri bundles |

See [architecture](docs/ARCHITECTURE.md), [SQLite schema](src-tauri/migrations/001.sql) and [roadmap](docs/ROADMAP.md). The distribution license is still undecided.
