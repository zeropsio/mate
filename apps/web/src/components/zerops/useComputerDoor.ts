/** A computer that closed for its Mate: how it stands here, and this browser's yes, which opens it. */
import type {
  ComputerPress,
  ComputersView,
  ComputerView,
} from "@t3tools/client-runtime/zerops/computers";
import { publicKey, signText } from "@t3tools/client-runtime/zerops/browserKey";
import type { EnvironmentId, ZeropsComputerDoorAsked } from "@t3tools/contracts";
import { computerDoorYesText } from "@t3tools/shared/computerDoor";
import { AsyncResult } from "effect/reactivity";
import { useCallback, useEffect, useState } from "react";

import { useEnvironment } from "../../state/environments";
import { useAtomCommand } from "../../state/use-atom-command";
import { zeropsCommands } from "../../state/zeropsCommands";
import { useAccountOrgId } from "../../zerops/accountData";
import { usePersonComputersInWords } from "../../zerops/computersLinks";
import { useHeldFor } from "../../zerops/useHeldFor";
import { usePersonNames } from "../../zerops/useZeropsMateOwners";
import { type ComputerActed, doorStandsOf, type DoorStands } from "./computer.logic";

export interface DoorPresses {
  /** This browser's own key: nothing while it is read, null where it keeps none. */
  readonly key: string | null | undefined;
  /** The yes to exactly what the computer asked; nothing where this browser could not sign it. */
  readonly sign: (
    computer: string,
    asked: ZeropsComputerDoorAsked,
    /** Also that it was them, from another computer of theirs. */
    device?: boolean,
  ) => Promise<ComputerPress | undefined>;
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
}

export function useComputerDoor(projectId: string | undefined): DoorPresses {
  const [key, setKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let left = false;
    void publicKey().then((read) => {
      if (!left) setKey(read);
    });
    return () => {
      left = true;
    };
  }, []);
  const nameOf = usePersonNames(useAccountOrgId() ?? undefined, "you");
  const sign = useCallback(
    async (computer: string, asked: ZeropsComputerDoorAsked, device = false) => {
      if (projectId === undefined || !key) return undefined;
      const its = device ? asked.device : undefined;
      const signature = await signText(computerDoorYesText(projectId, computer, asked, its));
      return signature === null
        ? undefined
        : ({
            kind: "open-door",
            random: asked.random,
            key,
            signature,
            ...(its === undefined ? {} : { device: true as const }),
          } as const);
    },
    [key, projectId],
  );
  return { key, sign, nameOf };
}

/** The computer settles most of what comes in by itself, sooner than anybody could read it. */
const CHECKS_MS = 2_000;

export function useDoorStands(one: ComputerView, door: DoorPresses | undefined): DoorStands {
  const stands = doorStandsOf(one.computer, door?.key);
  const checked = useHeldFor(stands.is === "checking", CHECKS_MS);
  return stands.is === "checking" && !checked ? { is: "open" } : stands;
}

/** Signs exactly what the computer asked and hands it over. */
export const openComputerDoor =
  (
    door: DoorPresses | undefined,
    computer: string,
    asked: ZeropsComputerDoorAsked,
    onAct: (act: ComputerPress) => Promise<ComputerActed>,
    device = false,
  ) =>
  async (): Promise<ComputerActed> => {
    const act = await door?.sign(computer, asked, device);
    return act === undefined
      ? { took: true, refused: "This browser couldn't sign it. Try again." }
      : onAct(act);
  };

/** The person's computers as their Mate's conversation needs them: in words, with this browser's yes. */
export interface ComputersInWords {
  readonly environmentId: EnvironmentId;
  readonly view: ComputersView | "unavailable" | undefined;
  readonly door: DoorPresses;
  readonly onAct: (computer: string, act: ComputerPress) => Promise<ComputerActed>;
}

export function useComputersInWords(
  environmentId: EnvironmentId,
  projectId: string | undefined,
): ComputersInWords {
  const mate = useEnvironment(environmentId)?.serverConfig?.environment;
  const view = usePersonComputersInWords(
    mate?.capabilities.computersInWords === true ? environmentId : null,
  );
  const door = useComputerDoor(projectId);
  const command = useAtomCommand(zeropsCommands.computerAct, "zerops computer act");
  return {
    environmentId,
    view,
    door,
    onAct: async (computer, act) => {
      const input = { computer, act, readsAnswer: true } as const;
      const result = await command({ environmentId, input });
      return AsyncResult.isSuccess(result) ? { took: true, ...result.value } : { took: false };
    },
  };
}
