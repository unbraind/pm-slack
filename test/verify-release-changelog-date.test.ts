/** Verify this repository's launcher without duplicating the pm-ops suite. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { PmClient } from "@unbrained/pm-cli/sdk";
import { main as sharedMain, verify as sharedVerify } from "pm-ops/release-changelog-date";
import { main, verify } from "../scripts/verify-release-changelog-date.ts";
import { withEnvAsync } from "./support/environment.ts";

const root = resolve(import.meta.dirname, "..");
const today = new Date().toISOString().slice(0, 10);

test("the launcher re-exports the shared verify and main", () => {
  assert.equal(verify, sharedVerify);
  assert.equal(main, sharedMain);
});

test("the launcher passes on this checkout as-is", () => {
  const { failures } = verify(root, today);
  assert.deepEqual(failures, [], failures.join("\n"));
  const output = execFileSync(process.execPath, ["scripts/verify-release-changelog-date.ts"], { cwd: root, encoding: "utf8" });
  assert.match(output, /^ok - the flag changes the heading:/m);
});

test("the launcher accepts changelog hooks pinned by release preparation", async (t) => {
  const fixture = mkdtempSync(join(tmpdir(), "pm-slack-pinned-changelog-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
  const day = "2026-01-03";
  const dateFlag = /(?<!\S)--date-from-version(?!\S)/g;
  // The local pm-changelog.ts wrapper also invokes the installed generator.
  const pinned = Object.fromEntries(Object.entries(scripts)
    .filter(([, script]) => script.split(/[|;&]/).some((segment) =>
      /(?<![\w-])pm-changelog(?:\.ts)?\s/.test(segment) && /(?:^|\s)--date-from-version(?:\s|$)/.test(segment)))
    .map(([name, script]) => {
      // Daily Release's Prepare npm changelog hooks step applies this replacement:
      // https://github.com/unbraind/pm-ops/blob/v2026.12.10/.github/workflows/daily-release.yml#L781-L795
      // https://github.com/unbraind/pm-ops/blob/v2026.12.10/release-changelog-options.ts#L1990-L1992
      const pinnedFlag = "--date-fallback " + day;
      const rewritten = script.replace(dateFlag, pinnedFlag);
      assert.notEqual(rewritten, script, name + " must change");
      assert.ok(rewritten.includes(pinnedFlag), name + " must use the pinned day");
      return [name, rewritten];
    }));
  assert.ok(Object.keys(pinned).length > 0, "at least one changelog hook must be rewritten");
  // Require today's direct and wrapper hooks without excluding newly discovered ones.
  for (const name of ["changelog", "changelog:full", "changelog:check", "release:notes"]) {
    assert.ok(Object.hasOwn(pinned, name), name + " must be included among the derived hooks");
  }
  writeFileSync(join(fixture, "package.json"), JSON.stringify({ version: "2026.1.2", scripts: pinned }, null, 2));
  symlinkSync(join(root, "node_modules"), join(fixture, "node_modules"), "junction");

  // verify spawns git itself, so cleaning only the fixture setup is not enough.
  const inherited = Object.fromEntries(Object.keys(process.env)
    .filter((key) => /^(?:GIT|PM)_/i.test(key))
    .map((key) => [key, undefined]));
  await withEnvAsync({
    ...inherited,
    GIT_CONFIG_GLOBAL: devNull,
    GIT_CONFIG_NOSYSTEM: "1",
    PM_TELEMETRY_DISABLED: "1",
    PM_SENTRY_DISABLED: "1",
  }, async () => {
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: fixture });
    const pm = new PmClient({ cwd: fixture, pmRoot: join(fixture, ".agents/pm"), noExtensions: true, author: "fixture" });
    await pm.init("Pinned changelog");
    // The verifier's own generator probe requires a nonempty pending release.
    await pm.create({ type: "Chore", title: "Delivered fixture change", status: "closed", closeReason: "Fixture change delivered" });
    execFileSync("git", ["add", "package.json"], { cwd: fixture });
    const { failures } = verify(fixture, today);
    assert.deepEqual(failures, [], failures.join("\n"));
  });
});
