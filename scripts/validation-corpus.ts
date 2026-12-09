/** Shared read-only public tracker validation helpers. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { listAllComplete, readSettings, resolveRuntimeStatusRegistry } from "@unbrained/pm-cli/sdk";

/** Hash all exported tracker bytes to prove the validation is observational. */
export function fingerprint(root: string): string {
  const hash = createHash("sha256");
  for (const entry of readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    hash.update(entry.name);
    hash.update(entry.isDirectory() ? fingerprint(join(root, entry.name)) : readFileSync(join(root, entry.name)));
  }
  return hash.digest("hex");
}

/** Snapshot and open the same complete public tracker for lifecycle measurements. */
export async function readValidationCorpus(pmRoot: string | undefined) {
  assert.ok(pmRoot, "Pass an exported public tracker root.");
  const before = fingerprint(pmRoot);
  const statusRegistry = resolveRuntimeStatusRegistry((await readSettings(pmRoot)).schema);
  const corpus = await listAllComplete({}, { pmRoot, cwd: pmRoot, noExtensions: true });
  return { pmRoot, before, statusRegistry, corpus };
}
