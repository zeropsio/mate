/** What every press on a computer shares: its wait, why it did not go through, and what the computer is called. */
import type { ComputerPress, ComputerSystem } from "@t3tools/client-runtime/zerops/computers";
import { type ReactNode, useState } from "react";

import type { ComputerActed } from "./computer.logic";

/** What a press asks of one computer. */
export type ComputerAct = (act: ComputerPress) => Promise<ComputerActed>;

/** Why a press did not go through; `unheard` where the Mate itself did not take it. */
export const whyNot = ({ took, refused }: ComputerActed, unheard: string): string | undefined =>
  refused ?? (took ? undefined : unheard);

/**
 * A press its row or button waits for: busy until the Mate answered, then why it did not go through.
 * `unheard` is said where the Mate itself did not take it.
 */
export function useComputerPress(onAct: ComputerAct, unheard: string) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const run = (doing: () => Promise<ComputerActed>) => {
    setBusy(true);
    setRefused(undefined);
    void doing()
      .then((acted) => setRefused(whyNot(acted, unheard)))
      .finally(() => setBusy(false));
  };
  return { busy, refused, run, press: (act: ComputerPress) => run(() => onAct(act)) };
}

/** A computer of a system, spoken of from elsewhere, and where the connector stands on it. */
export const THERE: Record<
  ComputerSystem,
  {
    readonly called: string;
    readonly sign: ReactNode;
    /** Where the same sign lets a Mate in again. */
    readonly letIn: ReactNode;
  }
> = {
  mac: {
    called: "that Mac",
    sign: "from the Zerops Mate Connector in its menu bar",
    letIn: "from the Zerops Mate Connector in its menu bar",
  },
  windows: {
    called: "that PC",
    sign: "from the Zerops Mate Connector beside its clock",
    letIn: "from the Zerops Mate Connector beside its clock",
  },
  linux: {
    called: "that computer",
    sign: (
      <>
        with <code className="whitespace-nowrap">mate-connector lend</code> in its terminal
      </>
    ),
    letIn: (
      <>
        with <code className="whitespace-nowrap">mate-connector let-in</code> in its terminal
      </>
    ),
  },
};
