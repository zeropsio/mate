/**
 * For how long a person lends a computer: the choice made before the line is copied (`HowLongChoice`)
 * and the row of a connected one (`LoanRow`). Shorter takes effect at once. *Always* is said on that
 * computer only, so it opens the line to paste there. The row draws what the computer reports.
 */
import type { ComputerView } from "@t3tools/client-runtime/zerops/computers";
import { ClockIcon, MonitorCheckIcon } from "lucide-react";
import { useState } from "react";

import { countWords, listSome, oneOrMany } from "@t3tools/shared/listWords";
import { useHourClock } from "../../hooks/useHourClock";
import { useNowMs } from "../../zerops/useNowMs";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { LogoTile } from "../ui/logo-tile";
import { RadioGroup, RadioRow } from "../ui/radio-group";
import { Row } from "../ui/row";
import { SpinnerOver } from "../ui/spinner";
import { Text } from "../ui/text";
import { type ComputerCloses, type HowLong, whenWords } from "./computer.logic";
import { ConnectSteps } from "./ZeropsComputerConnect";
import { type ComputerAct, useComputerPress } from "./computerPress";
import { Fold } from "./ZeropsComputerDetail";
import type { LinesFor } from "./ZeropsComputerMay";

const HOW_LONG: ReadonlyArray<HowLong> = ["work", "always"];

const ON_ENTRY = (mateName: string) =>
  `somebody else comes into ${mateName}'s server or changes it`;

/** For how long: nothing is chosen until the person presses. */
export function HowLongChoice({
  mateName,
  howLong,
  onHowLong,
  closes,
  keepOpen = false,
  onKeepOpen,
}: {
  readonly mateName: string;
  readonly howLong: HowLong | undefined;
  readonly onHowLong: (howLong: HowLong) => void;
  /** The computer closes when somebody comes in; nothing where it doesn't yet. */
  readonly closes?: Pick<ComputerCloses, "browsers"> | undefined;
  readonly keepOpen?: boolean;
  readonly onKeepOpen?: ((keepOpen: boolean) => void) | undefined;
}) {
  const keeps = keepOpen && howLong === "always";
  const words: Record<HowLong, { readonly title: string; readonly line: string }> = {
    work: {
      title: "For this work",
      line: `Ends two hours after ${mateName}'s last work there, a day at the latest.`,
    },
    always: { title: "Always", line: "Whenever that computer is on, until you stop it." },
  };
  const choice = (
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
  if (closes === undefined) return choice;
  return (
    <>
      {choice}
      <Fold show={howLong === "always"}>
        <Row
          data-zerops-computer-keep-open=""
          lead={
            <Checkbox
              aria-label={`Keep it open, even when ${ON_ENTRY(mateName)}`}
              checked={keeps}
              onCheckedChange={(ticked) => onKeepOpen?.(ticked)}
            />
          }
          size="sm"
          title={`Keep it open, even when ${ON_ENTRY(mateName)}`}
          titleWraps
        />
      </Fold>
      <Text className="px-2.5 pt-2 pb-2" render={<p />} variant="remark">
        {keeps
          ? `It still closes and asks you when a new browser starts to give ${mateName} work.`
          : `Either way it closes and asks you when ${ON_ENTRY(mateName)}, and when a new browser starts to give ${mateName} work.`}
        {closes.browsers.length === 0
          ? null
          : ` Work may also come from ${listSome(closes.browsers)}.`}
      </Text>
    </>
  );
}

/** The row as a press left it: its choice open, or *Always* picked and the line for it shown. */
export type LoanOpened = "changing" | "always";

export function LoanRow({
  one,
  mateName,
  linesFor,
  closes,
  onAct,
  opened,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly linesFor: LinesFor;
  readonly closes?: Pick<ComputerCloses, "browsers"> | undefined;
  readonly onAct: ComputerAct;
  readonly opened?: LoanOpened | undefined;
}) {
  const { door, loan, name, system } = one.computer;
  const now = useNowMs();
  const clock = useHourClock();
  const [open, setOpen] = useState(opened !== undefined);
  /** More than now, said on the computer only: always, or kept open besides. */
  const [raising, setRaising] = useState<{ readonly keepOpen: boolean } | undefined>(
    opened === "always" ? { keepOpen: false } : undefined,
  );
  const { busy, refused, press } = useComputerPress(
    onAct,
    `${mateName} did not answer, so this may not have changed there. Try again.`,
  );
  if (loan === undefined || (loan.kind !== "work" && loan.kind !== "always")) return null;
  const { kind, until, over } = loan;
  // One from before the door has none, and the page says nothing of it.
  const shuts = door?.inForce === true ? (closes ?? { browsers: [] }) : undefined;
  const kept = door?.keptOpen === true;
  const devices = door?.devices;
  // The computer now says so: there is nothing left to say there.
  if (raising !== undefined && kind === "always" && (kept || !raising.keepOpen)) {
    setRaising(undefined);
    setOpen(false);
  }
  const here = one.presence === "here";
  const isOver = over !== undefined;
  const line = (): string | undefined => {
    if (kind === "always") {
      if (loan.before) return "Connected before Mate asked for how long.";
      if (shuts === undefined) return undefined;
      return kept
        ? `Stays open even when ${ON_ENTRY(mateName)}.`
        : `Closes and asks you when ${ON_ENTRY(mateName)}.`;
    }
    if (isOver)
      return here || over === 0
        ? "No longer lent"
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
                setRaising(undefined);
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
          closes={shuts}
          howLong={raising === undefined ? kind : "always"}
          keepOpen={raising?.keepOpen ?? kept}
          mateName={mateName}
          onKeepOpen={(keepOpen) => {
            if (keepOpen || kind === "work") return setRaising({ keepOpen });
            setRaising(undefined);
            if (kept) press({ kind: "ask-on-entry" });
          }}
          onHowLong={(next) => {
            setRaising(next === "always" && kind === "work" ? { keepOpen: false } : undefined);
            if (next === "always" || kind === "work") return;
            setOpen(false);
            press({ kind: "lend-less" });
          }}
        />
      </Fold>
      <Fold show={open && here && !isOver && raising !== undefined}>
        <Text className="block px-2.5 pt-2" render={<p />} variant="remark">
          {`Say so on ${name} itself. Until then nothing changes.`}
        </Text>
        <ConnectSteps
          again={name}
          asks
          lines={linesFor({ howLong: "always", keepOpen: raising?.keepOpen === true })}
          system={system}
        />
      </Fold>
      {shuts === undefined || devices === undefined || !here ? null : (
        <Row
          control={
            <Button
              aria-label="Ask about your other computers again"
              disabled={busy}
              onClick={() => press({ kind: "forget-devices" })}
              size="sm"
              variant="secondary"
            >
              Ask again
            </Button>
          }
          controlStays
          data-zerops-computer-devices=""
          lead={
            <LogoTile>
              <MonitorCheckIcon />
            </LogoTile>
          }
          line={`You said so. It doesn't ask when ${oneOrMany(devices, "that one connects", "they connect")} to ${mateName}'s server.`}
          lineWraps
          title={`Knows ${countWords(devices, "other computer")} of yours`}
          titleWraps
        />
      )}
    </>
  );
}
