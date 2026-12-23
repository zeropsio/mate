import type { MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import type { EnvironmentId, ZeropsAgentId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";

import type { ZeropsMateDirectory } from "../../zerops/mateIdentities";
import type { MenuGroup } from "@t3tools/client-runtime/data";
import { mateSettingsOf } from "../settingsNext/mates/mates.logic";

/** The agent a Mate runs on, as its row names it. */
export interface CodingAgentName {
  readonly id: ZeropsAgentId | "opencode";
  readonly name: string;
}

/** A Mate on Coding agents: its face, its project and itself, and the agent it runs on. */
export interface CodingAgentMate {
  readonly kind: "mate";
  /** Where its coding agents are read and set: its page here opens on it. */
  readonly environmentId: EnvironmentId;
  readonly projectId: string;
  readonly project: string | undefined;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly chief: boolean;
  /** The first agent HQ records it on (a person's sign-in first, then a key); none while unknown. */
  readonly agent: CodingAgentName | undefined;
  /** How many more agents it runs on. */
  readonly moreAgents: number;
  /** Its container does not run: its agents are read once it is woken. */
  readonly asleep: boolean;
  /** It runs OpenCode on its organization's key and asks nobody to sign in. */
  readonly automated: boolean;
  /**
   * The Mate's own page, where its agents are signed in, while its sign-in waits on the person;
   * none otherwise, or while the menu does not list it.
   */
  readonly signIn: ReturnType<typeof mateSettingsOf>;
}

/** A computer this app is connected to that holds no Mate (the person's own, in development). */
export interface CodingAgentDevice {
  readonly kind: "device";
  readonly environmentId: EnvironmentId;
  readonly label: string;
}

export type CodingAgentPlace = CodingAgentMate | CodingAgentDevice;

/** The page's list: what waits for the person's sign-in, then the rest. */
export type CodingAgentMates =
  | { readonly kind: "finding" }
  | {
      readonly kind: "found";
      readonly waiting: ReadonlyArray<CodingAgentMate>;
      readonly signedIn: ReadonlyArray<CodingAgentPlace>;
    };

const agentNamed = (id: CodingAgentName["id"]): CodingAgentName => ({
  id,
  name: id === "opencode" ? "OpenCode" : ZEROPS_AGENT_NAMES[id],
});

/**
 * The Mates Coding agents lists: the person's own whose sign-in waits on them first (`signIns`,
 * `matesWaitingForSignIn`), then the rest of their own, and any other this app is connected to;
 * the Chief first, then by project. Computers connected that hold no Mate follow.
 */
export function codingAgentMates(input: {
  readonly isReady: boolean;
  readonly directory: ZeropsMateDirectory;
  readonly signIns: Readonly<Record<string, true>>;
  readonly rows: Readonly<Record<string, Pick<MateRowFacts, "mine" | "up" | "automated">>>;
  readonly agents: Readonly<Record<string, ReadonlyArray<ZeropsAgentId>>>;
  /** The menu's groups, which hold each Mate's own page. */
  readonly groups: ReadonlyArray<MenuGroup>;
  /** The environments this app is connected to, by their own label. */
  readonly connected: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly label: string;
  }>;
}): CodingAgentMates {
  if (!input.isReady) return { kind: "finding" };
  const linked = new Set(input.connected.map(({ environmentId }) => environmentId));
  const mates = new Map<string, CodingAgentMate>();
  for (const [environmentId, mate] of input.directory) {
    if (mate === null || mate.projectId === undefined) continue;
    const known = mates.get(mate.projectId);
    // A Mate the directory names twice opens where this app is connected to it.
    if (known !== undefined && (linked.has(known.environmentId) || !linked.has(environmentId)))
      continue;
    const row = input.rows[mate.projectId];
    const waits = input.signIns[mate.projectId] === true;
    if (!waits && row?.mine !== true && !linked.has(environmentId)) continue;
    const automated = row?.automated === true;
    const agents = waits ? [] : (input.agents[mate.projectId] ?? []);
    const first = automated ? "opencode" : agents[0];
    mates.set(mate.projectId, {
      kind: "mate",
      environmentId,
      projectId: mate.projectId,
      project: mate.project,
      name: mate.name,
      tint: mate.tint,
      shape: mate.shape,
      chief: mate.chief === true,
      agent: first === undefined ? undefined : agentNamed(first),
      moreAgents: automated ? 0 : Math.max(0, agents.length - 1),
      asleep: row !== undefined && !row.up,
      automated,
      signIn:
        waits && mate.groupId !== undefined
          ? mateSettingsOf(input.groups, mate.groupId, mate.projectId)
          : null,
    });
  }
  const ordered = [...mates.values()].toSorted(
    (left, right) =>
      Number(right.chief) - Number(left.chief) ||
      (left.project ?? left.name).localeCompare(right.project ?? right.name) ||
      left.name.localeCompare(right.name),
  );
  const devices = input.connected
    .filter(({ environmentId }) => (input.directory.get(environmentId) ?? null) === null)
    .map(({ environmentId, label }): CodingAgentDevice => ({
      kind: "device",
      environmentId,
      label,
    }));
  return {
    kind: "found",
    waiting: ordered.filter(({ projectId }) => input.signIns[projectId] === true),
    signedIn: [...ordered.filter(({ projectId }) => input.signIns[projectId] !== true), ...devices],
  };
}
