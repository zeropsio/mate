/**
 * One demanded design of a Mate: its snapshot, then each change, folded into one fact. The fold
 * reads the fact the store holds, so a write's answer committed into it (`mateDesignWrites.ts`)
 * stands until the stream says something newer, and the stream's repeat of it changes nothing.
 */
import {
  WS_METHODS,
  type DesignAsset,
  type DesignEvent,
  type DesignFile,
  type DesignRemoval,
  type EnvironmentId,
} from "@t3tools/contracts";
import * as Stream from "effect/Stream";
import { MANIFEST_FILE, readManifest } from "@t3tools/shared/design/format";
import { type DesignText, toldAlready } from "@t3tools/shared/design/model";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import {
  mateDesignId,
  mateDesignLink,
  mateDesignScope,
  type MateDesignKey,
  type MateDesignValue,
} from "../families/mateDesign.ts";
import { streamOf, type Row } from "../reducer.ts";
import type { AccountStore } from "../store.ts";
import {
  makeMateFrameSink,
  makeMateFrameWire,
  startMateFrameStream,
  type MateFrameWire,
} from "./mateFrameStream.ts";

const NO_FILES: ReadonlyMap<string, DesignText> = new Map();
const NO_ASSETS: ReadonlyMap<string, DesignAsset> = new Map();
const NO_REMOVALS: ReadonlyMap<string, Omit<DesignRemoval, "file">> = new Map();

/** A file the fold already holds as told keeps its object, so its screen is not redrawn. */
const sameText = (held: DesignText | undefined, next: DesignFile): DesignText => {
  const text = textOf(next);
  return held !== undefined && toldAlready(held, text) ? held : text;
};
/** A file as told, read as a canvas folds over it: what its Mate let go said with what it holds. */
const textOf = ({ letGo, ...file }: DesignFile): DesignText => {
  if (letGo === undefined) return file;
  const gone = new Map(letGo);
  const held = new Map(file.holds ?? []);
  const seats = [...new Set([...held.keys(), ...gone.keys()])];
  return {
    ...file,
    holds: seats.map((seat) => {
      const clocks = gone.get(seat);
      return clocks === undefined
        ? ([seat, held.get(seat) ?? ""] as const)
        : ([seat, held.get(seat) ?? "", clocks] as const);
    }),
  };
};
/** A renewed address is news though its revision is not. */
const sameAsset = (held: DesignAsset | undefined, next: DesignAsset): DesignAsset =>
  held !== undefined && held.revision === next.revision && held.url === next.url ? held : next;

/** The same map when no entry moved, so a reader comparing it sees no change. */
function unlessSame<V>(held: ReadonlyMap<string, V>, next: Map<string, V>): ReadonlyMap<string, V> {
  if (held.size !== next.size) return next;
  for (const [file, value] of next) if (held.get(file) !== value) return next;
  return held;
}

/**
 * A design after one of its events, or after a write's answer said as a change: a snapshot is the
 * whole design, a change names what moved, `gone` says the folder is not there. What did not move
 * keeps its object, and the value itself when nothing moved.
 */
export function foldDesign(held: MateDesignValue | undefined, event: DesignEvent): MateDesignValue {
  if (event._tag === "gone") {
    if (held?.kind === "gone" && event.back === undefined) return held;
    const called =
      held?.kind === "files"
        ? readManifest(held.files.get(MANIFEST_FILE)?.text ?? null).name
        : (held?.called ?? null);
    return { kind: "gone", called, by: event.by ?? [], back: event.back ?? null };
  }
  const before = held?.kind === "files" ? held : null;
  const heldFiles = before?.files ?? NO_FILES;
  const heldAssets = before?.assets ?? NO_ASSETS;
  let files: Map<string, DesignText>;
  let assets: Map<string, DesignAsset>;
  let skipped: ReadonlyArray<string>;
  let versions: Map<string, number>;
  /** Who took files away: a snapshot holds no removal, a file told again stands. */
  let removedBy = new Map(before?.removedBy ?? []);
  // The snapshot is the whole design at its number: what it does not hold is gone as of it.
  let floor = before?.floor ?? -1;
  if (event._tag === "snapshot") {
    floor = event.version;
    // A subscription's first word: the whole design anew, every file at its number.
    files = new Map(
      event.files.map((file) => [file.file, sameText(heldFiles.get(file.file), file)]),
    );
    assets = new Map(
      event.assets.map((asset) => [asset.file, sameAsset(heldAssets.get(asset.file), asset)]),
    );
    skipped = event.skipped;
    versions = new Map([...files.keys(), ...assets.keys()].map((file) => [file, event.version]));
    removedBy = new Map();
  } else {
    files = new Map(heldFiles);
    assets = new Map(heldAssets);
    versions = new Map(before?.versions ?? []);
    // What the held design has from a newer state of the Mate stays: answers and changes come by
    // separate ways and in either order (SAVES-OPS.md §6b).
    const takes = (file: string) => {
      if ((versions.get(file) ?? floor) > event.version) return false;
      versions.set(file, event.version);
      return true;
    };
    for (const file of event.removed) {
      if (!takes(file)) continue;
      files.delete(file);
      assets.delete(file);
      const hand = event.removedBy?.find((one) => one.file === file);
      if (hand === undefined) removedBy.delete(file);
      else
        removedBy.set(file, {
          ...(hand.by === undefined ? {} : { by: hand.by }),
          ...(hand.who === undefined ? {} : { who: hand.who }),
        });
    }
    for (const file of event.files)
      if (takes(file.file)) {
        files.set(file.file, sameText(heldFiles.get(file.file), file));
        removedBy.delete(file.file);
      }
    for (const asset of event.assets)
      if (takes(asset.file)) assets.set(asset.file, sameAsset(heldAssets.get(asset.file), asset));
    const told = new Set([...event.removed, ...event.files.map((file) => file.file)]);
    skipped = (before?.skipped ?? []).filter((file) => !told.has(file));
  }
  const nextFiles = unlessSame(heldFiles, files);
  const nextAssets = unlessSame(heldAssets, assets);
  const sameSkipped =
    before !== null &&
    before.skipped.length === skipped.length &&
    before.skipped.every((file, index) => skipped[index] === file);
  // A clash is told once as it happens: its own number, never folded into the files.
  const clashed = event._tag === "changed" ? (event.clashes ?? []) : [];
  const clashes =
    event._tag === "changed" && clashed.length > 0
      ? { seq: (before?.clashes?.seq ?? 0) + 1, list: clashed, asides: event.asides ?? [] }
      : before?.clashes;
  // The Mate's place in the order, as every snapshot and change says it; its counter never goes
  // back, whatever came last, so a canvas never stamps a step too low.
  const clock =
    event._tag === "snapshot" || before?.order.seat !== event.seat
      ? event.clock
      : Math.max(before.order.clock, event.clock);
  const order =
    before?.order.seat === event.seat &&
    before.order.clock === clock &&
    before.order.look === event.look
      ? before.order
      : {
          seat: event.seat,
          clock,
          ...(event.look === true ? { look: true as const } : {}),
        };
  const heldRemovedBy = before?.removedBy ?? NO_REMOVALS;
  const sameRemovedBy =
    heldRemovedBy.size === removedBy.size &&
    [...removedBy].every(([file, hand]) => heldRemovedBy.get(file) === hand);
  const sameVersions =
    before !== null &&
    before.versions.size === versions.size &&
    [...versions].every(([file, at]) => before.versions.get(file) === at);
  if (
    before !== null &&
    nextFiles === heldFiles &&
    nextAssets === heldAssets &&
    sameSkipped &&
    clashes === before.clashes &&
    sameRemovedBy &&
    order === before.order &&
    sameVersions &&
    floor === before.floor
  )
    return before;
  return {
    kind: "files",
    files: nextFiles,
    assets: nextAssets,
    skipped: sameSkipped && before !== null ? before.skipped : skipped,
    ...(clashes === undefined ? {} : { clashes }),
    ...(removedBy.size === 0 ? {} : { removedBy: sameRemovedBy ? heldRemovedBy : removedBy }),
    order,
    versions: sameVersions ? before.versions : versions,
    floor,
  };
}

/**
 * The row that puts `event` over the design the store holds now. Its sequence follows the fact's
 * own, whoever wrote it last: the stream, or a write's answer.
 */
export function designRow(store: AccountStore, key: MateDesignKey, event: DesignEvent): Row {
  const id = mateDesignId(key);
  const fact = store.state().facts.get(`mateDesign:${id}`);
  const held = fact?.content.kind === "value" ? (fact.content.value as MateDesignValue) : undefined;
  return {
    family: "mateDesign",
    id,
    value: foldDesign(held, event),
    revision: {
      kind: "mate-link",
      sequence: (fact?.revision.kind === "mate-link" ? fact.revision.sequence : 0) + 1,
    },
  };
}

/** Puts an answer that names files as they stand into the design the account holds, at once. */
export function commitDesignAnswer(
  store: AccountStore,
  key: MateDesignKey,
  change: Omit<Extract<DesignEvent, { readonly _tag: "changed" }>, "seat" | "clock">,
): void {
  const scope = mateDesignScope(key);
  // Held only while a view holds the design: nothing to show it in otherwise.
  const fact = store.state().facts.get(`mateDesign:${mateDesignId(key)}`);
  if (fact?.content.kind !== "value") return;
  const held = fact.content.value as MateDesignValue;
  // A write answers only a design that was read: its place in the order stands as read.
  if (held.kind !== "files") return;
  store.dispatch({
    kind: "rows",
    scope,
    generation: streamOf(store.state(), scope).generation,
    method: "push",
    via: "mate-direct",
    rows: [designRow(store, key, { ...change, ...held.order })],
  });
}

export function makeMateDesignSink({
  store,
  key,
}: {
  readonly store: AccountStore;
  readonly key: MateDesignKey;
}) {
  const id = mateDesignId(key);
  return makeMateFrameSink<DesignEvent>(store, {
    scope: mateDesignScope(key),
    linkFact: `mateDesign:${id}`,
    begin: () => {},
    rowsOf: (event) => [designRow(store, key, event)],
    deny: () => store.dispatch({ kind: "access", family: "mateDesign", id, access: "denied" }),
  });
}

/**
 * The design's subscription on the Mate's socket. A folder the Mate cannot find is gone; a path it
 * will not read (outside the workspace, no design) is a refusal, never asked again by itself.
 */
export function makeMateDesignWire(options: {
  readonly registry: EnvironmentRegistry["Service"];
  readonly key: MateDesignKey;
}): MateFrameWire<DesignEvent> {
  return makeMateFrameWire<DesignEvent>({
    registry: options.registry,
    environmentId: options.key.environmentId as EnvironmentId,
    subscribe: (client) =>
      client[WS_METHODS.subscribeDesign]({ path: options.key.path }).pipe(
        Stream.catchTag("DesignError", (error) =>
          error.failure === "not_found"
            ? Stream.succeed<DesignEvent>({ _tag: "gone", version: 0 })
            : error.failure === "unreadable"
              ? Stream.fail({ message: error.message })
              : Stream.fail({ message: error.message, refused: true as const }),
        ),
      ),
  });
}

export function startMateDesign(options: {
  readonly key: MateDesignKey;
  readonly store: AccountStore;
  readonly wire: MateFrameWire<DesignEvent>;
}) {
  const { store, key, wire } = options;
  return startMateFrameStream({
    key: mateDesignLink(key),
    scope: mateDesignScope(key),
    store,
    sink: makeMateDesignSink({ store, key }),
    wire,
    ended: "The Mate stopped watching the design.",
  });
}
