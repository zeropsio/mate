/** What a running page knows of builds when its worker was asked which one it is. */
interface BuildsHeard {
  /** The build the page runs. */
  readonly page: string;
  /** The build its worker named; `null` where the answer named none. */
  readonly worker: string | null;
  /** The build the notice was last raised for in this page's life. */
  readonly raised: string | null;
}

/**
 * What a page whose HQ serves its wire no more (`reload required`) does: it reloads, unless it is
 * the build such a reload already came from in this tab, which a reload would load again: then it
 * says a new version is out and waits for the person. `reloadedFrom`: the build this tab last
 * reloaded from for it, `null` for none or when the tab cannot keep it; a tab that cannot keep it
 * cannot tell a loop, so it reloads never. `unsent`: the page holds words a person typed that a
 * reload would lose; then it says a new version is out and reloads once they are sent or emptied
 * (`hold`), or when the person presses Reload.
 */
export function wireReload({
  page,
  reloadedFrom,
  unsent,
}: {
  readonly page: string;
  readonly reloadedFrom: string | null | "unkept";
  readonly unsent: boolean;
}): "reload" | "hold" | "notice" {
  if (reloadedFrom === page || reloadedFrom === "unkept") return "notice";
  return unsent ? "hold" : "reload";
}

/**
 * Whether a text field holds words a reload would lose. A field a person typed into stays unsent while its form is
 * being saved (`disabled`): the save can still fail, and then its words stand nowhere else.
 */
export function unsentField({
  words,
  readOnly,
  disabled,
  typed,
}: {
  readonly words: string;
  readonly readOnly: boolean;
  readonly disabled: boolean;
  readonly typed: boolean;
}): boolean {
  return words.trim() !== "" && !readOnly && (typed || !disabled);
}

/** Whether the page says a newer build is live: once for each build that is not its own. */
export function newVersionNotice({ page, worker, raised }: BuildsHeard): "raise" | "nothing" {
  if (worker === null || worker === page || worker === raised) return "nothing";
  return "raise";
}
