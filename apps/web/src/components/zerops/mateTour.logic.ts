type TourState = {
  readonly attempt: number;
  readonly phase: "waiting" | "slow" | "ready";
};

export function advanceTour(state: TourState, event: "timeout" | "ready" | "retry"): TourState {
  switch (event) {
    case "timeout":
      return state.phase === "waiting" ? { ...state, phase: "slow" } : state;
    case "ready":
      return { ...state, phase: "ready" };
    case "retry":
      return { attempt: state.attempt + 1, phase: "waiting" };
  }
}

/**
 * What the tour's page says to the page that frames it (the docs' `/mate/tour`): `ready` once it
 * runs, `close` for Escape pressed inside the frame. Anything else, or from anyone else, is nothing.
 */
export type TourWord = "ready" | "close";

export function tourWord(
  message: { readonly origin: string; readonly source: unknown; readonly data: unknown },
  frame: { readonly url: string; readonly window: unknown },
): TourWord | null {
  if (frame.window === null || message.source !== frame.window) return null;
  if (message.origin !== new URL(frame.url).origin) return null;
  const { data } = message;
  if (typeof data !== "object" || data === null || !("mateTour" in data)) return null;
  return data.mateTour === "ready" || data.mateTour === "close" ? data.mateTour : null;
}
