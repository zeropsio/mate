/**
 * Pure client-side reads of the person's computers connected to a Mate (the Your computers tab): the
 * fold of its event stream into what the tab shows. UI-free and platform-free.
 */
import type {
  ZeropsComputer,
  ZeropsComputerAct,
  ZeropsComputerConnect,
  ZeropsComputerEvent,
  ZeropsComputerFrame,
  ZeropsComputerMade,
  ZeropsComputerPicture,
  ZeropsComputerRun,
  ZeropsComputersState,
  ZeropsComputerSystem,
  ZeropsConnectedComputer,
} from "@t3tools/contracts";

/** The parts of the view, under the names the tab draws them by. */
export type PersonsComputer = ZeropsComputer;
export type ComputerSystem = ZeropsComputerSystem;
export type ComputerLines = ZeropsComputerConnect;
export type ComputerRun = ZeropsComputerRun;
export type ComputerMade = ZeropsComputerMade;
export type ComputerPicture = ZeropsComputerPicture;
/** What a press in the tab asks of one computer. */
export type ComputerPress = ZeropsComputerAct;

/** One computer: how it is now, what was made there, and the open app's window. */
export interface ComputerView extends ZeropsConnectedComputer {
  readonly made: ReadonlyArray<ZeropsComputerMade>;
  /** The open app's latest window; absent with no app open, so an old window never passes for current. */
  readonly frame?: ZeropsComputerFrame;
}

/** What the tab shows. */
export interface ComputersView extends Omit<ZeropsComputersState, "type" | "computers"> {
  readonly computers: ReadonlyArray<ComputerView>;
}

/** A computer that asks to be let into the project. */
export type ComputerAsk = NonNullable<ComputersView["entry"]>["asks"][number];

const changeOne = (
  view: ComputersView,
  id: string,
  change: (computer: ComputerView) => ComputerView,
): ComputersView => ({
  ...view,
  computers: view.computers.map((computer) => (computer.id === id ? change(computer) : computer)),
});

/**
 * Pure fold: each state event says every computer whole; a frame or a list of files replaces the last
 * one of its computer. What came before the first state says nothing yet.
 */
export function foldComputersEvent(
  view: ComputersView | undefined,
  event: ZeropsComputerEvent,
): ComputersView | undefined {
  if (event.type === "state") {
    const { type: _type, ...state } = event;
    return {
      ...state,
      computers: state.computers.map((now) => {
        const before = view?.computers.find(({ id }) => id === now.id);
        const sameApp = now.app !== undefined && now.app === before?.app;
        return {
          ...now,
          made: before?.made ?? [],
          ...(sameApp && before?.frame !== undefined ? { frame: before.frame } : {}),
        };
      }),
    };
  }
  if (view === undefined) return undefined;
  return changeOne(view, event.computer, (computer) =>
    event.type === "frame" ? { ...computer, frame: event } : { ...computer, made: event.items },
  );
}

/** What is still known once the Mate itself is not heard: which computers, never how they are now. */
export const computersUnheard = (view: ComputersView): ComputersView => ({
  ...view,
  computers: view.computers.map(({ frame: _frame, app: _app, goAhead: _goAhead, ...computer }) => ({
    ...computer,
    presence: "asking" as const,
    runs: [],
    inUse: false,
  })),
});
