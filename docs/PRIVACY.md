# Keeping financial data out of Git

Only use synthetic data in this repository. Store actual ledgers, statements, exports, logs, screenshots and backups in a separate folder outside the checkout. A ledger is an unencrypted database. Even staging a file can leave a copy in the local Git object store.

## Set up each clone

1. Configure Git with your GitHub no-reply email. Git still publishes your configured author name.
2. From the repository root, run `bun run privacy:install`. This copies the reviewed checks into the shared Git hooks directory for this clone and its worktrees. It stops if a custom hooks directory or conflicting hooks are present. Reinstall after reviewing updates to the script or image list.
3. For extra protection, add names, property labels or other distinctive phrases to `.git/hooks/fricken-private-terms` in the main checkout, one per line. Matching ignores case and includes partial matches. This file stays local and survives reinstallation. Keep it out of the working tree.
4. Run `bun run privacy:audit` to scan the history reachable from HEAD. Run `bun run test:privacy` to exercise the checks with temporary local repositories.

## What the checks cover

- The ignore rules hide common data files. Hooks also inspect the staged Git objects, including forced additions, and check commit messages and email attribution.
- The push hook checks outgoing commits, including changes later reverted, destination refs and annotated tags. Everything runs locally. A push can be blocked even if the current checkout looks clean.
- Checks reject unknown paths and formats, unreviewed binary files, links, files over 1 MiB, and common patterns for personal details, bank data and credentials. For a new source location or format, review the rules in `scripts/privacy.ts`.
- Only previously reviewed screenshots and icons are allowed at their recorded paths. Review every pixel and the metadata of any replacement. For verified synthetic images, update just the affected entry in `scripts/reviewed-images.json` using `git hash-object -- path/to/image.png`, inspect the diff and reinstall the checks before staging.

## When a check stops you

Inspect `git status --short` and the staged changes locally. Unstage private files with `git restore --staged -- path` and move them outside the checkout. If private data is in an unpublished commit, remove it from all outgoing history before pushing. A later deletion still leaves the earlier commit available.

Review changes manually as well. Pattern checks can miss free-form names, obfuscated data and unfamiliar formats. Clients that skip hooks, GitHub web edits and other clones without setup are outside these checks. Never paste real records into public issues, pull requests or error reports.
