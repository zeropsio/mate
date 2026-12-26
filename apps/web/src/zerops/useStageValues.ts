import { projectOperator, vaultRestarts, type VaultScopeRef } from "@t3tools/client-runtime/data";
import type { ValueGap, StageLacks } from "@t3tools/client-runtime/zerops/stageLacks";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { useAccountOrgId, useProjection } from "./accountData";
import {
  givenMeanwhile,
  valueStepsOf,
  valueWriteOf,
  type ReleaseValueStep,
  type ReleaseValueWrite,
  type ValueWriteHeld,
} from "./releaseSheet.logic";
import { useProjectVault } from "./useProjectVault";
import { untoldWords, useRestartReadersAtHq, type VaultRestartsEnded } from "./vaultRestartsAtHq";
import { useSignedInVaultRun } from "./vaultRun";

const UNDECIDED = Atom.make<boolean | undefined>(undefined);
const NO_WRITES: ReadonlyMap<string, ValueWriteHeld> = new Map();

/** The values a Stage misses, and the press that adds one with the person's own Zerops access. */
export interface StageValueSteps {
  readonly steps: ReadonlyArray<ReleaseValueStep>;
  /**
   * An empty value leaves it empty for good (`RELEASE_VALUE_WORDS.leaveEmpty`).
   * None where the person may not write, and while the only value it missed is being taken in.
   */
  readonly onSave: ((id: string, value: string, hidden: boolean) => void) | undefined;
  /** The person may not change the Stage. */
  readonly readOnly: boolean;
  /** The last save here restarts what reads it: said until HQ does. */
  readonly restarts: boolean;
  /** A reader that did not restart with the value it was given. */
  readonly unrestarted: NonNullable<VaultRestartsEnded["failed"]> | undefined;
}

/** Whether the person may change the Stage; undefined while that is being read. */
export function useStageOperator(projectId: string) {
  const orgId = useAccountOrgId();
  const project = useMemo(
    () => (orgId === null ? undefined : { orgId, projectId }),
    [orgId, projectId],
  );
  return { project, operates: useProjection(projectOperator, project ?? null, UNDECIDED) };
}

export function useStageValues(projectId: string, lacks: StageLacks): StageValueSteps {
  const { project, operates } = useStageOperator(projectId);
  const view = useProjectVault(operates === true ? projectId : null);
  const run = useSignedInVaultRun();
  const restartAtHq = useRestartReadersAtHq(run, project);
  const [writes, setWrites] = useState(NO_WRITES);
  const [restarts, setRestarts] = useState(false);
  const [unrestarted, setUnrestarted] = useState<StageValueSteps["unrestarted"]>();

  const save = async (
    { orgId, projectId }: NonNullable<typeof project>,
    gap: ValueGap,
    value: string,
    sensitive: boolean,
  ) => {
    const held = (write: ReleaseValueWrite) =>
      setWrites((before) => new Map(before).set(gap.id, { gap, write }));
    const scope: VaultScopeRef =
      gap.scope === "shared" ? { kind: "shared" } : { kind: "service", serviceId: gap.scope };
    const write = valueWriteOf(view, gap, value, sensitive);
    const readers = view.scopes.flatMap(({ ref, hostname }) =>
      ref.kind === "service" && hostname !== null && gap.readers.includes(hostname)
        ? [{ serviceId: ref.serviceId, hostname }]
        : [],
    );
    held({ kind: "saving" });
    setUnrestarted(undefined);
    // It has a value by now: added, and HQ hears so.
    const leftEmpty = value === "" && !(write.kind === "stands" && write.given);
    // Nothing its readers run with changes where nothing is written.
    const plan = write.kind === "stands" ? null : vaultRestarts(view, [{ scope, write }], readers);
    setRestarts(plan !== null && plan.restart.length > 0);
    // Somebody gave it a value meanwhile: HQ hears that it has one, the person that theirs is not there.
    const notSaved = write.kind === "stands" && value !== "" ? givenMeanwhile(gap.key) : undefined;
    const saved = () => held({ kind: "saved", ...(leftEmpty ? { empty: true } : {}) });
    const ended = await restartAtHq(
      plan,
      { scope, keys: [gap.key], leftEmpty },
      write.kind === "stands"
        ? null
        : async () => {
            const outcome = await run({ kind: "vault-write", orgId, projectId, scope, write });
            if (outcome.ok) {
              saved();
              return "written";
            }
            held({ kind: "failed", words: outcome.message ?? "Zerops did not take it" });
            return outcome.unsure === true ? "unsure" : "refused";
          },
      () => undefined,
    );
    if (notSaved !== undefined) held({ kind: "given", words: notSaved });
    else if (write.kind === "stands") saved();
    setUnrestarted(ended?.failed ?? undefined);
    // Its step asks again: saving it once more is what tells HQ.
    if (ended !== null && ended.untold !== null)
      held({ kind: "failed", words: notSaved ?? untoldWords(ended.untold) });
  };

  // The only value it missed was given: its readers restart, so nothing is asked for.
  const given = lacks.restarting && lacks.missing.length === 1;
  return {
    steps: valueStepsOf(lacks.missing, writes),
    onSave:
      project === undefined || operates !== true || view.status === "unread" || given
        ? undefined
        : (id, value, hidden) => {
            const gap = lacks.missing.find((each) => each.id === id);
            if (gap !== undefined && writes.get(id)?.write.kind !== "saving")
              void save(project, gap, value, hidden);
          },
    readOnly: operates === false,
    restarts,
    unrestarted,
  };
}
