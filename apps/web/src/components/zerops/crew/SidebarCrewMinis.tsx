/**
 * A Mate's crews after its name, on the row's first line, as the top bar's lights drawn small
 * (`crewLights`): the crew at work by its crewmates' faces, each always in its own place, whoever
 * works now in colour and the rest gone grey, one that asks the viewer with the amber dot; then how
 * far its run is, after two bars while it is paused. The Mate's own face turns its ring for all of
 * them (`WorkRing`). A row never grows, and nobody moves when a crew starts or ends.
 *
 * They sit inside the row's own button: they open nothing and take no focus. The crew's
 * words ride in the row's accessible name.
 *
 * Read from HQ (`useMateCrews`, the source `useMateCrew` reads), one subscription per Mate,
 * or a crew handed in instead (a harness).
 */
import { crewFar, crewFarWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import { PauseIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { useMateCrews, type MateCrewRead } from "../../../zerops/crew/useCrew";
import { Dot } from "../../ui/dot";
import { FACE_GREY, FACE_PAINT_EASE } from "../menuFace";
import { MateFace } from "../primitives";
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
 * The faces, inline after the Mate's name, on its first line; nothing for no crew. Under a Mate
 * that is not the viewer's they wear its grey (`FACE_GREY`).
 */
export function SidebarCrewMinis({
  facts,
  grey = false,
}: {
  readonly facts: CrewRowFacts;
  readonly grey?: boolean;
}): ReactNode {
  const { faces, more, moreAsks } = facts.lights;
  return (
    <span
      className={cn(
        "ms-0.5 inline-flex h-5.5 flex-none items-center gap-0.75 [--mark-ground:var(--menu-ground)]",
        grey && FACE_GREY,
      )}
      data-zerops-surface="sidebar-crew-minis"
    >
      <span className="sr-only">{facts.words}</span>
      <span className="flex items-center gap-px">
        {faces.map((face) => (
          <span
            className={cn(
              "relative flex size-4",
              FACE_PAINT_EASE,
              face.quiet === true && FACE_GREY,
              // Its dot stands over the face after it.
              face.state === "needs" && "z-1",
            )}
            key={face.key}
          >
            <MateFace
              className="size-4"
              greets
              known={facts.known}
              shape={face.shape}
              size={16}
              state={face.state}
              tint={face.tint}
            />
            {face.state === "needs" ? <Dot corner="top-end" size="sm" tone="warning" /> : null}
          </span>
        ))}
      </span>
      {more === 0 ? null : (
        <span
          aria-hidden="true"
          className="relative text-caption text-sidebar-muted-foreground tabular-nums"
        >
          {`+${String(more)}`}
          {moreAsks ? <Dot corner="top-end" size="sm" tone="warning" /> : null}
        </span>
      )}
    </span>
  );
}

const FAR_CLASS =
  "inline-flex h-5.5 flex-none items-center text-caption text-sidebar-muted-foreground tabular-nums";

/**
 * How far its crew's run is, after its faces; the first of the row's marks to give way. Each part is
 * a badge of its own: with no room for the word, "2 of 6" stands alone, as counts of done pieces do.
 * "3 of 6 in review" stands whole or not at all.
 */
export function SidebarCrewFar({ facts }: { readonly facts: CrewRowFacts }): ReactNode {
  const { progress } = facts;
  const done = progress !== undefined && crewFar(progress).what === "done";
  return (
    <>
      {facts.paused ? (
        <span className={FAR_CLASS}>
          <PauseIcon aria-label="Crew paused" className="size-2.5 fill-current" role="img" />
        </span>
      ) : null}
      {progress === undefined ? null : (
        <span className={FAR_CLASS} data-zerops-surface="sidebar-crew-far">
          {done ? `${String(progress.done)} of ${String(progress.total)}` : crewFarWords(progress)}
        </span>
      )}
      {/* A word's space from its number, not a badge's. */}
      {done ? <span className={cn(FAR_CLASS, "-ms-0.75")}>done</span> : null}
    </>
  );
}
