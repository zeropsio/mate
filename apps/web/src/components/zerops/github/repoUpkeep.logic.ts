import type { HqRemoteProbe, RepoListEntry } from "@t3tools/shared/hqChanges";
import {
  hostWords,
  type RepoPress,
  type RepoState,
} from "@t3tools/client-runtime/zerops/repoState";

/** Operations available to a repository's upkeep. */
export interface RepoRowActions {
  /** Presses a disconnect: its request id at once, `sent` once its owner answered. */
  readonly sendDisconnect?: (repo: string) => {
    readonly requestId: string;
    readonly sent: Promise<unknown>;
  };
  readonly replaceToken?: (repo: string, token: string) => Promise<HqRemoteProbe>;
  readonly unfollow?: (repo: string) => Promise<void>;
  /** HQ asks GitHub again for the repository's refused push (`POST …/remote/check`). */
  readonly check?: (repo: string) => Promise<void>;
  readonly deleteRepository?: (repo: string) => Promise<void>;
}

export type RepositoryUpkeepEntry =
  | "open"
  | "connect"
  | "change"
  | "token"
  | "disconnect"
  | "unfollow"
  | "delete";

/** The ordered upkeep offered for the facts and operations HQ gives this person. */
export function repositoryUpkeep({
  remote,
  follows,
  canDelete,
  destination,
  writes,
  press,
  actions,
}: {
  readonly remote: RepoListEntry["remote"];
  readonly follows: RepoListEntry["follows"];
  readonly canDelete: RepoListEntry["canDelete"];
  readonly destination: RepoState["destination"];
  readonly writes: boolean;
  readonly press: RepoPress;
  readonly actions: RepoRowActions;
}): RepositoryUpkeepEntry[] {
  const entries: RepositoryUpkeepEntry[] = [];
  if (remote != null && destination !== null) entries.push("open");
  if (writes && press === null && remote == null && follows === undefined) entries.push("connect");
  if (writes && press === null && (remote != null || follows !== undefined)) entries.push("change");
  if (
    writes &&
    press === null &&
    remote != null &&
    remote.via !== "app" &&
    actions.replaceToken !== undefined
  )
    entries.push("token");
  if (writes && press === null && remote != null && actions.sendDisconnect !== undefined)
    entries.push("disconnect");
  if (writes && remote == null && follows !== undefined && actions.unfollow !== undefined)
    entries.push("unfollow");
  if (canDelete?.allow === true && actions.deleteRepository !== undefined) entries.push("delete");
  return entries;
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
  repo: Pick<RepoListEntry, "remote" | "follows">,
  destination: RepoState["destination"],
): string | null {
  const url = repo.remote?.url ?? repo.follows;
  if (url === undefined || destination === null) return null;
  return `${destination.label} on ${hostWords(url)} stays as it is.`;
}
