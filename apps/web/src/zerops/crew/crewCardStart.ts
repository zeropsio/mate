/**
 * The person's press that gives a task's card to a crew (Create crew and start, Start with):
 * *Followed*, as a plan's Accept is (`crewAct`). It is under way from the press until the crew's
 * record shows it, which the card reads as what holds it moving on (`crewTaskCardHold`), or until
 * the crew refuses the start; so the card never offers the press again in the moment between the
 * Mate's answer and its crew's frame. Kept by card while the page stays: a card scrolled out of
 * the conversation and back is still under way.
 *
 * @module zerops/crew/crewCardStart
 */
import type { CrewTaskCardHold } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewStartRefusedAt } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type { CrewSnapshot, EnvironmentId } from "@t3tools/contracts";
import { useEffect } from "react";
import { create } from "zustand";

import { onAccountLifetimeClose } from "../accountLifetime";

export interface CrewCardGiven {
  /** What held the card as it was pressed. */
  readonly on: CrewTaskCardHold["kind"];
  /** When the crew had last refused the card's start before this press; `null` for never. */
  readonly refusedAt: string | null;
  /** The Mate answered that it took the press. */
  readonly taken: boolean;
}

/** Whether the press is still under way, on what holds the card now and the crew's last refusal. */
export function crewCardStarting(
  start: CrewCardGiven | null,
  hold: CrewTaskCardHold["kind"],
  refusedAt: string | null,
): boolean {
  if (start === null || hold !== start.on) return false;
  return !(start.taken && refusedAt !== null && refusedAt !== start.refusedAt);
}

const useCrewCardStarts = create<{ readonly starts: Readonly<Record<string, CrewCardGiven>> }>()(
  () => ({ starts: {} }),
);

const setStart = (card: string, start: CrewCardGiven | null) =>
  useCrewCardStarts.setState((state) => {
    const { [card]: _gone, ...rest } = state.starts;
    return { starts: start === null ? rest : { ...rest, [card]: start } };
  });

onAccountLifetimeClose(() => {
  useCrewCardStarts.setState({ starts: {} });
});

export interface CrewCardStartRead {
  /** The press is under way: the card says so in the press's place and offers nothing. */
  readonly starting: boolean;
  /** Sends the press; `false` where it was refused with the card still on what it was pressed on. */
  readonly press: (send: () => Promise<boolean>) => Promise<boolean>;
}

/** The press of the card `ask` in the Mate's conversations, by what holds the card and its crew. */
export function useCrewCardStart(
  environmentId: EnvironmentId,
  ask: string,
  hold: CrewTaskCardHold["kind"],
  snapshot: CrewSnapshot | null,
): CrewCardStartRead {
  const card = `${environmentId}:${ask}`;
  const start = useCrewCardStarts((state) => state.starts[card] ?? null);
  const refusedAt = crewStartRefusedAt(snapshot, ask);
  const starting = crewCardStarting(start, hold, refusedAt);
  const ended = start !== null && !starting;
  // Ended, it is forgotten: a card offered again later is no press under way.
  useEffect(() => {
    if (ended) setStart(card, null);
  }, [card, ended]);
  return {
    starting,
    press: async (send) => {
      const pressed: CrewCardGiven = { on: hold, refusedAt, taken: false };
      setStart(card, pressed);
      const took = await send();
      if (useCrewCardStarts.getState().starts[card] !== pressed) return true;
      setStart(card, took ? { ...pressed, taken: true } : null);
      return took;
    },
  };
}
