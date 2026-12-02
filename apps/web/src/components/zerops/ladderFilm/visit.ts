import { useLocation } from "@tanstack/react-router";

declare module "@tanstack/react-router" {
  interface HistoryState {
    ladderFilmVisit?: number | undefined;
  }
}

/** A local clock that the New project wait starts and both wait views share. */
let startedAt: number | undefined;

export function startLadderFilmVisit() {
  startedAt = performance.now();
  return { ladderFilmVisit: startedAt };
}

/** A route handoff is valid only in the document that started the film. */
export function useLadderFilmVisit(): number | undefined {
  return useLocation({
    select: ({ state }) => (state.ladderFilmVisit === startedAt ? startedAt : undefined),
  });
}

export function ladderFilmElapsed() {
  return startedAt === undefined ? 0 : (performance.now() - startedAt) / 1000;
}
