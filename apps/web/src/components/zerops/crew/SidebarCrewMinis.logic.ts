/**
 * A crew as mini Mates after its Mate's name in the left menu, like ducklings (the owner,
 * 2026-10-12: "crew can have like mini mates somewhere with some fun effect"): every crewmate's
 * face in its state, in a fixed order — the lead, then the crew's order; one that needs the viewer
 * says so by its face, never by moving —
 * the crew's one fact that needs the viewer, risen into its Mate's own line, and the finished
 * work the viewer may land, for the project's Review tag. A crew never adds a line to its Mate.
 *
 * Read from the crew's digest in its Mate's overview (`@t3tools/shared/mateLink`), as HQ hands it
 * on — the same for a Mate nobody opened as for the open one. Every word comes from
 * `crew/phrases.ts` (R5); a face and its corner mark are decided where the Crew tab's are
 * (`crewFace`), from its chat's kind (`crewFaces`) and what the crew needs of the viewer.
 */
import {
  CREW_MINI_NEEDS_WORD,
  crewLineAsksWord,
  crewLineBrokenWord,
  crewLineNeedsWord,
  crewLineReadyWord,
  crewMiniDoingWord,
  crewRowWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewStatus, EnvironmentId, ZeropsUserId } from "@t3tools/contracts";
import {
  MATE_SHAPE_OF_TINT,
  type MateMarkState,
  type MateShapeId,
  type MateTintId,
} from "@t3tools/shared/brand";
import type { CrewDigest, OverviewLogins } from "@t3tools/shared/mateLink";

import { crewFaces, crewTaskReviewable } from "~/zerops/crew/crewDigest";

import { crewFace, crewNeedBroken, crewNeedsByHandle, type CrewMark } from "./CrewRows.logic";

/** All a crewmate needs of you is its finished pieces' review. */
const onlyReady = (kinds: ReadonlyArray<string>) =>
  kinds.length > 0 && kinds.every((kind) => kind === "ready-to-land");

/**
 * A crew handed to the menu instead of HQ's (a harness): its status for the Mate's menu, its
 * digest for the minis, whose its logins are, and — for its Review items — the Mate's
 * environment.
 */
export interface SidebarCrewRead {
  readonly status: CrewStatus | null;
  readonly crew: CrewDigest | null;
  readonly logins: OverviewLogins;
  readonly environmentId?: EnvironmentId | undefined;
}

/** What a Mate's crew row is read from: HQ's view of it (`MateCrewRead`) or a fixture's. */
export interface CrewRowRead {
  readonly crew: CrewDigest | null;
  readonly logins: OverviewLogins;
  /** What the crew does is HQ's answer now; otherwise its faces stand at rest. */
  readonly current: boolean;
  /** The Mate's environment, where its crew's review opens. */
  readonly environmentId: EnvironmentId | undefined;
  /** Its Mate is the viewer's own (HQ's `waitsOnViewer`): only then does the crew need them. */
  readonly mine: boolean;
  /** Who is looking, for whose a crewmate's login is. */
  readonly viewerSubject: ZeropsUserId | undefined;
}

export interface CrewMini {
  /** The crewmate's handle. */
  readonly id: string;
  readonly name: string;
  readonly lead: boolean;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  /** Its face and its corner mark, as the conversation's line and the Crew tab wear them. */
  readonly face: MateMarkState;
  readonly mark: CrewMark | null;
  /** At work, needing the viewer — its face asks or its mark is on — or at rest. */
  readonly state: "working" | "needs" | "idle";
  /** What it is doing or asks, for its tooltip. */
  readonly doing: string | undefined;
}

export interface CrewReviewItem {
  /** `crew:<environmentId>:<taskId>` */
  readonly key: string;
  readonly target: {
    readonly kind: "crew-task";
    readonly environmentId: EnvironmentId;
    readonly taskId: string;
  };
  readonly title: string;
  readonly crewmate: {
    readonly name: string;
    readonly tint: MateTintId;
    readonly shape: MateShapeId;
  };
}

export interface CrewRowFacts {
  /** Up to 4 shown whole, the rest as "+N" (5 or fewer: all whole). */
  readonly minis: ReadonlyArray<CrewMini>;
  readonly more: number;
  /** A crewmate folded into "+N" needs the viewer: the "+N" wears the need's mark. */
  readonly moreNeeds: boolean;
  /**
   * Whether the states are read now: otherwise they stand at rest from memory, and a change is
   * no arrival to greet.
   */
  readonly known: boolean;
  /** The crew's fact that needs the viewer, for its Mate's second line; only under their own Mate. */
  readonly need:
    | { readonly kind: "ask" | "land"; readonly crewmate: string; readonly words: string }
    | undefined;
  /** Finished work the viewer may land from here, for the project's Review tag. */
  readonly reviews: ReadonlyArray<CrewReviewItem>;
  /** The crew's whole state in words, for the Mate row's accessible name. */
  readonly words: string;
}

/** How many crewmates are drawn whole at most; past one more, the rest fold into "+N". */
const WHOLE = 4;

/** Every fact of a Mate's crew the menu draws; nothing without a crew. */
export function crewRowFacts(read: CrewRowRead): CrewRowFacts | undefined {
  const { crew, current, mine } = read;
  if (crew === null || crew.crewmates.length === 0) return undefined;
  const faces = crewFaces(crew, mine);
  // What the crew needs of you, by crewmate, as its Crew tab reads it (`crewNeedsByHandle`) —
  // under another's Mate nothing: the crew waits on its owner.
  const needs = mine
    ? crewNeedsByHandle(
        crew.attention,
        crew.crewmates.map((mate) => ({ handle: mate.handle, kind: mate.lead ? "lead" : "" })),
      )
    : new Map<string, ReadonlyArray<CrewDigest["attention"][number]>>();
  const needsOf = (handle: string): ReadonlyArray<string> =>
    current ? (needs.get(handle) ?? []).map((row) => row.kind) : [];
  const all = faces.map((face, index): CrewMini => {
    const kind = crew.crewmates[index]?.threadKind ?? null;
    // Its face and mark as the conversation's line and the Crew tab wear them (`crewFace`): HQ's
    // digest tells no copy being made or broken, so only its needs say what is.
    const shown = current
      ? crewFace({
          face: face.state,
          working: face.state === "working",
          readying: false,
          needs: needsOf(face.handle),
          broken: false,
        })
      : { face: "idle" as const, mark: null, needsYou: false };
    const asks = shown.face === "needs" || shown.mark !== null;
    return {
      id: face.handle,
      name: face.displayName,
      lead: face.lead,
      tint: face.tint,
      shape: MATE_SHAPE_OF_TINT[face.tint],
      face: shown.face,
      mark: shown.mark,
      state: shown.face === "working" ? "working" : asks ? "needs" : "idle",
      doing: !current
        ? undefined
        : (crewMiniDoingWord(kind, mine) ?? (asks ? CREW_MINI_NEEDS_WORD : undefined)),
    };
  });
  // A fixed order, whatever each one does: a face that moved on every change could not be found.
  const ordered = all.toSorted((a, b) => Number(b.lead) - Number(a.lead));
  const minis = ordered.length > WHOLE + 1 ? ordered.slice(0, WHOLE) : ordered;

  const nameOf = (handle: string) => all.find((mini) => mini.id === handle)?.name ?? handle;
  const ready = current && crew.personLands ? crew.readyTasks : [];
  // The crew's line under its Mate, the first that holds, the lead first within each: something
  // of a crewmate broken (red outranks amber, as on its face); one crewmate's question, or whoever
  // else needs you; then the finished pieces waiting for your review.
  const broken = ordered.find((mini) => mini.mark === "failed");
  const brokenKind = broken === undefined ? undefined : needsOf(broken.id).find(crewNeedBroken);
  // Whoever needs you for more than a finished piece: a piece is said by the last line.
  const asking = ordered.filter((mini) => mini.state === "needs" && !onlyReady(needsOf(mini.id)));
  const [firstAsking] = asking;
  const firstReady = ready[0];
  const need: CrewRowFacts["need"] =
    !current || !mine
      ? undefined
      : broken !== undefined && brokenKind !== undefined
        ? { kind: "ask", crewmate: broken.name, words: crewLineBrokenWord(broken.name, brokenKind) }
        : firstAsking !== undefined
          ? {
              kind: "ask",
              crewmate: firstAsking.name,
              words:
                asking.length === 1 &&
                needsOf(firstAsking.id).length > 0 &&
                needsOf(firstAsking.id).every((kind) => kind === "question")
                  ? crewLineAsksWord(firstAsking.name)
                  : crewLineNeedsWord(asking.map((mini) => mini.name)),
            }
          : firstReady !== undefined
            ? {
                kind: "land",
                crewmate: nameOf(firstReady.owner),
                words: crewLineReadyWord(ready.map((task) => nameOf(task.owner))),
              }
            : undefined;

  const environmentId = read.environmentId;
  const reviewable = crewTaskReviewable(crew, read.logins, read.viewerSubject);
  const reviews =
    environmentId === undefined
      ? []
      : ready
          .filter((task) => reviewable(task.id))
          .map((task): CrewReviewItem => {
            const owner = all.find((mini) => mini.id === task.owner);
            const name = owner?.name ?? task.owner;
            return {
              key: `crew:${environmentId}:${task.id}`,
              target: { kind: "crew-task", environmentId, taskId: task.id },
              title: crewLineReadyWord([name]),
              crewmate: {
                name,
                tint: owner?.tint ?? faces[0]!.tint,
                shape: owner?.shape ?? MATE_SHAPE_OF_TINT[faces[0]!.tint],
              },
            };
          });

  return {
    minis,
    more: ordered.length - minis.length,
    moreNeeds: ordered.slice(minis.length).some((mini) => mini.state === "needs"),
    known: current,
    need,
    reviews,
    words: crewRowWords(all),
  };
}
