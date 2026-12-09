/** Share real host activation and minimal hook contexts across the Slack suites. */
import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import type { AfterCommandHookContext } from "@unbrained/pm-cli/sdk/authoring";
import { createExtensionTestHarness } from "@unbrained/pm-cli/sdk/testing";
import extension from "../../index.ts";

/** Activate against the host registration validator, optionally with test-owned teardown. */
export async function harness(t?: TestContext) {
  const created = await createExtensionTestHarness(extension, {
    name: "pm-slack",
    capabilities: ["commands", "hooks", "schema", "preflight", "renderers"],
  });
  assert.deepEqual(created.activation.failed, [], "activation must not fail");
  t?.after(() => created.deactivate());
  return created;
}

/** Build a minimal afterCommand hook context for the harness. */
export function afterCtx(overrides: Partial<AfterCommandHookContext>): AfterCommandHookContext {
  return { command: "", args: [], pm_root: "", ok: true, ...overrides };
}


/** Run the outbox drain through the host's structured JSON boundary. */
export function drainCommand(ext: Awaited<ReturnType<typeof harness>>, pmRoot: string) {
  return ext.runCommand({ command: "slack outbox", pmRoot, options: { action: "drain" }, global: { json: true } });
}

/** Keep tests strict about both parts of the host's typed refusal. */
export function assertDrainRefusal(response: Awaited<ReturnType<typeof drainCommand>>, code: string): void {
  assert.equal(response.exitCode, 2);
  assert.equal(response.errorCode, code);
}
