import { useLayoutEffect, useRef, useState } from "react";

import { useAccountDataOptional, useAccountOrgId } from "~/zerops/accountData";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "~/zerops/accountOperations";

import { WORK_BATCH_IDLE, workBatchSequence, type WorkBatchItem } from "./workBatch.logic";

export function useWorkBatch() {
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  const readAppWork = useAccountDataOptional()?.readAppWork;
  const [state, setState] = useState(WORK_BATCH_IDLE);
  const sequence = useRef<ReturnType<typeof workBatchSequence> | null>(null);
  const revalidation = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    function abandon() {
      sequence.current?.close();
      sequence.current = null;
      revalidation.current?.abort();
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
    stop: () => sequence.current?.stop(),
    start(items: ReadonlyArray<WorkBatchItem>) {
      if (orgId === null || operations === null || readAppWork === undefined) return;
      const run = (sequence.current ??= workBatchSequence(setState));
      void run.start(
        items.map(({ write }) => write),
        async (write) => {
          await operations.run({ ...write, orgId }, { orgId, unobserved: HQ_UNFOLLOWED });
          if (sequence.current !== run) return;
          const reading = new AbortController();
          revalidation.current = reading;
          try {
            await readAppWork(
              orgId,
              write.link.appId,
              AbortSignal.any([reading.signal, AbortSignal.timeout(30_000)]),
            );
          } finally {
            if (revalidation.current === reading) revalidation.current = null;
          }
        },
      );
    },
  };
}
