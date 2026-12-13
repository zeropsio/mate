/**
 * The notice that a newer build than the page's is live: what `newVersion.logic.ts` answers, as a
 * toast that stays until the person presses Reload or closes it. The page never reloads for it by
 * itself.
 */
import { newVersionNotice } from "./newVersion.logic";
import { noticeDoor } from "~/lib/notices";

export const NEW_VERSION_WORDS = {
  title: "A new version is out",
  description: "Reload to use it.",
} as const;

/** One notice at a time: a still newer build's takes the place of the one standing. */
const TOAST_ID = "new-version";

/** Raises the notice for a page of build `page` as it hears which build its worker names. */
export function makeNewVersionNotice(page: string) {
  let raised: string | null = null;
  return (worker: string | null): void => {
    if (newVersionNotice({ page, worker, raised }) === "nothing") return;
    raised = worker;
    noticeDoor.add({
      id: TOAST_ID,
      type: "info",
      ...NEW_VERSION_WORDS,
      timeout: 0,
      actionProps: { children: "Reload", onClick: () => window.location.reload() },
    });
  };
}

/** The page's own, for its whole life: a notice closed stays closed across accounts. */
export const hearLiveBuild = makeNewVersionNotice(import.meta.env.APP_BUILD);
