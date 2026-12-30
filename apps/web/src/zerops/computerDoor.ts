/** This browser's yes to a computer that closed for its Mate: who it is, and what it signs. */
import type { ComputerPress } from "@t3tools/client-runtime/zerops/computers";
import { publicKey, signText } from "@t3tools/client-runtime/zerops/browserKey";
import type { ZeropsComputerDoorAsked } from "@t3tools/contracts";
import { computerDoorYesText } from "@t3tools/shared/computerDoor";
import { useCallback, useEffect, useMemo, useState } from "react";
import { browserTitle } from "~/components/zerops/browsers/browserDisplay";
import { closesOf, type ComputerCloses } from "~/components/zerops/computer.logic";

import { useAccountOrgId } from "./accountData";
import { useBrowsers } from "./browsers";
import { useMateEntries } from "./useMateEntries";
import { usePersonNames } from "./useZeropsMateOwners";

export interface DoorPresses {
  /** This browser's own key: nothing while it is read, null where it keeps none. */
  readonly key: string | null | undefined;
  /** The yes to exactly what the computer asked; nothing where this browser could not sign it. */
  readonly sign: (
    computer: string,
    asked: ZeropsComputerDoorAsked,
  ) => Promise<ComputerPress | undefined>;
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
}

/** What the page and its line say where the person's computers close when somebody comes in. */
export function useComputerCloses(projectId: string | undefined): ComputerCloses | undefined {
  const { pages } = useMateEntries(projectId ?? "", 1);
  const { rows } = useBrowsers();
  const read = pages[0]?.read;
  const page = read?.state === "known" ? read.page : undefined;
  return useMemo(
    () =>
      closesOf(
        page,
        rows.filter(({ known, own }) => known && !own).map(({ name }) => browserTitle(name)),
      ),
    [page, rows],
  );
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
    async (computer: string, asked: ZeropsComputerDoorAsked) => {
      if (projectId === undefined || !key) return undefined;
      const signature = await signText(computerDoorYesText(projectId, computer, asked));
      return signature === null
        ? undefined
        : ({ kind: "open-door", random: asked.random, key, signature } as const);
    },
    [key, projectId],
  );
  return { key, sign, nameOf };
}
