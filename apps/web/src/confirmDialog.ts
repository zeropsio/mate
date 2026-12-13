/**
 * The one way the app asks before an action (census class 11): a title that is the question, an
 * optional line on what follows, a button named for the act, and its tone. `askConfirm` asks from
 * code and answers whether the person went ahead; `ConfirmDialog` (components/ConfirmDialog.tsx)
 * asks from a component that holds the open state; both draw the same dialog. The dialog primitive
 * itself is refused anywhere else by the `confirm-owner` lint.
 */

/** What a confirmation asks. */
export interface ConfirmAsk {
  /** The question, ending in "?". */
  readonly title: string;
  /** What going ahead does, when the question alone does not say. */
  readonly description?: string | undefined;
  /** The going-ahead button, named for the act ("Delete", "Sign out"). */
  readonly confirm: string;
  /** "destructive" where going ahead loses something; else "primary". */
  readonly tone: ConfirmTone;
}

export type ConfirmTone = "destructive" | "primary";

export type ConfirmDialogState =
  | { readonly status: "idle" }
  | { readonly status: "confirming"; readonly ask: ConfirmAsk }
  | { readonly status: "closing"; readonly ask: ConfirmAsk };

type PendingConfirmation = {
  readonly ask: ConfirmAsk;
  readonly resolve: (confirmed: boolean) => void;
};

const idleState: ConfirmDialogState = { status: "idle" };
let state: ConfirmDialogState = idleState;
let activeConfirmation: PendingConfirmation | null = null;
let queuedConfirmations: PendingConfirmation[] = [];
let registeredHostCount = 0;
const listeners = new Set<() => void>();

function publish(next: ConfirmDialogState): void {
  state = next;
  for (const listener of listeners) {
    listener();
  }
}

function resolvePendingConfirmations(confirmed: boolean): void {
  activeConfirmation?.resolve(confirmed);
  for (const confirmation of queuedConfirmations) {
    confirmation.resolve(confirmed);
  }
  activeConfirmation = null;
  queuedConfirmations = [];
}

export function readConfirmDialogState(): ConfirmDialogState {
  return state;
}

export function subscribeConfirmDialog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Registers the host that draws the asks (`ConfirmDialogHost`). The returned cleanup also
 * answers "no" to any ask left without a host.
 */
export function registerConfirmDialogHost(): () => void {
  registeredHostCount += 1;
  let registered = true;

  return () => {
    if (!registered) return;
    registered = false;
    registeredHostCount = Math.max(0, registeredHostCount - 1);

    if (registeredHostCount === 0) {
      resolvePendingConfirmations(false);
      publish(idleState);
    }
  };
}

/**
 * Asks, one ask at a time in the order asked, and answers whether the person went ahead. With no
 * host drawn it answers "no": nothing goes ahead unasked.
 */
export function askConfirm(ask: ConfirmAsk): Promise<boolean> {
  if (registeredHostCount === 0) return Promise.resolve(false);

  return new Promise<boolean>((resolve) => {
    const pending = { ask, resolve } satisfies PendingConfirmation;
    if (activeConfirmation || state.status === "closing") {
      queuedConfirmations.push(pending);
      return;
    }

    activeConfirmation = pending;
    publish({ status: "confirming", ask });
  });
}

/**
 * A press in the dialog: the act answers first, then the dialog closes. The host reads a close as
 * "no", so closing first would turn every "yes" into "no".
 */
export function actThenClose(act: () => void, close: () => void): void {
  act();
  close();
}

export function respondToConfirmDialog(confirmed: boolean): void {
  if (state.status !== "confirming" || !activeConfirmation) return;

  const confirmation = activeConfirmation;
  activeConfirmation = null;
  confirmation.resolve(confirmed);
  publish({ status: "closing", ask: state.ask });
}

export function completeConfirmDialogClose(): void {
  if (state.status !== "closing") return;

  const next = queuedConfirmations.shift();
  if (!next) {
    publish(idleState);
    return;
  }

  activeConfirmation = next;
  publish({ status: "confirming", ask: next.ask });
}
