import { workReference, type NeedsYouItem } from "@t3tools/client-runtime/data";
import { PHASE_WORDS, PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { DraftStanding } from "@t3tools/client-runtime/data/projections/work";
import type { AddressPlace, AppAddress } from "@t3tools/client-runtime/zerops/placeAddresses";

import type { AppAddressesRead } from "~/zerops/useAppAddresses";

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

/**
 * An open Draft of a Mate as its work card names and stands it (`openDrafts`), with every address
 * its work runs on, open or not.
 */
export interface OverviewDraft extends DraftStanding {
  readonly key: string;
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
 * Every address of the application (`appAddresses`) in the Overview's phases, each once: each
 * Stage's and the Production's under that place, by the place's kind and Zerops project, and Dev's
 * by Mate (`overviewDev`). Which of them a place shows is its address line's (`overviewAddressLine`).
 */
export function overviewAddresses(addresses: ReadonlyArray<AppAddress>) {
  const places = new Map<string, Array<AppAddress>>();
  const dev: Array<AppAddress> = [];
  for (const address of addresses) {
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
 * What a place's or a Draft's address line says: its open addresses; that it has none, once the
 * addresses are read, the reader's Zerops role reads its project and none of them is still being
 * asked whether it serves; else nothing, since absence is not known.
 */
export type OverviewAddressLine =
  | { readonly kind: "unknown" }
  | { readonly kind: "none" }
  | { readonly kind: "open"; readonly addresses: ReadonlyArray<AppAddress> };

export function overviewAddressLine(facts: {
  readonly read: AppAddressesRead;
  /** The reader's Zerops role reads the project its addresses run in (`platformCapabilities`). */
  readonly readable: boolean;
  readonly addresses: ReadonlyArray<AppAddress>;
}): OverviewAddressLine {
  const open = facts.addresses.filter((address) => address.open);
  if (open.length > 0) return { kind: "open", addresses: open };
  if (facts.read !== "ready" || !facts.readable) return { kind: "unknown" };
  return facts.addresses.some(({ state, answers }) => state === "live" && answers === "unknown")
    ? { kind: "unknown" }
    : { kind: "none" };
}

/**
 * Dev seen from each Mate, in the project's Mate order (`projectMatesInOrder`): its open Drafts as
 * HQ lists them, named and stood as their work cards are (`openDrafts`), each with its addresses, a
 * Draft with none listed too; then what else runs open on its computer, then its open Preview. A
 * Mate with none of these is left out.
 */
export function overviewDev(facts: {
  readonly mates: ReadonlyArray<{ readonly projectId: string | null; readonly name: string }>;
  readonly drafts: ReadonlyArray<DraftStanding>;
  readonly addresses: ReadonlyArray<AppAddress>;
}): ReadonlyArray<OverviewDevMate> {
  return facts.mates.flatMap(({ projectId, name }) => {
    if (projectId === null) return [];
    const own = facts.addresses.filter((address) => address.mate?.projectId === projectId);
    const drafts = facts.drafts
      .filter((draft) => draft.mateProjectId === projectId)
      .map((draft): OverviewDraft => {
        const key = changeKey(draft.repo, draft.number);
        return {
          ...draft,
          key,
          addresses: own.filter(
            ({ place, change }) =>
              place === "draft" &&
              change !== undefined &&
              changeKey(change.repo, change.number) === key,
          ),
        };
      });
    const held = new Set(drafts.flatMap(({ addresses }) => addresses.map(({ key }) => key)));
    const running = own.filter(
      ({ place, key, open }) => open && place === "draft" && !held.has(key),
    );
    const previews = own.filter(({ place, open }) => open && place === "preview");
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

/** A Mate's Preview's state line: what runs there; its host is its address line's. */
export function overviewPreviewLine(address: AppAddress) {
  const runs = overviewRuns(address);
  return runs === "" ? undefined : `Runs ${runs}`;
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
  draftNotRunning: "Not running on an address now",
  addAddress: "Add one",
  noStage: "No Stage · one runs merged work on its own address before it goes live",
} as const;
