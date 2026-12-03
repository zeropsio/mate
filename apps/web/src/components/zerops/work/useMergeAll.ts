import { useLayoutEffect, useRef, useState } from "react";

import { useAccountOrgId } from "~/zerops/accountData";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "~/zerops/accountOperations";

import { MERGE_ALL_IDLE, mergeAllSequence, type mergeAllQueue } from "./mergeAll.logic";

/** Run one sequence for the lifetime of Checked, including while its detail is open. */
export function useMergeAll(queue: ReturnType<typeof mergeAllQueue>) {
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  const [state, setState] = useState(MERGE_ALL_IDLE);
  const sequence = useRef<ReturnType<typeof mergeAllSequence> | null>(null);

  useLayoutEffect(() => {
    function abandon() {
      sequence.current?.close();
      sequence.current = null;
    }
    function pageHidden() {
      abandon();
      setState(MERGE_ALL_IDLE);
    }
    window.addEventListener("pagehide", pageHidden);
    return () => {
      window.removeEventListener("pagehide", pageHidden);
      abandon();
    };
  }, []);

  return {
    state,
    start() {
      if (orgId === null || operations === null || sequence.current !== null || queue.length < 2)
        return;
      const run = mergeAllSequence(setState);
      sequence.current = run;
      void run.start(queue, async (write) => {
        await operations.run({ ...write, orgId }, { orgId, unobserved: HQ_UNFOLLOWED });
      });
    },
    stop() {
      sequence.current?.stop();
    },
  };
}
