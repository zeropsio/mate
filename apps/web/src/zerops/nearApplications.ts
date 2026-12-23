/**
 * Which applications' Stages and Productions are read from Zerops: those a person has near the
 * view. A menu row, a card and a jump box row each hold their application (`holdApplications`), and
 * all of them share one read. An application is asked once its list calms, so rows a fast scroll
 * only passes ask nothing, and is read for as long as anything still on the page holds it. Those
 * asked together are one batch for good: a batch is one listing keyed by its places, and a changed
 * set would be read again whole.
 *
 * What must be known of the applications nobody has near is `failingApplications`'.
 */
import { Atom } from "effect/reactivity";
import { useEffect, type RefObject } from "react";

import { watchIntersections, type RestingIntersections } from "../lib/restingIntersections";

export type ApplicationBatches = ReadonlyArray<ReadonlyArray<string>>;

/** How long the page stands still before what came near is asked. */
const CALM_MS = 100;
/** A scroll that never rests asks for what stands near this often. */
const PATIENCE_MS = 1_000;
/** A batch nothing holds is let go after this: a page left for another often draws the same ones. */
const LET_GO_MS = 1_000;
/** How far past its list's edge a menu row's application is asked. */
const BEYOND_PX = 200;

/** Runs `run` after `ms` unless the returned call cancels it. */
type Later = (ms: number, run: () => void) => () => void;
const later: Later = (ms, run) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

/** What is held, asked and waiting to be asked; its clock and timers are given by a test. */
export function nearReads(after: Later = later, now: () => number = () => performance.now()) {
  let batches: ApplicationBatches = [];
  const holds = new Map<string, number>();
  const waiting = new Set<string>();
  let waitingSince = 0;
  let stopAsk: (() => void) | undefined;
  let lettingGo = false;
  const listeners = new Set<() => void>();

  function publish(next: ApplicationBatches) {
    batches = next;
    for (const listener of listeners) listener();
  }

  function stopAsking() {
    stopAsk?.();
    stopAsk = undefined;
    if (typeof window !== "undefined") window.removeEventListener("scroll", askWhenCalm, true);
  }

  /** The first applications of a page are asked at once, any later ones when the page is calm. */
  function askWhenCalm() {
    stopAsk?.();
    const patience = Math.max(0, waitingSince + PATIENCE_MS - now());
    stopAsk = after(batches.length === 0 ? 0 : Math.min(CALM_MS, patience), () => {
      stopAsking();
      const ids = [...waiting].sort();
      waiting.clear();
      publish([...batches, ids]);
    });
  }

  /** Holds these applications' reads until the returned release; held by several, they are read once. */
  function hold(appIds: ReadonlyArray<string>): () => void {
    for (const id of appIds) {
      holds.set(id, (holds.get(id) ?? 0) + 1);
      if (waiting.has(id) || batches.some((batch) => batch.includes(id))) continue;
      if (waiting.size === 0) {
        waitingSince = now();
        if (typeof window !== "undefined")
          window.addEventListener("scroll", askWhenCalm, { capture: true, passive: true });
      }
      waiting.add(id);
      askWhenCalm();
    }
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      for (const id of appIds) {
        const left = (holds.get(id) ?? 1) - 1;
        if (left > 0) {
          holds.set(id, left);
          continue;
        }
        holds.delete(id);
        waiting.delete(id);
      }
      if (waiting.size === 0) stopAsking();
      if (lettingGo) return;
      lettingGo = true;
      after(LET_GO_MS, () => {
        lettingGo = false;
        const kept = batches.filter((batch) => batch.some((id) => holds.has(id)));
        if (kept.length !== batches.length) publish(kept);
      });
    };
  }

  return {
    hold,
    /** The applications read now, by the batch each was asked in. */
    batches: () => batches,
    /** Whether an application near the view is not asked yet. */
    waits: (id: string) => waiting.has(id),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const near = nearReads();

/** `nearReads`' `hold` of the page's. */
export const holdApplications = near.hold;

/** The applications read now, by the batch each was asked in. */
export const nearApplicationsAtom = Atom.make((get): ApplicationBatches => {
  get.addFinalizer(near.subscribe(() => get.setSelf(near.batches())));
  return near.batches();
}).pipe(Atom.withLabel("near-applications"));

interface Watch {
  readonly observer: RestingIntersections;
  readonly told: Map<Element, (near: boolean) => void>;
}
const watches = new WeakMap<Element, Map<string, Watch>>();

/**
 * Holds `appId` once `element` stands within `margin` of `root`'s view, until the returned release:
 * one that leaves before it was asked is not, one that was asked stays held.
 */
export function holdWhileNear(
  appId: string,
  element: Element,
  root: Element | null,
  margin: string,
): () => void {
  let release: (() => void) | undefined;
  const byMargin = watches.get(root ?? document.documentElement) ?? new Map<string, Watch>();
  watches.set(root ?? document.documentElement, byMargin);
  let watch = byMargin.get(margin);
  if (watch === undefined) {
    const told: Watch["told"] = new Map();
    const observer = watchIntersections(
      (entries) => {
        for (const entry of entries) told.get(entry.target)?.(entry.isIntersecting);
      },
      { root, rootMargin: margin },
    );
    if (observer === undefined) return holdApplications([appId]);
    watch = { observer, told };
    byMargin.set(margin, watch);
  }
  const { observer, told } = watch;
  const unwatch = () => {
    if (!told.delete(element)) return;
    observer.unobserve(element);
  };
  told.set(element, (isNear) => {
    if (isNear) release ??= holdApplications([appId]);
    if (release === undefined) return;
    if (!near.waits(appId)) unwatch();
    else if (!isNear) {
      release();
      release = undefined;
    }
  });
  observer.observe(element);
  return () => {
    unwatch();
    release?.();
  };
}

/** Reads a menu row's application once the row stands near its list's view; none without one. */
export function useRowApplication(row: RefObject<HTMLElement | null>, appId: string | undefined) {
  useEffect(() => {
    if (appId === undefined || row.current === null) return;
    const list = row.current.closest('[data-slot="scroll-area-viewport"]');
    return holdWhileNear(appId, row.current, list, `${String(BEYOND_PX)}px 0px`);
  }, [appId, row]);
}

/** Reads these applications while the caller is drawn, near or not. */
export function useApplicationsRead(appIds: ReadonlyArray<string>) {
  const joined = [...new Set(appIds)].sort().join(",");
  useEffect(() => (joined === "" ? undefined : holdApplications(joined.split(","))), [joined]);
}
