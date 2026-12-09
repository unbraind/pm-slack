/** Exercise one captured package artifact through five real host installation shapes, isolated from ambient config and credentials. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { decode } from "@toon-format/toon";
import { withObservationalOutbox } from "../test/helpers/observational-outbox-scenario.ts";
import { SlackOutbox, slackDestination } from "../outbox.ts";
import type { DestinationMigrationReport } from "../destination-migration.ts";

import { artifactDigest, capturePackage, host, packedHosts, packedEnvironment, packedRun, runPackedProbe } from "./packed-acceptance.ts";

const root = resolve(import.meta.dirname, "..");
const directory = mkdtempSync(join(tmpdir(), "slack-packed-migration-"));
const childEnv = packedEnvironment(directory);
const run = packedRun(childEnv, 4 * 1024 * 1024);

try {
  const { artifact, digest: sha256, extracted, files } = capturePackage(run, directory);
  for (const path of ["dist/index.js", "dist/outbox.js", "dist/destination-migration.js", "docs/destination-migration-example.md"]) assert.ok(files.some((file) => file.path === path));
  for (const { shape, workspace, command, lead, pm } of packedHosts(run, childEnv, directory, extracted, "packed-migration")) {
    childEnv.PM_SLACK_WEBHOOK = "http://127.0.0.1:1/old";
    childEnv.PM_SLACK_ROUTES = JSON.stringify([{ match: "close", webhook: "http://127.0.0.1:1/new" }]);
    pm(["slack", "outbox", "--action", "enable"]);
    pm(["slack", "migrate", "--action", "bind", "--alias", "old", "--route", "default", "--binding-revision", "0"]);
    pm(["slack", "migrate", "--action", "bind", "--alias", "new", "--route", "close", "--binding-revision", "1"]);
    const box = new SlackOutbox(join(workspace, ".agents", "pm"));
    try {
      const originalKey = box.enqueue({ item: "packed-event", event: "close", revision: "packed-r1", destination: slackDestination(childEnv.PM_SLACK_WEBHOOK), payload: { text: "Packed migration event" }, priority: 1 });
      const preview = JSON.parse(pm(["slack", "migrate", "--from", "old", "--to", "new"])) as DestinationMigrationReport;
      assert.equal(preview.counts.movable, 1);
      const args = ["slack", "migrate", "--action", "apply", "--from", "old", "--to", "new", "--binding-revision", String(preview.binding_revision), "--plan-revision", preview.plan_revision!];
      const applied = JSON.parse(pm(args)) as DestinationMigrationReport;
      assert.equal(applied.counts.moved, 1);
      assert.equal((JSON.parse(pm(args)) as DestinationMigrationReport).status, "already_applied");
      assert.equal(box.status().rows.length, 1);
      assert.equal(box.planCoalescing().notifications[0]!.destination, slackDestination("http://127.0.0.1:1/new"));
      box.resolve(originalKey, "skip");
    } finally { box.close(); }
    // Execute the captured artifact's native outbox, rather than the checkout's implementation.
    const code = `import {SlackOutbox,migrateSlackDestinations,slackDestination} from ${JSON.stringify(pathToFileURL(join(extracted, "package", "dist", "outbox.js")).href)};
import {assertMigrationDestinationHold} from ${JSON.stringify(pathToFileURL(join(root, "test", "helpers", "destination-hold-scenario.ts")).href)};
import {seedObservationalOutbox} from ${JSON.stringify(pathToFileURL(join(root, "test", "helpers", "observational-outbox-scenario.ts")).href)};
const pmRoot=${JSON.stringify(join(workspace, ".agents", "pm"))};const box=new SlackOutbox(pmRoot);
try{for(const kind of ["plain","coalesced-urgent","coalesced-routine"]){await assertMigrationDestinationHold(box,(input)=>migrateSlackDestinations(pmRoot,input),{namespace:"packed-"+kind,source:slackDestination("http://127.0.0.1:1/"+kind+"-source"),target:slackDestination("http://127.0.0.1:1/"+kind+"-target"),coalesced:kind!=="plain",routine:kind==="coalesced-routine"});}}finally{box.close();}
await seedObservationalOutbox(pmRoot,${JSON.stringify(pathToFileURL(join(extracted, "package", "dist", "outbox.js")).href)},slackDestination("http://127.0.0.1:1/old"));`;
    runPackedProbe(run, shape, code, workspace);
    await withObservationalOutbox(join(workspace, ".agents", "pm"), async (unchanged) => {
      for (const args of [["slack", "migrate", "--from", "old", "--to", "new"], ["slack", "migrate", "--action", "bindings"], ["slack", "coalesce"], ["slack", "coalesce", "--action", "receipts"], ["slack", "outbox", "--action", "status"]]) {
        const json = JSON.parse(pm(args)) as unknown; unchanged();
        const toon = decode(run(command, [...lead, ...args], workspace)); unchanged();
        assert.deepEqual(toon, json, "real installed CLI rendering and after-command hooks preserve the same read-only result");
      }
    });
    delete childEnv.PM_SLACK_WEBHOOK; delete childEnv.PM_SLACK_ROUTES;
    console.log(`Packed acceptance: ${shape} passed (migration/replay, three ambiguity holds and ten real CLI read-only lifecycles; zero duplicate receipts or remote posts).`);
  }
  assert.equal(artifactDigest(artifact), sha256);
  console.log(JSON.stringify({ shapes: 5, passed: 5, captured_artifact_hold_scenarios: 15, read_only_cli_lifecycles: 50, package_sha256: sha256, host, remote_posts: 0 }));
} finally { rmSync(directory, { recursive: true, force: true }); }
