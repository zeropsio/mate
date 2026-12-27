/**
 * How a computer gets connected: three steps the person follows, in order, with the one line to
 * paste in the first. Copying the line moves the steps on: the first is done, the second is theirs
 * now, and the third waits, turning, until the computer shows up in the page by itself.
 */
import type { ComputerLines, ComputerSystem } from "@t3tools/client-runtime/zerops/computers";
import { PauseIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { CopyLine } from "../ui/copy-line";
import { StepNumber, type StepNumberState } from "../ui/step-number";
import { Text } from "../ui/text";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { CONNECTING_PAUSED_WORDS } from "./computer.logic";

/** The systems a line exists for, in the order the choice offers them. */
const SYSTEMS: ReadonlyArray<ComputerSystem> = ["mac", "windows", "linux"];

/** A system as the choice names it. */
const SYSTEM_CHOICE: Record<ComputerSystem, string> = {
  mac: "Mac",
  windows: "Windows",
  linux: "Linux",
};

/** Where a system's line is pasted. */
const TERMINAL: Record<ComputerSystem, string> = {
  mac: "Terminal",
  windows: "PowerShell",
  linux: "a terminal",
};

/** A computer of a system, before it has a name: "your Mac". */
export const YOURS: Record<ComputerSystem, string> = {
  mac: "your Mac",
  windows: "your PC",
  linux: "your computer",
};

/** One step: its number in the column the page's marks stand in, its words, and what it holds. */
function Step({
  n,
  state,
  title,
  children,
}: {
  readonly n: number;
  readonly state: StepNumberState;
  readonly title: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 px-2.5 py-2">
      <span className="flex h-5 items-center justify-center">
        <StepNumber n={n} state={state} />
      </span>
      <div className="flex min-w-0 flex-col gap-2">
        <Text render={<p />} variant="heading">
          <span className="sr-only">{`Step ${String(n)}: `}</span>
          {title}
        </Text>
        {children}
      </div>
    </li>
  );
}

/** Stands in the steps' place while connecting is paused, its mark in their numbers' column. */
export function ConnectPaused() {
  return (
    <div
      className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 px-2.5 py-2"
      data-zerops-computer-paused=""
    >
      <span className="flex h-5 items-center justify-center text-muted-foreground">
        <PauseIcon aria-hidden className="size-4" />
      </span>
      <Text render={<p />} variant="heading">
        {CONNECTING_PAUSED_WORDS}
      </Text>
    </div>
  );
}

export function ConnectSteps({
  lines,
  system,
  onSystem,
  again,
}: {
  readonly lines: ComputerLines;
  readonly system: ComputerSystem;
  /** The person names their computer's system; none where the computer is known. */
  readonly onSystem?: ((system: ComputerSystem) => void) | undefined;
  /** A computer connected before, pasted on again: its name. */
  readonly again?: string | undefined;
}) {
  const line = lines[system];
  // The line the person copied: once another is shown, nothing is copied yet.
  const [copied, setCopied] = useState<string | null>(null);
  const waits = copied === line;
  const where = again ?? YOURS[system];
  return (
    <ol className="m-0 flex list-none flex-col p-0" data-zerops-computer-steps={system}>
      <Step
        n={1}
        state={waits ? "done" : "current"}
        title={onSystem === undefined ? "Copy this line" : "Copy the line for your system"}
      >
        {onSystem === undefined ? null : (
          <ToggleGroup
            aria-label="Your computer's system"
            onValueChange={([next]) => {
              const picked = SYSTEMS.find((one) => one === next);
              // Pressing the chosen one again keeps it: one is always chosen.
              if (picked !== undefined) onSystem(picked);
            }}
            value={[system]}
          >
            {SYSTEMS.map((one) => (
              <Toggle key={one} value={one}>
                {SYSTEM_CHOICE[one]}
              </Toggle>
            ))}
          </ToggleGroup>
        )}
        {/* Selecting the line and copying it by hand counts too. */}
        <div onCopy={() => setCopied(line)}>
          <CopyLine label="the line" onCopy={() => setCopied(line)} value={line} wrap />
        </div>
      </Step>
      <Step
        n={2}
        state={waits ? "current" : "todo"}
        title={`Paste it in ${TERMINAL[system]} on ${where}`}
      >
        <Text render={<p />} variant="remark">
          It installs the Zerops Mate Connector. If your browser opens, sign in to Zerops and
          approve.{" "}
          {system === "windows"
            ? "Windows asks you to allow it."
            : "It may ask for the computer's password."}
        </Text>
      </Step>
      <Step
        n={3}
        state={waits ? "busy" : "todo"}
        title={again === undefined ? "It shows up here by itself" : "It comes back here by itself"}
      >
        {waits ? (
          <span className="sr-only" role="status">
            {`Waiting for ${where}`}
          </span>
        ) : null}
      </Step>
    </ol>
  );
}
