/** Capture human output while keeping the calling test responsible for restoration. */

/** Capture console diagnostics as rendered text. */
export function captureStderr(lines: string[]): () => void {
  const original = console.error;
  console.error = (...args: unknown[]) => { lines.push(args.join(" ")); };
  return () => { console.error = original; };
}

/** Capture writes without redirecting the Node test reporter's own streams. */
export function captureStdout(chunks: string[]): () => void {
  const original = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    chunks.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  return () => { process.stdout.write = original; };
}
