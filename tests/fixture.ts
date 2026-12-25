import { test as base, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";

export const test = base.extend<{
  ledger: { exports: { ext: string; bytes: number[]; rows: unknown[][] }[] };
}>({
  ledger: async ({ page }, use) => {
    const exports: { ext: string; bytes: number[]; rows: unknown[][] }[] = [];
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const book = spawn(
      join(
        process.cwd(),
        "src-tauri/target/debug/examples/test_ledger" +
          (process.platform === "win32" ? ".exe" : ""),
      ),
    );
    const responses = createInterface({ input: book.stdout })[
      Symbol.asyncIterator
    ]();

    try {
      await page.exposeFunction("sendTest", async (cmd: string, args: any) => {
        if (cmd === "export_report") {
          exports.push(args);
          return true;
        }
        book.stdin.write(JSON.stringify(args) + "\n");
        const answer = JSON.parse((await responses.next()).value!);
        if (answer?.error) throw new Error(answer.error);
        return answer;
      });
      await page.addInitScript(() => {
        (window as any).__TAURI_INTERNALS__ = {
          invoke: (window as any).sendTest,
        };
      });
      await page.route("http://localhost:9156/**", (route) => {
        const path =
          new URL(route.request().url()).pathname.slice(1) || "index.html";
        return /^[a-z0-9.-]+$/.test(path)
          ? route.fulfill({ path: join(process.cwd(), "dist", path) })
          : route.abort();
      });
      await page.goto("http://localhost:9156");

      await use({ exports });
      expect(errors).toEqual([]);
    } finally {
      book.stdin.end();
      book.kill();
    }
  },
});
export { expect };
