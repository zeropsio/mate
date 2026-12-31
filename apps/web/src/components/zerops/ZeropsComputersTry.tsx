/**
 * The Your computers page over made-up computers that answer: what a press changes shows at once.
 * For its design page only; a real computer answers through its Mate.
 */
import type {
  ComputerPress,
  ComputersView,
  PersonsComputer,
} from "@t3tools/client-runtime/zerops/computers";
import { useState } from "react";

import { ComputersPage, type ComputersPageProps } from "./ZeropsComputerPanel";

/** `onAct` is there where a state has an answer of its own to show. */
export interface ComputersTried extends Omit<ComputersPageProps, "onAct"> {
  /** When a press on this page happens. */
  readonly now: number;
  readonly onAct?: ComputersPageProps["onAct"] | undefined;
}

/** What a computer says of itself after a press, as its program would. */
function after(
  act: ComputerPress,
  now: number,
  { loan, door }: PersonsComputer,
): Partial<PersonsComputer> {
  if (act.kind === "stop-all") return { stopped: now };
  if (act.kind === "go-on") return { stopped: undefined };
  if (act.kind === "ask-on-entry")
    return door === undefined ? {} : { door: { ...door, keptOpen: undefined } };
  if (act.kind === "forget-devices")
    return door === undefined ? {} : { door: { ...door, devices: undefined } };
  if (act.kind === "files-only") return { level: "files", apps: "none", allowed: undefined };
  if (act.kind === "lend-less") {
    return { loan: { ...loan, kind: "work", before: undefined, at: now, until: now + 86_400_000 } };
  }
  return act.kind === "apps" ? { apps: act.on ? "on" : "off" } : {};
}

/** The page with its presses working on the made-up computers; more is allowed on a computer only. */
export function ComputersTry(page: ComputersTried) {
  const [view, setView] = useState(page.view);
  const settle = (key: string, letIn: boolean) =>
    setView((now) =>
      now === undefined || now === "unavailable" || now.entry === undefined
        ? now
        : {
            ...now,
            entry: {
              ...now.entry,
              asks: now.entry.asks.flatMap((ask) =>
                ask.key !== key ? [ask] : letIn ? [{ ...ask, in: true as const }] : [],
              ),
            },
          },
    );
  const change = (next: (now: ComputersView) => ComputersView["computers"]) =>
    setView((now) =>
      now === undefined || now === "unavailable" ? now : { ...now, computers: next(now) },
    );
  const onAct: ComputersPageProps["onAct"] = (id, act) => {
    if (page.onAct !== undefined) return page.onAct(id, act);
    if (act.kind === "refuse") settle(id, false);
    change((now) =>
      act.kind === "forget"
        ? now.computers.filter((one) => one.id !== id)
        : now.computers.map((one) =>
            one.id === id
              ? {
                  ...one,
                  ...(act.kind === "move" ? { moves: undefined } : {}),
                  ...([
                    "apps",
                    "go-on",
                    "move",
                    "lend-less",
                    "ask-on-entry",
                    "forget-devices",
                  ].includes(act.kind)
                    ? {}
                    : { runs: [] }),
                  computer: { ...one.computer, ...after(act, page.now, one.computer) },
                }
              : one,
          ),
    );
    return Promise.resolve({ took: true });
  };
  const onLetIn: ComputersPageProps["onLetIn"] = async (key) => {
    const answer = await page.onLetIn(key);
    if (answer.refused === undefined) settle(key, true);
    return answer;
  };
  return <ComputersPage {...page} onAct={onAct} onLetIn={onLetIn} view={view} />;
}
