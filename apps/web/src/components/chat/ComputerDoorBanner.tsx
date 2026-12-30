/** The Mate needs a computer that closed: the question over the composer, once it asked for the computer. */
import type { ComputersView } from "@t3tools/client-runtime/zerops/computers";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { DoorClosedIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useAtomCommand } from "~/state/use-atom-command";
import { useEnvironment } from "~/state/environments";
import { zeropsCommands } from "~/state/zeropsCommands";
import { type DoorPresses, useComputerDoor } from "~/zerops/computerDoor";
import { usePersonComputersInWords } from "~/zerops/computersLinks";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { MateEntriesLink } from "../settingsNext/mates/MateSettingsLink";
import { Button } from "../ui/button";
import { SpinnerOver } from "../ui/spinner";
import { computerName, doorOf } from "../zerops/computer.logic";
import { type ComputerAct, THERE, useComputerPress } from "../zerops/ZeropsComputerDetail";
import { DoorWhy, letIn } from "../zerops/ZeropsComputerDoor";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";

/** The computer the Mate asked for since it closed: the first of them where there are more. */
export function useWantedDoor({
  view,
  mateName,
  door,
  entries,
  onAct,
}: {
  readonly view: ComputersView | "unavailable" | undefined;
  readonly mateName: string;
  readonly door: DoorPresses;
  readonly entries: ReactNode;
  readonly onAct: (computer: string, ...act: Parameters<ComputerAct>) => ReturnType<ComputerAct>;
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
  const stands = doorOf(one.computer, door.key);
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
            onClick={() => run(letIn(door, one.id, asked, act))}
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
  environmentId: EnvironmentId,
  projectId: string | undefined,
  mateName: string,
): ComposerBannerStackItem | null {
  const mate = useEnvironment(environmentId)?.serverConfig?.environment;
  const view = usePersonComputersInWords(
    mate?.capabilities.computersInWords === true ? environmentId : null,
  );
  const door = useComputerDoor(projectId);
  const actCommand = useAtomCommand(zeropsCommands.computerAct, "zerops computer act");
  return useWantedDoor({
    view,
    mateName,
    door,
    entries: <MateEntriesLink environmentId={environmentId} />,
    onAct: async (computer, act) => {
      const result = await actCommand({
        environmentId,
        input: { computer, act, readsAnswer: true },
      });
      return AsyncResult.isSuccess(result) ? { took: true, ...result.value } : { took: false };
    },
  });
}
