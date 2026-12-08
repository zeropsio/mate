import { workReference, type NeedsYouItem } from "@t3tools/client-runtime/data";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

type WaitingRelease = Extract<NeedsYouItem, { kind: "release-failed" }>;
type WaitingWork = Extract<NeedsYouItem, { kind: "work" }>;

function overviewWait(item: NeedsYouItem) {
  if (item.kind === "release-failed")
    return { kind: "failed-release" as const, item } satisfies {
      kind: "failed-release";
      item: WaitingRelease;
    };
  if (item.kind !== "work") return undefined;
  const { change, task } = workReference(item.sourceKey);
  if (change === null && task === null) return undefined;
  return { kind: "work" as const, item, number: change?.number } satisfies {
    kind: "work";
    item: WaitingWork;
    number: number | undefined;
  };
}

export function overviewNextStep(facts: {
  readonly reading: boolean;
  readonly readOnly: boolean;
  readonly failing: boolean;
  readonly canAskFixer: boolean;
  readonly release: boolean;
  readonly waits: ReadonlyArray<NeedsYouItem>;
}) {
  if (facts.reading) return { kind: "reading" } as const;
  if (facts.readOnly) return { kind: "none" } as const;
  if (facts.failing) return { kind: facts.canAskFixer ? "failing" : "none" } as const;
  if (facts.release) return { kind: "release" } as const;

  const ready = facts.waits.find(
    (item) =>
      item.kind === "work" &&
      (item.ask.kind === "accept" || item.ask.kind === "accept-merge") &&
      workReference(item.sourceKey).change !== null,
  );
  const first = ready ?? facts.waits.find((item) => overviewWait(item) !== undefined);
  const target = first === undefined ? undefined : overviewWait(first);
  if (target === undefined) return { kind: "none" } as const;
  if (target.kind === "failed-release") return target;
  return { ...target, kind: ready === undefined ? "waiting" : "ready" } as const;
}

/**
 * What the Overview's Dev line says runs there: the project's Mates, then its open Drafts, "no
 * Draft open" only once HQ's read of them says none. Nothing while the Mates are read.
 */
export function overviewDevLine(facts: {
  readonly mates: number | undefined;
  readonly openDrafts: number | undefined;
}) {
  if (facts.mates === undefined) return undefined;
  const mates =
    facts.mates === 0 ? "No Mates yet" : `${facts.mates} ${facts.mates === 1 ? "Mate" : "Mates"}`;
  if (facts.openDrafts === undefined) return mates;
  if (facts.openDrafts === 0) return `${mates} · no ${PLACE_WORDS.draft} open`;
  const drafts = `${facts.openDrafts} ${PLACE_WORDS.draft}${facts.openDrafts === 1 ? "" : "s"}`;
  return `${mates} · ${drafts} open`;
}

/**
 * The Mates door's line: how many Mates the project has and, only where some do, how many cannot
 * work (`MateChip.cannotWork`); nothing else of their state.
 */
export function overviewMatesLine(mates: ReadonlyArray<{ readonly cannotWork: boolean }>) {
  const stuck = mates.filter(({ cannotWork }) => cannotWork).length;
  return {
    count: mates.length === 0 ? "No Mates yet" : String(mates.length),
    trouble: stuck === 0 ? undefined : `${stuck} cannot work`,
  };
}
