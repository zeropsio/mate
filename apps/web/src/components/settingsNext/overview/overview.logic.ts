import { workReference, type NeedsYouItem } from "@t3tools/client-runtime/data";
import {
  NEEDS_YOU_WORD,
  PHASE_WORDS,
  PLACE_WORDS,
  STOP_WORDS,
  WORK_CARD_WORDS,
  type WorkStop,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { AddressPlace, AppAddress } from "@t3tools/client-runtime/zerops/placeAddresses";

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

/** HQ's verdict on a change's Work, as far as the Overview reads it (`AppWorkRow`). */
export type OverviewWork = {
  readonly change: { readonly repo: string; readonly number: number } | null;
  readonly title: string;
  readonly state: string;
  readonly ask: { readonly kind: string } | null;
};

/** Where an open Draft stands in words a first-time person reads: its stop and its word. */
export function overviewDraftStanding(work: OverviewWork | undefined): {
  readonly stop: WorkStop;
  readonly word: string;
  readonly waits: boolean;
} {
  const ask = work?.ask?.kind;
  if (work?.state === "checked")
    return {
      stop: 2,
      word: ask === "merge" ? WORK_CARD_WORDS.readyToMerge : STOP_WORDS[1],
      waits: ask === "merge",
    };
  if (ask === "accept" || ask === "accept-merge")
    return { stop: 1, word: WORK_CARD_WORDS.readyToAccept, waits: true };
  if (ask !== undefined) return { stop: 1, word: NEEDS_YOU_WORD, waits: true };
  return { stop: 1, word: STOP_WORDS[0], waits: false };
}

/** An open Draft of a Mate, with where it stands and the addresses its work runs on. */
export interface OverviewDraft {
  readonly key: string;
  readonly number: number;
  readonly title: string;
  readonly stop: WorkStop;
  readonly word: string;
  readonly waits: boolean;
  readonly addresses: ReadonlyArray<AppAddress>;
}

/**
 * One Mate's work in Dev: its open Drafts, each with its addresses; what else runs on its
 * computer (running versions, its crew's copies) that no open Draft of it holds; its Preview.
 */
export interface OverviewDevMate {
  readonly projectId: string;
  readonly name: string;
  readonly drafts: ReadonlyArray<OverviewDraft>;
  readonly running: ReadonlyArray<AppAddress>;
  readonly previews: ReadonlyArray<AppAddress>;
}

const placeKey = (place: AddressPlace, projectId: string | undefined) =>
  `${place}:${projectId ?? ""}`;
const changeKey = (repo: string, number: number) => `${repo}#${String(number)}`;

/**
 * Every open address of the application (`appAddresses`) in the Overview's phases, each once:
 * each Stage's and the Production's under that place, by the place's kind and Zerops project, and
 * Dev's by Mate (`overviewDev`).
 */
export function overviewAddresses(addresses: ReadonlyArray<AppAddress>) {
  const places = new Map<string, Array<AppAddress>>();
  const dev: Array<AppAddress> = [];
  for (const address of addresses) {
    if (!address.open) continue;
    if (address.place === "stage" || address.place === "production") {
      const key = placeKey(address.place, address.projectId);
      places.set(key, [...(places.get(key) ?? []), address]);
    } else if (address.mate !== undefined) dev.push(address);
  }
  return {
    dev: dev as ReadonlyArray<AppAddress>,
    of: (place: {
      readonly kind: "stage" | "production";
      readonly projectId: string | undefined;
    }) => places.get(placeKey(place.kind, place.projectId)) ?? [],
  };
}

/**
 * Dev seen from each Mate, in the project's Mate order (`projectMatesInOrder`): its open Drafts as
 * HQ lists them (`openChanges`), each with where it stands (`overviewDraftStanding`) and its open
 * addresses, a Draft with none listed too; then what else runs on its computer, then its Preview.
 * A Mate with none of these is left out.
 */
export function overviewDev(facts: {
  readonly mates: ReadonlyArray<{ readonly projectId: string | null; readonly name: string }>;
  readonly drafts: ReadonlyArray<{
    readonly mateProjectId: string;
    readonly repo: string;
    readonly number: number;
  }>;
  /** HQ's Work rows of the project (`AppWorkRead.rows`). */
  readonly work: Iterable<OverviewWork>;
  readonly addresses: ReadonlyArray<AppAddress>;
}): ReadonlyArray<OverviewDevMate> {
  const works = new Map(
    [...facts.work].flatMap((work) =>
      work.change === null
        ? []
        : [[changeKey(work.change.repo, work.change.number), work] as const],
    ),
  );
  return facts.mates.flatMap(({ projectId, name }) => {
    if (projectId === null) return [];
    const own = facts.addresses.filter((address) => address.mate?.projectId === projectId);
    const drafts = facts.drafts
      .filter((draft) => draft.mateProjectId === projectId)
      .map((draft): OverviewDraft => {
        const key = changeKey(draft.repo, draft.number);
        const work = works.get(key);
        return {
          key,
          number: draft.number,
          title: workTitleOf(draft.number, work),
          ...overviewDraftStanding(work),
          addresses: own.filter(
            ({ place, change }) =>
              place === "draft" &&
              change !== undefined &&
              changeKey(change.repo, change.number) === key,
          ),
        };
      });
    const held = new Set(drafts.flatMap(({ addresses }) => addresses.map(({ key }) => key)));
    const running = own.filter(({ place, key }) => place === "draft" && !held.has(key));
    const previews = own.filter(({ place }) => place === "preview");
    return drafts.length + running.length + previews.length === 0
      ? []
      : [{ projectId, name, drafts, running, previews }];
  });
}

/** What a Dev address runs, past the phase word its row already says, its number and "temporary". */
export function overviewRuns(address: AppAddress) {
  const number = address.change?.number;
  const badge = number === undefined ? undefined : `#${String(number)}`;
  return address.line
    .filter(
      (word, index) =>
        !(index === 0 && (word === PHASE_WORDS.draft || word === PHASE_WORDS.preview)) &&
        word !== PLACE_WORDS.preview &&
        word !== badge &&
        word !== "temporary",
    )
    .join(" · ");
}

/** A Mate's Preview's line: what runs there, then its host. */
export function overviewPreviewLine(address: AppAddress) {
  const runs = overviewRuns(address);
  return [runs === "" ? undefined : `Runs ${runs}`, address.host].filter(Boolean).join(" · ");
}

/** The words a Dev Mate's head says: how many Drafts it has open. */
export function overviewMateLine(drafts: number) {
  return drafts === 0
    ? `No ${PLACE_WORDS.draft} open`
    : `${String(drafts)} ${PLACE_WORDS.draft}${drafts === 1 ? "" : "s"} open`;
}

/**
 * A Stage's or the Production's state in words a first-time person reads: running, what it runs
 * (a Stage's merged change, the Production's release and what it brought); otherwise its Places
 * wording (deploying, failed, down).
 */
export function overviewPlaceWords(place: {
  readonly kind: "stage" | "production";
  readonly state: string;
  readonly text: string;
  readonly slot?: boolean | undefined;
  readonly runs?: string | undefined;
  readonly brought?: string | undefined;
}) {
  if (place.slot) return OVERVIEW_PLACE_WORDS.notLive;
  if (place.state !== "running") return place.text;
  if (place.kind === "production")
    return place.brought === undefined ? "Live" : `Live · ${place.brought}`;
  return place.runs === undefined ? "Running what is merged" : `Running “${place.runs}”`;
}

/** The Overview's words for a place with no address and for a Stage not added. */
export const OVERVIEW_PLACE_WORDS = {
  notLive: "Not live yet · Put it live gives it a public address",
  noAddress: "No public address yet",
  draftNotRunning: "not running on an address now",
  addAddress: "Add one",
  noStage: "No Stage · one runs merged work on its own address before it goes live",
} as const;
