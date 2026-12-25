import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";

const env = { ...process.env };
const local = join(import.meta.dir, "..", ".tools");
const bin = join(local, "cargo", "bin");
if (existsSync(bin)) {
  env.RUSTUP_HOME = join(local, "rustup");
  env.CARGO_HOME = join(local, "cargo");
  env.PATH = [bin, env.PATH].join(delimiter);
}
const [mode, ...args] = Bun.argv.slice(2);
const manifest = ["--manifest-path", "src-tauri/Cargo.toml"];
const command =
  mode === "test"
    ? ["cargo", "test", ...manifest]
    : mode === "webview"
      ? [
          "cargo",
          "run",
          "--release",
          ...manifest,
          "--example",
          "webview_check",
          "--features",
          "tauri/custom-protocol",
        ]
      : mode === "fixture"
        ? ["cargo", "build", ...manifest, "--example", "test_ledger"]
        : ["bunx", "tauri", mode, ...args];
const child = Bun.spawn(command, {
  env,
  stdin: "inherit",
  stdout: "inherit",
  stderr: "inherit",
});
process.exit(await child.exited);
