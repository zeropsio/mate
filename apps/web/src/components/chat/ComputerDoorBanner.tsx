/** The Mate needs a computer that closed: the question over the composer, once it asked for the computer. */
import { DoorClosedIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useSecondsNowMs } from "~/zerops/useNowMs";

import { MateEntriesLink } from "../settingsNext/mates/MateSettingsLink";
import { computerName, doorStandsOf } from "../zerops/computer.logic";
import { type ComputerAct, THERE, useComputerPress } from "../zerops/computerPress";
import { type ComputersInWords, openComputerDoor } from "../zerops/useComputerDoor";
import { DoorWhy, DoorYesButton } from "../zerops/ZeropsComputerDoor";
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
        {asked?.device === undefined
          ? null
          : " If it was you, say so, and it won't ask about that computer again."}
        {` Until then ${mateName} works without ${THERE[one.computer.system].called}.`}
      </span>
    ),
    actions: (
      <>
        {asked?.device === undefined ? (
          entries
        ) : (
          <DoorYesButton
            busy={busy}
            itWasMe
            mateName={mateName}
            onPress={() => run(openComputerDoor(door, one.id, asked, act, true))}
          />
        )}
        {asked === undefined ? null : (
          <DoorYesButton
            busy={busy}
            mateName={mateName}
            onPress={() => run(openComputerDoor(door, one.id, asked, act))}
          />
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
