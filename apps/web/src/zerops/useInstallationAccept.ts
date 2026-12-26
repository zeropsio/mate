import { useState } from "react";

import { useOrgTaskSource } from "./useTaskSourceSettings";

/**
 * Accepts a GitHub account Mate was added on, from its row in Needs you. The row is HQ's word, so the
 * organization's GitHub settings are not read for it. The settings hold the account's last write
 * alone, so `words`, why this one did not go through, are said only after a press here.
 */
export function useInstallationAccept(installationId: number): {
  readonly working: boolean;
  readonly words: string | null;
  readonly accept: () => void;
} {
  const { read, write } = useOrgTaskSource("hqGithub", false);
  const [pressed, setPressed] = useState(false);
  const { action } = read;
  return {
    working: pressed && action.kind === "working",
    words:
      pressed && (action.kind === "failed" || action.kind === "unresolved") ? action.words : null,
    accept: () => {
      setPressed(true);
      write({ kind: "github-accept", installationId });
    },
  };
}
