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

const fixtureDay = "2026-01-03";
const dateFromVersion = /(?<!\S)--date-from-version(?!\S)/gu;
const pinnedDay = /(?<!\S)--date-fallback(?:[ \t]+|=)\d{4}-\d{2}-\d{2}(?!\S)/u;

/** Select generator hooks and pin only those still deriving their date from the version. */
function pinChangelogHooks(scripts: Readonly<Record<string, string>>, day: string): Record<string, string> {
  const pinned = Object.fromEntries(Object.entries(scripts)
    .filter(([, script]) => script.split(/[|;&]/).some((segment) =>
      /(?<![\w-])pm-changelog(?:\.ts)?\s/u.test(segment) &&
      (segment.search(dateFromVersion) !== -1 || pinnedDay.test(segment))))
    .map(([name, script]) => {
      const rewritten = script.replace(dateFromVersion, "--date-fallback " + day);
      assert.match(rewritten, pinnedDay, name + " must pin an ISO day");
      assert.equal(rewritten.search(dateFromVersion), -1, name + " must not retain a version-derived date");
      return [name, rewritten];
    }));
  assert.ok(Object.keys(pinned).length > 0, "at least one changelog hook must be selected");
  // Keep the repository's direct and wrapper hooks mandatory without limiting discovery.
  for (const name of ["changelog", "changelog:full", "changelog:check", "release:notes"]) {
    assert.ok(Object.hasOwn(pinned, name), name + " must be included among the derived hooks");
  }
  return pinned;
}

test("hook selection preserves already-pinned release hooks", () => {
  const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
  // Daily Release selects these default hooks, then replaces each date policy
  // with a literal fallback day. In this repository the operands are in the
  // hook text itself, so the same replacement can be replayed in memory.
  // https://github.com/unbraind/pm-ops/blob/v2026.12.10/.github/workflows/daily-release.yml#L61-L75
  // https://github.com/unbraind/pm-ops/blob/v2026.12.10/.github/workflows/daily-release.yml#L781-L795
  // https://github.com/unbraind/pm-ops/blob/v2026.12.10/scripts/prepare-release-changelog.ts#L17-L32
  // https://github.com/unbraind/pm-ops/blob/v2026.12.10/release-changelog-options.ts#L1990-L1992
  const releaseHooks = new Set(["changelog:full", "changelog:check", "release:notes"]);
  const releasePin = "--date-fallback 2026-01-04";
  const dateOption = /(?<!\S)--date-(?:from-version|fallback(?:[ \t]+|=)\d{4}-\d{2}-\d{2})(?!\S)/gu;
  const prepared = Object.fromEntries(Object.entries(scripts).map(([name, script]) =>
    [name, releaseHooks.has(name) ? script.replace(dateOption, releasePin) : script]));
  const releasePinned = Object.fromEntries(Object.entries(prepared).filter(([name, script]) =>
    releaseHooks.has(name) && script.includes(releasePin)));
  assert.ok(Object.keys(releasePinned).length > 0, "the release preparation replay must pin at least one hook");

  const checkedIn = pinChangelogHooks(scripts, fixtureDay);
  assert.deepEqual(pinChangelogHooks(prepared, fixtureDay), { ...checkedIn, ...releasePinned },
    "prepared hooks must stay selected and keep the release day");
});

test("the launcher accepts changelog hooks pinned by release preparation", async (t) => {
  const fixture = mkdtempSync(join(tmpdir(), "pm-slack-pinned-changelog-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
  const pinned = pinChangelogHooks(scripts, fixtureDay);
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
    const { failures, notes } = verify(fixture, today);
    assert.deepEqual(failures, [], failures.join("\n"));
    // The audit reports a count, not names. This fixture has one invocation per hook.
    const expectedAudit = `ok - package.json: ${Object.keys(pinned).length} generator invocation(s),`;
    assert.ok(notes.some((note) => note.startsWith(expectedAudit)), notes.join("\n"));
  });
});
