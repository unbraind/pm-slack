/** Shared loopback webhook lifecycle for integration tests. */
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { TestContext } from "node:test";

/** Start a synthetic listener and optionally register teardown with the owning test. */
export async function listenWebhook(server: Server, t?: TestContext): Promise<number> {
  await new Promise<void>((ready) => { server.listen(0, "127.0.0.1", ready); });
  t?.after(() => closeWebhook(server));
  return (server.address() as AddressInfo).port;
}

/** Close the synthetic listener; let callers with a close-error assertion manage their own callback. */
export function closeWebhook(server: Server): Promise<void> {
  return new Promise((done) => { server.close(() => done()); });
}

/** Format the webhook endpoint used by the local HTTP scenarios. */
export function localWebhook(port: number, path = "/hook"): string {
  return `http://127.0.0.1:${port}${path}`;
}

/** Accept a whole UTF-8 request and record the bytes for payload assertions. */
export async function capturingWebhook() {
  let received = "";
  const server = createServer((req, res) => {
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => { received += chunk; });
    req.on("end", () => { res.writeHead(200); res.end("ok"); });
  });
  const port = await listenWebhook(server);
  return { server, port, body: () => received };
}
