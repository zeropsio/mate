/**
 * The one next step on a project's page: what is broken, with its fix, or the next good step (a
 * release ready to go live, a change ready to try, a task that waits on the reader), with its one
 * press. None for a reader who may change nothing, and held while what decides it is read.
 *
 * @module data/projections/project/projectStep
 */
import { workReference } from "@t3tools/shared/hqWork";

import type { ProjectionReads } from "../../store.ts";
import type { ApplicationFlowKey } from "../applicationFlow.ts";
import { appWork, appWorkIsReading } from "../appWork.ts";
import { placeRowsOfApplication, type PlaceRowsRead } from "../place/placeRows.ts";
import { needsOfViewer, type NeedsYouItem } from "../viewer/needsYou.ts";
import { offersOfProject } from "./projectOffers.ts";
import { releaseOfProject, type ProjectReleaseRead } from "./projectRelease.ts";

/** Where a step's press leads. */
export type ProjectStepTarget =
  /** The release's review, where it goes live. */
  | { readonly kind: "release" }
  /** The task's or change's sheet on the project's Board. */
  | { readonly kind: "board"; readonly work: string }
  /** A place's page, by its key (`placeRows`' `page`). */
  | { readonly kind: "place"; readonly key: string }
  /** The fix asked of the reader's Mate (`projectStepFixed`). */
  | { readonly kind: "fix" };

/** What broke, as the fix asked of a Mate quotes it. */
export interface ProjectStepProblem {
  readonly what: string;
  readonly error: string | undefined;
  readonly at: string | undefined;
  /** What the Mate is asked to do. */
  readonly ask: string;
}

export interface ProjectStep {
  /** `failing`: something is broken; the rest are the next good step. */
  readonly kind: "failing" | "release" | "ready" | "board";
  /** The fact ("#3 is ready to try"); the verb stands on the press alone. */
  readonly title: string;
  readonly line: string | undefined;
  /** The press's words: the step's one verb. */
  readonly action: string;
  readonly target: ProjectStepTarget;
  /** A failing step's problem, which its fix quotes. */
  readonly problem?: ProjectStepProblem | undefined;
}

export type ProjectStepRead =
  | { readonly kind: "reading" }
  | { readonly kind: "none" }
  | { readonly kind: "step"; readonly step: ProjectStep };

/** A change the release carries: its number and its title, each once read. */
interface CarriedChange {
  readonly number: number | undefined;
  readonly title: string | undefined;
}

export interface ProjectStepFacts {
  readonly places: PlaceRowsRead;
  /** `reading` until the reader's offers on the project are decided. */
  readonly offers: "reading" | "known";
  readonly readOnly: boolean;
  readonly release: ProjectReleaseRead;
  /** What the next release carries; `undefined` while HQ's Work is read. */
  readonly carried: ReadonlyArray<CarriedChange> | undefined;
  /** What waits on the reader in this project; `undefined` until every read it sums answered. */
  readonly waits: ReadonlyArray<NeedsYouItem> | undefined;
}

const READING = { kind: "reading" } as const satisfies ProjectStepRead;
const NONE = { kind: "none" } as const satisfies ProjectStepRead;

const step = (value: ProjectStep): ProjectStepRead => ({ kind: "step", step: value });

/** `… more on the Board.`, for the waits past the one the step names. */
const moreOnBoard = (waits: ReadonlyArray<NeedsYouItem>) =>
  waits.length > 1 ? `${waits.length - 1} more on the Board.` : undefined;

const joined = (...parts: ReadonlyArray<string | undefined>) =>
  parts.filter((part) => part !== undefined && part !== "").join(" ") || undefined;

function failingStep(places: PlaceRowsRead): ProjectStepRead | undefined {
  const row = places.rows.find(
    ({ state, cause }) => cause !== undefined || state?.tone === "danger",
  );
  if (row === undefined) return undefined;
  const title =
    row.cause !== undefined || row.state === undefined
      ? `${row.name}’s deploy failed`
      : `${row.name} is ${row.state.word.toLowerCase()}`;
  return step({
    kind: "failing",
    title,
    line: row.cause ?? row.why,
    action: `Open ${row.name}`,
    target: row.page === undefined ? { kind: "fix" } : { kind: "place", key: row.page },
    problem: {
      what: `${title}.`,
      error: row.raw ?? row.cause,
      at: row.when,
      ask: "Find out why, fix it, and deploy again.",
    },
  });
}

function releaseReadyStep(
  release: ProjectReleaseRead,
  carried: ReadonlyArray<CarriedChange>,
): ProjectStepRead {
  const named = release.suggestion ?? "the next version";
  const [only] = carried;
  const brings =
    carried.length === 1 && only?.number !== undefined
      ? joined(`It brings #${only.number}`, only.title === undefined ? undefined : `${only.title}.`)
      : `It brings ${release.count} ${release.count === 1 ? "change" : "changes"}.`;
  return step({
    kind: "release",
    title: `${named === "the next version" ? "The next version" : named} is ready to go live`,
    line: brings,
    action: `Release ${named}`,
    target: { kind: "release" },
  });
}

function waitStep(waits: ReadonlyArray<NeedsYouItem>): ProjectStepRead {
  const ready = waits.find(
    (item) =>
      item.kind === "work" &&
      (item.ask.kind === "accept" || item.ask.kind === "accept-merge") &&
      workReference(item.sourceKey).change !== null,
  );
  if (ready?.kind === "work") {
    const number = workReference(ready.sourceKey).change?.number;
    const others = waits.filter((item) => item !== ready).length;
    return step({
      kind: "ready",
      title: `#${number} is ready to try`,
      line: joined(
        ready.card === undefined ? undefined : `${ready.card.title}.`,
        others === 0 ? undefined : `${others} more on the Board.`,
      ),
      action: `Open #${number}`,
      target: { kind: "board", work: ready.sourceKey },
    });
  }
  for (const item of waits) {
    if (item.kind === "release-failed")
      return step({
        kind: "board",
        title: `Release ${item.tag} failed`,
        line: moreOnBoard(waits),
        action: `Review ${item.tag}`,
        target: { kind: "release" },
      });
    if (item.kind !== "work") continue;
    const { change, task } = workReference(item.sourceKey);
    if (change === null && task === null) continue;
    const title = item.card?.title;
    const name =
      change !== null ? `#${change.number}` : title === undefined ? "the task" : `“${title}”`;
    return step({
      kind: "board",
      title: `${name === "the task" ? "A task" : name} waits on you`,
      line: joined(
        change !== null && title !== undefined ? `${title}.` : undefined,
        moreOnBoard(waits),
      ),
      action: change === null ? "Open task" : `Open ${name}`,
      target: { kind: "board", work: item.sourceKey },
    });
  }
  return NONE;
}

/**
 * The project's one next step, in priority order: a failing place, a release ready to go live, a
 * change ready to try, then what waits on the reader. Held while any of what decides it is read.
 */
export function projectStepOf(facts: ProjectStepFacts): ProjectStepRead {
  const { places, release, carried, waits } = facts;
  if (places.read === "reading" || facts.offers === "reading") return READING;
  if (facts.readOnly) return NONE;
  const releasing = release.offered && release.count > 0;
  if (waits === undefined || (releasing && carried === undefined)) return READING;
  const failing = failingStep(places);
  if (failing !== undefined) return failing;
  if (releasing) return releaseReadyStep(release, carried ?? []);
  return waitStep(waits);
}

/**
 * A failing step with the reader's Mate that fixes it: its press asks that Mate, by name. Without
 * one, the step opens the failing place's page, or is none where the reader cannot open it.
 */
export function projectStepFixed(
  read: ProjectStepRead,
  fixer: string | undefined,
): ProjectStepRead {
  if (read.kind !== "step" || read.step.kind !== "failing") return read;
  if (fixer !== undefined)
    return step({ ...read.step, action: `Ask ${fixer} to fix it`, target: { kind: "fix" } });
  return read.step.target.kind === "place" ? read : NONE;
}

/**
 * `project.step` · the application's place rows, the reader's offers and waits, HQ's next
 * release and the Work it carries · the one next step (`projectStepOf`).
 */
export function stepOfApplication(read: ProjectionReads, key: ApplicationFlowKey): ProjectStepRead {
  const orgId = key.organization.organizationId;
  const app = { orgId, appId: key.appId };
  const offers = offersOfProject.derive(read, app);
  const work = appWork.derive(read, app);
  const needs = needsOfViewer.derive(read, orgId);
  const carries = work.answer?.release.carries;
  return projectStepOf({
    places: placeRowsOfApplication(read, key),
    offers: offers.app === undefined ? "reading" : "known",
    readOnly: offers.readOnly,
    release: releaseOfProject.derive(read, app),
    carried: appWorkIsReading(work)
      ? undefined
      : (carries ?? []).map((workKey) => {
          const row = work.rows.get(workKey);
          return {
            number: workReference(workKey).change?.number,
            title: row === undefined || row.state === "unknown" ? undefined : row.title,
          };
        }),
    waits: needs.whole
      ? needs.items.filter((item) => "appId" in item && item.appId === key.appId)
      : undefined,
  });
}
