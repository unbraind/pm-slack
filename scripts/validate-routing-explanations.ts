/** Measure explanations on an exported read-only public tracker outside git. */
import assert from "node:assert/strict";
import { join } from "node:path";
import https from "node:https";
import http from "node:http";
import { readHistoryEntries } from "@unbrained/pm-cli/sdk";
import { explainSlackRouting, classifySlackTransition } from "../index.ts";
import { historyPatchStatus, slackRoutingToon } from "../routing-explanation.ts";

import { fingerprint, readValidationCorpus } from "./validation-corpus.ts";

const { pmRoot, before, statusRegistry, corpus } = await readValidationCorpus(process.argv[2]);
let networkCalls = 0;
/** Any attempted transport fails the measurement immediately. */
function forbidNetwork(): never { networkCalls += 1; throw new Error("Offline diagnosis attempted transport"); }
https.request = forbidNetwork;
http.request = forbidNetwork;
globalThis.fetch = forbidNetwork;
process.env.PM_SLACK_WEBHOOK = "https://example.invalid/synthetic";
process.env.PM_SLACK_EVENTS = "create,close,block,cancel,open,start,unblock,reopen";
process.env.PM_SLACK_MIN_PRIORITY = "4";
process.env.PM_SLACK_ROUTES = JSON.stringify([{ match: "block", channel: "synthetic" }, { match: "*", channel: "synthetic" }]);
let historyEntries = 0;
let diagnosed = 0;
let urgentPolicies = 0;
let uncertain = 0;
let maxJsonBytes = 0;
let maxToonBytes = 0;
for (const item of corpus.items) {
  const history = await readHistoryEntries(join(pmRoot, "history", `${item.id}.jsonl`), item.id);
  let previous: string | undefined;
  for (const [index, entry] of history.entries()) {
    historyEntries += 1;
    const status = historyPatchStatus(entry);
    const prior = previous;
    if (status) previous = status;
    if (entry.op !== "create" && (!status || status === prior)) continue;
    const event = classifySlackTransition({ command: entry.op === "create" ? "create" : "update", status, previousStatus: prior }, statusRegistry);
    if (!event) continue;
    const report = await explainSlackRouting(pmRoot, { item: item.id, event, revision: entry.after_hash, version: index + 1 });
    assert.deepEqual([...new Set(report.path.map((step) => step.stage))], ["history", "events", "priority", "route", "coalescing", "delivery"]);
    diagnosed += 1;
    if (report.path.some((step) => step.policy.includes("bypasses"))) urgentPolicies += 1;
    if (report.outcome === "uncertain") uncertain += 1;
    maxJsonBytes = Math.max(maxJsonBytes, Buffer.byteLength(JSON.stringify(report)));
    maxToonBytes = Math.max(maxToonBytes, Buffer.byteLength(slackRoutingToon(report)));
  }
}
assert.equal(fingerprint(pmRoot), before);
assert.equal(networkCalls, 0);
console.log(JSON.stringify({ items: corpus.items.length, history_entries: historyEntries, complete_paths: diagnosed, urgent_policies: urgentPolicies,
  uncertain_without_runtime_receipts: uncertain, network_calls: networkCalls, max_json_bytes: maxJsonBytes, max_toon_bytes: maxToonBytes,
  tracker_bytes_unchanged: true, fingerprint: before }, null, 2));
