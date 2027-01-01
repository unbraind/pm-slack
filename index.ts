/**
 * pm-slack — Slack notifications for pm-cli item lifecycle events
 *
 * Two surfaces:
 *   1. afterCommand hook — posts a Slack notification when an item is created,
 *      closed, or blocked (only if PM_SLACK_WEBHOOK is set; otherwise a silent
 *      no-op). The hook catches delivery errors after the item is committed.
 *      An explicitly enabled outbox retains delivery receipts across restarts.
 *   2. `pm slack notify` command — manual posting of a rich Slack Block Kit
 *      message (sections, fields, context) with a plain-text fallback.
 *
 * Env vars:
 *   PM_SLACK_WEBHOOK      (required) Slack incoming webhook URL
 *   PM_SLACK_CHANNEL      (optional) Override channel, e.g. #pm-alerts
 *   PM_SLACK_MIN_PRIORITY (optional) Least urgent priority to notify, 1 to 4 (0=critical, 1=high … 4=minimal), default 1 (critical and high; set 4 for all)
 *   PM_SLACK_EVENTS       (optional) Comma-separated subset of hook events:
 *                                    create,close,block,cancel,open,start,unblock,reopen (default: all).
 *                                    Status-name aliases (e.g. "canceled","in_progress") are accepted.
 *   PM_SLACK_FORMAT       (optional) Default notification format: "blockkit" (default) or "text"
 *   PM_SLACK_ASSIGNEE_MAP (optional) Comma list of "name=slackId" pairs mapping a pm item's
 *                                    assignee to a Slack @mention, e.g. "alice=U123,bob=U456".
 *   PM_SLACK_MENTION_ASSIGNEE (optional) Set to 0/false to disable assignee @mentions even when a map is set
 *                                    (mentions auto-enable in the hook whenever PM_SLACK_ASSIGNEE_MAP is non-empty).
 *   PM_SLACK_ROUTES       (optional) JSON array of routing rules to send specific
 *                                    events/types/statuses to different webhooks/channels.
 *                                    Each rule: { "match": "<selector>", "webhook"?: "...", "channel"?: "..." }
 *                                    Selector forms: an event ("create"|"close"|"block"),
 *                                    "type:<itemType>" (case-insensitive), or "status:<status>".
 *                                    First matching rule wins; unset fields fall back to the defaults.
 */

import type { ExtensionApi, ExtensionModule } from "@unbrained/pm-cli/sdk/authoring";
import https from "node:https";
import type { TLSSocket } from "node:tls";
import { validateSlackWirePayload, slackCompilationToon, SlackCompilationError, SLACK_PAYLOAD_BOUNDS } from "./payload-compilation.ts";
import type { slackCompilationSummary } from "./payload-compilation.ts";
import { runSlackCompilationCommand } from "./payload-command.ts";
export { compileSlackPayload, compileSlackItem, validateSlackWirePayload, SlackCompilationError, SLACK_PAYLOAD_BOUNDS } from "./payload-compilation.ts";
export type { SlackCompilationInput, SlackCompilation, SlackLossReceipt, CompiledSlackPayload, CompiledSlackBlock } from "./payload-compilation.ts";
import { deriveSlackDeliveryOutcome } from "./delivery-evidence.ts";
export { deriveSlackDeliveryOutcome } from "./delivery-evidence.ts";
export type { SlackDeliveryEvidence, SlackDeliveryOutcome } from "./delivery-evidence.ts";
import http from "node:http";
import { createPmCliExpectedError, getActiveExtensionRegistrations, getItemPath, isTimestampLiteral, listMutationEvents, locateItem, readHistorySnapshot, readLocatedItem, readSettings, normalizeStatusInputWithRegistry, replayHistoryToTarget, resolveItemTypeRegistry, resolveRuntimeStatusRegistry, verifyHistoryEntries } from "@unbrained/pm-cli/sdk";
import { readCompleteItems } from "./package-types.ts";
import { existsSync, readdirSync } from "node:fs";
import { SlackOutbox, OutboxError, slackDestination, validateOutboxIntent, readSlackRoutingEvidence, currentOutboxSendContext, migrateSlackDestinations } from "./outbox.ts";
import { destinationMigrationToon } from "./destination-migration.ts";
import type { DestinationMigrationReport } from "./destination-migration.ts";
export { migrateSlackDestinations } from "./outbox.ts";
export type { DestinationMigrationInput, DestinationMigrationReport, DestinationMigrationRow, DestinationBinding } from "./destination-migration.ts";
import type { CoalescingReport, OutboxPayload, OutboxOutcome, OutboxReport, OutboxEvent, OutboxIntent, OutboxRecoveryReport, OutboxSendContext, OutboxRecoveryFailure, OutboxRecoveryFailureReason } from "./outbox.ts";
import { CoalescingError } from "./coalescing.ts";
export { planSlackCoalescing, CoalescingError } from "./coalescing.ts";
export type { CoalescingEvent, CoalescingOptions, CoalescingPlan, CoalescingReceipt, CoalescingDisposition, CoalescedNotification } from "./coalescing.ts";
export type { CoalescingReport } from "./outbox.ts";
export { SlackOutbox, OutboxError, slackDestination } from "./outbox.ts";
export type { OutboxSend, OutboxSendContext, OutboxIntent, OutboxPayload, OutboxReceipt, OutboxReport, OutboxState, OutboxEvent, OutboxOutcome, OutboxRefusalCode, OutboxDecision, OutboxRecoveryFilter, OutboxRecoveryPolicy, OutboxRecoveryReport } from "./outbox.ts";
export type { OutboxRecoveryFailure, OutboxRecoveryFailureReason } from "./outbox.ts";
import { historyPatchStatus, historyStatusChanged, SlackRoutingError, validateSlackRoutingIdentity, slackRoutingToon } from "./routing-explanation.ts";
import type { SlackRoutingIdentity, SlackRoutingExplanation, SlackRoutingStep } from "./routing-explanation.ts";
export { SlackRoutingError } from "./routing-explanation.ts";
export type { SlackRoutingIdentity, SlackRoutingExplanation, SlackRoutingStep } from "./routing-explanation.ts";
import path from "node:path";
import type {
  AfterCommandHookContext,
} from "@unbrained/pm-cli/sdk";


// ---------------------------------------------------------------------------
// EXIT_CODE / CommandError (re-implemented locally)
//
// pm's extension command runtime only treats a thrown error as a cleanly
// handled non-zero exit when the error carries a numeric `exitCode` property.
// A plain `Error` makes the runtime fall through to its "unhandled" path, which
// re-invokes the handler and exits with a generic code.
//
// Installed copies of this package receive a `node_modules/@unbrained/pm-cli`
// link to the exact running host CLI, so the public SDK imports below resolve
// after `pm package install` (npm, GitHub, bundled, or local source); a raw
// standalone entry outside `node_modules` needs that host SDK link created
// before any runtime SDK import. The small expected-error contract is mirrored
// here — instead of importing the SDK's equivalent helper — so the command
// error paths stay declared next to the code that throws them.
// ---------------------------------------------------------------------------

const EXIT_CODE = {
  GENERIC_FAILURE: 1,
  USAGE: 2,
  NOT_FOUND: 3,
} as const;

class CommandError extends Error {
  exitCode: number;
  constructor(message: string, exitCode: number = EXIT_CODE.GENERIC_FAILURE) {
    super(message);
    this.name = "CommandError";
    this.exitCode = exitCode;
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Priority = 0 | 1 | 2 | 3 | 4;

/**
 * Extract a human-readable message from a thrown value.
 *
 * Every throw site in this package produces an `Error` instance
 * (`CommandError`, `SlackHttpError`, or `new Error(…)`), so the `String(err)`
 * fallback is not reached at runtime. It is kept as a defensive guard against
 * a future throw site that violates that invariant, and is exported for test
 * so both arms can be exercised without constructing an unreachable production
 * path.
 *
 * @param err - The value caught in a `catch` block.
 * @returns The error message, or a stringified fallback for non-`Error` values.
 */
function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

interface PmItem {
  id: string;
  title: string;
  type?: string;
  priority?: Priority;
  status?: string;
  // pm emits reason fields in snake_case (close_reason / blocked_reason).
  // camelCase variants are kept for forward-compatibility / defensive reads.
  close_reason?: string;
  blocked_reason?: string;
  closedReason?: string;
  blockedReason?: string;
  // pm stores cancel reasons in close_reason (no dedicated field); cancel_reason
  // variants are read defensively in case a future pm version splits them out.
  cancel_reason?: string;
  cancelReason?: string;
  author?: string;
  // Assignee mapping (Feature 2). pm stores the assignee as a scalar string.
  assignee?: string;
  // Optional URL the item links to (Feature 3). pm has no canonical URL field,
  // so a defensive set of common field names is read; first non-empty wins.
  url?: string;
  github_url?: string;
  githubUrl?: string;
  html_url?: string;
  htmlUrl?: string;
  source_url?: string;
  sourceUrl?: string;
  link?: string;
}

type EventKind = OutboxEvent;

type MessageFormat = "blockkit" | "text" | "custom";

/** A single routing rule parsed from PM_SLACK_ROUTES. */
interface RouteRule {
  /** Raw selector string, e.g. "block", "type:Bug", "status:blocked". */
  match: string;
  webhook?: string;
  channel?: string;
}

/** Resolved destination for a notification after applying routing rules. */
interface RouteTarget {
  webhookUrl: string;
  channel?: string;
}

interface SlackBlock {
  type: string;
  [key: string]: unknown;
}

interface SlackPayload {
  text: string;
  blocks?: SlackBlock[];
  mrkdwn?: boolean;
  channel?: string;
  thread_ts?: string;
}

// ---------------------------------------------------------------------------
// Option helpers
//
// pm normalizes CLI flags to camelCase at runtime (e.g. `--dry-run` becomes
// `dryRun`), so reading only the kebab-case key silently misses the value.
// Read both forms to be robust.
// ---------------------------------------------------------------------------

function camelCase(key: string): string {
  return key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

/**
 * Read a boolean option under both the kebab-case and camelCase spellings.
 *
 * pm normalizes CLI flags to camelCase at runtime, so reading only one key
 * silently misses the value; this tries `key` then its {@link camelCase} form
 * and accepts either a real boolean or a truthy/falsy string (`true`/`1`/`yes`/
 * `on` vs `false`/`0`/`no`/`off`). A missing or unrecognized option resolves to
 * `false` so an unset flag never blocks behavior.
 *
 * @param options - The raw flag record handed to the command.
 * @param key - The flag name, in its kebab-case form (e.g. `dry-run`).
 * @returns The resolved boolean, or `false` when the option is unset.
 */
function readBoolOption(options: Record<string, unknown>, key: string): boolean {
  for (const candidate of [key, camelCase(key)]) {
    const value = options[candidate];
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const v = value.trim().toLowerCase();
      if (v === "true" || v === "1" || v === "yes" || v === "on") return true;
      if (v === "false" || v === "0" || v === "no" || v === "off") return false;
    }
  }
  return false;
}

/**
 * Read a trimmed, non-empty string option under both flag spellings.
 *
 * Like {@link readBoolOption}, this tries the kebab-case and camelCase keys so a
 * value set under either form is found. A blank or whitespace-only value is
 * treated as absent and skipped, so callers can rely on a non-empty return.
 *
 * @param options - The raw flag record handed to the command.
 * @param key - The flag name, in its kebab-case form.
 * @returns The trimmed value, or `undefined` when the option is unset or blank.
 */
function readStrOption(options: Record<string, unknown>, key: string): string | undefined {
  for (const candidate of [key, camelCase(key)]) {
    const value = options[candidate];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Event parsing
// ---------------------------------------------------------------------------

const ALL_EVENTS: EventKind[] = [
  "create",
  "close",
  "block",
  "cancel",
  "open",
  "start",
  "unblock",
  "reopen",
];

/**
 * Friendly aliases accepted in PM_SLACK_EVENTS / `--on` so callers can write the
 * status name they think in (e.g. "canceled"/"cancelled" → cancel,
 * "in_progress" → start). Aliases normalize to a canonical EventKind.
 */
const EVENT_ALIASES: Record<string, EventKind> = {
  created: "create",
  closed: "close",
  done: "close",
  complete: "close",
  completed: "close",
  resolved: "close",
  blocked: "block",
  canceled: "cancel",
  cancelled: "cancel",
  opened: "open",
  in_progress: "start",
  "in-progress": "start",
  started: "start",
  unblocked: "unblock",
  reopened: "reopen",
};

function normalizeEvent(token: string): EventKind | null {
  const t = token.trim().toLowerCase();
  if (ALL_EVENTS.includes(t as EventKind)) return t as EventKind;
  return EVENT_ALIASES[t] ?? null;
}

/**
 * Parse a comma-separated event spec into the set of events to notify on.
 *
 * Each token is normalized via {@link normalizeEvent}, which accepts canonical
 * names and friendly aliases (e.g. `canceled` → cancel, `in_progress` → start).
 * A blank spec, or one whose tokens all fail to normalize, falls back to
 * {@link ALL_EVENTS} so an empty `--on` never disables notifications silently.
 *
 * @param spec - The raw `PM_SLACK_EVENTS` / `--on` value, possibly undefined.
 * @returns The resolved set of event kinds to subscribe to.
 */
function parseEvents(spec: string | undefined): Set<EventKind> {
  if (!spec) return new Set(ALL_EVENTS);
  const parsed = spec
    .split(",")
    .map((e) => normalizeEvent(e))
    .filter((e): e is EventKind => e !== null);
  return parsed.length > 0 ? new Set(parsed) : new Set(ALL_EVENTS);
}

/**
 * The header verb for a notification: the first selected event in
 * {@link ALL_EVENTS} priority order, so `--on close,create` still reads as a
 * create. {@link parseEvents} never returns an empty set, but a `Set` cannot
 * carry non-emptiness in its type, so an empty selection falls back to
 * `create` (the verb `--on` defaults to) instead of being asserted away.
 *
 * @param events - The selected events, normally from {@link parseEvents}.
 * @returns The event whose template heads the message.
 */
function primaryEvent(events: ReadonlySet<EventKind>): EventKind {
  return ALL_EVENTS.find((e) => events.has(e)) ?? "create";
}

// ---------------------------------------------------------------------------
// Format parsing
// ---------------------------------------------------------------------------

const ALL_FORMATS: MessageFormat[] = ["blockkit", "text", "custom"];

/**
 * Normalize a format spec to a known MessageFormat. Accepts a few friendly
 * aliases ("block"/"blocks" → blockkit, "plain"/"txt" → text, "template"/"tmpl"
 * → custom). Falls back to the supplied default when the spec is empty or
 * unrecognized.
 */
function parseFormat(spec: string | undefined, fallback: MessageFormat = "blockkit"): MessageFormat {
  if (!spec) return fallback;
  const v = spec.trim().toLowerCase();
  if (v === "blockkit" || v === "block" || v === "blocks" || v === "rich") return "blockkit";
  if (v === "text" || v === "plain" || v === "txt") return "text";
  if (v === "custom" || v === "template" || v === "tmpl") return "custom";
  return fallback;
}

// ---------------------------------------------------------------------------
// Routing
//
// PM_SLACK_ROUTES is an optional JSON array of rules that send specific events,
// item types, or statuses to a different webhook/channel. Routing is purely
// additive: with no rules configured, behavior is identical to before.
// ---------------------------------------------------------------------------

/**
 * Parse the `PM_SLACK_ROUTES` JSON spec into validated routing rules.
 *
 * Returns an empty list (with a stderr notice) when the spec is missing, blank,
 * not valid JSON, or not an array, so a malformed config disables routing
 * rather than crashing. Each surviving object entry needs at least a `match`
 * selector and one override (`webhook` or `channel`); entries missing both are
 * dropped as meaningless. Routing is additive — an empty list means "behave as
 * before".
 *
 * @param spec - The raw `PM_SLACK_ROUTES` value, possibly undefined.
 * @returns The validated route rules (possibly empty).
 */
function parseRoutes(spec: string | undefined): RouteRule[] {
  if (!spec || !spec.trim()) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(spec);
  } catch {
    console.error("[pm-slack] PM_SLACK_ROUTES is not valid JSON — routing disabled");
    return [];
  }
  if (!Array.isArray(raw)) {
    console.error("[pm-slack] PM_SLACK_ROUTES must be a JSON array — routing disabled");
    return [];
  }
  const rules: RouteRule[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const match = typeof e.match === "string" ? e.match.trim() : "";
    if (!match) continue;
    const webhook = typeof e.webhook === "string" && e.webhook.trim() ? e.webhook.trim() : undefined;
    const channel = typeof e.channel === "string" && e.channel.trim() ? e.channel.trim() : undefined;
    if (!webhook && !channel) continue; // a rule with no override is meaningless
    rules.push({ match, webhook, channel });
  }
  return rules;
}

/** Match only item selectors, leaving event selectors to the caller. */
function matchItemSelector(sel: string, item: PmItem): boolean | undefined {
  if (sel.startsWith("type:")) {
    return (item.type ?? "").toLowerCase() === sel.slice("type:".length).trim();
  }
  if (sel.startsWith("status:")) {
    return (item.status ?? "").toLowerCase() === sel.slice("status:".length).trim();
  }
  return undefined;
}

/**
 * Does a single route rule match this event/item? Selector forms:
 *   - bare event name: "create" | "close" | "block"
 *   - "type:<itemType>"   (case-insensitive on item.type)
 *   - "status:<status>"   (case-insensitive on item.status)
 *   - "*" / "all"         (matches everything — useful as a catch-all)
 */
function ruleMatches(rule: RouteRule, event: EventKind, item: PmItem): boolean {
  const sel = rule.match.toLowerCase();
  if (sel === "*" || sel === "all") return true;
  const match = matchItemSelector(sel, item);
  if (match !== undefined) return match;
  return sel === event;
}

/**
 * Resolve the destination (webhook + channel) for an event/item given the
 * configured routes and the default webhook/channel. First matching rule wins;
 * any field a rule omits falls back to the default. Returns null only when no
 * webhook can be resolved at all.
 */
function selectRoute(
  event: EventKind,
  item: PmItem,
  routes: RouteRule[],
  defaultWebhook: string,
  defaultChannel?: string
): RouteTarget | null {
  for (const rule of routes) {
    if (ruleMatches(rule, event, item)) {
      const webhookUrl = rule.webhook ?? defaultWebhook;
      if (!webhookUrl) return null;
      return { webhookUrl, channel: rule.channel ?? defaultChannel };
    }
  }
  if (!defaultWebhook) return null;
  return { webhookUrl: defaultWebhook, channel: defaultChannel };
}

// ---------------------------------------------------------------------------
// Event filtering (--filter)
//
// The --filter flag accepts a comma-separated list of selector expressions.
// Only events/items matching ALL selectors (AND logic) trigger a notification.
// An empty filter list (flag omitted) matches everything — zero regression.
// Selector forms:
//   "type:<itemType>"   case-insensitive on item.type
//   "status:<status>"  case-insensitive on item.status
//   "event:<event>"     canonical event name or alias
//   bare event name      e.g. "create", "close" (same as event: prefix)
// ---------------------------------------------------------------------------

/** Parse a --filter spec into an array of selector strings. */
function parseFilter(spec: string | undefined): string[] {
  if (!spec || !spec.trim()) return [];
  return spec
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Check if an item/event matches a single filter selector.
 */
function filterMatches(filter: string, event: EventKind, item: PmItem): boolean {
  const sel = filter.toLowerCase();
  const match = matchItemSelector(sel, item);
  if (match !== undefined) return match;
  if (sel.startsWith("event:")) {
    const norm = normalizeEvent(sel.slice("event:".length).trim());
    return norm !== null && norm === event;
  }
  // bare event name — accept canonical names and aliases
  const norm = normalizeEvent(sel);
  return norm !== null && norm === event;
}

/**
 * Check if an item/event matches ALL filter selectors (AND logic). An empty
 * filter list matches everything (no filtering applied).
 */
function matchesFilter(filters: string[], event: EventKind, item: PmItem): boolean {
  if (filters.length === 0) return true;
  return filters.every((f) => filterMatches(f, event, item));
}

// ---------------------------------------------------------------------------
// Channel override (--channel-override)
//
// The --channel-override flag accepts a comma-separated list of
// `event=channel` pairs. When the resolved event matches, the corresponding
// channel is used instead of the default --channel / PM_SLACK_CHANNEL. Event
// tokens accept canonical names and aliases (e.g. "canceled" → cancel).
// ---------------------------------------------------------------------------

/** Parse comma-separated assignments, retaining order and the full right hand side. */
function* parseAssignments(spec: string | undefined): Iterable<[string, string]> {
  if (!spec || !spec.trim()) return;
  for (const pair of spec.split(",")) {
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    yield [pair.slice(0, eq).trim().toLowerCase(), pair.slice(eq + 1).trim()];
  }
}

/** Parse a --channel-override spec into a map of EventKind → channel. */
function parseChannelOverride(spec: string | undefined): Map<EventKind, string> {
  const map = new Map<EventKind, string>();
  for (const [eventToken, channel] of parseAssignments(spec)) {
    if (!channel) continue;
    const event = normalizeEvent(eventToken);
    if (event) map.set(event, channel);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Webhook preflight validation gate
//
// A misconfigured webhook used to fail silently (hook) or deep inside the post
// path. This gate validates the webhook config *before* a posting command runs
// and fails fast with a clear, actionable error. Validation is purely
// syntactic/env-based — NO network calls — so it is cheap and offline-safe.
//
// The gate is shared by `slack notify` and `slack digest` (the Slack-posting
// commands) and is invoked at the handler level so the thrown CommandError
// actually aborts (the SDK swallows errors thrown from registerPreflight). It
// is NOT applied to `slack test` (offline preview) nor to --dry-run previews.
// ---------------------------------------------------------------------------

/**
 * Resolve the effective webhook for a posting command from an explicit
 * `--webhook` flag (highest precedence) or PM_SLACK_WEBHOOK. PM_SLACK_ROUTES
 * may also carry per-rule webhooks; a present route webhook is accepted as a
 * valid source so route-only configurations are not falsely rejected.
 */
function resolveEffectiveWebhook(webhookFlag: string | undefined): {
  webhookUrl: string;
  source: "flag" | "env" | "route" | "none";
} {
  const flag = webhookFlag?.trim();
  if (flag) return { webhookUrl: flag, source: "flag" };

  const env = process.env.PM_SLACK_WEBHOOK?.trim();
  if (env) return { webhookUrl: env, source: "env" };

  // A route rule may supply its own webhook; accept that as a valid source so a
  // routes-only setup passes the gate. The default webhook is then empty and
  // per-event routing resolves the real destination at post time.
  const routes = parseRoutes(process.env.PM_SLACK_ROUTES);
  if (routes.some((r) => r.webhook)) return { webhookUrl: "", source: "route" };

  return { webhookUrl: "", source: "none" };
}

/**
 * The command paths whose preflight this package gates: the ones that actually
 * post to Slack.
 *
 * This is the single source of truth for the preflight scope. It feeds both the
 * `commands` array `registerPreflight` is registered with AND the runtime check
 * inside that override's `run`. Those were two independent string literals
 * holding the same knowledge, which is exactly how a command silently loses its
 * gate: adding a posting command to one literal and not the other leaves the
 * override registered for a path it then declines to act on, or acting on a path
 * it was never scoped to.
 *
 * `slack test` is deliberately absent — it is an offline preview that makes no
 * network call, so gating it on a configured webhook would refuse the one
 * command that exists to work without one.
 */
export const SLACK_POSTING_COMMANDS = ["slack notify", "slack digest"] as const;

/**
 * The command paths this package owns that are deliberately NOT gated.
 *
 * Declared explicitly rather than inferred as "everything not in
 * {@link SLACK_POSTING_COMMANDS}". The difference matters: with an inferred
 * complement, a newly declared command is silently classified as offline and
 * loses its gate with nothing to notice. With both classes named, a command in
 * neither is *unclassified*, which the drift test can and does reject.
 *
 * `slack test` is an offline preview that makes no network call, so gating it on
 * a configured webhook would refuse the one command that exists to work without
 * one.
 */
export const SLACK_OFFLINE_COMMANDS = ["slack test", "slack outbox", "slack coalesce", "slack explain", "slack migrate", "slack compile"] as const;

/**
 * Whether `command` is one this package gates a webhook on.
 *
 * @param command - Normalized (lower-cased) full command path, e.g. `slack notify`.
 * @returns `true` only for a declared posting command.
 */
export function isSlackPostingCommand(command: string): boolean {
  return (SLACK_POSTING_COMMANDS as readonly string[]).includes(command);
}

/**
 * Whether `command` is a declared pm-slack path that is deliberately ungated.
 *
 * @param command - Normalized (lower-cased) full command path.
 * @returns `true` only for a declared offline command.
 */
export function isSlackOfflineCommand(command: string): boolean {
  return (SLACK_OFFLINE_COMMANDS as readonly string[]).includes(command);
}

/**
 * Validate webhook configuration for a Slack-posting command. Throws a
 * CommandError (exit 2 / USAGE) with an actionable message when no webhook is
 * configured or the configured webhook URL is syntactically invalid. Returns
 * silently (pass-through) on a valid config. Performs NO network I/O.
 *
 * `commandLabel` is woven into the message (e.g. "slack digest") so the user
 * sees exactly which command was gated.
 */
function assertWebhookConfigured(webhookFlag: string | undefined, commandLabel: string): void {
  const { webhookUrl, source } = resolveEffectiveWebhook(webhookFlag);

  if (source === "none") {
    throw new CommandError(
      `No Slack webhook configured for \`${commandLabel}\`. ` +
        "Set the PM_SLACK_WEBHOOK environment variable, pass --webhook <url>, " +
        "or configure PM_SLACK_ROUTES with per-rule webhooks. " +
        "Use --dry-run to preview the message without a webhook.",
      EXIT_CODE.USAGE
    );
  }

  // Route-sourced configs have no default URL to validate here (route webhooks
  // are validated lazily at post time); a present URL must be well-formed.
  if (webhookUrl) {
    let parsed: URL;
    try {
      parsed = new URL(webhookUrl);
    } catch {
      throw new CommandError(
        `Slack webhook for \`${commandLabel}\` is not a valid URL ` +
          // The address is the credential, so the message names only where it comes from.
          `(from ${source === "flag" ? "--webhook" : "PM_SLACK_WEBHOOK"}). ` +
          "Expected an https URL, e.g. https://hooks.slack.com/services/...",
        EXIT_CODE.USAGE
      );
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new CommandError(
        `Slack webhook for \`${commandLabel}\` must be an http(s) URL ` +
          `(got protocol "${parsed.protocol}" from ` +
          `${source === "flag" ? "--webhook" : "PM_SLACK_WEBHOOK"}).`,
        EXIT_CODE.USAGE
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Config helpers
// ---------------------------------------------------------------------------

interface SlackConfig {
  webhookUrl: string;
  channel?: string;
  minPriority: Priority;
  events: Set<EventKind>;
  format: MessageFormat;
  routes: RouteRule[];
  assigneeMap: Map<string, string>;
  /** When true, include assignee @mentions in hook notifications by default. */
  mentionAssignee: boolean;
}

// Module-level guard so the "webhook not set" notice is emitted at most ONCE
// per process. The afterCommand hook runs on EVERY pm command, so without this
// guard a webhook-less install would spam stderr on every invocation. Exposed
// via __test__ resets so the once-only behavior is unit-testable.
let warnedWebhookUnset = false;

function warnWebhookUnsetOnce(): void {
  if (warnedWebhookUnset) return;
  warnedWebhookUnset = true;
  console.error("[pm-slack] PM_SLACK_WEBHOOK not set — notifications disabled");
}

/**
 * Assemble the effective {@link SlackConfig} from the pm-slack environment.
 *
 * Reads the webhook, routes, channel, priority floor, event set, format, and
 * assignee-mention map from their env vars. Returns `null` — after emitting the
 * once-per-process disabled notice via {@link warnWebhookUnsetOnce} — when there
 * is no webhook source at all, or when `PM_SLACK_WEBHOOK` is present but not a
 * valid URL; a routes-only setup with no default webhook is accepted. Mentions
 * auto-enable whenever a non-empty mention map is present unless explicitly
 * turned off.
 *
 * @returns The resolved config, or `null` when notifications are disabled.
 */
function loadConfig(): SlackConfig | null {
  const webhookUrl = process.env.PM_SLACK_WEBHOOK ?? "";
  const routes = parseRoutes(process.env.PM_SLACK_ROUTES);

  // A default webhook is not strictly required if routing rules carry their own
  // webhook(s); only bail out when there is no webhook source at all.
  const routesHaveWebhook = routes.some((r) => r.webhook);
  if (!webhookUrl && !routesHaveWebhook) {
    // Emit the "disabled" notice at most once per process (de-spam): the hook
    // fires on every command, so repeating this on each one is noisy for any
    // install without a webhook configured.
    warnWebhookUnsetOnce();
    return null;
  }

  // Validate the default URL when present (route webhooks are validated lazily).
  if (webhookUrl) {
    try {
      new URL(webhookUrl);
    } catch {
      console.error("[pm-slack] PM_SLACK_WEBHOOK is not a valid URL — notifications disabled");
      return null;
    }
  }

  const channel = process.env.PM_SLACK_CHANNEL?.trim() || undefined;

  const rawPriority = parseInt(process.env.PM_SLACK_MIN_PRIORITY ?? "1", 10);
  const minPriority: Priority =
    rawPriority >= 1 && rawPriority <= 4 ? (rawPriority as Priority) : 1;

  const events = parseEvents(process.env.PM_SLACK_EVENTS);
  const format = parseFormat(process.env.PM_SLACK_FORMAT);
  // Hook map comes from env only (no per-command flag in the hook path).
  // PM_SLACK_MENTION_MAP is an alias/overlay of PM_SLACK_ASSIGNEE_MAP.
  const assigneeMap = buildMentionMap(undefined);
  // Mentions are auto-enabled in the hook whenever a non-empty map is present;
  // PM_SLACK_MENTION_ASSIGNEE=0/false can force them off even with a map.
  const mentionEnv = (process.env.PM_SLACK_MENTION_ASSIGNEE ?? "").trim().toLowerCase();
  const mentionAssignee =
    mentionEnv === "0" || mentionEnv === "false" || mentionEnv === "no" || mentionEnv === "off"
      ? false
      : assigneeMap.size > 0;

  return { webhookUrl, channel, minPriority, events, format, routes, assigneeMap, mentionAssignee };
}

// ---------------------------------------------------------------------------
// Priority helpers
// ---------------------------------------------------------------------------

/** The names that pm uses for its priorities. */
const PRIORITY_LABELS: Record<Priority, string> = {
  0: "critical",
  1: "high",
  2: "medium",
  3: "low",
  4: "minimal",
};

function priorityLabel(p: Priority | undefined): string {
  return p !== undefined ? PRIORITY_LABELS[p] ?? "unknown" : "unknown";
}

function meetsMinPriority(item: PmItem, minPriority: Priority): boolean {
  // Lower number = higher priority; 0 = critical
  if (item.priority === undefined) return true; // unknown priority always passes
  return item.priority <= minPriority;
}

// ---------------------------------------------------------------------------
// Assignee → Slack @mention mapping
//
// PM_SLACK_ASSIGNEE_MAP maps a pm item's assignee to a Slack user/group id so
// notifications can @-mention the responsible person. Format is a comma-list of
// `name=id` pairs, e.g. PM_SLACK_ASSIGNEE_MAP="alice=U123,bob=U456". Slack
// renders <@U123> as a user mention and <!subteam^S123> for groups; we accept a
// raw id (wrapped as <@id>) or a pre-wrapped token (kept verbatim). Mapping is
// opt-in and additive — when unset, output is byte-identical to before.
// ---------------------------------------------------------------------------

/** Parse PM_SLACK_ASSIGNEE_MAP into a case-insensitive name→id lookup. */
function parseAssigneeMap(spec: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const [name, id] of parseAssignments(spec)) {
    if (name && id) map.set(name, id);
  }
  return map;
}

/**
 * Format a mapped value into a ready-to-embed Slack mention token. Accepts:
 *   - a pre-wrapped token (`<@U123>`, `<!subteam^S123>`) — used verbatim,
 *   - a plain `@handle` (e.g. `@alice`) — kept verbatim (Slack resolves the
 *     human-readable handle in mrkdwn),
 *   - a raw Slack user/group id (`U123`) — wrapped as `<@U123>`.
 */
function formatMention(value: string): string {
  const v = value.trim();
  if (v.startsWith("<") || v.startsWith("@")) return v;
  return `<@${v}>`;
}

/**
 * Resolve an item's assignee to a Slack mention token using the map. Returns a
 * ready-to-embed mention string (e.g. `<@U123>`) or undefined when there's no
 * assignee or no mapping. See {@link formatMention} for accepted value forms.
 */
function resolveAssigneeMention(item: PmItem, map: Map<string, string>): string | undefined {
  const assignee = item.assignee?.trim();
  if (!assignee || map.size === 0) return undefined;
  const id = map.get(assignee.toLowerCase());
  if (!id) return undefined;
  return formatMention(id);
}

/**
 * Build the effective mention map for a command by layering, in increasing
 * precedence: PM_SLACK_ASSIGNEE_MAP (env) < PM_SLACK_MENTION_MAP (env) <
 * `--mention-map` (flag). Later sources override earlier ones for the same
 * name. With no map source set at all, the result is empty (output unchanged).
 */
/**
 * Build the layered mention map. Sources merge in increasing precedence:
 * `PM_SLACK_ASSIGNEE_MAP` < `PM_SLACK_MENTION_MAP` < `--mention-map` (flagSpec).
 * The env values are taken as parameters (defaulting to `process.env`) so the
 * function is pure and unit-testable without mutating global state.
 */
function buildMentionMap(
  flagSpec: string | undefined,
  env: { assigneeMap?: string; mentionMap?: string } = {
    assigneeMap: process.env.PM_SLACK_ASSIGNEE_MAP,
    mentionMap: process.env.PM_SLACK_MENTION_MAP,
  },
): Map<string, string> {
  const merged = new Map<string, string>();
  for (const spec of [env.assigneeMap, env.mentionMap, flagSpec]) {
    for (const [name, id] of parseAssigneeMap(spec)) merged.set(name, id);
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Item URL extraction (for Block Kit action buttons)
//
// pm has no canonical URL field, so read a defensive set of common field names
// off the item; the first valid http(s) URL wins. Used to render an "Open item"
// / "View on GitHub" action button in the Block Kit notification (Feature 3).
// ---------------------------------------------------------------------------

/**
 * Type guard: whether a value is a non-empty `http` or `https` URL string.
 *
 * Used to validate caller-supplied item links before they reach a Block Kit
 * action button. Parsing through `URL` (rather than a prefix check) rejects
 * malformed strings and non-web schemes; the narrowing return lets the caller
 * treat the value as a string without a further cast.
 *
 * @param value - The candidate field value from an item or flag.
 * @returns True when `value` parses to an http(s) URL (narrowed to `string`).
 */
function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const v = value.trim();
  if (!v) return false;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** Resolve a primary URL for the item, plus whether it points at GitHub. */
function resolveItemUrl(item: PmItem, override?: string): { url: string; isGithub: boolean } | undefined {
  const candidates = [
    override,
    item.github_url,
    item.githubUrl,
    item.html_url,
    item.htmlUrl,
    item.url,
    item.source_url,
    item.sourceUrl,
    item.link,
  ];
  for (const c of candidates) {
    if (isHttpUrl(c)) {
      const url = c.trim();
      return { url, isGithub: /(^|\.)github\.com$/i.test(new URL(url).hostname) };
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Plain-text message formatting (fallback)
// ---------------------------------------------------------------------------

function itemTypeLabel(item: PmItem): string {
  return item.type ?? "Item";
}

const EVENT_META: Record<EventKind, { verb: string; emoji: string }> = {
  create: { verb: "created", emoji: "🆕" },
  close: { verb: "closed", emoji: "✅" },
  block: { verb: "is blocked", emoji: "🚫" },
  cancel: { verb: "canceled", emoji: "🛑" },
  open: { verb: "opened", emoji: "📂" },
  start: { verb: "started", emoji: "🔄" },
  unblock: { verb: "unblocked", emoji: "🔓" },
  reopen: { verb: "reopened", emoji: "♻️" },
};

/**
 * Extract the human-readable reason for a terminal or blocking transition.
 *
 * `close` reads `close_reason`/`closedReason`; `cancel` honors a dedicated
 * `cancel_reason` first but falls back to `close_reason` (pm persists the cancel
 * reason there today); `block` reads `blocked_reason`/`blockedReason`. Other
 * events carry no reason and return `undefined`. Whitespace is trimmed and an
 * empty reason collapses to `undefined`.
 *
 * @param item - The item the event applies to.
 * @param event - The lifecycle event kind.
 * @returns The trimmed reason, or `undefined` when none applies.
 */
function eventReason(item: PmItem, event: EventKind): string | undefined {
  if (event === "close") {
    return item.close_reason?.trim() || item.closedReason?.trim() || undefined;
  }
  if (event === "cancel") {
    // pm persists the cancel reason in close_reason; honor a dedicated
    // cancel_reason first if a future pm version introduces one.
    return (
      item.cancel_reason?.trim() ||
      item.cancelReason?.trim() ||
      item.close_reason?.trim() ||
      item.closedReason?.trim() ||
      undefined
    );
  }
  if (event === "block") {
    return item.blocked_reason?.trim() || item.blockedReason?.trim() || undefined;
  }
  return undefined;
}

/**
 * Keep the texts of an item from being read as Slack markup. Slack takes `<…>` as a link or a mention, so a title with
 * `<!channel>` would notify everybody and `List<T>` would lose its `<T>`. Mentions come from the mention map instead.
 * A `plain_text` object needs the text as it is. With `titleMarkup`, the title is a line that somebody wrote as markup.
 */
function itemForMrkdwn<T extends object>(item: T, titleMarkup?: boolean): T {
  return Object.fromEntries(Object.entries(item).map(([key, value]) => [key, typeof value === "string" && !(titleMarkup === true && key === "title")
    ? value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") : value])) as T;
}

/**
 * Build the plain-text (mrkdwn) Slack message for a single item event.
 *
 * Composes a one-line header from the item type, title, and the event's verb
 * and emoji, then appends a detail line that depends on the event: priority and
 * author for creations, the {@link eventReason} for terminal/blocked events, or
 * status and assignee for plain transitions. An optional assignee mention and
 * channel tag are appended when supplied. This is both the standalone `text`
 * format and the Block Kit fallback produced by {@link buildItemBlockKit}.
 *
 * @param item - The item the event applies to, with its texts ready for markup (see {@link fitMessage}).
 * @param event - The lifecycle event kind.
 * @param channel - Optional resolved channel, echoed as an italic footer line.
 * @param mention - Optional pre-resolved assignee mention token.
 * @returns The composed mrkdwn message string.
 */
function buildTextMessage(item: PmItem, event: EventKind, channel?: string, mention?: string): string {
  const type = itemTypeLabel(item);
  const meta = EVENT_META[event];
  let msg = `*[${type}]* ${item.title} ${meta.verb} ${meta.emoji}`;

  if (event === "create") {
    msg += `\nPriority: ${priorityLabel(item.priority)} • Type: ${type} • By: ${item.author ?? "unknown"}`;
  } else if (event === "close" || event === "cancel" || event === "block") {
    // Terminal/blocked transitions carry a reason field.
    msg += `\nReason: ${eventReason(item, event) ?? "no reason given"}`;
  } else {
    // Status transitions without a reason (open/start/unblock/reopen).
    msg += `\nStatus: ${item.status ?? meta.verb}${item.assignee ? ` • Assignee: ${item.assignee}` : ""}`;
  }

  if (mention) msg += `\nAssignee: ${mention}`;
  if (channel) msg += `\n_Channel: ${channel}_`;
  return msg;
}

// ---------------------------------------------------------------------------
// Custom template message formatting
//
// When --format custom is used, the caller supplies a --template string with
// {placeholder} tokens that are replaced from the item/event context. This
// produces a plain-text (mrkdwn) payload with no Block Kit blocks, giving full
// control over message layout for channels or integrations that need a
// specific format. Unknown placeholders are left as-is (e.g. "{unknown}") so
// typos are visible rather than silently dropped.
// ---------------------------------------------------------------------------

/** Supported template placeholders mapped to their source values. */
function templateReplacements(item: PmItem, event: EventKind, opts: BlockKitOptions): Record<string, string> {
  const meta = EVENT_META[event];
  return {
    title: item.title ?? "",
    id: item.id ?? "",
    event: meta.verb,
    type: itemTypeLabel(item),
    status: item.status ?? meta.verb,
    priority: priorityLabel(item.priority),
    assignee: item.assignee ?? "",
    mention: opts.mention ?? "",
    reason: eventReason(item, event) ?? "",
    channel: opts.channel ?? "",
    emoji: meta.emoji,
    author: item.author ?? "",
  };
}

/**
 * Render a custom template by replacing {placeholder} tokens with values
 * from the item/event context. Unknown tokens are kept verbatim so typos are
 * visible. Returns the rendered string.
 */
function buildCustomMessage(item: PmItem, event: EventKind, template: string, opts: BlockKitOptions = {}): string {
  const replacements = templateReplacements(item, event, opts);
  return template.replace(/\{(\w+)\}/g, (_, key: string) => replacements[key] ?? `{${key}}`);
}

// ---------------------------------------------------------------------------
// Block Kit rendering
//
// Build a Slack Block Kit `blocks` array (header + section with fields +
// optional reason section + context footer) and a plain-text `fallback` Slack
// renders in notifications and old clients.
// ---------------------------------------------------------------------------

/**
 * Slack Block Kit hard limits. A block exceeding these causes Slack to reject
 * the ENTIRE message with HTTP 400, so any caller-controlled text (note, close
 * reason, title/header, digest item lists) must be capped before it is sent.
 * @see https://api.slack.com/reference/block-kit/blocks
 */
const SLACK_SECTION_TEXT_MAX = 3000; // section.text.text
/**
 * `section.fields[].text` has its OWN, smaller cap than `section.text.text`:
 * 2,000 characters per field, not 3,000. Conflating the two silently allows a
 * 2,001–3,000 character field through, and Slack then rejects the whole message
 * with HTTP 400 — the exact failure the section cap exists to prevent.
 * @see https://docs.slack.dev/reference/block-kit/blocks/section-block/
 */
const SLACK_SECTION_FIELD_TEXT_MAX = 2000;
/** `section.fields` accepts at most 10 entries; an 11th rejects the message. */
const SLACK_SECTION_FIELDS_MAX = 10;
const SLACK_HEADER_TEXT_MAX = 150; // header.text.text (plain_text)

/**
 * Truncate `text` to at most `max` characters, appending an ellipsis ("…") when
 * cut so the truncation is visible rather than silently dropped or rejected. The
 * ellipsis counts toward the limit, so the result is always <= `max`. Returns
 * the input unchanged when it already fits (zero regression for normal content).
 *
 * The cap is enforced on UTF-16 length (`String.length`, what Slack measures),
 * so the result is always `<= max` units — but the cut is made on a code-point
 * boundary (iterating with `for…of`), so a surrogate pair (emoji / non-BMP
 * char) at the boundary is never sliced in half into a malformed string Slack
 * would reject. This is conservative: if a multi-unit char doesn't fully fit in
 * the remaining budget it is dropped rather than split.
 */
function truncate(text: string, max: number): string {
  if (max <= 0) return "";
  if (text.length <= max) return text;
  if (max === 1) return "…";
  const budget = max - 1; // reserve one UTF-16 unit for the "…"
  let out = "";
  for (const ch of text) { // `for…of` iterates whole code points
    if (out.length + ch.length > budget) break;
    out += ch;
  }
  return out + "…";
}

/** Truncate markup without leaving half of an escaped character such as `&lt;` before the ellipsis. */
function truncateMrkdwn(text: string, max: number): string {
  const cut = truncate(text, max);
  return cut === text ? text : cut.replace(/&[a-z]*…$/, "…");
}

/**
 * Render a message with the texts of its items escaped. Escaping makes texts longer. When only that makes a message too
 * long, the texts of the items get shorter, and not the end of the message, where the mention and the note are.
 * A message that is too long without escaping is left alone, so it is refused as before and not cut in silence.
 */
function fitMessage(render: (show: <T extends object>(item: T) => T) => string, titleMarkup = false): string {
  const { text: max } = SLACK_PAYLOAD_BOUNDS;
  const full = render((item) => itemForMrkdwn(item, titleMarkup));
  if (full.length <= max || render((item) => item).length > max) return full;
  // Half an id names nothing, and a title from --text may contain a link.
  const whole = new Set(titleMarkup ? ["id", "title"] : ["id"]);
  for (const cap of [1600, 800, 400, 200, 100, 50, 20, 10, 5]) {
    const shorter = render((item) => itemForMrkdwn(Object.fromEntries(Object.entries(item)
      .map(([key, value]) => [key, typeof value === "string" && !whole.has(key) ? truncate(value, cap) : value])) as typeof item, titleMarkup));
    if (shorter.length <= max) return shorter;
  }
  return full;
}

/**
 * Build a `section.fields` array that Slack will accept.
 *
 * Each entry is capped AFTER formatting, because the label, the newline and the
 * interpolated value all count toward the 2,000-character field budget — capping
 * only the value would let `*Assignee:*\n` push the formatted result over. The
 * array is also capped at 10 entries, Slack's hard maximum.
 *
 * Every caller-controlled string reaching a field (`item.id`, `item.status`,
 * `item.author`, `item.assignee`, `opts.mention`, digest counts) passes through
 * here, so no field can individually reject the message.
 */
function sectionFields(texts: string[]): { type: "mrkdwn"; text: string }[] {
  return texts
    .slice(0, SLACK_SECTION_FIELDS_MAX)
    .map((text) => ({ type: "mrkdwn" as const, text: truncateMrkdwn(text, SLACK_SECTION_FIELD_TEXT_MAX) }));
}

interface BlockKitOptions {
  channel?: string;
  /** Extra free-form body appended as a section (e.g. from `--text`). */
  note?: string;
  /** The title is the first line of `--text`, which its author writes as markup. */
  titleMarkup?: boolean;
  /** Pre-resolved Slack mention token for the assignee (e.g. `<@U123>`). */
  mention?: string;
  /** Resolved item/GitHub URL for an action button. */
  link?: { url: string; isGithub: boolean };
  /** Custom template string used when format is "custom". */
  template?: string;
}

/**
 * Build the Slack Block Kit blocks (plus a plain-text fallback) for an item event.
 *
 * Lays out a header, a two-column field grid (item id, type, event, priority,
 * status, author, assignee/mention), an optional reason or note section, an
 * optional "Open item"/"View on GitHub" action button when a link resolves, and
 * a context footer. Every caller-controlled string is capped through
 * {@link truncate} so no block can exceed Slack's limits and reject the message.
 * The fallback mirrors {@link buildTextMessage}.
 *
 * @param source - The item the event applies to; its texts are escaped here.
 * @param event - The lifecycle event kind.
 * @param opts - Optional channel, note, mention, link, and template overrides.
 * @returns The `blocks` array and the plain-text fallback string.
 */
function buildItemBlockKit(
  source: PmItem,
  event: EventKind,
  opts: BlockKitOptions = {}
): { blocks: SlackBlock[]; fallback: string } {
  const item = itemForMrkdwn(source, opts.titleMarkup);
  const type = itemTypeLabel(item);
  const meta = EVENT_META[event];
  const blocks: SlackBlock[] = [];

  blocks.push({
    type: "header",
    text: {
      type: "plain_text",
      text: truncate(`${meta.emoji} ${source.title}`, SLACK_HEADER_TEXT_MAX),
      emoji: true,
    },
  });

  // Fields section: a 2-column grid of mrkdwn key/value pairs.
  const fieldTexts: string[] = [
    `*Item:*\n${item.id}`,
    `*Type:*\n${type}`,
    `*Event:*\n${meta.verb}`,
    `*Priority:*\n${priorityLabel(item.priority)}`,
  ];
  if (item.status) fieldTexts.push(`*Status:*\n${item.status}`);
  if (item.author) fieldTexts.push(`*By:*\n${item.author}`);
  // Assignee mention (Feature 2): show the @mention when mapped, else the raw
  // assignee name so the field is still useful without a configured map.
  if (opts.mention) fieldTexts.push(`*Assignee:*\n${opts.mention}`);
  else if (item.assignee) fieldTexts.push(`*Assignee:*\n${item.assignee}`);
  blocks.push({ type: "section", fields: sectionFields(fieldTexts) });

  const reason = eventReason(item, event);
  if (reason) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: truncateMrkdwn(`*Reason:* ${reason}`, SLACK_SECTION_TEXT_MAX) },
    });
  }

  if (opts.note) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: truncate(opts.note, SLACK_SECTION_TEXT_MAX) },
    });
  }

  // Action buttons (Feature 3): a link button to the item / GitHub URL when one
  // is present on the item. Block Kit "actions" with a url-bearing button needs
  // no interactivity backend — it opens the URL directly. Plain-text path is
  // unaffected (this only runs for the blockkit format).
  if (opts.link) {
    const label = opts.link.isGithub ? "View on GitHub" : "Open item";
    blocks.push({
      type: "actions",
      elements: [
        {
          type: "button",
          text: { type: "plain_text", text: label, emoji: true },
          url: opts.link.url,
          action_id: opts.link.isGithub ? "pm_slack_open_github" : "pm_slack_open_item",
        },
      ],
    });
  }

  const footerBits = [
    `pm item ${item.id} ${meta.verb}`,
    opts.channel ? `channel ${opts.channel}` : null,
  ].filter(Boolean);
  blocks.push({
    type: "context",
    elements: [{ type: "mrkdwn", text: `🤖 pm-slack · ${footerBits.join(" · ")}` }],
  });

  const fallback = fitMessage((show) => buildTextMessage(show(source), event, opts.channel, opts.mention), opts.titleMarkup);
  return { blocks, fallback };
}

/**
 * Build a ready-to-post SlackPayload for an item event in the requested format.
 * - "blockkit": rich Block Kit blocks + plain-text fallback in `text`.
 * - "text":     plain mrkdwn only (no `blocks`), for minimal/legacy channels.
 */
function buildItemPayload(
  item: PmItem,
  event: EventKind,
  format: MessageFormat,
  opts: BlockKitOptions = {}
): SlackPayload {
  const template = opts.template ?? process.env.PM_SLACK_TEMPLATE;
  const custom = format === "custom" && template;
  if (custom || format === "text") {
    const note = opts.note?.trim() ? `\n${opts.note.trim()}` : "";
    const body = fitMessage((show) => (custom ? buildCustomMessage(show(item), event, custom, opts)
      : buildTextMessage(show(item), event, opts.channel, opts.mention)) + note, opts.titleMarkup);
    return { text: body, mrkdwn: true, ...(opts.channel ? { channel: opts.channel } : {}) };
  }
  const { blocks, fallback } = buildItemBlockKit(item, event, opts);
  return {
    text: fallback,
    blocks,
    mrkdwn: true,
    ...(opts.channel ? { channel: opts.channel } : {}),
  };
}

// ---------------------------------------------------------------------------
// Slack HTTP POST
// ---------------------------------------------------------------------------

/**
 * Upper bound on how long a single retry may sleep, in milliseconds.
 *
 * The exponential fallback is already bounded, but a server-supplied
 * `Retry-After` was not — so the delay we control was capped and the delay a
 * remote controls was not, which is exactly backwards. A response carrying
 * `Retry-After: 99999999` would otherwise park the process for weeks. Slack's
 * real rate-limit windows are seconds to a couple of minutes, so a two-minute
 * ceiling never truncates a legitimate wait.
 */
const SLACK_MAX_RETRY_DELAY_MS = 120_000;

/**
 * Resolve after at most {@link SLACK_MAX_RETRY_DELAY_MS} milliseconds.
 *
 * `setTimeout` accepts any non-negative number, so a helper that forwards its
 * argument unchanged lets a server-controlled value — or any future caller —
 * park the process for arbitrarily long. That is the resource-exhaustion path
 * CodeQL anchors on this helper, and it is why the earlier `Retry-After` clamp
 * did not close it: that clamp sits at one call site, while the reachable path
 * the query describes is the helper's own unbounded parameter, which every
 * other caller can still reach.
 *
 * The bound is therefore applied here, at the anchor. It is written as an
 * explicit comparison against a single named ceiling rather than as nested
 * `Math` calls so the bound is legible at the point of use, and it reads the
 * same {@link SLACK_MAX_RETRY_DELAY_MS} the retry policy uses rather than a
 * second constant of its own — two ceilings governing one retry path would
 * drift the moment either were updated alone.
 *
 * `ms` is also floored at zero, and the comparison is ordered so `NaN` takes
 * the floor rather than falling through: every comparison against `NaN` is
 * false, so a `NaN` delay lands on 0 instead of being coerced silently.
 *
 * @param ms - Requested delay in milliseconds; any value, from any caller.
 * @returns A promise resolving after a delay in `[0, SLACK_MAX_RETRY_DELAY_MS]`.
 */
const sleep = (ms: number): Promise<void> => {
  const bounded = ms > SLACK_MAX_RETRY_DELAY_MS ? SLACK_MAX_RETRY_DELAY_MS : ms > 0 ? ms : 0;
  return new Promise((resolve) => { setTimeout(resolve, bounded); });
};

class SlackHttpError extends Error {
  status: number;
  retryAfterMs?: number;
  constructor(status: number, message: string, retryAfterMs?: number) {
    super(message);
    this.name = "SlackHttpError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/** A transport failure carrying whether the client had started writing the POST. */
class SlackTransportError extends Error {
  /** Whether the request failed before any HTTP bytes were handed to the socket. */
  readonly beforeWrite: boolean;

  constructor(message: string, cause: Error, beforeWrite: boolean) {
    super(message, { cause });
    this.beforeWrite = beforeWrite;
  }
}

/** An invalid webhook address detected before opening a request. */
class SlackWebhookConfigurationError extends Error {}

/** Uncertain webhook delivery, corresponding to an ambiguous outbox attempt. */
class SlackUncertainDeliveryError extends Error {
  /** Stable distinction from a confirmed refusal. */
  readonly code = "delivery_uncertain";
  /** Operator guidance shared by direct posts and CLI diagnostics. */
  static readonly guidance = "The message may have arrived. Check the channel before sending it again, or use the outbox for future lifecycle notifications.";

  constructor(cause: unknown) {
    super(`${toErrorMessage(cause)}. ${SlackUncertainDeliveryError.guidance}`, { cause });
  }
}

/**
 * Parse a Slack `Retry-After` header value into a millisecond delay.
 *
 * The header is either a non-negative integer of seconds or an HTTP-date; this
 * returns seconds × 1000 for the numeric form, or the future offset for the
 * date form (clamped at zero so a past date yields "retry now"). An empty,
 * malformed, or negative value yields `undefined`.
 *
 * @param header - The raw `retry-after` header, which Node may give as an array.
 * @returns The delay in milliseconds, or `undefined` when it cannot be parsed.
 */
function parseRetryAfterMs(header: string | string[] | undefined): number | undefined {
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return undefined;
  if (/^\d+$/.test(raw)) return Number(raw) * 1000;

  const now = Date.now();
  let date = raw;
  const legacy = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d{2})-([A-Z][a-z]{2})-(\d{2}) (\d{2}:\d{2}:\d{2}) GMT$/.exec(raw);
  if (legacy) {
    const [, weekday, day, month, year, time] = legacy;
    // RFC 9110 interprets a two-digit year in the century ending 50 years from now.
    const cutoff = new Date(now);
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() + 50);
    let fullYear = Math.floor(cutoff.getUTCFullYear() / 100) * 100 + Number(year);
    if (Date.parse(`${day} ${month} ${fullYear} ${time} GMT`) > cutoff.getTime()) fullYear -= 100;
    date = `${weekday.slice(0, 3)}, ${day} ${month} ${fullYear} ${time} GMT`;
  } else {
    const asctime = /^([A-Z][a-z]{2}) ([A-Z][a-z]{2}) ( \d|\d{2}) (\d{2}:\d{2}:\d{2}) (\d{4})$/.exec(raw);
    if (asctime) {
      const [, weekday, month, day, time, year] = asctime;
      date = `${weekday}, ${day.trimStart().padStart(2, "0")} ${month} ${year} ${time} GMT`;
    }
  }
  const parsed = new Date(date);
  const dateMs = parsed.getTime();
  // Date parsing alone also accepts invalid HTTP fields such as "May 4" and rolls over invalid days.
  if (Number.isNaN(dateMs) || parsed.toUTCString() !== date) return undefined;
  return Math.max(0, dateMs - now);
}



function slackRetryDelayMs(attempt: number, retryAfterMs?: number): number {
  if (retryAfterMs !== undefined) return Math.min(SLACK_MAX_RETRY_DELAY_MS, retryAfterMs);
  return Math.min(8000, 500 * 2 ** attempt);
}

/**
 * POST a single payload to a Slack webhook URL, with no retry.
 *
 * Opens the request with the stdlib http/https module chosen by the URL scheme,
 * sends a JSON body with a 10-second timeout, and resolves on a 2xx response.
 * A non-2xx status rejects with a {@link SlackHttpError} carrying the status, a
 * snippet of the body, and the parsed `Retry-After`. Transport errors retain
 * the socket cause and whether the client had started writing the POST.
 * The single attempt is the building block {@link postToSlack} retries around.
 *
 * @param webhookUrl - The Slack incoming-webhook URL to post to.
 * @param payload - The Slack message payload to JSON-encode and send.
 * @returns Resolves once Slack acknowledges the post with a 2xx status.
 */
function postToSlackOnce(webhookUrl: string, payload: SlackPayload, dispatched?: () => void, confirmed?: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    validateSlackWirePayload(payload);
    const body = JSON.stringify(payload);
    const parsed = URL.parse(webhookUrl);
    if (!parsed) throw new SlackWebhookConfigurationError("Invalid URL");

    const options: http.RequestOptions = {
      hostname: parsed.hostname,
      port: parsed.port ? parseInt(parsed.port, 10) : parsed.protocol === "http:" ? 80 : 443,
      path: parsed.pathname + parsed.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
      },
    };

    const secure = parsed.protocol !== "http:";
    const request = secure ? https.request : http.request;
    const proof = currentOutboxSendContext();
    (dispatched ?? proof?.requestDispatched)?.();
    let writing = false;
    const req = request(options, (res) => {
      let data = "";
      res.on("data", (chunk: Buffer) => {
        data += chunk.toString();
      });
      res.on("error", (err: Error) => {
        reject(new SlackTransportError(`Slack webhook response failed: ${err.message}`, err, false));
      });
      res.on("end", () => {
        // A ClientRequest response always carries statusCode; the `undefined`
        // in IncomingMessage's type exists only for server-side requests.
        const status = res.statusCode as number;
        if (status >= 200 && status < 300) {
          try { (confirmed ?? proof?.responseConfirmed)?.(); resolve(); } catch (error) { reject(error); }
        } else {
          reject(new SlackHttpError(
            status,
            `Slack webhook returned HTTP ${status}: ${data.slice(0, 200)}`,
            parseRetryAfterMs(res.headers["retry-after"])
          ));
        }
      });
    });

    const timeout = () => {
      req.destroy(new Error("Slack webhook request timed out after 10s"));
    };
    const connectTimeout = setTimeout(timeout, 10_000);
    req.once("close", () => clearTimeout(connectTimeout));
    req.on("error", (err: Error) => {
      reject(new SlackTransportError(`Slack webhook request failed: ${err.message}`, err, !writing));
    });
    req.setTimeout(10_000, timeout);

    // Keep HTTP bytes off the socket until TCP is connected and TLS is verified.
    // Once end() starts writing, a socket failure cannot prove non-delivery.
    const write = () => {
      clearTimeout(connectTimeout);
      writing = true;
      req.end(body);
    };
    req.once("socket", (socket) => {
      if (secure && !req.reusedSocket && !(socket as TLSSocket).authorized) socket.once("secureConnect", write);
      // A synchronous DNS failure can clear connecting before the socket is assigned.
      else if (!socket.remoteAddress) socket.once("connect", write);
      else write();
    });
  });
}

/**
 * POST a payload to Slack, retrying confirmed non-delivery up to twice.
 *
 * Back off for pre-write transport failures. For rate limits, wait the full
 * Retry-After or surface the refusal when the wait cannot be honored.
 *
 * @param webhookUrl - The Slack incoming-webhook URL to post to.
 * @param payload - The Slack message payload to send.
 * @returns Resolves once a post attempt succeeds.
 */
async function postToSlack(webhookUrl: string, payload: SlackPayload): Promise<void> {
  const maxRetries = 2;
  for (let attempt = 0; ; attempt++) {
    try {
      await postToSlackOnce(webhookUrl, payload);
      return;
    } catch (err: unknown) {
      const outcome = classifySlackSendError(err);
      if (outcome === "ambiguous") throw new SlackUncertainDeliveryError(err);
      if (attempt >= maxRetries || outcome !== "retry") throw err;
      const retryAfterMs = err instanceof SlackHttpError ? err.retryAfterMs : undefined;
      if (err instanceof SlackHttpError && (retryAfterMs === undefined || retryAfterMs > SLACK_MAX_RETRY_DELAY_MS)) throw err;
      await sleep(slackRetryDelayMs(attempt, retryAfterMs));
    }
  }
}

// ---------------------------------------------------------------------------
// Digest: complete SDK reads + activity aggregation
// ---------------------------------------------------------------------------

/** Metadata used for digest aggregation and item lines, independent of notification priorities. */
interface DigestItem {
  /** Stable SDK item identity. */
  id: string;
  /** Decoded display title, with an untitled fallback for legacy fixtures. */
  title?: string;
  /** Persisted lifecycle status used by the existing digest buckets. */
  status?: string;
  /** Creation timestamp determining membership in the created bucket. */
  created_at?: string;
  /** Last mutation timestamp determining status bucket membership. */
  updated_at?: string;
}

/**
 * Resolve a `--since <date>` / `--days <n>` window into an epoch-ms cutoff.
 * `since` (ISO date or datetime) wins when both are given; otherwise `days`
 * back from `now`. Defaults to 7 days. Returns the cutoff in ms.
 */
function resolveWindow(
  since: string | undefined,
  days: number | undefined,
  now: number = Date.now()
): { cutoffMs: number; label: string } {
  if (since) {
    const t = Date.parse(since);
    if (!Number.isNaN(t)) {
      return { cutoffMs: t, label: `since ${since}` };
    }
  }
  const d = days !== undefined && Number.isFinite(days) && days > 0 ? Math.floor(days) : 7;
  return { cutoffMs: now - d * 24 * 60 * 60 * 1000, label: `last ${d} day${d === 1 ? "" : "s"}` };
}

type DigestBucket = "created" | "closed" | "blocked" | "in_progress";

interface DigestSummary {
  windowLabel: string;
  cutoffMs: number;
  counts: Record<DigestBucket, number>;
  buckets: Record<DigestBucket, DigestItem[]>;
  total: number;
}

/**
 * Aggregate store items into digest buckets for the window. An item counts as:
 *   - created     if created_at >= cutoff
 *   - closed      if it is in a closed/done status AND updated_at >= cutoff
 *   - blocked     if the shared classifier reports block AND updated_at >= cutoff
 *   - in_progress if the shared classifier reports start AND updated_at >= cutoff
 * An item may appear in multiple buckets (e.g. created and blocked).
 */
function aggregateDigest(items: DigestItem[], cutoffMs: number, windowLabel: string, registry?: ReturnType<typeof resolveRuntimeStatusRegistry>): DigestSummary {
  const buckets: Record<DigestBucket, DigestItem[]> = {
    created: [],
    closed: [],
    blocked: [],
    in_progress: [],
  };
  for (const item of items) {
    const created = item.created_at ? Date.parse(item.created_at) : NaN;
    const updated = item.updated_at ? Date.parse(item.updated_at) : created;
    const event = classifySlackTransition({ command: "update", status: item.status }, registry);

    if (!Number.isNaN(created) && created >= cutoffMs) buckets.created.push(item);
    if (event === "close" && !Number.isNaN(updated) && updated >= cutoffMs) buckets.closed.push(item);
    if (event === "block" && !Number.isNaN(updated) && updated >= cutoffMs) buckets.blocked.push(item);
    if (event === "start" && !Number.isNaN(updated) && updated >= cutoffMs) buckets.in_progress.push(item);
  }
  const counts: Record<DigestBucket, number> = {
    created: buckets.created.length,
    closed: buckets.closed.length,
    blocked: buckets.blocked.length,
    in_progress: buckets.in_progress.length,
  };
  const total = counts.created + counts.closed + counts.blocked + counts.in_progress;
  return { windowLabel, cutoffMs, counts, buckets, total };
}

const DIGEST_BUCKET_META: Record<DigestBucket, { label: string; emoji: string }> = {
  created: { label: "Created", emoji: "🆕" },
  closed: { label: "Closed", emoji: "✅" },
  blocked: { label: "Blocked", emoji: "🚫" },
  in_progress: { label: "In progress", emoji: "🔄" },
};

const DIGEST_ORDER: DigestBucket[] = ["created", "closed", "in_progress", "blocked"];

/** A short "id title" line per item, capped so the digest stays readable. */
function digestItemLines(items: DigestItem[], show: (item: DigestItem) => DigestItem = itemForMrkdwn, max = 5): string[] {
  const lines = items.slice(0, max).map((item) => show(item)).map((i) => `• ${i.id} — ${i.title ?? "(untitled)"}`);
  if (items.length > max) lines.push(`• …and ${items.length - max} more`);
  return lines;
}

/**
 * Build the plain-text (mrkdwn) activity digest message.
 *
 * Opens with a header line naming the window and total update count, then lists
 * each non-empty bucket (created, closed, in progress, blocked) with up to five
 * item lines and an "…and N more" overflow marker. An empty window renders a
 * single "no activity" line. This is both the standalone `text` digest and the
 * Block Kit fallback produced by {@link buildDigestBlockKit}.
 *
 * @param summary - The bucketed digest summary to render.
 * @param channel - Optional resolved channel, echoed as an italic footer line.
 * @returns The composed mrkdwn digest string.
 */
function buildDigestText(summary: DigestSummary, channel?: string, show: (item: DigestItem) => DigestItem = itemForMrkdwn): string {
  const head = `*pm activity digest* (${summary.windowLabel}) — ${summary.total} update${summary.total === 1 ? "" : "s"}`;
  const parts: string[] = [head];
  for (const bucket of DIGEST_ORDER) {
    const items = summary.buckets[bucket];
    if (items.length === 0) continue;
    const meta = DIGEST_BUCKET_META[bucket];
    parts.push(`\n${meta.emoji} *${meta.label}* (${items.length})`);
    parts.push(digestItemLines(items, show).join("\n"));
  }
  if (summary.total === 0) parts.push("\n_No activity in this window._");
  if (channel) parts.push(`\n_Channel: ${channel}_`);
  return parts.join("\n");
}

/**
 * Build the Slack Block Kit blocks (plus a plain-text fallback) for the digest.
 *
 * Renders a header, a window/count context line, a counts field grid across all
 * four buckets, then one section per non-empty bucket listing its items (capped
 * through {@link truncate} and {@link digestItemLines}). An empty window renders
 * a "no activity" section. The fallback mirrors {@link buildDigestText}.
 *
 * @param summary - The bucketed digest summary to render.
 * @param channel - Optional resolved channel, echoed in the footer.
 * @returns The `blocks` array and the plain-text fallback string.
 */
function buildDigestBlockKit(
  summary: DigestSummary,
  channel?: string
): { blocks: SlackBlock[]; fallback: string } {
  const blocks: SlackBlock[] = [];
  blocks.push({
    type: "header",
    text: {
      type: "plain_text",
      text: truncate(`📊 pm activity digest`, SLACK_HEADER_TEXT_MAX),
      emoji: true,
    },
  });
  blocks.push({
    type: "context",
    elements: [
      {
        type: "mrkdwn",
        text: `${summary.windowLabel} · ${summary.total} update${summary.total === 1 ? "" : "s"}`,
      },
    ],
  });

  // Counts grid.
  const fields = sectionFields(
    DIGEST_ORDER.map((bucket) => {
      const meta = DIGEST_BUCKET_META[bucket];
      return `${meta.emoji} *${meta.label}:*\n${summary.counts[bucket]}`;
    })
  );
  blocks.push({ type: "section", fields });

  for (const bucket of DIGEST_ORDER) {
    const items = summary.buckets[bucket];
    if (items.length === 0) continue;
    const meta = DIGEST_BUCKET_META[bucket];
    blocks.push({ type: "divider" });
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: truncateMrkdwn(
          `${meta.emoji} *${meta.label}* (${items.length})\n${digestItemLines(items).join("\n")}`,
          SLACK_SECTION_TEXT_MAX
        ),
      },
    });
  }

  if (summary.total === 0) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: "_No activity in this window._" },
    });
  }

  const footerBits = [`pm digest · ${summary.windowLabel}`, channel ? `channel ${channel}` : null].filter(
    Boolean
  );
  blocks.push({
    type: "context",
    elements: [{ type: "mrkdwn", text: `🤖 pm-slack · ${footerBits.join(" · ")}` }],
  });

  const fallback = fitMessage((show) => buildDigestText(summary, channel, show));
  return { blocks, fallback };
}

/**
 * Build a ready-to-post {@link SlackPayload} for the digest in the requested format.
 *
 * `text` produces a plain-text body; any other format (including the default
 * `blockkit`) builds the rich blocks via {@link buildDigestBlockKit} with the
 * plain text carried as the fallback. The optional channel is attached to the
 * payload so Slack routes the digest correctly.
 *
 * @param summary - The bucketed digest summary to render.
 * @param format - The message format selected via `PM_SLACK_FORMAT` / `--format`.
 * @param channel - Optional resolved channel to post into.
 * @returns The assembled Slack payload.
 */
function buildDigestPayload(
  summary: DigestSummary,
  format: MessageFormat,
  channel?: string
): SlackPayload {
  if (format === "text") {
    return {
      text: fitMessage((show) => buildDigestText(summary, channel, show)),
      mrkdwn: true,
      ...(channel ? { channel } : {}),
    };
  }
  const { blocks, fallback } = buildDigestBlockKit(summary, channel);
  return {
    text: fallback,
    blocks,
    mrkdwn: true,
    ...(channel ? { channel } : {}),
  };
}

// ---------------------------------------------------------------------------
// Event detection (afterCommand hook)
// ---------------------------------------------------------------------------

/** Commands that create a new item */
const CREATE_COMMANDS = new Set(["add", "create", "new"]);

/** Commands that close/complete an item */
const CLOSE_COMMANDS = new Set(["close", "done", "complete", "finish", "resolve"]);

/** Commands that update an item's status or attributes */
const UPDATE_COMMANDS = new Set(["update", "edit", "set", "status"]);

/** Lifecycle-alias commands that move an item to in_progress (start). */
const START_COMMANDS = new Set(["claim", "start-task", "start", "begin"]);

/** Lifecycle-alias commands that move an item back to open (e.g. pause). */
const OPEN_COMMANDS = new Set(["pause-task", "release", "reopen", "publish"]);

/** One transition boundary shared by capture, recovery, explanation and legacy command adapters. */
export interface SlackTransition {
  /** Command determines creation and provides legacy aliases only when no resulting status is known. */
  command: string | undefined;
  /** Authoritative resulting status, when available. */
  status?: string;
  /** Prior committed status; unchanged statuses are not lifecycle transitions. */
  previousStatus?: string;
}

/** Classify a transition using SDK registry roles, with literals only when no registry definition exists. */
export function classifySlackTransition(input: SlackTransition, registry?: ReturnType<typeof resolveRuntimeStatusRegistry>): EventKind | null {
  const command = input.command?.toLowerCase() ?? "";
  if (CREATE_COMMANDS.has(command)) return "create";
  if (!UPDATE_COMMANDS.has(command) && !CLOSE_COMMANDS.has(command) && !START_COMMANDS.has(command) && !OPEN_COMMANDS.has(command)) return null;
  const status = registry ? normalizeStatusInputWithRegistry(input.status, registry) ?? input.status : input.status;
  const previousStatus = registry ? normalizeStatusInputWithRegistry(input.previousStatus, registry) ?? input.previousStatus : input.previousStatus;
  if (status !== undefined && status === previousStatus) return null;
  let event: EventKind | null = null;
  if (status !== undefined && registry?.by_id.has(status)) {
    if (registry.terminal_done_statuses.has(status)) event = "close";
    else if (registry.terminal_canceled_statuses.has(status)) event = "cancel";
    else if (registry.blocked_statuses.has(status)) event = "block";
    else if (registry.active_statuses.has(status)) event = status === registry.in_progress_status ? "start" : "open";
  } else {
    switch ((status ?? "").toLowerCase()) {
      case "blocked": event = "block"; break;
      case "canceled": case "cancelled": event = "cancel"; break;
      case "closed": case "done": case "resolved": case "complete": case "completed": event = "close"; break;
      case "in_progress": case "in-progress": event = "start"; break;
      case "open": event = "open"; break;
    }
    if (status === undefined) {
      if (CLOSE_COMMANDS.has(command)) event = "close";
      else if (START_COMMANDS.has(command)) event = "start";
      else if (OPEN_COMMANDS.has(command)) event = command === "reopen" ? "reopen" : "open";
    }
  }
  if (event === "open" && previousStatus) {
    const prior = previousStatus;
    if (registry?.by_id.has(prior)) {
      if (registry.blocked_statuses.has(prior)) return "unblock";
      if (registry.terminal_statuses.has(prior)) return "reopen";
    } else {
      if (prior.toLowerCase() === "blocked") return "unblock";
      if (["closed", "canceled", "cancelled", "done", "resolved"].includes(prior.toLowerCase())) return "reopen";
    }
  }
  return event;
}

/** Legacy test/helper adapter delegates all status semantics to the single classifier. */
function statusToEvent(status: string | undefined): EventKind | null { return classifySlackTransition({ command: "update", status }); }

/**
 * Narrow view of the structured payload pm-cli attaches to `ctx.result` for
 * lifecycle commands. The SDK declares `AfterCommandHookContext.result` as
 * `unknown`, but the runtime populates it with an object carrying the touched
 * item and prior-status fields used to refine reopen/unblock transitions.
 *
 * This interface describes ONLY those fields read here; a type guard narrows
 * `unknown` to it before any read, so the access is type-safe without an
 * `any`-erasing cast. Do not widen it to a general command-result type — the
 * SDK stays deliberately untyped here and over-narrowing would hide real
 * runtime variation.
 */
interface CommandLifecycleResult {
  /** Item touched by the command, if any. Its status drives event detection. */
  item?: { status?: unknown };
  /** Prior status (camelCase) when the host surfaces it. */
  previousStatus?: unknown;
  /** Prior status (snake_case) legacy variant. */
  previous_status?: unknown;
}

/**
 * Type guard: confirm `ctx.result` is a structured object before reading its
 * lifecycle fields. The SDK types `result` as `unknown`; this guard keeps the
 * runtime read type-safe (no `any` cast) while preserving the runtime check that
 * a later reader must not "simplify" away — the SDK context is looser at
 * runtime than its declared `unknown` suggests, so the guard survives.
 */
function isCommandLifecycleResult(value: unknown): value is CommandLifecycleResult {
  return typeof value === "object" && value !== null;
}

/**
 * Detect the lifecycle event for a completed command. Strategy:
 *   1. Create/close commands map directly.
 *   2. Status-changing commands (update/set/lifecycle aliases) derive the event
 *      from the *resulting* status (preferring the explicit --status option,
 *      falling back to the result item's status).
 *   3. When the result carries the prior status (`previousStatus`), refine
 *      open→reopen (from a closed/canceled state) and open→unblock (from
 *      blocked) so terminal-recovery transitions are distinguishable.
 */
function detectEvent(ctx: AfterCommandHookContext, registry?: ReturnType<typeof resolveRuntimeStatusRegistry>): EventKind | null {
  const result = isCommandLifecycleResult(ctx.result) ? ctx.result : undefined;
  const raw = result?.item?.status;
  const prior = result?.previousStatus ?? result?.previous_status;
  const option = ctx.options?.["status"];
  // Resulting state wins over command spelling/options; absent host results retain the old adapter fallback.
  const status = typeof raw === "string" ? raw : typeof option === "string" ? option : undefined;
  return classifySlackTransition({ command: ctx.command, status, previousStatus: typeof prior === "string" ? prior : undefined }, registry);
}

/**
 * Pull the touched item out of an afterCommand hook's result.
 *
 * The SDK types `ctx.result` as `unknown`, so this reads it defensively: a
 * single `result.item` with an id wins, otherwise the first entry of a
 * `result.items` array (bulk commands like `add` return a list). Returns `null`
 * when no item is present, so the hook can short-circuit without posting.
 *
 * @param ctx - The afterCommand hook context to read the result from.
 * @returns The touched item, or `null` when the result carries none.
 */
function extractItem(ctx: AfterCommandHookContext): PmItem | null {
  const result = (ctx as unknown as Record<string, unknown>).result as
    | { item?: PmItem; items?: PmItem[] }
    | undefined;

  const item = result?.item;
  if (item && item.id) return item;

  // Some commands return a list (e.g. bulk add) — take the first
  const items = result?.items;
  if (Array.isArray(items) && items.length > 0 && items[0].id) {
    return items[0];
  }

  return null;
}

// ---------------------------------------------------------------------------
// Extension entry point
// ---------------------------------------------------------------------------

/**
 * Local stand-in for the SDK's `defineExtension` identity helper.
 *
 * Declared here rather than imported so this package keeps a type-only
 * dependency on `@unbrained/pm-cli` and adds no runtime module edge. The
 * generic constraint is the SDK's own, so the extension object is contract-
 * checked against {@link ExtensionModule} exactly as the imported helper would.
 */
const defineExtension = <TModule extends ExtensionModule>(module: TModule): TModule => module;

/** Resolve a durable destination from current routing without storing webhook credentials. */
function outboxTargets(): RouteTarget[] {
  const config = loadConfig();
  if (!config) throw new OutboxError("destination_changed", "Configure PM_SLACK_WEBHOOK or PM_SLACK_ROUTES before enabling or draining.");
  const targets = [
    { webhookUrl: config.webhookUrl, channel: config.channel },
    ...config.routes.map((route) => ({ webhookUrl: route.webhook ?? config.webhookUrl, channel: route.channel ?? config.channel })),
  ].filter((target) => target.webhookUrl.length > 0);
  if (targets.some((target) => !isHttpUrl(target.webhookUrl))) throw new OutboxError("invalid_input", "Configure HTTP or HTTPS notification webhook URLs.");
  return targets;
}

/** Render the named outcome counts shared by the receipt views. */
function outcomeLines(outcomes: Readonly<Record<string, number>>): string[] {
  return ["outcomes:", ...Object.entries(outcomes).map(([outcome, count]) => `  ${outcome}: ${count}`)];
}

/** Render the receipt pagination fields without adding absent optional counters. */
function receiptPageLines(report: Pick<OutboxReport, "foreign_skipped" | "omitted" | "next_cursor">): string[] {
  return [
    ...(report.foreign_skipped === undefined ? [] : [`foreign_skipped: ${report.foreign_skipped}`]),
    `omitted: ${report.omitted}`,
    `next_cursor: ${report.next_cursor}`,
  ];
}

/** Render the fixed receipt schema as compact TOON without returning private payloads or destinations. */
function outboxToon(report: OutboxReport, recovered: OutboxRecoveryReport): string {
  return [
    `enabled_since: ${JSON.stringify(report.enabled_since)}`,
    "counts:",
    ...Object.entries(report.counts).map(([state, count]) => `  ${state}: ${count}`),
    ...outcomeLines(report.outcomes),
    `rows[${report.rows.length}]{sequence,key,item,event,state,attempts,outcome}:`,
    ...report.rows.map((row) => `  ${[row.sequence, row.key, row.item, row.event, row.state, row.attempts, row.outcome].map((value) => JSON.stringify(value)).join(",")}`),
    ...receiptPageLines(report),
    "recovered:", `  inspected: ${recovered.inspected}`, `  queued: ${recovered.queued}`, `  failed: ${recovered.failed}`,
    ...(recovered.failures ? [`  failures[${recovered.failures.length}]{item,code,reason}:`, ...recovered.failures.map((failure) => `    ${[failure.item, failure.code, failure.reason].map((value) => JSON.stringify(value)).join(",")}`)] : []),
    ...(recovered.failed ? ['ok: false', 'exit_code: 2', 'code: history_unavailable', 'remediation: "Repair retained history; healthy queued receipts were drained."'] : []),
  ].join("\n");
}

/** Preserve typed operational refusals across the host's structured nonzero command-result boundary. */
function outboxFailure(error: unknown) {
  const refusal = error instanceof OutboxError ? error : new OutboxError("storage_unavailable", "Restore writable local outbox storage and drain again; committed items are unchanged.");
  return { ok: false, exit_code: refusal.exitCode, code: refusal.code, remediation: refusal.remedy };
}

/** A missing or invalid verification input is a typed refusal, never an optional SDK argument. */
class SlackRecoveryError extends OutboxError {
  /** Safe machine-readable input boundary that failed verification. */
  readonly reason: OutboxRecoveryFailureReason;
  /** Keep input failures distinct from destination and receipt-storage failures. */
  constructor(reason: OutboxRecoveryFailureReason) {
    super("history_unavailable", "Restore complete readable item documents and verified lifecycle history, then drain again.");
    this.reason = reason;
  }
}

/**
 * Classify one failed webhook attempt for immediate and outbox delivery.
 *
 * HTTP 429 is a confirmed refusal. Other 4xx statuses are permanent. A 5xx,
 * post-write timeout, reset or dropped response stays uncertain because Slack
 * may already have accepted the webhook. Transport failures before writing
 * can be retried. Never derive retry permission from error or response text.
 *
 * @param error - Rejection from one webhook attempt.
 * @returns The durable outcome to store for that attempt.
 */
function classifySlackSendError(error: unknown): OutboxOutcome {
  if (error instanceof SlackCompilationError || error instanceof SlackWebhookConfigurationError) return "rejected";
  if (error instanceof SlackHttpError) {
    if (error.status === 429) return "retry";
    return error.status >= 400 && error.status < 500 ? "rejected" : "ambiguous";
  }
  if (error instanceof SlackTransportError) return error.beforeWrite ? "retry" : "ambiguous";
  return "ambiguous";
}

/** Send once: 429 and pre-request socket failures stay retryable; uncertain transmission stays ambiguous. */
async function sendOutbox(destination: string, payload: OutboxPayload, context?: OutboxSendContext): Promise<OutboxOutcome> {
  const target = outboxTargets().find((candidate) => slackDestination(candidate.webhookUrl, payload.channel ?? candidate.channel) === destination);
  if (!target) throw new OutboxError("destination_changed", "Restore the original routing destination before draining; no message was posted.");
  try {
    const proof = context ?? currentOutboxSendContext();
    await postToSlackOnce(target.webhookUrl, payload, proof?.requestDispatched, proof?.responseConfirmed);
    return "acknowledged";
  } catch (error) {
    return classifySlackSendError(error);
  }
}

/** Preserve typed refusals and give receipt database failures a storage-specific recovery action. */
function outboxStorage<T>(operation: () => T): T {
  try { return operation(); }
  catch (error) {
    if (error instanceof OutboxError) throw error;
    throw new OutboxError("storage_unavailable", "Restore readable and writable local runtime storage, then drain again.");
  }
}

/**
 * Verify authoritative history against the authoritative current item with SDK
 * readers and hash verification. Current-state comparison rejects missing files
 * and valid-prefix truncations that a self-consistent cached chain cannot reveal.
 * Return a typed refusal so one damaged stream does not hide healthy transitions.
 */
async function readVerifiedOutboxHistory(pmRoot: string, id: string) {
  let reason: OutboxRecoveryFailureReason = "history_unreadable_or_invalid";
  try {
    const snapshot = await readHistorySnapshot(path.join(pmRoot, "history", `${id}.jsonl`), id);
    if (snapshot.raw === null) return new SlackRecoveryError("history_missing");
    const entries = snapshot.entries;
    if (entries.length === 0) return new SlackRecoveryError(reason);
    reason = "document_unreadable_or_invalid";
    const settings = await readSettings(pmRoot);
    const registry = resolveItemTypeRegistry(settings, getActiveExtensionRegistrations());
    const located = await locateItem(pmRoot, id, settings.id_prefix, settings.item_format, registry.type_to_folder);
    if (!located) return new SlackRecoveryError("document_missing");
    const { document } = await readLocatedItem(located, { schema: settings.schema });
    if (document.metadata.id !== id) return new SlackRecoveryError(reason);
    reason = "history_unreadable_or_invalid";
    if (!entries.every((entry) => entry !== null && typeof entry === "object" && typeof entry.ts === "string" && isTimestampLiteral(entry.ts) && typeof entry.op === "string" && entry.op.length > 0 && Array.isArray(entry.patch))) return new SlackRecoveryError(reason);
    const verification = verifyHistoryEntries(entries, document);
    if (!verification.ok) return new SlackRecoveryError(verification.current_matches_latest === false ? "current_state_mismatch" : reason);
    return entries;
  } catch { return new SlackRecoveryError(reason); }
}

/**
 * Discover current identities without parsing documents, using SDK-defined
 * folders and extensions so malformed inputs cannot abort or disappear.
 * The SDK has no unreadable-inclusive identity inventory with per-row failures.
 * No document content from discovery is trusted for recovery decisions.
 */
async function readOutboxItemIds(pmRoot: string): Promise<{ ids: string[]; failures: OutboxRecoveryFailure[] }> {
  const settings = await readSettings(pmRoot);
  const registry = resolveItemTypeRegistry(settings, getActiveExtensionRegistrations());
  const directories = new Map<string, Set<string>>();
  for (const type of registry.types) for (const format of ["toon", "json_markdown"] as const) {
    const sample = getItemPath(pmRoot, type, "_candidate", format, registry.type_to_folder);
    const directory = path.dirname(sample);
    const extensions = directories.get(directory) ?? new Set<string>();
    extensions.add(path.extname(sample)); directories.set(directory, extensions);
  }
  const ids = new Set<string>();
  const failures: OutboxRecoveryFailure[] = [];
  for (const [directory, extensions] of directories) {
    if (!existsSync(directory)) continue;
    try {
      for (const file of readdirSync(directory)) if (extensions.has(path.extname(file))) ids.add(path.basename(file, path.extname(file)));
    } catch { failures.push({ item: "_inventory", code: "history_unavailable", reason: "inventory_unavailable" }); }
  }
  return { ids: [...ids], failures };
}

/**
 * Use SDK event pages only to discover candidate identities. Verify each candidate
 * from authoritative files before continuing its page cursor; retain refusals for
 * the recovery report. This cursor is never persisted or acknowledged, and each
 * recovery starts over, so failed verification cannot advance a durable checkpoint.
 * An unavailable feed retains isolated authoritative-history discovery as fallback.
 */
async function readOutboxMutationStreams(pmRoot: string, itemIds?: readonly string[]) {
  try {
    if (!existsSync(path.join(pmRoot, "history"))) return undefined;
    const streams = new Map<string, Awaited<ReturnType<typeof readVerifiedOutboxHistory>>>();
    let cursor: string | undefined;
    for (;;) {
      const page = await listMutationEvents({ pmRoot, cwd: path.dirname(pmRoot), item: itemIds, since: cursor, limit: 1000 });
      for (const event of page.events) {
        if (event.item_id.startsWith("_") || (itemIds && !itemIds.includes(event.item_id))) continue;
        if (!streams.has(event.item_id)) streams.set(event.item_id, await readVerifiedOutboxHistory(pmRoot, event.item_id));
      }
      if (!page.has_more) return streams;
      cursor = page.next_cursor;
    }
  } catch {
    return undefined;
  }
}

/**
 * Recover opted-in lifecycle transitions from SDK mutation events, including commits whose hook never ran.
 * History and items are read only. Invalid streams are counted and isolated before intent publication.
 * Existing receipts win over later environment changes; frozen intents are never reformatted.
 */
export async function captureSlackOutbox(pmRoot: string, outbox: SlackOutbox, itemIds?: readonly string[]): Promise<OutboxRecoveryReport> {
  pmRoot = path.resolve(pmRoot);
  const since = outboxStorage(() => outbox.since());
  if (!since) throw new OutboxError("disabled", "Run pm slack outbox --action enable first.");
  const config = loadConfig();
  if (!config) throw new OutboxError("destination_changed", "Restore notification configuration before recovering lifecycle history.");
  const statusRegistry = resolveRuntimeStatusRegistry((await readSettings(pmRoot)).schema);
  let inspected = 0;
  let queued = 0;
  let failed = 0;
  const failures: OutboxRecoveryFailure[] = [];
  try {
    outboxStorage(() => outbox.recoveryPolicies());
    const inventory = itemIds ? { ids: itemIds, failures: [] } : await readOutboxItemIds(pmRoot);
    failures.push(...inventory.failures);
    failed += inventory.failures.length;
    const streams = await readOutboxMutationStreams(pmRoot, itemIds);
    // Explicit legacy fallback when the canonical feed cannot read retained history.
    let discovered = streams ? [...streams.keys()] : [];
    if (!streams) {
      try {
        discovered = readdirSync(path.join(pmRoot, "history"))
          .filter((file) => file.endsWith(".jsonl") && !file.startsWith("_")).map((file) => file.slice(0, -6));
      } catch {
        if (!inventory.ids.length) throw new SlackRecoveryError("inventory_unavailable");
      }
    }
    // A missing stream can vanish from the derived feed. Inventory is discovery
    // only; each candidate's authoritative item and history are verified below.
    const currentIds = inventory.ids;
    const ids = [...new Set([...discovered, ...currentIds])].sort();
    for (const id of ids) {
      if (itemIds && !itemIds.includes(id)) continue;
      try {
        const entries = streams?.get(id) ?? await readVerifiedOutboxHistory(pmRoot, id);
        if (entries instanceof OutboxError) throw entries;
        const intents: OutboxIntent[] = [];
        let previous: string | undefined;
        for (const [index, entry] of entries.entries()) {
          inspected += 1;
          const status = historyPatchStatus(entry);
          const prior = previous;
          if (status) previous = status;
          if (entry.ts < since || !historyStatusChanged(entry, status, prior)) continue;
          const event = classifySlackTransition({ command: entry.op === "create" ? "create" : "update", status, previousStatus: prior }, statusRegistry);
          const policy = outboxStorage(() => outbox.recoveryPolicyAt(entry.ts));
          if (!event || !policy || !policy.events.includes(event) || outboxStorage(() => outbox.has(id, event, entry.after_hash))) continue;
          const { metadata } = replayHistoryToTarget(entries, index);
          if (metadata.id !== id || typeof metadata.title !== "string") throw new SlackRecoveryError("historical_snapshot_invalid");
          if (metadata.priority !== undefined && ![0, 1, 2, 3, 4].includes(metadata.priority as number)) throw new SlackRecoveryError("historical_snapshot_invalid");
          const item = metadata as unknown as PmItem;
          if (!meetsMinPriority(item, policy.minPriority as Priority)) continue;
          const target = selectRoute(event, item, config.routes, config.webhookUrl, config.channel);
          if (!target) throw new OutboxError("destination_changed", "Restore a webhook for the retained lifecycle event.");
          if (!isHttpUrl(target.webhookUrl)) throw new OutboxError("invalid_input", "Restore an HTTP or HTTPS webhook before recovering notifications.");
          const payload = buildItemPayload(item, event, config.format, {
            channel: target.channel,
            mention: config.mentionAssignee ? resolveAssigneeMention(item, config.assigneeMap) : undefined,
            link: resolveItemUrl(item),
          });
          intents.push({ item: id, event, revision: entry.after_hash, destination: slackDestination(target.webhookUrl, target.channel), payload, at: Date.parse(entry.ts), priority: item.priority ?? 4 });
        }
        try { for (const intent of intents) validateOutboxIntent(intent); }
        catch { throw new SlackRecoveryError("historical_snapshot_invalid"); }
        for (const intent of intents) { outboxStorage(() => outbox.enqueue(intent)); queued += 1; }
      } catch (error) {
        if (error instanceof OutboxError && error.code !== "history_unavailable") throw error;
        failed += 1;
        failures.push({ item: id, code: "history_unavailable", reason: error instanceof SlackRecoveryError ? error.reason : "historical_snapshot_invalid" });
      }
    }
  } catch (error) {
    if (error instanceof OutboxError) throw error;
    throw new OutboxError("history_unavailable", "Restore readable, verified lifecycle history; existing queued receipts can still drain.");
  }
  return { inspected, queued, failed, ...(failures.length ? { failures } : {}) };
}

/** Diagnose one verified committed event without sending, recovering, or writing tracker/runtime state. */
export async function explainSlackRouting(pmRoot: string, input: SlackRoutingIdentity): Promise<SlackRoutingExplanation> {
  validateSlackRoutingIdentity(input);
  const entries = await readVerifiedOutboxHistory(pmRoot, input.item);
  if (entries instanceof OutboxError) throw entries;
  const matches = entries.flatMap((entry, index) => entry.after_hash === input.revision ? [index] : []);
  if (matches.length > 1 && input.version === undefined) throw new SlackRoutingError("event_ambiguous", "Specify event-version from the SDK mutation feed version; this state hash occurs more than once.");
  const index = input.version === undefined ? matches[0] ?? -1 : input.version - 1;
  if (index < 0 || entries[index]?.after_hash !== input.revision) throw new SlackRoutingError("event_not_found", "Use a committed after_hash from this item's verified SDK mutation history.");
  const entry = entries[index]!;
  const { metadata } = replayHistoryToTarget(entries, index);
  const settings = await readSettings(pmRoot);
  const registry = resolveRuntimeStatusRegistry(settings.schema);
  const priorValue = index === 0 ? undefined : replayHistoryToTarget(entries, index - 1).metadata.status;
  const prior = typeof priorValue === "string" ? priorValue : undefined;
  const status = typeof metadata.status === "string" ? metadata.status : "";
  const event = classifySlackTransition({ command: entry.op === "create" ? "create" : "update", status, previousStatus: prior }, registry);
  if (event !== input.event) throw new SlackRoutingError("event_not_found", "Choose the lifecycle event matching this revision under the tracker's configured status roles; non-status edits are not lifecycle events.");
  // Reuse routing semantics, but refuse malformed configuration rather than silently dropping rules.
  let raw: unknown;
  try { raw = JSON.parse(process.env.PM_SLACK_ROUTES?.trim() || "[]"); } catch { raw = null; }
  if ((process.env.PM_SLACK_ROUTES?.length ?? 0) > 250000 || (process.env.PM_SLACK_EVENTS?.length ?? 0) > 160 || (process.env.PM_SLACK_MIN_PRIORITY !== undefined && !/^[1-4]$/.test(process.env.PM_SLACK_MIN_PRIORITY)) || !Array.isArray(raw) || raw.length > 100 || raw.some((rule: unknown) => {
    if (typeof rule !== "object" || rule === null || Array.isArray(rule)) return true;
    const row = rule as Record<string, unknown>;
    return Object.keys(row).some((key) => !["match", "webhook", "channel"].includes(key)) || typeof row.match !== "string" || row.match.trim().length === 0 || row.match.length > 160 || ![row.webhook, row.channel].some((value) => typeof value === "string" && value.trim().length > 0) || [row.webhook, row.channel].some((value) => value !== undefined && (typeof value !== "string" || value.length > 2048));
  })) throw new SlackRoutingError("routing_config_invalid", "Use at most 100 routing rules with only match, webhook and channel string fields; each rule needs a selector and an override.");
  const config = loadConfig();
  const evidence = readSlackRoutingEvidence(pmRoot, input.item, input.event, input.revision, entry.ts);
  const path: SlackRoutingStep[] = [{ stage: "history", policy: "sdk_verified_revision_and_status_roles", decision: "verified", source: "verified_history" }];
  const uncertainty = ["historical_routes_not_retained", "status_roles_use_current_registry"];
  const policy = evidence.policy;
  const eventsPass = policy ? policy.events.includes(input.event) : config?.events.has(input.event);
  const priorityPass = policy ? meetsMinPriority(metadata as unknown as PmItem, policy.minPriority as Priority) : config ? meetsMinPriority(metadata as unknown as PmItem, config.minPriority) : undefined;
  path.push({ stage: "events", policy: "eligibility_epoch_events", decision: eventsPass === undefined ? "not_recorded" : eventsPass ? "pass" : "withhold", source: policy ? "retained" : config ? "current_config" : "unknown" });
  path.push({ stage: "priority", policy: "eligibility_epoch_priority", decision: priorityPass === undefined ? "not_recorded" : priorityPass ? "pass" : "withhold", source: policy ? "retained" : config ? "current_config" : "unknown" });
  if (!policy) uncertainty.push("eligibility_epoch_not_retained");
  if (evidence.foreign) uncertainty.push("foreign_evidence_skipped");
  const item = metadata as unknown as PmItem;
  if (item.priority !== undefined && (!Number.isInteger(item.priority) || item.priority < 0 || item.priority > 4)) throw new SlackRecoveryError("historical_snapshot_invalid");
  const eligibility: SlackRoutingExplanation["eligibility"] = { event_enabled: eventsPass ?? null, priority: item.priority ?? null,
    min_priority: policy?.minPriority ?? config?.minPriority ?? null, source: policy ? "retained" : config ? "current_config" : "unknown" };
  let selected = false;
  for (const [rule, route] of (config?.routes ?? parseRoutes(process.env.PM_SLACK_ROUTES)).entries()) {
    const matches = ruleMatches(route, input.event, item);
    path.push({ stage: "route", policy: "first_matching_rule", rule, decision: selected ? "shadowed" : matches ? "selected" : "no_match", source: "current_config" });
    if (matches) selected = true;
  }
  const target = config ? selectRoute(input.event, item, config.routes, config.webhookUrl, config.channel) : null;
  path.push({ stage: "route", policy: selected ? "selected_destination" : "default_destination", decision: target ? isHttpUrl(target.webhookUrl) ? "available" : "invalid_destination" : "unavailable", source: "current_config" });
  const urgent = input.event === "block" ? "blocker_bypasses_budget_and_window" : (item.priority ?? 4) <= 1 ? "critical_priority_bypasses_budget_and_window" : "routine_item_destination_window_budget";
  const receipt = matches.length > 1 ? undefined : evidence.receipt;
  if (matches.length > 1) uncertainty.push("receipt_revision_not_unique");
  path.push({ stage: "coalescing", policy: urgent, decision: receipt?.disposition ?? "not_recorded", source: receipt?.disposition ? "retained" : "unknown" });
  if (!receipt?.disposition) uncertainty.push("coalescing_decision_not_retained");
  if (receipt?.disposition && receipt.disposition !== "bypass") uncertainty.push("coalescing_parameters_not_retained");
  if (receipt?.disposition === "deferred" || receipt?.disposition === "waiting") uncertainty.push("coalescing_observation_may_be_stale");
  path.push({ stage: "delivery", policy: "exact_revision_receipt", decision: receipt?.state ?? "not_recorded", source: receipt ? "retained" : "unknown" });
  if (!receipt) uncertainty.push("delivery_receipt_not_retained");
  const outcome = deriveSlackDeliveryOutcome(receipt?.evidence, Boolean(!receipt && policy && (!eventsPass || !priorityPass)));
  if (receipt?.evidence.legacy_unknown) uncertainty.push("attempt_history_incomplete");
  return { ok: true, identity: { ...input }, outcome, eligibility, path: path.map((step) => ({ ...step, rule: step.rule ?? null })), uncertainty, ...(receipt ? { state: receipt.state, attempts: receipt.attempts, attempt_evidence: receipt.evidence } : {}) };
}

/** Host dispatch context for notification and digest posts. JSON is a host-owned global flag. */
interface ManualPostContext { args?: string[]; options?: Record<string, unknown>; pm_root?: string; global?: { json?: boolean } }

/** Read the shared dry-run flag without declaring another host-owned option. */
function manualPostOptions(ctx: ManualPostContext) {
  const options = ctx.options ?? {};
  return { options, dryRun: readBoolOption(options, "dry-run") };
}

/** Select the event and apply its optional channel override for a manual message. */
function selectMessageEvent(options: Record<string, unknown>, channel?: string) {
  const event = primaryEvent(parseEvents(readStrOption(options, "on") ?? "create"));
  const channelOverrides = parseChannelOverride(readStrOption(options, "channel-override"));
  return { event, effectiveChannel: channelOverrides.get(event) ?? channel };
}

/** Resolve the channel option with its environment fallback. */
function readMessageChannel(options: Record<string, unknown>): string | undefined {
  return (readStrOption(options, "channel") ?? process.env.PM_SLACK_CHANNEL?.trim()) || undefined;
}

/** Resolve the format option with its environment fallback. */
function readMessageFormat(options: Record<string, unknown>): MessageFormat {
  return parseFormat(readStrOption(options, "format") ?? process.env.PM_SLACK_FORMAT);
}

/** Apply the shared template and mention policy for ad-hoc item messages. */
function itemMessageOptions(options: Record<string, unknown>, format: MessageFormat, item: PmItem, url?: string): BlockKitOptions {
  const template = readStrOption(options, "template") ?? process.env.PM_SLACK_TEMPLATE;
  if (format === "custom" && !template) {
    throw new CommandError(
      "--format custom requires --template <template string> with {placeholders} (e.g. --template '{emoji} {title} {event}')",
      EXIT_CODE.USAGE
    );
  }
  const assigneeMap = buildMentionMap(readStrOption(options, "mention-map"));
  const wantMention = readBoolOption(options, "mention-assignee") || assigneeMap.size > 0;
  const mention = wantMention ? resolveAssigneeMention(item, assigneeMap) : undefined;
  return { mention, link: resolveItemUrl(item, url), template };
}

/** Keep the human-readable preview streams in the same order for each command. */
function printPayloadPreview(header: string, format: MessageFormat, payload: SlackPayload): void {
  console.error(header);
  process.stdout.write(payload.text + "\n");
  console.error(`--- ${format} payload ---`);
  process.stdout.write(JSON.stringify(payload, null, 2) + "\n");
  console.error("--- END ---");
}

/** Keep compiler refusals structured even when a command normally handles transport failures differently. */
function failedCompilationPost(error: SlackCompilationError) {
  return { posted: false, ok: false, exit_code: error.exitCode, code: error.code, remediation: error.remedy };
}

export default defineExtension({
  name: "pm-slack",
  version: "2026.12.31",

  activate(api: ExtensionApi) {
    api.registerRenderer("toon", (ctx) => {
      const report = ctx.result as ReturnType<typeof slackCompilationSummary> | null;
      return report?.ok === true && !("payload" in report) ? slackCompilationToon(report) : null;
    }, { commands: ["slack compile"] });
    api.registerRenderer("toon", (ctx) => {
      const report = ctx.result as DestinationMigrationReport | null;
      return report?.ok === true ? destinationMigrationToon(report) : null;
    }, { commands: ["slack migrate"] });
    api.registerRenderer("toon", (ctx) => {
      const report = ctx.result as SlackRoutingExplanation;
      return report?.ok === true ? slackRoutingToon(report) : null;
    }, { commands: ["slack explain"] });
    api.registerRenderer("toon", (ctx) => {
      const report = ctx.result as CoalescingReport | null;
      if (!report?.summary || !Array.isArray(report.rows)) return null;
      return ["summary:", ...Object.entries(report.summary).map(([key, count]) => `  ${key}: ${count}`),
        ...outcomeLines(report.outcomes),
        `rows[${report.rows.length}]{key,item,event,revision,disposition,notification,state,outcome}:`,
        ...report.rows.map((row) => `  ${[row.key, row.item, row.event, row.revision, row.disposition, row.notification, row.state, row.outcome].map((value) => JSON.stringify(value)).join(",")}`),
        ...receiptPageLines(report)].join("\n");
    }, { commands: ["slack coalesce"] });
    api.registerRenderer("toon", (ctx) => {
      const report = ctx.result as (OutboxReport & { recovered: OutboxRecoveryReport }) | null;
      if (!report || !Array.isArray(report.rows) || !report.recovered) return null;
      return outboxToon(report, report.recovered);
    }, { commands: ["slack outbox"] });
    // -----------------------------------------------------------------------
    // afterCommand hook — fires after every pm-cli command completes.
    // Posts a rich Block Kit notification for create/close/block events.
    // Delivery runs after commit; failures are logged and never propagated.
    // -----------------------------------------------------------------------
    if (typeof api.hooks?.afterCommand === "function") {
      api.hooks.afterCommand(async (ctx: AfterCommandHookContext) => {
        try {
          // Only react to successful commands.
          //
          // The SDK declares `AfterCommandHookContext.ok` as a required boolean,
          // so reading `ctx.ok` is type-safe here (no `any` cast). The defensive
          // `ctx &&` null guard is kept because the host is looser at runtime
          // than the declared type and may invoke the hook with a falsy/empty
          // context during early bootstrap; do not simplify it away.
          if (ctx && ctx.ok === false) return;
          if (readBoolOption(ctx.options ?? {}, "dry-run")) return;
          const statusRegistry = ctx.pm_root && existsSync(ctx.pm_root) ? resolveRuntimeStatusRegistry((await readSettings(ctx.pm_root)).schema) : undefined;
          const event = detectEvent(ctx, statusRegistry);
          if (!event) return;
          const item = extractItem(ctx);

          if (item && ctx.pm_root && existsSync(path.join(ctx.pm_root, "runtime", "slack-outbox", "delivery.sqlite"))) {
            const outbox = new SlackOutbox(ctx.pm_root);
            try {
              if (outbox.since()) {
                try { await captureSlackOutbox(ctx.pm_root, outbox, [item.id]); }
                catch (error) { if (outboxFailure(error).code !== "history_unavailable") throw error; }
                if (process.env.PM_SLACK_COALESCE === "1") await outbox.drainCoalesced(sendOutbox, { budget: 0 });
                else await outbox.drain(sendOutbox, 1);
                return;
              }
            } finally { outbox.close(); }
          }

          const config = loadConfig();
          if (!config) return; // no webhook → silent no-op

          if (!config.events.has(event)) {
            console.error(`[pm-slack] Event "${event}" filtered by PM_SLACK_EVENTS`);
            return;
          }

          if (!item) {
            console.error("[pm-slack] Could not extract item from result — skipping");
            return;
          }

          if (!meetsMinPriority(item, config.minPriority)) {
            console.error(
              `[pm-slack] Item priority ${item.priority} below minimum ${config.minPriority} — skipping`
            );
            return;
          }

          // Resolve destination via routing rules (falls back to defaults).
          const target = selectRoute(
            event,
            item,
            config.routes,
            config.webhookUrl,
            config.channel
          );
          if (!target) {
            console.error(`[pm-slack] No webhook resolved for event "${event}" — skipping`);
            return;
          }

          const mention = config.mentionAssignee
            ? resolveAssigneeMention(item, config.assigneeMap)
            : undefined;
          const link = resolveItemUrl(item);

          const payload = buildItemPayload(item, event, config.format, {
            channel: target.channel,
            mention,
            link,
          });

          await postToSlack(target.webhookUrl, payload);
          console.error(`[pm-slack] Notification sent for event "${event}" on item ${item.id}`);
        } catch (err) {
          // Hooks must never throw or block the command — swallow everything.
          const message = toErrorMessage(err);
          console.error(`[pm-slack] afterCommand hook error (ignored): ${message}`);
        }
      });
    }

    // -----------------------------------------------------------------------
    // preflight — fail-fast webhook validation gate for the Slack-posting
    // commands. Scoped to `slack notify` / `slack digest` (the command paths
    // pm-slack owns) so it cannot contend with another package's preflight
    // override: an unscoped/global override collides pairwise with every other
    // installed package's override (pm health reports
    // extension_preflight_override_collision). NOT `slack test`, which is an
    // offline preview, and NOT --dry-run previews.
    //
    // NOTE: the pm runtime SWALLOWS errors thrown from a registerPreflight
    // override (runPreflightOverride wraps it in try/catch → non-fatal
    // warning), so a bare throw here would NOT abort the command. The real
    // fail-fast enforcement therefore lives in the command HANDLERS (which
    // throw CommandError and genuinely abort). This override exists to surface
    // the documented "preflight" capability and to return a clean pass-through
    // delta; it performs the same syntactic validation as a defense-in-depth
    // signal and never makes a network call.
    // -----------------------------------------------------------------------
    if (typeof api.registerPreflight === "function") {
      api.registerPreflight({
        commands: [...SLACK_POSTING_COMMANDS],
        run: (pfCtx) => {
          const command = (pfCtx.command ?? "").toLowerCase();
          // Only gate the actual posting commands. Reads the same constant the
          // scope above is built from, so the registered scope and the runtime
          // check cannot disagree — they were two separate literals before, and
          // two literals holding the same knowledge is how a command silently
          // loses its gate.
          if (!isSlackPostingCommand(command)) return {};

          const options = (pfCtx.options ?? {}) as Record<string, unknown>;
          // Offline previews are never gated.
          if (readBoolOption(options, "dry-run")) return {};

          try {
            assertWebhookConfigured(readStrOption(options, "webhook"), command);
          } catch (err) {
            // The runtime swallows throws here; emit a visible warning so the
            // signal isn't lost. The handler-level gate provides the real abort.
            const message = toErrorMessage(err);
            console.error(`[pm-slack] preflight: ${message}`);
          }
          return {};
        },
      });
    }

    // -----------------------------------------------------------------------
    // command — `pm slack notify` : manual rich Block Kit post.
    // -----------------------------------------------------------------------
    if (typeof api.registerCommand === "function") {
      api.registerCommand({
        name: "slack compile",
        description: "Compile a bounded Slack payload offline with exact loss receipts and recovery links",
        intent: "Inspect wire-format loss before sending; preserve identity, status and recovery links",
        examples: ["pm slack compile --item task-1 --link https://example.com/items/task-1 --json", "pm slack compile --input slack-source.json --payload --json"],
        flags: [
          { long: "--input", value_name: "file", description: "Strict JSON compilation envelope, at most 2 MiB" },
          { long: "--item", value_name: "id", description: "One item read through the host SDK" },
          { long: "--link", value_name: "URL", description: "Stable full-item recovery URL for --item" },
          { long: "--max-bytes", value_name: "count", description: "Wire JSON byte budget, 512..65536" },
          { long: "--max-blocks", value_name: "count", description: "Block budget, 1..50" },
          { long: "--max-text", value_name: "count", description: "Fallback UTF-16 budget, 1..4000" },
          { long: "--payload", description: "Include the compiled wire payload; default output is a compact loss ledger" },
          { long: "--limit", value_name: "count", description: "Receipt page size, 1..100 (default 20)" },
          { long: "--after", value_name: "cursor", description: "Receipt offset, 0..100000 (default 0); bind pages to source_sha256" },
        ],
        run: runSlackCompilationCommand,
      });
      api.registerCommand({
        name: "slack migrate",
        description: "Preview and review pending events moving between explicit destination aliases",
        intent: "Apply one reviewed route transition atomically without posting or erasing uncertain delivery",
        examples: ["pm slack migrate --action bindings --json", "pm slack migrate --from old --to new --json", "pm slack migrate --action apply --from old --to new --binding-revision 2 --plan-revision <preview-hash>"],
        flags: [
          { long: "--action", value_name: "action", description: "preview (default), bindings, bind, or apply; none post" },
          { long: "--alias", value_name: "name", description: "Explicit lowercase destination alias to bind" },
          { long: "--route", value_name: "selector", description: "Configured route selector, or default, to bind without exposing its webhook" },
          { long: "--from", value_name: "alias", description: "Source destination alias" },
          { long: "--to", value_name: "alias", description: "Target destination alias" },
          { long: "--binding-revision", value_name: "revision", description: "Reviewed revision from bindings or preview" },
          { long: "--plan-revision", value_name: "hash", description: "Exact plan revision returned by preview" },
          { long: "--limit", value_name: "count", description: "Receipt page size, 1..100 (default 20)" },
          { long: "--after", value_name: "cursor", description: "Receipt offset, 0..10000 (default 0)" },
        ],
        async run(ctx) {
          try {
            const action = readStrOption(ctx.options, "action") ?? "preview";
            /** Refuse empty or nondecimal guards instead of coercing them to zero. */
            const integer = (name: string, fallback?: number): number => {
              const value = readStrOption(ctx.options, name);
              const supplied = Object.hasOwn(ctx.options, name) || Object.hasOwn(ctx.options, camelCase(name));
              if (!supplied && fallback !== undefined) return fallback;
              if (value === undefined || !/^(0|[1-9][0-9]*)$/.test(value)) throw new OutboxError("invalid_input", `Supply --${name} as a nonnegative decimal integer from the reviewed preview.`);
              return Number(value);
            };
            if (action === "bindings") return migrateSlackDestinations(ctx.pm_root, { action });
            if (action === "bind") {
              const routeName = readStrOption(ctx.options, "route");
              const config = loadConfig();
              const route = config?.routes.find((row) => row.match === routeName);
              if (!config || !routeName || (routeName !== "default" && !route)) throw new OutboxError("invalid_input", "Supply --route default or an existing PM_SLACK_ROUTES selector; configure the route before binding.");
              const webhook = route?.webhook ?? config.webhookUrl;
              const channel = route?.channel ?? config.channel ?? null;
              if (!isHttpUrl(webhook)) throw new OutboxError("invalid_input", "Configure an HTTP or HTTPS webhook for the selected route before binding.");
              return migrateSlackDestinations(ctx.pm_root, { action, alias: readStrOption(ctx.options, "alias")!, destination: slackDestination(webhook, channel ?? undefined), channel, bindingRevision: integer("binding-revision") });
            }
            const common = { from: readStrOption(ctx.options, "from")!, to: readStrOption(ctx.options, "to")!, limit: integer("limit", 20), after: integer("after", 0) };
            if (action === "preview") return migrateSlackDestinations(ctx.pm_root, { action, ...common });
            if (action !== "apply") throw new OutboxError("invalid_input", "Choose bindings, bind, preview or apply; preview posts nothing.");
            return migrateSlackDestinations(ctx.pm_root, { action, ...common, bindingRevision: integer("binding-revision"), planRevision: readStrOption(ctx.options, "plan-revision")! });
          } catch (error) { return outboxFailure(error); }
        },
      });
      api.registerCommand({
        name: "slack explain",
        description: "Explain one committed notification's filters, routes, attention and delivery evidence offline",
        intent: "Diagnose suppression and delivery uncertainty without exposing webhook URLs or message bodies",
        examples: ["pm slack explain --item task-1 --event create --revision <after_hash> --json"],
        flags: [
          { long: "--item", value_name: "id", description: "Exact tracker item id" },
          { long: "--event", value_name: "event", description: "Canonical lifecycle event" },
          { long: "--revision", value_name: "hash", description: "Committed SDK history after_hash" },
          { long: "--event-version", value_name: "version", description: "One-based SDK mutation version; disambiguates repeated state hashes" },
        ],
        async run(ctx) {
          try {
            const version = readStrOption(ctx.options, "event-version");
            return await explainSlackRouting(ctx.pm_root, {
              ...(version === undefined ? {} : { version: Number(version) }),
              item: readStrOption(ctx.options, "item")!,
              event: readStrOption(ctx.options, "event")! as EventKind,
              revision: readStrOption(ctx.options, "revision")!,
            });
          } catch (error) {
            if (error instanceof SlackRoutingError) return { ok: false, exit_code: error.exitCode, code: error.code, remediation: error.remedy };
            return outboxFailure(error);
          }
        },
      });
      api.registerCommand({
        name: "slack coalesce",
        description: "Preview or drain bounded lifecycle bursts with item-level evidence and urgent bypass",
        intent: "Reduce routine delivery interruptions while preserving every original outbox receipt",
        examples: ["pm slack coalesce --budget 5 --json", "pm slack coalesce --action drain --budget 3", "pm slack coalesce --action receipts --after 20"],
        flags: [
          { long: "--action", value_name: "action", description: "preview (default, offline), drain (sends), or receipts (durable evidence)" },
          { long: "--budget", value_name: "count", description: "Routine notification limit, 0..100; urgent bypasses (default 5)" },
          { long: "--window-ms", value_name: "milliseconds", description: "Fixed window width, 1000..86400000 (default 60000)" },
          { long: "--limit", value_name: "count", description: "Evidence rows per page, 1..100 (default 20)" },
          { long: "--after", value_name: "cursor", description: "Evidence offset from next_cursor (default 0)" },
        ],
        async run(ctx) {
          try {
            const action = readStrOption(ctx.options, "action") ?? "preview";
            const options = { budget: Number(readStrOption(ctx.options, "budget") ?? "5"), windowMs: Number(readStrOption(ctx.options, "window-ms") ?? "60000") };
            const limit = Number(readStrOption(ctx.options, "limit") ?? "20");
            const after = Number(readStrOption(ctx.options, "after") ?? "0");
            if (!["preview", "drain", "receipts"].includes(action) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(after) || after < 0) throw new OutboxError("invalid_input", "Choose preview, drain or receipts; use limit 1..100 and a nonnegative cursor.");
            const outbox = new SlackOutbox(ctx.pm_root, { readOnly: action !== "drain" });
            try {
              // Validate every bound before recovering history or contacting Slack.
              const preview = outbox.planCoalescing(options);
              if (action === "drain") {
                const recovered = await captureSlackOutbox(ctx.pm_root, outbox);
                if (recovered.failed) throw new OutboxError("history_unavailable", "Repair retained lifecycle history before coalesced delivery; queued intents remain available.");
              }
              const plan = action === "drain" ? await outbox.drainCoalesced(sendOutbox, options) : preview;
              return outbox.coalescingReport(plan, limit, after, action === "receipts");
            } finally { outbox.close(); }
          } catch (error) {
            if (error instanceof CoalescingError) return { ok: false, exit_code: error.exitCode, code: error.code, remediation: error.remedy };
            return outboxFailure(error);
          }
        },
      });
      api.registerCommand({
        name: "slack outbox",
        description: "Enable, inspect, drain or reconcile durable Slack lifecycle notifications",
        intent: "Recover opted-in lifecycle delivery after a restart with explicit uncertainty receipts",
        examples: ["pm slack outbox --action enable", "pm slack outbox --action drain --limit 20 --json", "pm slack outbox --action status"],
        flags: [
          { long: "--action", value_name: "action", description: "status (default), enable, configure, drain, or resolve" },
          { long: "--limit", value_name: "count", description: "Receipt and delivery bound, 1..100 (default 20)" },
          { long: "--after", value_name: "cursor", description: "Resume status after next_cursor from the previous page" },
          { long: "--key", value_name: "key", description: "Receipt idempotency key to reconcile" },
          { long: "--decision", value_name: "decision", description: "acknowledged, retry, skip, or abandon; operator decisions do not prove delivery" },
          { long: "--force-reconcile", description: "Override PID reuse only after verifying no sender is active; duplicates are possible" },
        ],
        async run(ctx) {
          try {
            const options = ctx.options;
            const action = readStrOption(options, "action") ?? "status";
            const limit = Number(readStrOption(options, "limit") ?? "20");
            const after = Number(readStrOption(options, "after") ?? "0");
            if (!["status", "enable", "configure", "drain", "resolve"].includes(action) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(after) || after < 0) {
              throw new OutboxError("invalid_input", "Choose status, enable, configure, drain or resolve and a limit from 1 to 100.");
            }
            const outbox = new SlackOutbox(ctx.pm_root, { readOnly: action === "status" });
            try {
              if (action === "enable" || action === "configure") {
                outboxTargets();
                const config = loadConfig()!;
                const filter = { events: [...config.events], minPriority: config.minPriority };
                if (action === "enable") outbox.enable(filter); else outbox.configureRecovery(filter);
              }
              if (action === "resolve") {
                const key = readStrOption(options, "key");
                const decision = readStrOption(options, "decision");
                if (!key || (decision !== "acknowledged" && decision !== "retry" && decision !== "skip" && decision !== "abandon")) throw new OutboxError("invalid_input", "Supply --key and --decision acknowledged|retry|skip|abandon; operator decisions do not prove delivery.");
                outbox.resolve(key, decision, { force: readBoolOption(options, "force-reconcile") });
              }
              let recovered: OutboxRecoveryReport = { inspected: 0, queued: 0, failed: 0 };
              if (action === "drain") {
                try { recovered = await captureSlackOutbox(ctx.pm_root, outbox); }
                catch (error) {
                  if (outboxFailure(error).code !== "history_unavailable") throw error;
                  recovered.failed = 1;
                }
              }
              const report = action === "drain" ? await outbox.drain(sendOutbox, limit) : outbox.status(limit, after);
              return { ...report, recovered, ...(recovered.failed ? outboxFailure(new OutboxError("history_unavailable", "Repair retained history; healthy queued receipts were drained.")) : {}) };
            } finally { outbox.close(); }
          } catch (error) {
            return outboxFailure(error);
          }
        },
      });
      api.registerCommand({
        name: "slack notify",
        description: "Post a rich Slack Block Kit notification for a pm item or a free-form message",
        intent: "Manually send a Slack notification (Block Kit with plain-text fallback)",
        examples: [
          "pm slack notify --text 'Release shipped :rocket:' --dry-run",
          "pm slack notify --title 'Deploy done' --on close --channel '#releases'",
          "pm slack notify --title 'Auth epic' --on create --thread 1700000000.000100",
          "pm slack notify --title 'Bug fix' --on close --format custom --template '{emoji} {title} ({id}) {event} in {type}' --dry-run",
          "pm slack notify --title 'Deploy' --type Feature --on close --filter 'type:Feature' --dry-run",
          "pm slack notify --title 'Hotfix' --on close --channel-override 'close=#incidents,block=#urgent' --dry-run",
          "PM_SLACK_WEBHOOK=https://hooks.slack.com/... pm slack notify --text 'hello team'",
        ],
        flags: [
          { long: "--text", value_name: "message", description: "Free-form message body (mrkdwn). Used when no item context is given." },
          { long: "--title", value_name: "title", description: "Title shown in the Block Kit header (defaults to the --text first line)" },
          { long: "--type", value_name: "type", description: "Item type used by templates and --filter (default: Note)" },
          { long: "--status", value_name: "status", description: "Item status used by templates and --filter" },
          { long: "--channel", value_name: "name", description: "Channel name shown in the message (e.g. #pm-alerts). Overrides PM_SLACK_CHANNEL." },
          { long: "--thread", value_name: "ts", description: "Slack thread timestamp (thread_ts) to reply into a thread" },
          { long: "--on", value_name: "events", description: "Comma list of lifecycle events for the message template (create,close,block,cancel,open,start,unblock,reopen). Default: create" },
          { long: "--format", value_name: "fmt", description: "Message format: blockkit (default), text, or custom (requires --template). Overrides PM_SLACK_FORMAT." },
          { long: "--template", value_name: "tpl", description: "Custom message template with {placeholders} (title, id, event, type, status, priority, assignee, mention, reason, channel, emoji, author). Used with --format custom." },
          { long: "--filter", value_name: "selectors", description: "Comma-separated selectors to filter which events trigger notifications (type:Bug, status:closed, event:create, or bare event name). ALL must match." },
          { long: "--channel-override", value_name: "pairs", description: "Comma list of event=channel pairs to redirect specific event types to different channels (e.g. close=#releases,block=#urgent)" },
          { long: "--assignee", value_name: "name", description: "Assignee name shown on the message (mapped to a Slack @mention via the mention map)" },
          { long: "--mention-assignee", description: "Resolve the assignee to a Slack @mention using the mention map" },
          { long: "--mention-map", value_name: "pairs", description: "Inline mention map, comma list of name=@handle|name=Uxxxx pairs (overrides PM_SLACK_ASSIGNEE_MAP / PM_SLACK_MENTION_MAP for this post)" },
          { long: "--url", value_name: "url", description: "Add a Block Kit action button linking to this URL (e.g. a GitHub item)" },
          { long: "--webhook", value_name: "url", description: "Slack incoming webhook URL (overrides PM_SLACK_WEBHOOK env var)" },
          { long: "--dry-run", description: "Print the message and payload without posting to Slack" },
        ],

        async run(ctx: ManualPostContext) {
          const { options, dryRun } = manualPostOptions(ctx);
          const webhookUrl =
            readStrOption(options, "webhook") ?? process.env.PM_SLACK_WEBHOOK ?? "";
          const channel = readMessageChannel(options);
          const threadTs = readStrOption(options, "thread");

          // `--json` is a host-owned global flag; read it from ctx.global.
          const asJson = ctx.global?.json === true;
          const format = readMessageFormat(options);

          // Preflight gate: a real (non-dry-run) post requires a valid webhook.
          // Fail fast with a clear error BEFORE building/attempting any post.
          // --dry-run is an offline preview and is intentionally NOT gated.
          if (!dryRun) {
            assertWebhookConfigured(readStrOption(options, "webhook"), "slack notify");
          }

          // `--on` selects the message template. First event wins for the header verb.
          const { event, effectiveChannel } = selectMessageEvent(options, channel);

          const text = readStrOption(options, "text");
          const title = readStrOption(options, "title") ?? text?.split("\n")[0];

          if (!title) {
            throw new CommandError(
              "Provide a --title or --text to send (e.g. `pm slack notify --text 'hello'`)",
              EXIT_CODE.USAGE
            );
          }

          // Synthesize a minimal item from the flags so we can reuse the
          // message builder. This command is for ad-hoc posts, not item lookups.
          const assignee = readStrOption(options, "assignee");
          const url = readStrOption(options, "url");
          const item: PmItem = {
            id: "manual",
            title,
            type: readStrOption(options, "type") ?? "Note",
            ...(readStrOption(options, "status") ? { status: readStrOption(options, "status") } : {}),
            ...(assignee ? { assignee } : {}),
          };

          // --filter: skip the notification if the item/event does not match ALL selectors.
          const filters = parseFilter(readStrOption(options, "filter"));
          if (!matchesFilter(filters, event, item)) {
            const reason = `event=${event} did not match filter: ${filters.join(", ")}`;
            if (!asJson) {
              console.error(`[pm-slack] Notification filtered out (${reason})`);
            }
            return { filtered: true, event, filter: filters.join(","), reason };
          }

          const messageOptions = itemMessageOptions(options, format, item, url);

          const payload: SlackPayload = {
            ...buildItemPayload(item, event, format, {
              channel: effectiveChannel,
              note: text && text !== title ? text : undefined,
              titleMarkup: readStrOption(options, "title") === undefined,
              ...messageOptions,
            }),
            ...(threadTs ? { thread_ts: threadTs } : {}),
          };

          if (dryRun) {
            if (!asJson) {
              printPayloadPreview("--- DRY RUN (message not posted) ---", format, payload);
            }
            return { dryRun: true, event, format, channel: effectiveChannel, thread_ts: threadTs, payload };
          }

          if (!webhookUrl) {
            // Unreachable in normal flow: the preflight gate above already
            // aborts when no webhook is configured. Kept as a defensive guard
            // so a missing webhook can never reach the network layer.
            throw new CommandError(
              "No Slack webhook configured for `slack notify`. " +
                "Set PM_SLACK_WEBHOOK or pass --webhook <url> (or use --dry-run to preview).",
              EXIT_CODE.USAGE
            );
          }

          try {
            await postToSlack(webhookUrl, payload);
          } catch (err) {
            // Never throw on network failure: warn and exit 0.
            if (err instanceof SlackCompilationError) return failedCompilationPost(err);
            const message = toErrorMessage(err);
            console.error(`[pm-slack] Slack post failed (continuing): ${message}`);
            return { posted: false, error: message, ...(err instanceof SlackUncertainDeliveryError ? { code: err.code } : {}) };
          }

          return { posted: true, event, channel: effectiveChannel, thread_ts: threadTs };
        },
      });

      // ---------------------------------------------------------------------
      // command — `pm slack test` : build and PRINT a sample notification in
      // the chosen format WITHOUT posting. Fully offline; the package is
      // testable with no Slack credentials. Honors --json for machine reads.
      // ---------------------------------------------------------------------
      api.registerCommand({
        name: "slack test",
        description: "Preview a sample pm-slack notification in the chosen format without posting (offline)",
        intent: "Preview Slack notification formatting offline (no webhook, no network)",
        examples: [
          "pm slack test --format blockkit",
          "pm slack test --format text --on close",
          "pm slack test --on block --json",
          "pm slack test --on cancel",
          "pm slack test --format custom --template '{emoji} {title} ({id}) {event}' --on close",
          "pm slack test --on close --filter 'type:Issue'",
          "pm slack test --on close --channel-override 'close=#releases'",
          "PM_SLACK_ASSIGNEE_MAP='alice=U123' pm slack test --on start --mention-assignee",
        ],
        flags: [
          { long: "--format", value_name: "fmt", description: "Message format: blockkit (default), text, or custom (requires --template). Overrides PM_SLACK_FORMAT." },
          { long: "--template", value_name: "tpl", description: "Custom message template with {placeholders} (title, id, event, type, status, priority, assignee, mention, reason, channel, emoji, author). Used with --format custom." },
          { long: "--on", value_name: "event", description: "Lifecycle event to preview (create,close,block,cancel,open,start,unblock,reopen). Default: create" },
          { long: "--title", value_name: "title", description: "Sample item title (default: a representative example)" },
          { long: "--channel", value_name: "name", description: "Channel hint to show in the preview (overrides PM_SLACK_CHANNEL)" },
          { long: "--filter", value_name: "selectors", description: "Comma-separated selectors to filter which events trigger notifications (type:Bug, status:closed, event:create, or bare event name). ALL must match." },
          { long: "--channel-override", value_name: "pairs", description: "Comma list of event=channel pairs to redirect specific event types to different channels" },
          { long: "--mention-assignee", description: "Resolve the sample assignee to a Slack @mention via the mention map" },
          { long: "--mention-map", value_name: "pairs", description: "Inline mention map, comma list of name=@handle|name=Uxxxx pairs (overrides PM_SLACK_ASSIGNEE_MAP / PM_SLACK_MENTION_MAP for this preview)" },
          { long: "--url", value_name: "url", description: "Add a Block Kit action button linking to this URL (default: a sample GitHub URL)" },
          // `--json` is a host-owned global flag: do not redeclare it (the host
          // rejects the registration); read it from ctx.global instead.
          { long: "--dry-run", description: "Accepted for symmetry; this command never posts." },
        ],

        async run(ctx: { args?: string[]; options?: Record<string, unknown>; global?: { json?: boolean } }) {
          const options = ctx.options ?? {};
          // `--json` is a host-owned global flag; read it from ctx.global.
          const asJson = ctx.global?.json === true;
          const format = readMessageFormat(options);
          const channel = readMessageChannel(options);

          const { event, effectiveChannel } = selectMessageEvent(options, channel);

          const t = readStrOption(options, "title");
          // A representative sample item per event so the preview is realistic.
          const sample: Record<EventKind, PmItem> = {
            create: { id: "pm-1a2b", title: t ?? "Add OAuth login flow", type: "Feature", priority: 2, status: "open", author: "alice", assignee: "alice", github_url: "https://github.com/unbraind/pm-slack/issues/1" },
            close: { id: "pm-3c4d", title: t ?? "Fix login redirect bug", type: "Issue", priority: 1, status: "closed", author: "bob", assignee: "bob", close_reason: "Fixed in commit abc123", github_url: "https://github.com/unbraind/pm-slack/issues/2" },
            block: { id: "pm-5e6f", title: t ?? "Dashboard redesign", type: "Epic", priority: 2, status: "blocked", author: "carol", assignee: "carol", blocked_reason: "Waiting on design approval" },
            cancel: { id: "pm-7g8h", title: t ?? "Legacy export pipeline", type: "Task", priority: 3, status: "canceled", author: "dave", assignee: "dave", close_reason: "Superseded by new pipeline" },
            open: { id: "pm-9i0j", title: t ?? "Publish onboarding guide", type: "Task", priority: 3, status: "open", author: "erin", assignee: "erin" },
            start: { id: "pm-1k2l", title: t ?? "Implement rate limiter", type: "Feature", priority: 2, status: "in_progress", author: "frank", assignee: "frank", github_url: "https://github.com/unbraind/pm-slack/pull/3" },
            unblock: { id: "pm-3m4n", title: t ?? "Payment reconciliation", type: "Issue", priority: 1, status: "open", author: "grace", assignee: "grace" },
            reopen: { id: "pm-5o6p", title: t ?? "Flaky integration test", type: "Bug", priority: 2, status: "open", author: "heidi", assignee: "heidi" },
          };
          const item = sample[event];

          // --filter: show whether the notification would be filtered out.
          const filters = parseFilter(readStrOption(options, "filter"));
          const filtered = !matchesFilter(filters, event, item);

          const messageOptions = itemMessageOptions(options, format, item, readStrOption(options, "url"));
          const payload = buildItemPayload(item, event, format, { channel: effectiveChannel, ...messageOptions });

          // In JSON mode, pm renders the returned object — don't also write to
          // stdout (that would corrupt the JSON stream). In human mode, print a
          // readable preview to stdout/stderr.
          if (!asJson) {
            const filterNote = filters.length > 0 ? (filtered ? " [FILTERED OUT]" : " [filter matched]") : "";
            printPayloadPreview(`--- PREVIEW (${format}, event=${event})${filterNote} — nothing posted ---`, format, payload);
          }
          return {
            preview: true,
            event,
            format,
            channel: effectiveChannel,
            ...(filters.length > 0 ? { filtered } : {}),
            payload,
          };
        },
      });

      // ---------------------------------------------------------------------
      // command — `pm slack digest` : summarize recent activity (created /
      // closed / blocked / in-progress) over a --since/--days window into a
      // single notification. Reads the complete tracker through the public SDK
      // listAllComplete() operation; --dry-run prints without posting.
      // ---------------------------------------------------------------------
      api.registerCommand({
        name: "slack digest",
        description: "Post (or preview) a single summary of recent pm activity over a time window",
        intent: "Summarize recent pm activity (created/closed/blocked/in-progress) into one Slack message",
        examples: [
          "pm slack digest --days 7 --dry-run",
          "pm slack digest --since 2026-06-01 --format text --dry-run",
          "pm slack digest --days 1 --format blockkit --json --dry-run",
          "pm slack digest --days 7 --thread 1700000000.000100 --dry-run",
        ],
        flags: [
          { long: "--since", value_name: "date", description: "Only include activity at/after this ISO date (e.g. 2026-06-01)" },
          { long: "--days", value_name: "n", description: "Look back N days from now (default 7; ignored when --since is given)" },
          { long: "--format", value_name: "fmt", description: "Message format: blockkit (default) or text. Overrides PM_SLACK_FORMAT." },
          { long: "--channel", value_name: "name", description: "Channel to post to (overrides PM_SLACK_CHANNEL)" },
          { long: "--thread", value_name: "ts", description: "Slack thread timestamp (thread_ts) to reply into a thread" },
          { long: "--webhook", value_name: "url", description: "Slack incoming webhook URL (overrides PM_SLACK_WEBHOOK)" },
          { long: "--dry-run", description: "Build and print the digest without posting to Slack" },
        ],

        async run(ctx: ManualPostContext) {
          const { options, dryRun } = manualPostOptions(ctx);
          // `--json` is a host-owned global flag; read it from ctx.global.
          const asJson = ctx.global?.json === true;
          const format = readMessageFormat(options);
          if (format === "custom") {
            throw new CommandError("slack digest supports only --format blockkit or --format text", EXIT_CODE.USAGE);
          }
          const channel = readMessageChannel(options);
          const threadTs = readStrOption(options, "thread");
          const webhookUrl = readStrOption(options, "webhook") ?? process.env.PM_SLACK_WEBHOOK ?? "";

          // Preflight gate: a real (non-dry-run) post requires a valid webhook.
          // Fail fast BEFORE reading the store / building the digest. --dry-run
          // is an offline preview and is intentionally NOT gated.
          if (!dryRun) {
            assertWebhookConfigured(readStrOption(options, "webhook"), "slack digest");
          }

          const since = readStrOption(options, "since");
          const daysStr = readStrOption(options, "days");
          const days = daysStr !== undefined ? parseInt(daysStr, 10) : undefined;
          if (daysStr !== undefined && (days === undefined || Number.isNaN(days) || days <= 0)) {
            throw new CommandError(`--days must be a positive integer (got "${daysStr}")`, EXIT_CODE.USAGE);
          }

          const pmRoot = ctx.pm_root ?? path.join(process.cwd(), ".agents", "pm");
          const { cutoffMs, label } = resolveWindow(since, days);
          // Certify all statuses, the item types of all packages, unique IDs and a
          // full unbounded strict read before constructing or posting any payload.
          // Disable nested extension hooks: this is an observational read.
          const { items } = await readCompleteItems(pmRoot);
          const summary = aggregateDigest(items, cutoffMs, label, resolveRuntimeStatusRegistry((await readSettings(pmRoot)).schema));
          const payload = { ...buildDigestPayload(summary, format, channel), ...(threadTs ? { thread_ts: threadTs } : {}) };

          if (dryRun) {
            if (!asJson) {
              printPayloadPreview(`--- DRY RUN digest (${format}, ${label}) — nothing posted ---`, format, payload);
            }
            return { dryRun: true, format, channel, thread_ts: threadTs, counts: summary.counts, total: summary.total, window: label, payload };
          }

          // Real post requested: a webhook is mandatory. Fail cleanly (exit 1).
          if (!webhookUrl) {
            throw new CommandError(
              "No Slack webhook configured: set PM_SLACK_WEBHOOK or pass --webhook (or use --dry-run to preview).",
              EXIT_CODE.GENERIC_FAILURE
            );
          }

          try {
            await postToSlack(webhookUrl, payload);
          } catch (err) {
            if (err instanceof SlackCompilationError) return failedCompilationPost(err);
            const message = `Failed to post digest to Slack: ${toErrorMessage(err)}`;
            if (err instanceof SlackUncertainDeliveryError) {
              throw createPmCliExpectedError(message, {
                exitCode: EXIT_CODE.GENERIC_FAILURE,
                context: { code: err.code, required: "Verify whether the digest arrived before retrying." },
              });
            }
            throw new CommandError(message, EXIT_CODE.GENERIC_FAILURE);
          }

          return { posted: true, format, channel, thread_ts: threadTs, counts: summary.counts, total: summary.total, window: label };
        },
      });
    }
  },
});

// Exported for unit tests (Block Kit builder + helpers).
/**
 * Internal helpers and builders exported only for the unit-test suite.
 *
 * Bundling them under one `__test__` object keeps the public surface (the
 * default extension export) clean while letting tests exercise the pure
 * formatting, parsing, and routing logic directly. Nothing here is part of the
 * supported extension API.
 */
export const __test__ = {
  outboxFailure,
  classifyOutboxSendError: classifySlackSendError,
  sendOutbox,
  buildItemBlockKit,
  buildItemPayload,
  buildTextMessage,
  buildCustomMessage,
  truncate,
  sectionFields,
  SLACK_SECTION_TEXT_MAX,
  SLACK_SECTION_FIELD_TEXT_MAX,
  SLACK_SECTION_FIELDS_MAX,
  SLACK_HEADER_TEXT_MAX,
  parseEvents,
  primaryEvent,
  normalizeEvent,
  parseFormat,
  parseRoutes,
  ruleMatches,
  selectRoute,
  detectEvent,
  statusToEvent,
  extractItem,
  meetsMinPriority,
  parseAssigneeMap,
  resolveAssigneeMention,
  formatMention,
  buildMentionMap,
  loadConfig,
  warnWebhookUnsetOnce,
  __resetWarnState: () => {
    warnedWebhookUnset = false;
  },
  resolveItemUrl,
  isHttpUrl,
  EVENT_META,
  resolveWindow,
  aggregateDigest,
  buildDigestText,
  buildDigestBlockKit,
  buildDigestPayload,
  resolveEffectiveWebhook,
  assertWebhookConfigured,
  slackRetryDelayMs,
  SLACK_MAX_RETRY_DELAY_MS,
  sleep,
  parseRetryAfterMs,
  postToSlackOnce,
  SlackHttpError,
  EXIT_CODE,
  toErrorMessage,
  CommandError,
  parseFilter,
  filterMatches,
  matchesFilter,
  parseChannelOverride,
};
