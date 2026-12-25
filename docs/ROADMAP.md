# Implementation roadmap

Build in this order. Each step has a concrete check for completion.

| Step | Deliverable | Acceptance check |
| --- | --- | --- |
| 1 | Tauri shell, portable database and register | Create a file, set opening balances, enter income and a card purchase, close and reopen. Check running balances after filtering. |
| 2 | Allocation editor, categories, tags and transfers | Split $300 into $180 and $120 using 60% and 40%. Pay the card and confirm the two accounts balance independently. |
| 3 | Statement review and reconciliation | Cancel a preview, import the same statement twice, match a manual split and reconcile only the checked entries. Reject a nonzero difference. |
| 4 | Rental and spending reports | Reproduce the $3,500 example in the scope. Inspect the $180 cell and switch to one property's monthly totals without double counting. |
| 5 | Tax mapping, saved views and export | Review unmapped lines, save a report, reopen its filters and check CSV, Excel and PDF totals against the register. |
| 6 | Release preparation | Exercise real bank format variations using redacted fixtures, test backups, select a license and backup policy, verify signed builds on each target platform. |

The first working build prioritizes the local register. Release preparation is separate from building and testing on this Mac. No publishing or access to live financial accounts is needed.

## Current build

Steps 1–5 are implemented in the development build. The automated suite covers the two-property arithmetic, statement parsers, duplicate handling, file round trips, transfer reconciliation, saved reports and report export payloads. The Chrome and WebKit tests use a local test pipe to the Rust ledger and substitute native dialogs. A separate hidden macOS webview checks the compiled frontend, real Tauri commands, focus behavior and menu state.

For release, verify physical keyboard shortcuts and native dialogs, actual printed output and exported files, a variety of redacted bank statements, large registers, and the Windows and Linux packages. Decide on the distribution license and backup policy before publishing.
