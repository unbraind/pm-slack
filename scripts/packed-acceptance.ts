/** Shared artifact capture and isolated host installation for packed acceptance. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const hostShapes = ["project-local", "npm-global", "bun-global", "npx", "bunx"] as const;
type HostShape = typeof hostShapes[number];
const root = resolve(import.meta.dirname, "..");

/** Build a child environment that cannot inherit private configuration or enable telemetry in fixtures. */
export function packedEnvironment(directory: string): NodeJS.ProcessEnv {
  const childEnv = { ...process.env };
  for (const key of Object.keys(childEnv)) {
    if (/token|secret|password|credential|api[_-]?key|auth|NPM_MEDIA_SERVER/i.test(key) || /^PM_/.test(key) || key.toLowerCase() === "npm_config_allow_scripts") delete childEnv[key];
  }
  childEnv.NPM_CONFIG_USERCONFIG = "/dev/null";
  childEnv.npm_config_userconfig = "/dev/null";
  childEnv.NPM_CONFIG_CACHE = join(directory, "npm-cache");
  childEnv.HOME = join(directory, "home");
  childEnv.GIT_CONFIG_GLOBAL = "/dev/null";
  childEnv.GIT_CONFIG_NOSYSTEM = "1";
  childEnv.GIT_CEILING_DIRECTORIES = tmpdir();
  childEnv.BUN_INSTALL_CACHE_DIR = join(directory, "bun-cache");
  childEnv.PM_TELEMETRY_DISABLED = "1";
  childEnv.PM_SENTRY_DISABLED = "1";
  mkdirSync(childEnv.HOME, { recursive: true });
  return childEnv;
}

/** Execute an explicit package-manager or host operation with isolated configuration. */
export function packedRun(childEnv: NodeJS.ProcessEnv, maxBuffer: number, redactErrors = false) {
  return (command: string, args: string[], cwd: string, timeout?: number): string => {
    try {
      return execFileSync(command, args, { cwd, env: childEnv, encoding: "utf8", timeout, maxBuffer, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      if (!redactErrors) throw error;
      throw new Error(`Packed acceptance operation failed: ${command.split("/").at(-1)} ${args[0]}`);
    }
  };
}

/** Return the SHA-256 of the exact captured artifact. */
export function artifactDigest(artifact: string): string {
  return createHash("sha256").update(readFileSync(artifact)).digest("hex");
}

/** Capture one artifact and unpack those same bytes for all the host shapes. */
export function capturePackage(run: ReturnType<typeof packedRun>, directory: string) {
  const packed = JSON.parse(run("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", directory], root)) as { filename: string; files: { path: string }[] }[];
  const artifact = join(directory, packed[0]!.filename);
  const digest = artifactDigest(artifact);
  const extracted = join(directory, "artifact");
  mkdirSync(extracted);
  run("tar", ["xzf", artifact, "-C", extracted], directory);
  return { artifact, digest, extracted, files: packed[0]!.files };
}

const toolchain = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { devDependencies: Record<string, string> };
/** Match the host version pinned by this package. */
export const host = `@unbrained/pm-cli@${toolchain.devDependencies["@unbrained/pm-cli"]}`;

/** Acquire the pinned pm host and install the captured extension through that host. */
function installPackedHost(
  run: ReturnType<typeof packedRun>, childEnv: NodeJS.ProcessEnv, directory: string, extracted: string, shape: HostShape, project: string,
) {
  const workspace = join(directory, shape);
  const prefix = join(workspace, "host");
  mkdirSync(workspace);
  let command: string;
  let lead: string[] = [];
  if (shape === "project-local") {
    run("npm", ["install", "--ignore-scripts", "--no-package-lock", "--prefix", prefix, host], workspace);
    command = join(prefix, "node_modules", ".bin", "pm");
  } else if (shape === "npm-global") {
    run("npm", ["install", "--global", "--ignore-scripts", "--prefix", prefix, host], workspace);
    command = join(prefix, "bin", "pm");
  } else if (shape === "bun-global") {
    childEnv.BUN_INSTALL_GLOBAL_DIR = join(prefix, "global");
    childEnv.BUN_INSTALL_BIN = join(prefix, "bin");
    run("bun", ["add", "--global", "--ignore-scripts", host], workspace);
    command = join(prefix, "bin", "pm");
  } else if (shape === "npx") {
    command = "npm";
    lead = ["exec", "--yes", `--package=${host}`, "--", "pm"];
  } else {
    command = "bun";
    lead = ["x", "--bun", host];
  }
  /** Run through the installed host with the explicit JSON contract. */
  const pm = (args: string[], timeout?: number) => run(command, [...lead, ...args, "--json"], workspace, timeout);
  pm(["init", project, "--defaults", "--agent-guidance", "skip"]);
  pm(["package", "install", join(extracted, "package"), "--project"]);
  return { workspace, command, lead, pm };
}

/** Install hosts lazily so all checks for one shape finish before the next install. */
export function* packedHosts(
  run: ReturnType<typeof packedRun>, childEnv: NodeJS.ProcessEnv, directory: string, extracted: string, project: string,
) {
  for (const shape of hostShapes) {
    yield { shape, ...installPackedHost(run, childEnv, directory, extracted, shape, project) };
  }
}

/** Execute a probe using the selected host shape's native runtime. */
export function runPackedProbe(run: ReturnType<typeof packedRun>, shape: HostShape, code: string, workspace: string, timeout?: number): string {
  const nativeBun = shape === "bun-global" || shape === "bunx";
  return run(nativeBun ? "bun" : process.execPath, nativeBun ? ["--eval", code] : ["--input-type=module", "--eval", code], workspace, timeout);
}
