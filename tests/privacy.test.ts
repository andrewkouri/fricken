import { test, expect } from "bun:test";
import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test("privacy hooks protect staged objects and every outgoing commit", () => {
  const dir = mkdtempSync(join(tmpdir(), "fricken privacy "));
  const cwd = join(dir, "checkout");
  const remote = join(dir, "remote.git");
  mkdirSync(cwd);
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  env.GIT_CONFIG_GLOBAL = "/dev/null";
  env.GIT_CONFIG_NOSYSTEM = "1";
  const run = (cmd: string[], blocked = false) => {
    const result = Bun.spawnSync(cmd, { cwd, env, stderr: "pipe" });
    const error = result.stderr.toString();
    if (blocked) {
      expect(result.success).toBe(false);
      expect(error).toContain("Fricken privacy check blocked");
      expect(error).not.toContain("HiddenTenant");
    } else if (!result.success) throw Error(error);
    return result.stdout.toString().trim();
  };
  const git = (...args: string[]) => run(["git", ...args]);
  const deny = (...args: string[]) => run(["git", ...args], true);
  const write = (file: string, data: string | Buffer) =>
    writeFileSync(join(cwd, file), data);
  const install = [process.execPath, resolve("scripts/privacy.ts"), "install"];
  const privateEmail = "sample" + "@example.org";
  try {
    git("init", "-q", "-b", "main");
    git("init", "--bare", "-q", remote);
    git("config", "user.name", "Test Contributor");
    git("config", "user.email", "contributor" + "@users.noreply.github.com");
    git("remote", "add", "origin", remote);
    copyFileSync(".gitignore", join(cwd, ".gitignore"));
    run(install);
    write(".git/hooks/fricken-private-terms", "HiddenTenant\n");
    run(install);
    const good = "Synthetic sample\n";
    write("README.md", good);
    git("add", ".");
    git("commit", "-qm", "Initial sample");
    git("push", "-q", "origin", "main");
    const published = git("rev-parse", "HEAD");
    for (const file of [
      "ledger.fricken",
      "export.pdf",
      "notes.xlsx",
      "bank.db-wal",
      "copy.fricken.bak",
      "screenshot.png",
      "bank.csv",
      "private/readme.md",
    ])
      git("check-ignore", file);
    mkdirSync(join(cwd, "docs/screens"), { recursive: true });
    for (const path of [
      "docs/screens/register.png",
      "docs/bank.fricken.md",
      "docs/statement.CSV",
      "docs/statement.xlsx",
      "docs/backup.sql.bak",
      "docs/report.pdf",
      "docs/HiddenTenant.md",
      "ledger.FRICKEN",
      "statement.QFX",
      "Report.pdf",
      "summary.xlsx",
      "capture.png",
      "backup.bak",
      "file.db",
      "ledger.fricken.md",
      ".env.production",
      "HiddenTenant.md",
    ]) {
      write(path, "dummy");
      git("add", "-f", "--", path);
      deny("commit", "-qm", "Forced file");
      git("reset", "-q", "HEAD", "--", path);
    }
    for (const data of [
      "HiddenTenant",
      privateEmail,
      "123" + "-45-6789",
      "123" + " Sample Street",
      "(123) " + "456-7890",
      "1234 ".repeat(4),
      "account number: " + "456789",
      "Date," + "Payee,Amount\n",
      "ghp_" + "a".repeat(30),
      "/Users" + "/example/docs",
      JSON.stringify({ transactions: [{ payee: "Example" }] }),
      "SQLite format 3\0",
      Buffer.from([255, 216, 255]),
      "x".repeat(1024 * 1024 + 1),
    ]) {
      write("README.md", data);
      git("add", "README.md");
      write("README.md", good);
      deny("commit", "-qm", "Staged content");
    }
    git("add", "README.md");
    deny("commit", "--allow-empty", "-qm", "HiddenTenant");
    deny(
      "-c",
      "user.email=" + privateEmail,
      "commit",
      "--allow-empty",
      "-qm",
      "Identity",
    );
    git("commit", "--allow-empty", "-qm", "Clean change");
    git("push", "-q", "origin", "main");
    deny("push", "origin", "HEAD:refs/heads/HiddenTenant");
    git("tag", "-a", "test", "-m", "HiddenTenant");
    deny("push", "origin", "refs/tags/test");
    // Simulate commits made by a client without hooks. The tip alone is clean.
    write("README.md", "HiddenTenant");
    git("add", "README.md");
    git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "Bad intermediate");
    write("README.md", good);
    git("add", "README.md");
    git("commit", "-qm", "Clean tip");
    deny("push", "origin", "main");
    deny("push", "origin", "HEAD:refs/heads/other");
    expect(git("rev-parse", "origin/main^")).toBe(published);
    expect(git("ls-remote", "origin", "refs/heads/main").split("\t")[0]).toBe(
      git("rev-parse", "origin/main"),
    );
    write(".git/hooks/pre-commit", "custom hook");
    run(install, true);
    expect(readFileSync(join(cwd, ".git/hooks/pre-commit"), "utf8")).toBe(
      "custom hook",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
