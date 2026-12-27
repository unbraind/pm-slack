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
  const summary = aggregateDigest([item, { ...item, id: "demo-2" }, { ...item, id: "demo-3" }], Date.parse("2026-12-20T00:00:00Z"), "last 7 days");
  for (const format of ["blockkit", "text"] as const) {
    const text = markup(buildDigestPayload(summary, format));
    for (const id of ["demo-1", "demo-2", "demo-3"]) assert.ok(text.includes(`• ${id} — Parse List&lt;T&gt; &amp; warn &lt;!channel&gt;`), id);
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

test("when escaping makes a message too long, the texts of the item get shorter and the rest stays", () => {
  const long = { ...item, blocked_reason: "R&D ".repeat(900) };
  for (const format of ["blockkit", "text", "custom"] as const) {
    const payload = validateSlackWirePayload(buildItemPayload(long, "block", format, { template: "{title} {reason} {mention}", mention: "<@U1>", note: "Ask *Ada*" }));
    assert.match(payload.text, /R&amp;D [^]*…[^]*<@U1>/, format);
    if (format !== "blockkit") assert.match(payload.text, /\nAsk \*Ada\*$/);
  }
  const narrow = buildItemPayload({ ...item, title: "&".repeat(40) }, "block", "custom", { template: `${"x".repeat(3900)}{title}` });
  assert.match(validateSlackWirePayload(narrow).text, /^x{3900}(?:&amp;)+…$/, "even little room is used");
  const named = buildItemPayload({ ...item, id: "demo-12345", title: "&".repeat(29) }, "block", "custom", { template: `${"x".repeat(3950)}{id} {title}` });
  assert.match(validateSlackWirePayload(named).text, /demo-12345 (?:&amp;)+…$/, "an id stays whole");
  const linked = { ...item, title: "See <https://example.com/report|the report>", blocked_reason: "R&D ".repeat(900) };
  assert.match(buildItemPayload(linked, "block", "text", { titleMarkup: true }).text, /<https:\/\/example\.com\/report\|the report>[^]*…/, "so does a line of --text");
  const items = Array.from({ length: 5 }, (_, index) => ({ ...item, id: `demo-${index}`, title: "R&D ".repeat(80) }));
  const digest = validateSlackWirePayload(buildDigestPayload(aggregateDigest(items, Date.parse("2026-12-20T00:00:00Z"), "last 7 days"), "text", "#team"));
  assert.match(digest.text, /…\n[^]*_Channel: #team_$/);
});

test("a message that is too long without escaping, or that cannot get short enough, is refused and not cut", () => {
  for (const template of [`&amp;${"x".repeat(4000)}`, "{title}".repeat(200)]) {
    const payload = buildItemPayload({ ...item, title: "&".repeat(20) }, "block", "custom", { template });
    assert.throws(() => validateSlackWirePayload(payload), { code: "invalid_input" });
  }
});
