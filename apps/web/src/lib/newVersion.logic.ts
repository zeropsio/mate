/** What a running page knows of builds when its worker was asked which one it is. */
interface BuildsHeard {
  /** The build the page runs. */
  readonly page: string;
  /** The build its worker named; `null` where the answer named none. */
  readonly worker: string | null;
  /** The build the notice was last raised for in this page's life. */
  readonly raised: string | null;
}

/** Whether the page says a newer build is live: once for each build that is not its own. */
export function newVersionNotice({ page, worker, raised }: BuildsHeard): "raise" | "nothing" {
  if (worker === null || worker === page || worker === raised) return "nothing";
  return "raise";
}
