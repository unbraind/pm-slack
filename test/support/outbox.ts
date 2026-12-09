/** Helpers for real SQLite outbox scenarios, without replacing storage operations. */
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { TestContext } from "node:test";
import { init } from "@unbrained/pm-cli/sdk";
import { SlackOutbox } from "../../index.ts";

/** Observe completed SQLite operations without altering their results. */
export function boundaries(db: DatabaseSync, checkpoint: (sql: string) => void): () => void {
  const exec = db.exec;
  const prepare = db.prepare;
  db.exec = function (sql) { exec.call(this, sql); checkpoint(sql); };
  db.prepare = function (sql) {
    const statement = prepare.call(this, sql);
    for (const method of ["run", "get", "all"] as const) {
      const operation = statement[method];
      Object.defineProperty(statement, method, { value: (...args: SQLInputValue[]) => {
        const result: unknown = Reflect.apply(operation, statement, args);
        checkpoint(sql);
        return result;
      } });
    }
    return statement;
  };
  return () => { db.exec = exec; db.prepare = prepare; };
}

/** Open an enabled outbox bound to the owning test's lifecycle. */
export function enabledOutbox(t: TestContext, pmRoot: string, policy: NonNullable<Parameters<SlackOutbox["enable"]>[0]>): SlackOutbox {
  const box = new SlackOutbox(pmRoot);
  t.after(() => box.close());
  box.enable(policy);
  return box;
}

/** Initialize a real scratch tracker before opening its enabled outbox. */
export async function initializeOutbox(t: TestContext, name: string, client: { cwd: string; pmRoot: string; noExtensions: boolean }, policy: NonNullable<Parameters<SlackOutbox["enable"]>[0]>) {
  await init(name, { defaults: true, agentGuidance: "skip" }, client);
  return enabledOutbox(t, client.pmRoot, policy);
}

/** Discover real boundaries once, then rerun the scenario separately for each one. */
export async function eachBoundary(t: TestContext, label: string, race: (context: TestContext, boundary?: number) => Promise<number>) {
  let count = 0;
  await t.test("discover executed steps", async (context) => { count = await race(context); });
  for (let boundary = 0; boundary < count; boundary++) {
    await t.test(`${label} at step ${boundary}`, async (context) => { await race(context, boundary); });
  }
}
