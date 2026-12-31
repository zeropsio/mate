/** A computer that closed because somebody came into its Mate's server: why, and the yes that opens it. */
import type { ComputerView } from "@t3tools/client-runtime/zerops/computers";
import { doorWhy } from "@t3tools/shared/computerDoorWords";
import { DoorClosedIcon, MonitorCheckIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { useHourClock } from "../../hooks/useHourClock";
import { Button } from "../ui/button";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { Spinner, SpinnerOver } from "../ui/spinner";
import { type DoorStands, givesWords } from "./computer.logic";
import { type ComputerAct, THERE, useComputerPress } from "./computerPress";
import { type DoorPresses, openComputerDoor } from "./useComputerDoor";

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

/** What saying it was them promises; the yes lets the Mate in as well. */
const itWasMeWords = (mateName: string): string =>
  `Say so: it lets ${mateName} in, and won't ask about that other computer again.`;

/** The two presses that let the Mate in: the plain yes, and that whoever came was them from another computer. */
export function DoorYesButton({
  itWasMe = false,
  busy,
  mateName,
  onPress,
}: {
  readonly itWasMe?: boolean;
  readonly busy: boolean;
  readonly mateName: string;
  readonly onPress: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  // `onPress` makes it busy at once, so the press is over when it is not.
  if (pressed && !busy) setPressed(false);
  const waiting = busy && pressed;
  return (
    <Button
      aria-busy={waiting || undefined}
      disabled={busy}
      onClick={() => {
        setPressed(true);
        onPress();
      }}
      size="sm"
      variant="secondary"
    >
      <SpinnerOver
        waitsFor={
          waiting ? (itWasMe ? "Saving that it was you" : `Letting ${mateName} in`) : undefined
        }
      >
        {itWasMe ? "It was me" : `Let ${mateName} in`}
      </SpinnerOver>
    </Button>
  );
}

export function ComputerDoorRow({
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
    <>
      <Row
        control={
          <>
            {entries}
            {asked === undefined ? null : (
              <DoorYesButton
                busy={busy}
                mateName={mateName}
                onPress={() => run(openComputerDoor(door, one.id, asked, onAct))}
              />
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
      {asked?.device === undefined ? null : (
        <Row
          control={
            <DoorYesButton
              busy={busy}
              itWasMe
              mateName={mateName}
              onPress={() => run(openComputerDoor(door, one.id, asked, onAct, true))}
            />
          }
          data-zerops-computer-door-device=""
          lead={
            <LogoTile>
              <MonitorCheckIcon />
            </LogoTile>
          }
          line={itWasMeWords(mateName)}
          lineWraps
          title="Was it you, from another computer?"
          titleWraps
        />
      )}
    </>
  );
}
