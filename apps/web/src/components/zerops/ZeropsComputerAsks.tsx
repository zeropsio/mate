/**
 * A computer that asks to be let into the Mate's project, with the code its own terminal shows too.
 * Whoever saw the person's line could ask, under any name: only the two codes being the same says it
 * is their computer. Connect lets its key in at Zerops, from the person's own session.
 */
import type { ComputerAsk, ComputerPress } from "@t3tools/client-runtime/zerops/computers";
import { computerKeyWord } from "@t3tools/shared/computerKey";
import { LaptopIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../ui/button";
import { Failure } from "../ui/failure";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { SpinnerOver } from "../ui/spinner";
import { Text } from "../ui/text";
import type { ComputerActed } from "./computer.logic";
import { COMPUTER_TERMINAL, RETURN } from "./ZeropsComputerConnect";
import { COMPUTER_SYSTEM_NAME } from "./ZeropsComputerDetail";

/** What a press on one that asks does, by its key; both say what went wrong, if anything did. */
export interface AskPresses {
  /** The person lets it in. `left` where they closed Zerops' question: it still asks. */
  readonly onLetIn: (key: string) => Promise<ComputerActed & { readonly left?: boolean }>;
  readonly onAct: (computer: string, act: ComputerPress) => Promise<ComputerActed>;
}

function AskRow({
  ask,
  mateName,
  onLetIn,
  onAct,
}: { readonly ask: ComputerAsk; readonly mateName: string } & AskPresses) {
  // Let in, it stays busy until its computer has heard, and then it is no longer among those that ask.
  const [press, setPress] = useState<"connect" | "refuse" | undefined>(undefined);
  // Its computer may never hear, with its window closed: from then on it can still be turned away.
  const [letIn, setLetIn] = useState(false);
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const start = (which: "connect" | "refuse") => {
    setPress(which);
    setLetIn(false);
    setRefused(undefined);
    const answer = which === "connect" ? onLetIn(ask.key) : onAct(ask.key, { kind: "refuse" });
    void answer.then((acted) => {
      const trouble =
        acted.refused ?? (acted.took ? undefined : `${mateName} did not answer. Try again.`);
      setRefused(trouble);
      if (trouble !== undefined || ("left" in acted && acted.left === true)) setPress(undefined);
      else if (which === "connect") setLetIn(true);
    });
  };
  return (
    <div data-zerops-computer-asks={press ?? ""}>
      <Row
        lead={
          <LogoTile>
            <LaptopIcon />
          </LogoTile>
        }
        line={`${COMPUTER_SYSTEM_NAME[ask.system]} · asks to be connected`}
        title={ask.name}
        titleWraps
      />
      <div className="flex flex-col gap-3 ps-13.5 pe-2.5 pb-2">
        <p className="font-mono text-title leading-5 font-medium tracking-wider">
          {computerKeyWord(ask.key)}
        </p>
        <Text render={<p />} variant="remark">
          {`Connect it only if ${COMPUTER_TERMINAL[ask.system]} there shows this same code.`}
        </Text>
        <div className="flex flex-wrap gap-2">
          <Button
            aria-busy={press === "connect" || undefined}
            disabled={press !== undefined}
            onClick={() => start("connect")}
            size="sm"
          >
            <SpinnerOver waitsFor={press === "connect" ? `Connecting ${ask.name}` : undefined}>
              Same code, connect
            </SpinnerOver>
          </Button>
          <Button
            aria-busy={press === "refuse" || undefined}
            disabled={press !== undefined && !letIn}
            onClick={() => start("refuse")}
            size="sm"
            variant="ghost"
          >
            <SpinnerOver waitsFor={press === "refuse" ? `Refusing ${ask.name}` : undefined}>
              Not mine
            </SpinnerOver>
          </Button>
        </div>
        {refused === undefined ? null : <Failure cause={refused} role="alert" size="line" />}
      </div>
    </div>
  );
}

/** One the person let in that has not come yet; its key is in Zerops until it comes or is removed. */
function ComingRow({
  ask,
  mateName,
  onAct,
}: { readonly ask: ComputerAsk; readonly mateName: string } & Pick<AskPresses, "onAct">) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const remove = () => {
    setBusy(true);
    setRefused(undefined);
    void onAct(ask.key, { kind: "refuse" }).then((acted) => {
      if (acted.took && acted.refused === undefined) return;
      setBusy(false);
      setRefused(acted.refused ?? `${mateName} did not answer. Try again.`);
    });
  };
  return (
    <div data-zerops-computer-coming="">
      <Row
        control={
          <Button
            aria-busy={busy || undefined}
            disabled={busy}
            onClick={remove}
            size="sm"
            variant="ghost"
          >
            <SpinnerOver waitsFor={busy ? `Removing ${ask.name}` : undefined}>Remove</SpinnerOver>
          </Button>
        }
        lead={
          <LogoTile>
            <LaptopIcon />
          </LogoTile>
        }
        line={`Not here yet. The last step is there: press ${RETURN[ask.system]} in ${COMPUTER_TERMINAL[ask.system]}.`}
        lineWraps
        title={ask.name}
        titleWraps
      />
      {refused === undefined ? null : (
        <div className="ps-13.5 pe-2.5 pb-2">
          <Failure cause={refused} role="alert" size="line" />
        </div>
      )}
    </div>
  );
}

/** Those the person let in that are not here yet. */
export function ComingRows({
  asks,
  ...rest
}: { readonly asks: ReadonlyArray<ComputerAsk>; readonly mateName: string } & Pick<
  AskPresses,
  "onAct"
>) {
  return asks.map((ask) => <ComingRow ask={ask} key={ask.key} {...rest} />);
}

/** Those that ask now, one under another. */
export function AskRows({
  asks,
  ...rest
}: { readonly asks: ReadonlyArray<ComputerAsk>; readonly mateName: string } & AskPresses) {
  return asks.map((ask) => <AskRow ask={ask} key={ask.key} {...rest} />);
}
