/**
 * Check again for a push GitHub refused: HQ asks GitHub again now (`POST …/remote/check`), after
 * the person changed what GitHub refused there. Its answer only queues HQ's follow; the change or the
 * repository moves once GitHub takes the push, so the press says it asked, never that it went.
 */
import { useState } from "react";
import { stoppedWords } from "./stoppedWords";
import { useGitTargetOperations } from "./useGitTargetOperations";

export const CHECK_GITHUB_ASKED =
  "Mate asked GitHub again. This moves on once GitHub takes the push.";
const CHECK_GITHUB_LOST = "HQ couldn't confirm it asked GitHub again. Try again.";

export interface CheckGithubSaid {
  readonly line: string;
  readonly failed: boolean;
}

export function useCheckGithub(appId: string) {
  const check = useGitTargetOperations(appId).actions?.check;
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<CheckGithubSaid | undefined>(undefined);
  return {
    busy,
    said,
    /** Absent where this reader's account cannot write to HQ. */
    check:
      check === undefined
        ? undefined
        : (repo: string) => {
            setBusy(true);
            setSaid(undefined);
            check(repo)
              .then(
                () => setSaid({ line: CHECK_GITHUB_ASKED, failed: false }),
                (cause: unknown) =>
                  setSaid({ line: stoppedWords(cause, CHECK_GITHUB_LOST), failed: true }),
              )
              .finally(() => setBusy(false));
          },
  };
}
