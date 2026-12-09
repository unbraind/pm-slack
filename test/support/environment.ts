/** Manage environment overrides in suites that exercise real configuration parsing. */

/** Save the selected keys and return a callback that restores them verbatim. */
export function saveEnvironment(keys: readonly string[]): () => void {
  const previous = keys.map((key) => process.env[key]);
  return () => keys.forEach((key, index) => {
    const value = previous[index];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  });
}

/** Apply temporary environment keys, including explicitly absent values. */
export function overrideEnvironment(env: Record<string, string | undefined>): () => void {
  const restore = saveEnvironment(Object.keys(env));
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return restore;
}

/** Restore the original environment when a synchronous test block ends. */
export function withEnv(env: Record<string, string | undefined>, fn: () => void): void {
  const restore = overrideEnvironment(env);
  try { fn(); } finally { restore(); }
}

/** Restore the original environment only after an asynchronous test block settles. */
export async function withEnvAsync(env: Record<string, string | undefined>, fn: () => Promise<void>): Promise<void> {
  const restore = overrideEnvironment(env);
  try { await fn(); } finally { restore(); }
}

/** Temporarily prevent git use within a non-git tracker scenario. */
export function isolateGit(directory: string, ceiling: string): () => void {
  return overrideEnvironment({ PATH: directory, GIT_CEILING_DIRECTORIES: ceiling });
}

/** Remove ambient Slack configuration and isolate git until fixture teardown. */
export function isolateSlackEnvironment(directory: string, ceiling: string): () => void {
  const slackKeys = () => Object.keys(process.env).filter((key) => key.startsWith("PM_SLACK_"));
  const keys = slackKeys();
  const restore = saveEnvironment([...keys, "PATH", "GIT_CEILING_DIRECTORIES"]);
  for (const key of keys) delete process.env[key];
  isolateGit(directory, ceiling);
  return () => {
    for (const key of slackKeys()) delete process.env[key];
    restore();
  };
}
