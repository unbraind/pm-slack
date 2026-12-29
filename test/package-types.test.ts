/** Items whose type another package registered, in a real pm process with both packages installed. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { runWithActiveExtensions } from "@unbrained/pm-cli/sdk";
import { readCompleteItems } from "../package-types.ts";

const packageDir = resolve(import.meta.dirname, "..");
const cli = join(packageDir, "node_modules", "@unbrained", "pm-cli", "dist", "cli.js");

/** Only Node and the pinned pm executable on PATH. */
function pinnedBin(dir: string): string {
  const bin = join(dir, "bin");
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, "node"));
  symlinkSync(cli, join(bin, "pm"));
  return bin;
}

/** Install the built package so the real pm process loads it. */
function installBuilt(pmRoot: string): void {
  const extension = join(pmRoot, "extensions", "pm-slack");
  mkdirSync(extension, { recursive: true });
  for (const entry of ["dist", "manifest.json", "package.json"]) cpSync(join(packageDir, entry), join(extension, entry), { recursive: true });
  symlinkSync(join(packageDir, "node_modules"), join(extension, "node_modules"), "dir");
}

/** A project with this package, a package that registers Plant and writes a marker on every read, and a task. */
async function garden(t: TestContext) {
  const root = join(tmpdir(), `pm-slack-types-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(root);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pmRoot = join(root, ".agents", "pm");
  const marker = join(root, "garden-read.txt");
  const env = {
    ...process.env, PATH: pinnedBin(root), PM_TELEMETRY_DISABLED: "1", PM_SENTRY_DISABLED: "1",
    PM_AUTHOR: "integration-test", GIT_CEILING_DIRECTORIES: tmpdir(),
  };
  /** Run the real pm in the project, whatever the outcome. */
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, "--pm-path", pmRoot, ...args], { cwd: root, encoding: "utf8", env, timeout: 60000 });
  /** Run pm and return its output; a refusal fails the test. */
  const pm = (...args: string[]): string => {
    const result = run(...args);
    assert.equal(result.status, 0, `${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
    return result.stdout;
  };
  assert.equal(run("--no-extensions", "init", "--defaults", "--agent-guidance", "skip", "--prefix", "slack").status, 0, "init");
  installBuilt(pmRoot);
  const extension = join(pmRoot, "extensions", "garden");
  mkdirSync(extension);
  writeFileSync(join(extension, "manifest.json"), JSON.stringify({ name: "garden", version: "1.0.0", entry: "./index.mjs", manifest_version: 1, capabilities: ["schema", "hooks"] }));
  writeFileSync(join(extension, "index.mjs"), `import { appendFileSync } from "node:fs";
export default { activate(api) {
  api.registerItemTypes([{ name: "Plant", folder: "plants" }]);
  api.hooks.onRead(async ({ path }) => { appendFileSync(${JSON.stringify(marker)}, path + "\\n"); });
} };`);
  /** Run pm and return the id of the item it created. */
  const created = (type: string, title: string): string => {
    const result = JSON.parse(pm("create", type, title, "--json")) as { item?: { id: string }; id?: string };
    return (result.item?.id ?? result.id)!;
  };
  const plant = created("Plant", "Tomato");
  created("Task", "Buy soil");
  rmSync(marker, { force: true });
  /** Item files the other package's read hook saw. The host may still read settings.json. */
  const itemReads = () => (existsSync(marker) ? readFileSync(marker, "utf8") : "").split("\n").filter((line) => line.endsWith(".toon"));
  return { pmRoot, pm, plant, itemReads, clearReads: () => rmSync(marker, { force: true }) };
}

test("slack digest includes an item of a package type and runs no read hook of the other package", async (t) => {
  const { pmRoot, pm, plant, itemReads, clearReads } = await garden(t);
  const digest = JSON.parse(pm("--json", "slack", "digest", "--dry-run", "--days", "7")) as { counts?: { created?: number }; payload?: { text?: string }; total?: number };
  const text = JSON.stringify(digest);
  assert.match(text, /Tomato/, "the digest leaves out the plant");
  assert.ok((digest.counts?.created ?? 0) >= 2, "the digest counted fewer created items than the plant and the task");
  assert.deepEqual(itemReads(), [], "the digest ran the read hook of the other package on an item");
  await runWithActiveExtensions({ path: pmRoot }, async () => {
    clearReads();
    const snapshot = await readCompleteItems(pmRoot);
    assert.ok(snapshot.items.some((item) => item.id === plant), "the complete read leaves out the plant");
    assert.equal(snapshot.items.length, 2, "the list is complete: the plant and the task");
    assert.deepEqual(itemReads(), [], "the complete read ran the read hook of the other package on an item");
  });
});
