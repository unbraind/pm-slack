/** Verify one captured tarball under five real host installation shapes, without credentials or git trackers. */
import { densePayloadInput } from "../test/helpers/payload-scale-scenario.ts";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { decode } from "@toon-format/toon";

import { artifactDigest, capturePackage, packedHosts, packedEnvironment, packedRun, runPackedProbe } from "./packed-acceptance.ts";

const root = resolve(import.meta.dirname, "..");
const directory = mkdtempSync(join(tmpdir(), "slack-packed-payload-"));
const childEnv = packedEnvironment(directory);
const run = packedRun(childEnv, 8 * 1024 * 1024, true);

try {
  const { artifact, digest, extracted, files } = capturePackage(run, directory);
  for (const path of ["dist/index.js", "dist/payload-compilation.js", "dist/payload-command.js", "dist/payload-compilation.d.ts", "dist/storage-paths.js", "docs/payload-compilation-example.md"]) assert.ok(files.some((file) => file.path === path));
  for (const { shape, workspace, command, lead, pm } of packedHosts(run, childEnv, directory, extracted, "packed-payload")) {
    const created = JSON.parse(pm(["create", "Task", "A".repeat(180), "--body", "  exact\r\n" + "x".repeat(3500), "--parent", "none", "--assignee", "none"])) as { id: string };
    const args = ["slack", "compile", "--item", created.id, "--link", "https://example.com/item/packed"];
    const json = JSON.parse(pm(args)) as { ok: boolean; total_losses: number; bytes: number };
    assert.equal(json.ok, true); assert.equal(json.total_losses, 2); assert.ok(json.bytes <= 65536);
    assert.deepEqual(decode(run(command, [...lead, ...args], workspace)), json);
    const full = JSON.parse(pm([...args, "--payload"])) as { payload: { text: string; blocks: unknown[] } };
    assert.ok(full.payload.text.includes(created.id)); assert.ok(full.payload.blocks.length > 0);
    const file = join(workspace, "raw.json");
    writeFileSync(file, JSON.stringify({ item: created.id, link: "https://example.com/item/packed", preserve: ["/text"], payload: { text: "urgent identity", blocks: Array.from({ length: 55 }, () => ({ type: "section", text: { type: "plain_text", text: "x".repeat(3500) } })) } }));
    const raw = JSON.parse(pm(["slack", "compile", "--input", file])) as { ok: boolean; total_losses: number; losses: unknown[] };
    assert.equal(raw.ok, true); assert.equal(raw.total_losses, 55); assert.equal(raw.losses.length, 20);
    const last = JSON.parse(pm(["slack", "compile", "--input", file, "--after", "40"])) as { losses: unknown[]; next_cursor: number | null };
    assert.equal(last.losses.length, 15); assert.equal(last.next_cursor, null);
    // Exercise the exact captured compiler under the native runtime selected by each real install shape.
    const scaleCode = `import {assertPayloadScale} from ${JSON.stringify(pathToFileURL(join(root, "test/helpers/payload-scale-scenario.ts")).href)};
import {assertStorageLinks} from ${JSON.stringify(pathToFileURL(join(root, "test/helpers/storage-link-scenario.ts")).href)};
import {SlackOutbox} from ${JSON.stringify(pathToFileURL(join(extracted, "package/dist/outbox.js")).href)};
import {compileSlackPayload,validateSlackWirePayload} from ${JSON.stringify(pathToFileURL(join(extracted, "package/dist/payload-compilation.js")).href)};
if(assertStorageLinks(SlackOutbox)!==10) throw new Error("Missing storage path cases");
console.log(JSON.stringify(assertPayloadScale(compileSlackPayload,validateSlackWirePayload)));`;
    const measured = JSON.parse(runPackedProbe(run, shape, scaleCode, workspace, 30000)) as unknown[];
    assert.equal(measured.length, 5);
    writeFileSync(file, densePayloadInput(created.id, "https://example.com/item/packed"));
    const denseArgs = ["slack", "compile", "--input", file];
    const dense = JSON.parse(pm(denseArgs, 30000)) as { ok: boolean; total_losses: number };
    assert.equal(dense.ok, true); assert.equal(dense.total_losses, 19500);
    assert.deepEqual(decode(run(command, [...lead, ...denseArgs], workspace, 30000)), dense);
    assert.equal(artifactDigest(artifact), digest);
    console.log(`Packed payload acceptance: ${shape} passed (SDK item, JSON/TOON, wire payload, oversized source, paginated recovery and five bounded-work adversarial shapes; zero posts).`);
  }
  console.log(`Captured artifact SHA-256: ${digest}`);
} finally { rmSync(directory, { recursive: true, force: true }); }
