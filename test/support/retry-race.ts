/** Shared staggered retry transport for source and native Bun outbox tests. */
import type { SlackOutbox } from "../../outbox.ts";

/** Keep the replacement group's transport open while the earlier sender finishes. */
export function holdNewerRetry(peer: Pick<SlackOutbox, "resolve" | "drainCoalesced">, key: string) {
  peer.resolve(key, "retry", { force: true });
  let release!: () => void;
  let accepted = 0;
  const newer = peer.drainCoalesced(async () => {
    accepted += 1;
    await new Promise<void>((done) => { release = done; });
    return "ambiguous";
  });
  return { newer, release: () => release(), accepted: () => accepted };
}
