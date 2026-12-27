import assert from "node:assert/strict";
import { test } from "node:test";
import { harness } from "./support/extension.ts";
import { __test__, validateSlackWirePayload } from "../index.ts";

const { aggregateDigest, buildDigestPayload, buildItemPayload } = __test__;

const item = { id: "demo-1", title: "Parse List<T> & warn <!channel>", type: "Task", status: "blocked", author: "<!here>", assignee: "ada <x>",
  blocked_reason: "Waits for <@U0>", created_at: "2026-12-27T10:00:00Z", updated_at: "2026-12-27T10:00:00Z" };

/** Everything in a payload that Slack reads as markup. */
function markup(payload: { text: string; blocks?: unknown[] }): string {
  const found = [payload.text];
  JSON.stringify(payload.blocks ?? [], (_key, value) => {
    if (value?.type === "mrkdwn") found.push(value.text);
    return value;
  });
  return found.join("\n");
}

test("text of an item cannot notify anybody or lose characters", () => {
  const template = "{title} {reason} {author} {assignee} {mention}";
  for (const event of ["create", "block", "start"] as const) {
    for (const format of ["blockkit", "text", "custom"] as const) {
      const text = markup(buildItemPayload(item, event, format, { mention: "<@U1>", template }));
      assert.match(text, /Parse List&lt;T&gt; &amp; warn &lt;!channel&gt;/, `${event} ${format}`);
      assert.deepEqual([...new Set(text.match(/<[^>]*>/g))], ["<@U1>"], "only the mention from the map is one");
    }
  }
  assert.match(markup(buildItemPayload(item, "block", "blockkit")), /\*Reason:\* Waits for &lt;@U0&gt;/);
});

test("a message that somebody writes on purpose keeps its markup, and the title of the card stays readable", () => {
  const payload = buildItemPayload(item, "create", "blockkit", { note: "Please look <!here>" });
  assert.match(markup(payload), /Please look <!here>/);
  assert.deepEqual(payload.blocks?.[0].text, { type: "plain_text", text: "🆕 Parse List<T> & warn <!channel>", emoji: true });
});

test("the digest escapes titles too", () => {
  const summary = aggregateDigest([item], Date.parse("2026-12-20T00:00:00Z"), "last 7 days");
  for (const format of ["blockkit", "text"] as const) {
    const text = markup(buildDigestPayload(summary, format));
    assert.match(text, /• demo-1 — Parse List&lt;T&gt; &amp; warn &lt;!channel&gt;/);
    assert.equal(text.match(/<[^>]*>/), null);
  }
});

test("a cut never leaves half of an escaped character", () => {
  for (let pad = 2970; pad < 3000; pad++) {
    const text = markup(buildItemPayload({ ...item, blocked_reason: `${"x".repeat(pad)}${"<".repeat(20)}` }, "block", "blockkit", {})).split("*Reason:* ")[1].split("\n")[0];
    assert.match(text, /(?:x|&lt;)…$/);
  }
});

test("--text keeps its markup when it is a single line, a title does not", async () => {
  /** Preview an ad-hoc message. */
  const preview = async (options: Record<string, unknown>) => {
    const { result } = await (await harness()).runCommand({ command: "slack notify", options: { ...options, dryRun: true } });
    return markup((result as { payload: { text: string; blocks?: unknown[] } }).payload);
  };
  for (const format of ["text", "blockkit"]) {
    assert.match(await preview({ text: "Deploy *done* <!here>", format }), /Deploy \*done\* <!here>/);
    assert.match(await preview({ title: "Deploy <!here>", format }), /Deploy &lt;!here&gt;/);
  }
});

test("a text that grows by escaping still fits into a message", () => {
  const long = { ...item, blocked_reason: "R&D ".repeat(900) };
  for (const format of ["blockkit", "text", "custom"] as const) {
    const payload = validateSlackWirePayload(buildItemPayload(long, "block", format, { template: "{title} {reason}" }));
    assert.ok(payload.text.length <= 4000);
    assert.match(payload.text, /(?:R|&amp;|D|D )…$/);
  }
});
