import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";

interface FileSaveCoordinatorOptions<A, E> {
  readonly debounceMs: number;
  readonly persist: (contents: string) => Promise<AtomCommandResult<A, E>>;
  readonly onPendingChange: (pending: boolean) => void;
  readonly onConfirmed: (contents: string) => void;
  /**
   * Whether these contents are still the file's draft to write: the newest any surface typed, on a
   * file the Mate has not said is gone or no longer text, and not held for the person's choice.
   */
  readonly isDraft: (contents: string) => boolean;
}

export class FileSaveCoordinator<A = unknown, E = unknown> {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private latestContents = "";
  private latestRevision = 0;
  private confirmedRevision = 0;
  private lastChangeAt = 0;
  private saving = false;
  private disposed = false;
  /** Set when the editor closes during a write, so a failed write of the newest draft is retried once. */
  private retryFailedWrite = false;

  constructor(private readonly options: FileSaveCoordinatorOptions<A, E>) {}

  change(contents: string): void {
    this.latestContents = contents;
    this.latestRevision += 1;
    this.lastChangeAt = Date.now();
    this.options.onPendingChange(true);
    this.schedule(this.options.debounceMs);
  }

  /** The page is going away: a draft still waiting out its pause is written now. */
  flush(): void {
    this.clearTimer();
    void this.persistLatest();
  }

  /** Writes `contents` now, as the person asked; ends once that save has its answer. */
  async saveNow(contents: string): Promise<void> {
    this.change(contents);
    this.clearTimer();
    await this.persistLatest();
  }

  /** The draft is dropped: nothing typed so far is written. */
  discard(): void {
    this.clearTimer();
    this.confirmedRevision = this.latestRevision;
    this.options.onPendingChange(false);
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
    this.retryFailedWrite = this.saving;
    void this.persistLatest();
  }

  private schedule(delay: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.persistLatest();
    }, delay);
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  private async persistLatest(): Promise<void> {
    if (this.saving || this.latestRevision === this.confirmedRevision) return;
    // Only the file's draft is written, open or closed: the surface that replaced this one on the
    // same file may have written newer text since, which an older write must not undo, and a file
    // the Mate says is gone or now a binary takes no write at all. The draft stays unsaved.
    if (!this.options.isDraft(this.latestContents)) return;

    this.saving = true;
    const contents = this.latestContents;
    const sentRevision = this.latestRevision;
    const result = await this.options.persist(contents);
    const succeeded = result._tag === "Success";
    // Typed and undone back to the saved text during the save: nothing is left to send.
    const revision =
      succeeded && contents === this.latestContents ? this.latestRevision : sentRevision;
    if (succeeded) {
      this.confirmedRevision = revision;
      this.options.onConfirmed(contents);
    }

    this.saving = false;
    const wroteLatest = revision === this.latestRevision;
    const retry = this.retryFailedWrite && !succeeded && wroteLatest;
    // An older write finishing first keeps the retry for the newest draft.
    if (wroteLatest) this.retryFailedWrite = false;
    if (wroteLatest && !retry) {
      if (succeeded) this.options.onPendingChange(false);
      return;
    }

    const remainingDebounce = Math.max(
      0,
      this.options.debounceMs - (Date.now() - this.lastChangeAt),
    );
    if (this.disposed) {
      void this.persistLatest();
    } else {
      this.schedule(remainingDebounce);
    }
  }
}
