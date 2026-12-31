/** The Mate needs a computer that closed: the question over the composer, once it asked for the computer. */
import { DoorClosedIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useSecondsNowMs } from "~/zerops/useNowMs";

import { MateEntriesLink } from "../settingsNext/mates/MateSettingsLink";
import { Button } from "../ui/button";
import { SpinnerOver } from "../ui/spinner";
import { computerName, doorStandsOf } from "../zerops/computer.logic";
import { type ComputerAct, THERE, useComputerPress } from "../zerops/computerPress";
import { type ComputersInWords, openComputerDoor } from "../zerops/useComputerDoor";
import { DoorWhy } from "../zerops/ZeropsComputerDoor";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";

/** The computer the Mate asked for since it closed: the first of them where there are more. */
export function useWantedDoor({
  view,
  mateName,
  door,
  entries,
  onAct,
}: Pick<ComputersInWords, "view" | "door" | "onAct"> & {
  readonly mateName: string;
  readonly entries: ReactNode;
}): ComposerBannerStackItem | null {
  const now = useSecondsNowMs(false);
  const computers = view === undefined || view === "unavailable" ? [] : view.computers;
  const one = computers.find(
    ({ computer, presence }) => presence === "here" && computer.door?.wanted === true,
  );
  const act: ComputerAct = (press) =>
    one === undefined ? Promise.resolve({ took: false }) : onAct(one.id, press);
  const { busy, refused, run } = useComputerPress(act, `${mateName} did not answer. Try again.`);
  if (one === undefined) return null;
  const stands = doorStandsOf(one.computer, door.key);
  if (stands.is !== "closed" || stands.reasons.length === 0) return null;
  const { asked } = stands;
  return {
    id: "computer-door",
    variant: "warning",
    icon: <DoorClosedIcon />,
    title: `Let ${mateName} use ${computerName(one, computers)} again?`,
    description: (
      <span>
        <DoorWhy
          door={door}
          mateName={mateName}
          now={now}
          one={one}
          refused={refused}
          stands={stands}
        />
        {` Until then ${mateName} works without ${THERE[one.computer.system].called}.`}
      </span>
    ),
    actions: (
      <>
        {entries}
        {asked === undefined ? null : (
          <Button
            aria-busy={busy || undefined}
            disabled={busy}
            onClick={() => run(openComputerDoor(door, one.id, asked, act))}
            size="sm"
            variant="secondary"
          >
            <SpinnerOver waitsFor={busy ? `Letting ${mateName} in` : undefined}>
              {`Let ${mateName} in`}
            </SpinnerOver>
          </Button>
        )}
      </>
    ),
  };
}

export function useComputerDoorBanner(
  { environmentId, ...here }: ComputersInWords,
  mateName: string,
): ComposerBannerStackItem | null {
  const entries = <MateEntriesLink environmentId={environmentId} />;
  return useWantedDoor({ ...here, mateName, entries });
}
