/** A computer that closed because somebody came into its Mate's server: why, and the yes that opens it. */
import type { ComputerView } from "@t3tools/client-runtime/zerops/computers";
import type { ZeropsComputerDoorAsked } from "@t3tools/contracts";
import { doorWhy } from "@t3tools/shared/computerDoorWords";
import { DoorClosedIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useHourClock } from "../../hooks/useHourClock";
import type { DoorPresses } from "../../zerops/computerDoor";
import { useHeldFor } from "../../zerops/useHeldFor";
import { Button } from "../ui/button";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { Spinner, SpinnerOver } from "../ui/spinner";
import { type ComputerActed, doorOf, type DoorStands, givesWords } from "./computer.logic";
import { type ComputerAct, THERE, useComputerPress } from "./ZeropsComputerDetail";

/** The computer settles most of what comes in by itself, sooner than anybody could read it. */
const CHECKS_MS = 2_000;

export function useDoorStands(one: ComputerView, door: DoorPresses | undefined): DoorStands {
  const stands = doorOf(one.computer, door?.key);
  const checked = useHeldFor(stands.is === "checking", CHECKS_MS);
  return stands.is === "checking" && !checked ? { is: "open" } : stands;
}

/** Signs exactly what the computer asked and hands it over. */
export const letIn =
  (
    door: DoorPresses | undefined,
    computer: string,
    asked: ZeropsComputerDoorAsked,
    onAct: ComputerAct,
  ) =>
  async (): Promise<ComputerActed> => {
    const act = await door?.sign(computer, asked);
    return act === undefined
      ? { took: true, refused: "This browser couldn't sign it. Try again." }
      : onAct(act);
  };

/** What closed it, and where the yes is given when this browser can't. */
export function DoorWhy({
  one,
  stands,
  mateName,
  now,
  door,
  refused,
}: {
  readonly one: ComputerView;
  readonly stands: Extract<DoorStands, { is: "closed" }>;
  readonly mateName: string;
  readonly now: number;
  readonly door: DoorPresses | undefined;
  readonly refused: string | undefined;
}) {
  const clock = useHourClock();
  const { called, letIn: sign } = THERE[one.computer.system];
  const why = doorWhy(stands.reasons, { mate: mateName, now, clock, nameOf: door?.nameOf });
  const place = `${called.charAt(0).toUpperCase()}${called.slice(1)}`;
  return (
    <>
      {[
        refused,
        why,
        stands.stopped === undefined ? undefined : "You stopped it there too.",
        stands.gives === undefined ? undefined : givesWords(stands.gives, mateName, now, clock),
      ]
        .filter(Boolean)
        .join(" ")}
      {stands.asked === undefined ? (
        <>
          {stands.stranger
            ? ` ${place} doesn't know this browser. Let ${mateName} in there, `
            : ` Let ${mateName} in at ${called}, `}
          {sign}.
        </>
      ) : null}
    </>
  );
}

export function DoorRow({
  one,
  stands,
  mateName,
  now,
  door,
  entries,
  onAct,
}: {
  readonly one: ComputerView;
  readonly stands: DoorStands;
  readonly mateName: string;
  readonly now: number;
  readonly door: DoorPresses | undefined;
  readonly entries: ReactNode;
  readonly onAct: ComputerAct;
}) {
  const { busy, refused, run } = useComputerPress(onAct, `${mateName} did not answer. Try again.`);
  const { called } = THERE[one.computer.system];
  if (stands.is === "open") return null;
  if (stands.is === "checking") {
    return (
      <Row
        data-zerops-computer-door="checking"
        lead={
          <LogoTile>
            <Spinner aria-hidden="true" role="presentation" />
          </LogoTile>
        }
        line={`${mateName} waits with ${called} until we know.`}
        lineWraps
        role="status"
        title={`Checking who came into ${mateName}'s server`}
        titleWraps
      />
    );
  }
  const asked = stands.is === "closed" ? stands.asked : undefined;
  return (
    <Row
      control={
        <>
          {entries}
          {asked === undefined ? null : (
            <Button
              aria-busy={busy || undefined}
              disabled={busy}
              onClick={() => run(letIn(door, one.id, asked, onAct))}
              size="sm"
              variant="secondary"
            >
              <SpinnerOver waitsFor={busy ? `Letting ${mateName} in` : undefined}>
                {`Let ${mateName} in`}
              </SpinnerOver>
            </Button>
          )}
        </>
      }
      data-zerops-computer-door={stands.is}
      lead={
        <LogoTile>
          <DoorClosedIcon />
        </LogoTile>
      }
      line={
        stands.is !== "closed" ? (
          ((stands.is === "cannot" ? stands.words : undefined) ??
          "We can't ask who came in. Trying again.")
        ) : (
          <>
            <DoorWhy
              door={door}
              mateName={mateName}
              now={now}
              one={one}
              refused={refused}
              stands={stands}
            />
            {one.runs.length > 0 ? " What runs there goes on." : null}
          </>
        )
      }
      lineWraps
      title={`${mateName} can't use ${called}`}
    />
  );
}
