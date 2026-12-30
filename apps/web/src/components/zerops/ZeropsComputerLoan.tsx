/**
 * For how long a person lends a computer: the choice made before the line is copied (`HowLongChoice`)
 * and the row of a connected one (`LoanRow`). Shorter takes effect at once. *Always* is said on that
 * computer only, so it opens the line to paste there. The row draws what the computer reports.
 */
import type { ComputerView } from "@t3tools/client-runtime/zerops/computers";
import { ClockIcon } from "lucide-react";
import { useState } from "react";

import { useHourClock } from "../../hooks/useHourClock";
import { useNowMs } from "../../zerops/useNowMs";
import { Button } from "../ui/button";
import { LogoTile } from "../ui/logo-tile";
import { RadioGroup, RadioRow } from "../ui/radio-group";
import { Row } from "../ui/row";
import { SpinnerOver } from "../ui/spinner";
import { Text } from "../ui/text";
import { type HowLong, whenWords } from "./computer.logic";
import { ConnectSteps } from "./ZeropsComputerConnect";
import { type ComputerAct, Fold, useComputerPress } from "./ZeropsComputerDetail";
import type { LinesFor } from "./ZeropsComputerMay";

const HOW_LONG: ReadonlyArray<HowLong> = ["work", "always"];

/** For how long: nothing is chosen until the person presses. */
export function HowLongChoice({
  mateName,
  howLong,
  onHowLong,
}: {
  readonly mateName: string;
  readonly howLong: HowLong | undefined;
  readonly onHowLong: (howLong: HowLong) => void;
}) {
  const words: Record<HowLong, { readonly title: string; readonly line: string }> = {
    work: {
      title: "For this work",
      line: `Ends two hours after ${mateName}'s last work there, a day at the latest.`,
    },
    always: { title: "Always", line: "Whenever that computer is on, until you stop it." },
  };
  return (
    <RadioGroup
      aria-label={`For how long may ${mateName} use it?`}
      layout="list"
      onValueChange={(next) => {
        const picked = HOW_LONG.find((one) => one === next);
        if (picked !== undefined) onHowLong(picked);
      }}
      value={howLong ?? ""}
    >
      {HOW_LONG.map((one) => (
        <RadioRow
          data-zerops-computer-how-long={one}
          key={one}
          line={words[one].line}
          lineWraps
          title={words[one].title}
          titleWraps
          value={one}
        />
      ))}
    </RadioGroup>
  );
}

/** The row as a press left it: its choice open, or *Always* picked and the line for it shown. */
export type LoanOpened = "changing" | "always";

export function LoanRow({
  one,
  mateName,
  linesFor,
  onAct,
  opened,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly linesFor: LinesFor;
  readonly onAct: ComputerAct;
  readonly opened?: LoanOpened | undefined;
}) {
  const { loan, name, system } = one.computer;
  const now = useNowMs();
  const clock = useHourClock();
  const [open, setOpen] = useState(opened !== undefined);
  const [raising, setRaising] = useState(opened === "always");
  const { busy, refused, press } = useComputerPress(
    onAct,
    `${mateName} did not answer, so this may not have changed there. Try again.`,
  );
  if (loan === undefined || (loan.kind !== "work" && loan.kind !== "always")) return null;
  const { kind, until, over } = loan;
  // The computer now says always: there is nothing left to say there.
  if (raising && kind === "always") {
    setRaising(false);
    setOpen(false);
  }
  const here = one.presence === "here";
  const isOver = over !== undefined;
  const line = (): string | undefined => {
    if (kind === "always")
      return loan.before ? "Connected before Mate asked for how long." : undefined;
    // Here, Right now says it is over, and where it is lent again.
    if (isOver)
      return here || over === 0
        ? undefined
        : `No longer lent since ${whenWords(over, now, clock)}.`;
    if (until === undefined) return undefined;
    const when = whenWords(until, now, clock);
    return until <= now
      ? `It was lent until ${when} at the latest.`
      : `Until ${when} at the latest. Ends two hours after ${mateName}'s last work there.`;
  };
  return (
    <>
      <Row
        control={
          isOver || !here ? undefined : (
            <Button
              aria-busy={busy || undefined}
              aria-expanded={open}
              aria-label={open ? "Close for how long" : "Change for how long"}
              disabled={busy}
              onClick={() => {
                setOpen(!open);
                setRaising(false);
              }}
              size="sm"
              variant="secondary"
            >
              <SpinnerOver waitsFor={busy ? "Making it shorter" : undefined}>
                {open ? "Close" : "Change"}
              </SpinnerOver>
            </Button>
          )
        }
        controlStays
        data-zerops-computer-loan={isOver ? "over" : kind}
        lead={
          <LogoTile>
            <ClockIcon />
          </LogoTile>
        }
        line={line()}
        lineWraps
        title={
          kind === "work"
            ? "For this work"
            : loan.before
              ? "Always, as before"
              : "Always, until you stop it"
        }
        titleWraps
      />
      {refused === undefined ? null : (
        <Text className="block px-2.5 pb-2" role="alert" variant="error">
          {refused}
        </Text>
      )}
      <Fold show={open && here && !isOver}>
        <HowLongChoice
          howLong={raising ? "always" : kind}
          mateName={mateName}
          onHowLong={(next) => {
            setRaising(next === "always" && kind === "work");
            if (next === "always" || kind === "work") return;
            setOpen(false);
            press({ kind: "lend-less" });
          }}
        />
      </Fold>
      <Fold show={open && here && !isOver && raising}>
        <Text className="block px-2.5 pt-2" render={<p />} variant="remark">
          {`Say so on ${name} itself. Until then nothing changes.`}
        </Text>
        <ConnectSteps again={name} asks lines={linesFor({ howLong: "always" })} system={system} />
      </Fold>
    </>
  );
}
