import { readdir, unlink } from "node:fs/promises";
import { join } from "node:path";

const outdir = join(import.meta.dir, "..", "dist");
const built = await Bun.build({
  entrypoints: [join(import.meta.dir, "..", "index.html")],
  outdir,
  target: "browser",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
if (!built.success)
  throw new AggregateError(built.logs, "Frontend build failed");
const outputs = new Set(built.outputs.map((o) => o.path));
for (const name of await readdir(outdir)) {
  const path = join(outdir, name);
  if (
    /^(?:index|brand|chunk)-[a-z0-9]{8}\.(?:js|css|svg)$/.test(name) &&
    !outputs.has(path)
  ) {
    await unlink(path);
  }
}
