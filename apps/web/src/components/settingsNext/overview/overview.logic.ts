import { workReference, type NeedsYouItem } from "@t3tools/client-runtime/data";
import { PHASE_WORDS, PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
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

/** One Mate's open addresses in Dev: its Drafts (its own, its crew's and its running versions), then its Preview. */
export interface OverviewDevMate {
  readonly projectId: string;
  readonly name: string;
  readonly drafts: ReadonlyArray<AppAddress>;
  readonly previews: ReadonlyArray<AppAddress>;
}

const placeKey = (place: AddressPlace, projectId: string | undefined) =>
  `${place}:${projectId ?? ""}`;

/**
 * Every open address of the application (`appAddresses`) in the Overview's phases, each once: Dev
 * by Mate in the projection's order, its Drafts before its Preview; each Stage's and the
 * Production's under that place, by the place's kind and Zerops project.
 */
export function overviewAddresses(addresses: ReadonlyArray<AppAddress>) {
  const mates = new Map<string, { -readonly [K in keyof OverviewDevMate]: OverviewDevMate[K] }>();
  const places = new Map<string, Array<AppAddress>>();
  for (const address of addresses) {
    if (!address.open) continue;
    if (address.place === "stage" || address.place === "production") {
      const key = placeKey(address.place, address.projectId);
      places.set(key, [...(places.get(key) ?? []), address]);
      continue;
    }
    const { mate } = address;
    if (mate === undefined) continue;
    const entry = mates.get(mate.projectId) ?? {
      projectId: mate.projectId,
      name: mate.name,
      drafts: [],
      previews: [],
    };
    if (address.place === "preview") entry.previews = [...entry.previews, address];
    else entry.drafts = [...entry.drafts, address];
    mates.set(mate.projectId, entry);
  }
  return {
    mates: [...mates.values()] as ReadonlyArray<OverviewDevMate>,
    of: (place: {
      readonly kind: "stage" | "production";
      readonly projectId: string | undefined;
    }) => places.get(placeKey(place.kind, place.projectId)) ?? [],
  };
}

/**
 * A Dev address's row words under its Mate: what it runs past the phase word its box already
 * says, with the change's number as its badge; its host is its line.
 */
export function overviewDraftRow(address: AppAddress) {
  const number = address.change?.number;
  const badge = number === undefined ? undefined : `#${String(number)}`;
  const words = address.line.filter(
    (word, index) =>
      !(index === 0 && word === PHASE_WORDS.draft) && word !== badge && word !== "temporary",
  );
  return {
    title: words.join(" · ") || PLACE_WORDS.draft,
    badge,
    line: address.host,
  };
}

/** A Mate's Preview as its one quiet line: `Preview`, its part where it has several, then what runs there. */
export function overviewPreviewLine(address: AppAddress, parts: number) {
  const runs = address.line.filter((word, index) => !(index === 0 && word === PHASE_WORDS.preview));
  return [PLACE_WORDS.preview, parts > 1 ? address.part : undefined, ...runs]
    .filter((word) => word !== undefined && word !== "")
    .join(" · ");
}
