/** The view of the tracker that reads the user's project with the item types of the installed packages and nothing else of them. */
import { createEmptyExtensionRegistrationRegistry, getActiveExtensionRegistrations, PmClient, runWithActiveExtensions, setActiveExtensionRegistrations } from "@unbrained/pm-cli/sdk";
import type { PmCompleteListResult } from "@unbrained/pm-cli/sdk";

/** Item types copied from the running pm into a scope that loads no package. */
type ActiveItemTypes = NonNullable<ReturnType<typeof getActiveExtensionRegistrations>>["item_types"];

/**
 * Run in a scope of its own, with the given item types and nothing else of the
 * installed packages.
 *
 * Without the types, pm leaves out every item of a package type and still calls a
 * list complete, and it cannot find such an item. Everything else must stay out:
 * a read runs no read hook of another package, and a write adds no default field
 * of another package. The running pm keeps its packages. runInActiveExtensionScope
 * would change them.
 */
function inOwnScope<T>(pmRoot: string, itemTypes: ActiveItemTypes, run: () => Promise<T>): Promise<T> {
  return runWithActiveExtensions({ path: pmRoot, noExtensions: true }, async () => {
    setActiveExtensionRegistrations({ ...createEmptyExtensionRegistrationRegistry(), item_types: itemTypes });
    return run();
  });
}

/**
 * Run a read of the user's project {@link inOwnScope}.
 * Outside a running pm there are no packages to keep out, and the behaviour stays as it is.
 */
async function withPackageTypes<T>(pmRoot: string, run: () => T | Promise<T>): Promise<T> {
  const active = getActiveExtensionRegistrations();
  return active === null ? run() : inOwnScope(pmRoot, active.item_types, async () => run());
}

/** Read every item of the project with the item types of all installed packages, and start no hook of them. */
export function readCompleteItems(pmRoot: string): Promise<PmCompleteListResult> {
  return withPackageTypes(pmRoot, () => (getActiveExtensionRegistrations() === null
    ? new PmClient({ pmRoot, noExtensions: true })
    : PmClient.forActiveExtensionHost({ pmRoot, noExtensions: true })).listAllComplete({}));
}
