/**
 * The notice that a newer build than the page's is live: what `newVersion.logic.ts` answers, as a
 * toast that stays until the person presses Reload or closes it. The page never reloads for it by
 * itself; it does when HQ serves its wire no more (`reloadForWire`).
 */
import { newVersionNotice, wireReload } from "./newVersion.logic";
import { noticeDoor } from "~/lib/notices";

export const NEW_VERSION_WORDS = {
  title: "A new version is out",
  description: "Reload to use it.",
} as const;

/** One notice at a time: a still newer build's takes the place of the one standing. */
const TOAST_ID = "new-version";

function raiseNotice(): void {
  noticeDoor.add({
    id: TOAST_ID,
    type: "info",
    ...NEW_VERSION_WORDS,
    timeout: 0,
    actionProps: { children: "Reload", onClick: () => window.location.reload() },
  });
}

/** Where a tab keeps the build it last reloaded from because HQ asked it to. */
const RELOADED_FROM_KEY = "mate:reloaded-for-wire";

interface WireReloadHost {
  readonly page: string;
  /** The tab's own storage, which a reload keeps. */
  readonly storage: () => Pick<Storage, "getItem" | "setItem">;
  readonly reload: () => void;
  readonly notice: () => void;
}

function makeWireReload(host: WireReloadHost) {
  return (): void => {
    let reloadedFrom: string | null | "unkept";
    try {
      reloadedFrom = host.storage().getItem(RELOADED_FROM_KEY);
    } catch {
      reloadedFrom = "unkept";
    }
    if (wireReload({ page: host.page, reloadedFrom }) === "reload") {
      try {
        host.storage().setItem(RELOADED_FROM_KEY, host.page);
        host.reload();
        return;
      } catch {
        // Not kept, so a reload could not tell its own loop: the person reloads.
      }
    }
    host.notice();
  };
}

/**
 * HQ closed the stream `reload required`: the page reloads to the build HQ serves, once per build
 * (`wireReload`); a reload that brought the same build back raises the new-version notice instead.
 */
export const reloadForWire = makeWireReload({
  page: import.meta.env.APP_BUILD,
  storage: () => window.sessionStorage,
  reload: () => window.location.reload(),
  notice: raiseNotice,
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
