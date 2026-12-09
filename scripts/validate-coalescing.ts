/** Read-only public-tracker measurement. Pass an exported tracker root outside git. */
import { historyPatchStatus, historyStatusChanged } from "../routing-explanation.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { readHistoryEntries, verifyHistoryEntries, replayHistoryToTarget } from "@unbrained/pm-cli/sdk";
import { planSlackCoalescing, classifySlackTransition } from "../index.ts";
import type { CoalescingEvent } from "../index.ts";

import { fingerprint, readValidationCorpus } from "./validation-corpus.ts";

const { pmRoot, before, statusRegistry, corpus } = await readValidationCorpus(process.argv[2]);
const events: CoalescingEvent[] = [];
let entries = 0;
let streams = 0;
for (const item of corpus.items) {
  const history = await readHistoryEntries(join(pmRoot, "history", `${item.id}.jsonl`), item.id);
  assert.equal(verifyHistoryEntries(history).ok, true, "Every public stream must verify before measurement.");
  streams += 1;
  let previous: string | undefined;
  for (const [index, entry] of history.entries()) {
    entries += 1;
    const status = historyPatchStatus(entry);
    const prior = previous;
    if (status) previous = status;
    if (!historyStatusChanged(entry, status, prior)) continue;
    const event = classifySlackTransition({ command: entry.op === "create" ? "create" : "update", status, previousStatus: prior }, statusRegistry);
    if (!event) continue;
    const { metadata } = replayHistoryToTarget(history, index);
    const priority = Number(metadata.priority ?? 4);
    events.push({ key: createHash("sha256").update(JSON.stringify([item.id, event, entry.after_hash])).digest("hex"), item: item.id, event, revision: entry.after_hash, destination: "public-validation", at: Date.parse(entry.ts), priority });
  }
}
const now = Math.max(0, ...events.map((event) => event.at)) + 86400000;
const options = { budget: 5, windowMs: 60000, now };
const plan = planSlackCoalescing(events, options);
assert.deepEqual(planSlackCoalescing([...events].reverse(), options), plan);
const rotated = [...events.slice(17), ...events.slice(0, 17)];
assert.deepEqual(planSlackCoalescing(rotated, options), plan);
assert.equal(plan.receipts.length, events.length);
const zero = planSlackCoalescing(events, { ...options, budget: 0 });
assert.equal(zero.notifications.length, plan.urgent);
assert.equal(zero.notifications.every((notification) => notification.urgent), true);
const unrestricted = planSlackCoalescing(events, { ...options, budget: 100 });
assert.equal(fingerprint(pmRoot), before);
console.log(JSON.stringify({ items: corpus.items.length, verified_streams: streams, history_entries: entries, lifecycle_events: events.length,
  window_ms: options.windowMs, routine_budget: options.budget, notifications: plan.notifications.length, urgent_bypass: plan.urgent,
  coalesced_events: plan.coalesced, deferred_events: plan.deferred, waiting_events: plan.waiting,
  manifest_receipts: plan.receipts.length, max_summary_characters: Math.max(0, ...plan.notifications.map((notification) => notification.text.length)),
  budget_100_notifications: unrestricted.notifications.length, budget_100_coalesced_events: unrestricted.coalesced, budget_100_deferred_events: unrestricted.deferred,
  order_variants_equal: 3, zero_budget_urgent_only: true, tracker_bytes_unchanged: true, fingerprint: before }, null, 2));
