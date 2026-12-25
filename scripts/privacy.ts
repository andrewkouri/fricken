import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import images from "./reviewed-images.json";

const decode = (data: Uint8Array) =>
  new TextDecoder("utf-8", { fatal: true }).decode(data);
function git(args: string[], input?: string) {
  const result = Bun.spawnSync(["git", "--no-replace-objects", ...args], {
    stdin: input === undefined ? "ignore" : Buffer.from(input),
    stderr: "pipe",
  });
  if (result.exitCode !== 0) throw Error();
  return result.stdout;
}
const readGit = (...args: string[]) => decode(git(args)).trimEnd();

function block(reason: string): never {
  console.error(
    "Fricken privacy check blocked this operation — " +
      reason +
      ". Review locally and keep private files outside the checkout.",
  );
  process.exit(1);
}

// Use a local copy so switching branches cannot disable or replace the checks.
const hooks = join(readGit("rev-parse", "--git-common-dir"), "hooks");
const termsFile = join(hooks, "fricken-private-terms");
function install() {
  const names = ["pre-commit", "pre-merge-commit", "commit-msg", "pre-push"];
  const marker = "# Fricken privacy check";
  if (
    Bun.spawnSync(["git", "config", "--get", "core.hooksPath"]).exitCode !== 1
  )
    block("custom hook directory already configured");
  mkdirSync(hooks, { recursive: true });
  for (const name of names) {
    const file = join(hooks, name);
    if (
      existsSync(file) &&
      !readFileSync(file, "utf8").startsWith("#!/bin/sh\n" + marker + "\n")
    )
      block("an existing Git hook would be overwritten");
  }
  copyFileSync(import.meta.path, join(hooks, "fricken-privacy.ts"));
  copyFileSync(
    join(import.meta.dir, "reviewed-images.json"),
    join(hooks, "reviewed-images.json"),
  );
  if (!existsSync(termsFile))
    writeFileSync(termsFile, "", { mode: 0o600, flag: "wx" });
  const bun = process.execPath.replaceAll("'", "'\\''");
  for (const name of names) {
    const file = join(hooks, name);
    writeFileSync(
      file,
      `#!/bin/sh\n${marker}\nexec '${bun}' --no-env-file "$(dirname "$0")/fricken-privacy.ts" ${name} "$@"\n`,
    );
    chmodSync(file, 0o755);
  }
  console.log("Installed Fricken privacy checks for commits and pushes.");
}

const patterns: [string, RegExp][] = [
  [
    "local home path",
    /(?:\/(?:Users|home)\/|[A-Z]:[\\/]+Users[\\/]+)[^\s/\\]+/i,
  ],
  [
    "email address",
    /[\w.+-]{1,100}@(?![123]x(?:-\d)?\.png\b)[\w.-]+\.[a-z]{2,}\b/i,
  ],
  [
    "phone number",
    /(?:^|[^\w])(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/,
  ],
  [
    "street address",
    /\b\d{1,6}\s+(?:[\w.'-]+[ \t]+){1,5}(?:street|st|road|rd|avenue|ave|drive|dr|lane|ln|blvd|boulevard|way|court|ct|circle|cir|trail|trl|place|pl|parkway|pkwy)\b/i,
  ],
  [
    "personal or account number",
    /\b(?:\d{3}-\d{2}-\d{4}|\d{2}-\d{7}|\d{9,19}|(?:\d[ -]?){13,19})\b/,
  ],
  [
    "financial data dump",
    /(?:INSERT\s+INTO\s+["`]?transactions\s*(?:\([^)]*\)\s*)?VALUES\s*\(\s*['"\d]|"(?:transactions|bankAccounts|accountNumber|routingNumber)"\s*:\s*[\["\d])/i,
  ],
  [
    "bank record",
    /<(?:ACCTID|BANKID|CCACCTFROM|BANKACCTFROM)>|(?:routing|account|acct|ssn|iban)[ _-]*(?:number|no|id)?["'\s:=#-]+\d{4,}/i,
  ],
  [
    "statement or report",
    /^(?:[ \t]*date"?[,\t;]"?(?:payee|description|amount|memo)|"?\d{1,4}[-/]\d\d?[-/]\d{1,4}"?[,\t;]|OFXHEADER:|<OFX>|%PDF-|SQLite format 3)/im,
  ],
  [
    "credential",
    /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:AKIA|ASIA)[A-Z0-9]{16}|(?:gh[pousr]_|github_pat_|sk[-_]|rk_live_|xox[baprs]-|AIza)[\w-]{15,}|(?:password|api[_-]?key|secret|access[_-]?token)["'\s]*[:=]\s*["']?[^\s"']{6,}|:\/\/[^\s/:]+:[^\s/]+@/i,
  ],
  ["embedded file", /[a-zA-Z0-9+/_-]{300,}/],
];
let terms: string[] = [];
function scan(value: string, where: string) {
  const text = value.normalize("NFKC");
  const lower = text.toLowerCase();
  if (terms.some((term) => lower.includes(term)))
    block("private term in " + where);
  for (const [reason, pattern] of patterns)
    if (pattern.test(text)) block(reason + " in " + where);
}

// Only the public no-reply identity is allowed in author, committer or tagger headers.
function identity(line: string) {
  if (
    !/ <(?:[\w+-]+@users\.noreply\.github\.com|noreply@github\.com)> \d+ [+-]\d{4}$/.test(
      line,
    )
  )
    block("use your GitHub no-reply email for Git attribution");
}
const seen = new Set<string>();
function tree(id: string) {
  const pending = new Map<string, string>();
  for (const entry of decode(git(["ls-tree", "-rzl", id])).split("\0")) {
    if (!entry) continue;
    const split = entry.indexOf("\t");
    const [mode, type, oid, size] = entry.slice(0, split).split(/\s+/);
    const path = entry.slice(split + 1);
    if (type !== "blob" || !/^100(644|755)$/.test(mode))
      block("symlink or submodule");
    if (Object.hasOwn(images, path)) {
      if (images[path as keyof typeof images] !== oid)
        block("review the changed image and its metadata");
      continue;
    }
    scan(path, "filename");
    if (
      !/^(?:(?:src|src-tauri|scripts|docs|tests|\.github)\/|(?:README|SCOPE|AGENTS|CONTRIBUTING|SECURITY|CHANGELOG)\.md$|(?:index\.html|tsconfig\.json|package\.json|playwright\.config\.ts|bun\.lock|LICENSE|\.gitignore)$)/.test(
        path,
      )
    )
      block("file outside expected project paths");
    if (
      /[\x00-\x1f]|(?:^|\/)(?:\.env(?:\.|$)|\.?private\/|\.data\/|backups?\/|statements?\/|exports?\/|node_modules\/|\.tools\/)|\.(?:fricken|sqlite3?|db3?|csv|ofx|qfx|qbo|qif|pdf|xlsx?|bak|backup|pem|key)(?:[.\-]|$)/i.test(
        path,
      ) ||
      !/^(?:LICENSE|\.gitignore|.+\.(?:tsx?|jsx?|mjs|css|html|svg|rs|sql|sh|md|json|toml|xml|ya?ml|lock))$/i.test(
        path,
      )
    )
      block("unreviewed file type, image or private path");
    if (Number(size) > 1024 * 1024) block("file over 1 MiB");
    if (!seen.has(oid)) pending.set(oid, path);
  }
  if (!pending.size) return;
  const batch = git(
    ["cat-file", "--batch"],
    [...pending.keys()].join("\n") + "\n",
  );
  let offset = 0;
  for (const [oid, path] of pending) {
    const end = batch.indexOf(10, offset);
    const [hash, type, length] = decode(batch.subarray(offset, end)).split(" ");
    if (hash !== oid || type !== "blob" || end < 0) throw Error();
    const start = end + 1;
    offset = start + Number(length) + 1;
    if (batch[offset - 1] !== 10) throw Error();
    let text = decode(batch.subarray(start, offset - 1));
    if (text.includes("\0")) block("binary content");
    // The schema's fixed SQLite application ID is also checked in Rust.
    if (
      path === "src-tauri/migrations/001.sql" ||
      path === "src-tauri/src/ledger.rs"
    )
      text = text
        .replaceAll(
          "application_id = " + 1_179_796_299,
          "application_id = APP_ID",
        )
        .replaceAll("app != " + 1_179_796_299, "app != APP_ID");
    if (path === "tests/ledger.test.ts")
      text = text.replaceAll("<DTPOSTED>" + 20260102_120000, "<DTPOSTED>TIME");
    scan(text, path);
    seen.add(oid);
  }
}

function metadata(type: "commit" | "tag", id: string) {
  const raw = readGit("cat-file", type, id);
  const split = raw.indexOf("\n\n");
  const headers = raw.slice(0, split).split("\n");
  for (const line of headers) {
    if (/^(author|committer|tagger) /.test(line)) identity(line);
    if (line.startsWith("tag ")) scan(line, "tag name");
  }
  scan(raw.slice(split + 2), type + " message");
  return headers[0].split(" ")[1];
}

function history(tip: string, base?: string) {
  while (readGit("cat-file", "-t", tip) === "tag") tip = metadata("tag", tip);
  if (readGit("cat-file", "-t", tip) !== "commit") block("non-commit target");
  const range = [tip];
  if (
    base &&
    !/^0+$/.test(base) &&
    Bun.spawnSync(["git", "cat-file", "-e", base + "^{commit}"]).success
  )
    range.push("^" + base);
  for (const id of readGit("rev-list", ...range).split("\n"))
    if (id) tree(metadata("commit", id));
}

async function main() {
  const [, , action, arg] = process.argv;
  if (action === "install") return install();
  if (action !== "audit" || existsSync(termsFile))
    terms = readFileSync(termsFile, "utf8")
      .normalize("NFKC")
      .toLowerCase()
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  if (action === "audit") {
    history("HEAD");
    console.log("Checked the history reachable from HEAD.");
    return;
  }
  if (action === "pre-push") {
    for (const line of (await Bun.stdin.text()).trim().split("\n")) {
      if (!line) continue;
      const [, tip, ref, base] = line.split(" ");
      if (/^0+$/.test(tip)) continue;
      scan(ref, "remote ref");
      history(tip, base);
    }
    return;
  }
  if (action === "commit-msg")
    return scan(decode(readFileSync(arg)), "commit message");
  if (action !== "pre-commit" && action !== "pre-merge-commit") throw Error();
  identity(readGit("var", "GIT_AUTHOR_IDENT"));
  identity(readGit("var", "GIT_COMMITTER_IDENT"));
  tree(readGit("write-tree"));
}
main().catch(() =>
  block("could not safely read Git objects, UTF-8 text or hook configuration"),
);
