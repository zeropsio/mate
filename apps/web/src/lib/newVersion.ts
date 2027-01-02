/**
 * That a newer build than the page's is live: what `newVersion.logic.ts` answers, said by a pill at
 * the end of the menu's last row that stands until the person presses it to reload (`SidebarNewVersionPill`). The
 * page never reloads for it by itself; it does when HQ serves its wire no more (`reloadForWire`),
 * once no words a person typed would be lost by it.
 */
import { useSyncExternalStore } from "react";

import { newVersionNotice, unsentField, wireReload } from "./newVersion.logic";

export const NEW_VERSION_WORDS = {
  name: "New version",
  press: "Reload to get the new Mate. Your Mates keep working.",
} as const;

/** Whether a newer build is out, for the page's whole life: only a reload ends it. */
let out = false;
const listeners = new Set<() => void>();

function raiseNotice(): void {
  if (out) return;
  out = true;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether a newer build than the page's is live: the menu's foot says so until a reload. */
export function useNewVersionOut(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => out,
    () => false,
  );
}

/** Where a tab keeps the build it last reloaded from because HQ asked it to. */
const RELOADED_FROM_KEY = "mate:reloaded-for-wire";

interface WireReloadHost {
  readonly page: string;
  /** The tab's own storage, which a reload keeps. */
  readonly storage: () => Pick<Storage, "getItem" | "setItem">;
  readonly reload: () => void;
  readonly notice: () => void;
  /** Whether the page holds words a person typed that a reload would lose. */
  readonly unsent: () => boolean;
  /** Calls `then` once `unsent` answers no. */
  readonly whenSent: (then: () => void) => void;
}

function makeWireReload(host: WireReloadHost) {
  let holding = false;
  const reloadOnce = (): boolean => {
    try {
      host.storage().setItem(RELOADED_FROM_KEY, host.page);
      host.reload();
      return true;
    } catch {
      // Not kept, so a reload could not tell its own loop: the person reloads.
      return false;
    }
  };
  return (): void => {
    let reloadedFrom: string | null | "unkept";
    try {
      reloadedFrom = host.storage().getItem(RELOADED_FROM_KEY);
    } catch {
      reloadedFrom = "unkept";
    }
    const does = wireReload({ page: host.page, reloadedFrom, unsent: host.unsent() });
    if (does === "reload" && reloadOnce()) return;
    host.notice();
    if (does !== "hold" || holding) return;
    holding = true;
    host.whenSent(reloadOnce);
  };
}

/** Whether the composers hold words the browser would not keep over a reload; their draft store says it. */
let composersUnsaved = (): boolean => false;

/** The composers' draft store says itself what a reload would lose of them (`draftsUnsaved`). */
export function askOfComposers(unsaved: () => boolean): void {
  composersUnsaved = unsaved;
}

/**
 * The fields a person types into. The chat composer's own editor is not among the unsent: its
 * draft store keeps the words across a reload, or says it cannot (`askOfComposers`).
 */
const TYPED_FIELDS =
  'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="url"], input[type="tel"], input[type="password"], input[type="number"], [contenteditable="true"]';

/** The fields a person typed into since the page loaded. */
const typedInto = new WeakSet<EventTarget>();
if (typeof document !== "undefined") {
  document.addEventListener(
    "input",
    ({ target }) => {
      if (target !== null) typedInto.add(target);
    },
    true,
  );
}

function unsentOnPage(): boolean {
  for (const field of document.querySelectorAll<HTMLElement>(TYPED_FIELDS)) {
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      const { value: words, readOnly, disabled } = field;
      if (unsentField({ words, readOnly, disabled, typed: typedInto.has(field) })) return true;
    } else if (
      field.closest("[data-chat-composer-form]") === null &&
      (field.textContent ?? "").trim() !== ""
    ) {
      return true;
    }
  }
  return composersUnsaved();
}

/** A look writes the drafts, so a page a Mate writes into every frame looks no oftener than this. */
const LOOK_AGAIN_MS = 500;

/**
 * Looks again whenever the page changes or a person types (a field emptied, a form sent or
 * closed), at most once in `LOOK_AGAIN_MS`, until nothing typed is left unsent.
 */
function whenSentOnPage(then: () => void): void {
  let soon: number | null = null;
  const look = (): void => {
    soon = null;
    if (unsentOnPage()) return;
    observer.disconnect();
    document.removeEventListener("input", lookSoon, true);
    then();
  };
  const lookSoon = (): void => {
    soon ??= window.setTimeout(look, LOOK_AGAIN_MS);
  };
  const observer = new MutationObserver(lookSoon);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  document.addEventListener("input", lookSoon, true);
}

/**
 * HQ closed the stream `reload required`: the page reloads to the build HQ serves, once per build
 * (`wireReload`); a reload that brought the same build back raises the new-version notice instead.
 * A page holding typed words raises the notice and reloads once they are sent or emptied.
 */
export const reloadForWire = makeWireReload({
  page: import.meta.env.APP_BUILD,
  storage: () => window.sessionStorage,
  reload: () => window.location.reload(),
  notice: raiseNotice,
  unsent: unsentOnPage,
  whenSent: whenSentOnPage,
});

/** Raises the notice for a page of build `page` as it hears which build its worker names. */
export function makeNewVersionNotice(page: string) {
  let raised: string | null = null;
  return (worker: string | null): void => {
    if (newVersionNotice({ page, worker, raised }) === "nothing") return;
    raised = worker;
    raiseNotice();
  };
}

/** The page's own, for its whole life: a notice closed stays closed across accounts. */
export const hearLiveBuild = makeNewVersionNotice(import.meta.env.APP_BUILD);
