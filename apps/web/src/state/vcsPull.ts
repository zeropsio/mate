import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { useCallback, useState } from "react";

import { useEnvironmentQuery } from "./query";
import { useAtomCommand } from "./use-atom-command";
import { vcsEnvironment } from "./vcs";

/** Pull a checkout's branch from its remote, then read its status again. */
export function useVcsPullAction(scope: {
  readonly environmentId: EnvironmentId | null;
  readonly cwd: string | null;
}) {
  const { environmentId, cwd } = scope;
  const pull = useAtomCommand(vcsEnvironment.pull, { reportFailure: false });
  const status = useEnvironmentQuery(
    environmentId !== null && cwd !== null
      ? vcsEnvironment.status({ environmentId, input: { cwd } })
      : null,
  );
  const refreshStatus = status.refresh;
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(async () => {
    if (environmentId === null || cwd === null) {
      setError("There is no checkout to pull.");
      return;
    }
    setIsPending(true);
    setError(null);
    try {
      const result = await pull({ environmentId, input: { cwd } });
      if (AsyncResult.isSuccess(result)) refreshStatus();
      else if (!isAtomCommandInterrupted(result)) setError(squashAtomCommandFailure(result));
    } finally {
      setIsPending(false);
    }
  }, [cwd, environmentId, pull, refreshStatus]);
  return { isPending, error, run };
}
