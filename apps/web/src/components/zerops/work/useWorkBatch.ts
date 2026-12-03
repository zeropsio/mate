import { useLayoutEffect, useRef, useState } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "~/zerops/accountOperations";

import {
  WORK_BATCH_IDLE,
  workBatchSequence,
  type WorkBatchAction,
  type WorkBatchControl,
  type workBatchQueue,
} from "./workBatch.logic";
import type { WorkBarIntent } from "./workBar.logic";

/** Run one sequence for the lifetime of its tab, including while a work is open. */
export function useWorkBatch(action: WorkBatchAction, queue: ReturnType<typeof workBatchQueue>) {
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  const [state, setState] = useState(WORK_BATCH_IDLE);
  const sequence = useRef<ReturnType<typeof workBatchSequence> | null>(null);

  useLayoutEffect(() => {
    function abandon() {
      sequence.current?.close();
      sequence.current = null;
    }
    function pageHidden() {
      abandon();
      setState(WORK_BATCH_IDLE);
    }
    window.addEventListener("pagehide", pageHidden);
    return () => {
      window.removeEventListener("pagehide", pageHidden);
      abandon();
    };
  }, []);

  return {
    state,
    press(intent: WorkBarIntent<WorkBatchControl>) {
      if (intent.kind !== "press") return;
      if (intent.action === "stop") {
        sequence.current?.stop();
        return;
      }
      if (orgId === null || operations === null) return;
      const run = (sequence.current ??= workBatchSequence(action, setState));
      void run.start(queue, async (write) => {
        await operations.run({ ...write, orgId }, { orgId, unobserved: HQ_UNFOLLOWED });
      });
    },
  };
}
