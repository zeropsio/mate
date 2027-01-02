/**
 * How a computer gets connected: what the person chooses, then the steps they follow, in order, with
 * the one line to paste in the first. Copying the line moves the steps on. A new computer then asks
 * to be let in, with a code the person compares, and shows up in the page once they said yes there.
 */
import type { ComputerLines, ComputerSystem } from "@t3tools/client-runtime/zerops/computers";
import { listSome } from "@t3tools/shared/listWords";
import { UsersIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { CopyLine } from "../ui/copy-line";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { StepNumber, type StepNumberState } from "../ui/step-number";
import { Text } from "../ui/text";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { sameLine } from "./computer.logic";

/** The systems a line exists for, in the order the choice offers them. */
const SYSTEMS: ReadonlyArray<ComputerSystem> = ["mac", "windows", "linux"];

/** A system as the choice names it. */
const SYSTEM_CHOICE: Record<ComputerSystem, string> = {
  mac: "Mac",
  windows: "Windows",
  linux: "Linux",
};

/** Where a system's line is pasted. */
export const COMPUTER_TERMINAL: Record<ComputerSystem, string> = {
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

/** The key that says yes on the computer itself. */
export const RETURN: Record<ComputerSystem, string> = {
  mac: "Return",
  windows: "Enter",
  linux: "Enter",
};

/** Who else can work in the Mate's project, and the way to where that is changed. */
export interface Others {
  /** Their names; `undefined` while they are read. */
  readonly names: ReadonlyArray<string> | "unreadable" | undefined;
  /** Somebody else is on the project and can't work in it: a VPN key from when they could still opens its servers. */
  readonly kept?: boolean | undefined;
  readonly access: ReactNode;
}

/** Whom Read only on the project keeps from a computer, and whom it does not. */
export const READ_ONLY_KEEPS_OUT =
  "Read only on the project keeps people out, but not Owners, Admins or anybody whose older VPN key is still in Zerops.";

/** Whoever else can work in the project, or could before, can enter the Mate's server through Zerops; nobody, no row. */
export function OthersRow({
  mateName,
  others,
  filesOnly = false,
}: {
  readonly mateName: string;
  readonly others: Others;
  /** Nothing runs on the computer: only the files exchanged with it can be reached. */
  readonly filesOnly?: boolean;
}) {
  const { names, kept = false, access } = others;
  if (names === undefined || (names.length === 0 && !kept)) return null;
  const reached = filesOnly ? "the files you exchange" : "your computer";
  return (
    <Row
      control={access}
      data-zerops-computer-others=""
      lead={
        <LogoTile>
          <UsersIcon />
        </LogoTile>
      }
      line={
        names.length === 0
          ? `But a VPN key somebody got while they could still opens ${mateName}'s server, and they could reach ${reached} from there, until you delete that key in Zerops.`
          : `Only you give ${mateName} work, but they can get into its server through Zerops and could reach ${reached} from there. ${READ_ONLY_KEEPS_OUT}`
      }
      lineWraps
      title={
        names === "unreadable"
          ? "Others may be able to work in this project"
          : names.length === 0
            ? "Nobody else can work in this project"
            : `${listSome(names)} can work in this project`
      }
      titleWraps
    />
  );
}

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

export function ConnectSteps({
  lines,
  system,
  onSystem,
  again,
  asks = false,
  code,
  choice,
}: {
  /** None where the page can't make the line for this Mate. */
  readonly lines: ComputerLines | undefined;
  readonly system: ComputerSystem;
  /** The person names their computer's system; none where the computer is known. */
  readonly onSystem?: ((system: ComputerSystem) => void) | undefined;
  /** A computer connected before, pasted on again: its name. */
  readonly again?: string | undefined;
  /** The line has the computer itself ask for the person's yes. */
  readonly asks?: boolean;
  /** The step where a new computer asks to be let in; none for one the Mate knows. */
  readonly code?: {
    /** Those that ask now; none until the line runs there. */
    readonly asking: ReactNode | undefined;
    /** The person let one in, and it is not here yet. */
    readonly letIn: boolean;
    /** Those let in, while they are on their way. */
    readonly coming: ReactNode | undefined;
  };
  /**
   * What the person chooses before the line: what the Mate may do on the system picked, then for how
   * long. The line and what follows are drawn once both are `made`.
   */
  readonly choice?: {
    readonly may: { readonly title: string; readonly rows: ReactNode; readonly note?: ReactNode };
    readonly howLong: { readonly title: string; readonly rows: ReactNode };
    readonly made: boolean;
  };
}) {
  const line = lines?.[system];
  // The line the person copied: once another is shown, nothing is copied yet.
  const [copied, setCopied] = useState<string | null>(null);
  const waits = copied !== null && line !== undefined && sameLine(copied, line);
  const asking = code?.asking !== undefined;
  const letIn = code?.letIn === true;
  // Whoever asks has the line already, also when it was copied before this page was opened.
  const pasted = asking || letIn;
  const where = again ?? YOURS[system];
  const chosen = choice !== undefined;
  const first = chosen ? 3 : 1;
  const systems =
    onSystem === undefined ? null : (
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
    );
  return (
    <ol className="m-0 flex list-none flex-col p-0" data-zerops-computer-steps={system}>
      {choice === undefined ? null : (
        <>
          <Step n={1} state={choice.made ? "done" : "current"} title={choice.may.title}>
            {systems}
            <div className="-mx-2.5 flex flex-col">{choice.may.rows}</div>
            {choice.may.note}
          </Step>
          <Step n={2} state={choice.made ? "done" : "current"} title={choice.howLong.title}>
            <div className="-mx-2.5 flex flex-col">{choice.howLong.rows}</div>
          </Step>
        </>
      )}
      {choice?.made === false ? null : (
        <>
          <Step
            n={first}
            state={waits || pasted ? "done" : "current"}
            title={
              onSystem === undefined || chosen ? "Copy this line" : "Copy the line for your system"
            }
          >
            {again === undefined ? (
              <Text render={<p />} variant="remark">
                Connect a computer only to a Mate you trust.
              </Text>
            ) : null}
            {chosen ? null : systems}
            {line === undefined ? (
              <Text data-zerops-computer-noline="" render={<p />} role="status" variant="error">
                This page can't tell which project the line is for. Reload the page, then try again.
              </Text>
            ) : (
              // Selecting the line and copying it by hand counts too.
              <div onCopy={() => setCopied(line)}>
                <CopyLine label="the line" onCopy={() => setCopied(line)} value={line} wrap />
              </div>
            )}
          </Step>
          <Step
            n={first + 1}
            state={pasted ? "done" : waits ? "current" : "todo"}
            title={`Paste it in ${COMPUTER_TERMINAL[system]} on ${where}`}
          >
            <Text render={<p />} variant="remark">
              It installs the Zerops Mate Connector.
              {asks && code === undefined
                ? ` Then it says what you allow and waits for ${RETURN[system]}.`
                : null}
              {code === undefined ? null : " Leave the window open."}
              {system === "mac"
                ? " macOS adds that the connector can run in the background: that's this."
                : null}
            </Text>
          </Step>
          {code === undefined ? null : (
            <Step
              n={first + 2}
              state={asking ? "current" : letIn ? "done" : waits ? "busy" : "todo"}
              title="Compare the code and connect it"
            >
              {asking ? (
                <div className="-mx-2.5 flex flex-col">{code.asking}</div>
              ) : letIn ? null : (
                <Text render={<p />} variant="remark">
                  {`${system === "linux" ? "The terminal" : COMPUTER_TERMINAL[system]} shows a code there, and the same one shows here.`}
                </Text>
              )}
            </Step>
          )}
          <Step
            n={first + (code === undefined ? 2 : 3)}
            state={
              code === undefined ? (waits ? "busy" : "todo") : letIn && !asking ? "current" : "todo"
            }
            title={
              code !== undefined
                ? `Press ${RETURN[system]} in ${COMPUTER_TERMINAL[system]} on ${where}`
                : again === undefined
                  ? "It shows up here by itself"
                  : "It comes back here by itself"
            }
          >
            {code === undefined ? null : (
              <Text render={<p />} variant="remark">
                It asks there once more, and says what you allow and for how long. Then it shows up
                here by itself.
              </Text>
            )}
            {waits || pasted ? (
              <span className="sr-only" role="status">
                {`Waiting for ${where}`}
              </span>
            ) : null}
            {code?.coming === undefined ? null : (
              <div className="-mx-2.5 flex flex-col">{code.coming}</div>
            )}
          </Step>
        </>
      )}
    </ol>
  );
}
