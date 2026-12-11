/**
 * A Mate's crewmates after its name, on the row's first line: the one cluster (FINAL rule 2) at
 * 20 px, the app bar's own (`mateCrews`), every crewmate of its crews once; the rest as
 * a quiet "+N" beside it, and its corner the needs-you dot while any of them needs the viewer. At
 * 20 px the spinner would stand as tall as the faces: a crewmate at work says so in its own face.
 * A row never grows, and nothing moves when a crew starts or ends.
 *
 * The cluster sits inside the row's own button: it opens nothing and takes no focus. The crew's
 * words ride in the row's accessible name.
 *
 * Read from HQ (`useMateCrews`, the source `useMateCrew` reads), one subscription per Mate,
 * or a crew handed in instead (a harness).
 */
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { useMateCrews, type MateCrewRead } from "../../../zerops/crew/useCrew";
import { FACE_GREY } from "../menuFace";
import { FaceCluster } from "../primitives";
import { crewRowFacts, type CrewRowFacts, type SidebarCrewRead } from "./SidebarCrewMinis.logic";

export type { CrewRowFacts, SidebarCrewRead } from "./SidebarCrewMinis.logic";

/** A listed Mate whose crew the menu draws. */
export interface CrewRowMate {
  /** Its project: what HQ holds its overview under, and the key of its facts. */
  readonly projectId: string;
  /** Its Mate is the viewer's own (HQ's `waitsOnViewer`): only then does the crew need them. */
  readonly mine: boolean;
  /** Its Mate's name, as its crews' words say them. */
  readonly name: string;
  /** A crew handed in instead of HQ's; absent, the row reads HQ's. */
  readonly read?: SidebarCrewRead | undefined;
}

/**
 * The facts of a crew as last derived, by the read they came from: a read HQ's atom keeps
 * (structurally shared, so the same object while nothing changes) yields the same facts, and
 * the menu's memoised rows stay put.
 */
const FACTS = new WeakMap<object, Map<string, CrewRowFacts | undefined>>();

function factsOf(
  source: MateCrewRead | SidebarCrewRead,
  mine: boolean,
  mateName: string,
): CrewRowFacts | undefined {
  const key = `${String(mine)}\n${mateName}`;
  let held = FACTS.get(source);
  if (held === undefined) {
    held = new Map();
    FACTS.set(source, held);
  }
  if (held.has(key)) return held.get(key);
  const facts = crewRowFacts({
    crew: source.crew,
    current: "current" in source ? source.current : true,
    mine,
    mateName,
  });
  held.set(key, facts);
  return facts;
}

/**
 * Every listed Mate's crew facts at once (a group row needs its Mates' asks): one subscription
 * per Mate, keyed by its project (`useMateCrews`); no Mate without a crew in the map. `read` hands
 * a fixture in instead of HQ's.
 */
export function useCrewRows(mates: ReadonlyArray<CrewRowMate>): ReadonlyMap<string, CrewRowFacts> {
  const fromHq = useMateCrews(
    mates.flatMap((mate) => (mate.read === undefined ? [mate.projectId] : [])),
  );
  const rows = new Map<string, CrewRowFacts>();
  for (const mate of mates) {
    const source = mate.read ?? fromHq.get(mate.projectId);
    if (source === undefined) continue;
    const facts = factsOf(source, mate.mine, mate.name);
    if (facts !== undefined) rows.set(mate.projectId, facts);
  }
  return rows;
}

/**
 * The cluster: inline, after the Mate's name, on its first line; nothing for no crew. Under a Mate
 * that is not the viewer's its faces wear its grey (`FACE_GREY`).
 */
export function SidebarCrewMinis({
  facts,
  grey = false,
}: {
  readonly facts: CrewRowFacts;
  readonly grey?: boolean;
}): ReactNode {
  const { cluster } = facts;
  return (
    <span
      className={cn("ms-0.5 inline-flex h-5.5 flex-none items-center gap-0.75", grey && FACE_GREY)}
      data-zerops-surface="sidebar-crew-minis"
    >
      <span className="sr-only">{facts.words}</span>
      <FaceCluster
        corner={cluster.corner === "asks" ? "asks" : null}
        faces={cluster.faces.map((face) => ({ ...face, known: facts.known }))}
        greets
        size={20}
      />
      {cluster.more === 0 ? null : (
        <span
          aria-hidden="true"
          className="text-caption text-sidebar-muted-foreground tabular-nums"
        >{`+${String(cluster.more)}`}</span>
      )}
    </span>
  );
}
