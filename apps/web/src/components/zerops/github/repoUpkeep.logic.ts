import type { HqRemoteProbe, RepoListEntry } from "@t3tools/shared/hqChanges";
import {
  hostWords,
  remoteStop,
  repoRelationship,
  type ConnectionAct,
  type RepoPress,
  type RepoState,
  type ShownRepo,
} from "@t3tools/client-runtime/zerops/repoState";

/** Operations available to a repository's upkeep; those that change what stands take the row shown. */
export interface RepoRowActions {
  /** Presses a disconnect: its request id at once, `sent` once its owner answered. */
  readonly sendDisconnect?: (shown: ShownRepo) => {
    readonly requestId: string;
    readonly sent: Promise<unknown>;
  };
  readonly replaceToken?: (shown: ShownRepo, token: string) => Promise<HqRemoteProbe>;
  readonly unfollow?: (shown: ShownRepo) => Promise<void>;
  /** HQ asks GitHub again for the repository's refused push (`POST …/remote/check`). */
  readonly check?: (repo: string, basis?: string) => Promise<void>;
  readonly deleteRepository?: (shown: ShownRepo) => Promise<void>;
}

export type RepositoryUpkeepEntry =
  | "open"
  | "connect"
  | "change"
  | "token"
  | "disconnect"
  | "unfollow"
  | "delete";

/**
 * Whether the changes open on the repository wait for its link to the host. Only an app's link
 * carries them there; a token pushes for a release or a Git stage alone.
 */
export const holdsChanges = (
  fix: RepoState["fix"] | undefined,
  entry: Parameters<typeof remoteStop>[0],
) => fix === "reconnect" || remoteStop(entry)?.via === "app";

/** The ordered upkeep offered for the facts and operations HQ gives this person. */
export function repositoryUpkeep(input: {
  readonly remote: ShownRepo["remote"];
  readonly follows: ShownRepo["follows"];
  readonly canDelete: RepoListEntry["canDelete"];
  readonly destination: RepoState["destination"];
  readonly offers?: RepoState["offers"];
  readonly writes: boolean;
  readonly press: RepoPress;
  readonly actions: RepoRowActions;
}): RepositoryUpkeepEntry[] {
  const { canDelete, destination, writes, press, actions } = input;
  const { kind, remote } = repoRelationship(input);
  const manage = input.offers?.manage ?? true;
  const entries: RepositoryUpkeepEntry[] = [];
  if (remote != null && destination !== null) entries.push("open");
  if (writes && press === null && (input.offers?.picker ?? true))
    entries.push(kind === "local" ? "connect" : "change");
  if (
    writes &&
    press === null &&
    remote != null &&
    remote.via !== "app" &&
    manage &&
    actions.replaceToken !== undefined
  )
    entries.push("token");
  if (writes && press === null && remote != null && manage && actions.sendDisconnect !== undefined)
    entries.push("disconnect");
  if (writes && kind === "imported" && actions.unfollow !== undefined) entries.push("unfollow");
  if (canDelete?.allow === true && actions.deleteRepository !== undefined) entries.push("delete");
  return entries;
}

/** The menu's verbs, less those the repository's own fixes already show as buttons. */
export function repositoryMenu(
  entries: readonly RepositoryUpkeepEntry[],
  fixes: readonly ConnectionAct[],
) {
  const shown: Partial<Record<RepositoryUpkeepEntry, ConnectionAct>> = {
    connect: "connect",
    change: "reconnect",
    token: "replace-token",
    disconnect: "disconnect",
  };
  return entries.filter((entry) => {
    const fix = shown[entry];
    return fix === undefined || !fixes.includes(fix);
  });
}

/** Groups the offered verbs for the repository's menu, leaving out empty groups. */
export function repositoryUpkeepGroups(
  entries: readonly RepositoryUpkeepEntry[],
): RepositoryUpkeepEntry[][] {
  const groups: RepositoryUpkeepEntry[][] = [
    ["open"],
    ["connect", "change", "token", "disconnect", "unfollow"],
    ["delete"],
  ];
  return groups
    .map((group) => group.filter((entry) => entries.includes(entry)))
    .filter((group) => group.length > 0);
}

/**
 * What the repository's Delete leaves where its code goes, named on the host of the remote HQ
 * records for it, or of the one it follows; `null` while it goes nowhere.
 */
export function deleteFromMateKeeps(
  repo: Pick<ShownRepo, "remote" | "follows">,
  destination: RepoState["destination"],
): string | null {
  const url = repoRelationship(repo).address;
  if (url === undefined || destination === null) return null;
  return `${destination.label} on ${hostWords(url)} stays as it is.`;
}
