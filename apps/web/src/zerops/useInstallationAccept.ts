import { useState } from "react";

import { useOrgTaskSource } from "./useTaskSourceSettings";

/**
 * Accepts a GitHub account Mate was added on, from its row in Needs you. The row is HQ's word, so the
 * organization's GitHub settings are not read for it. The settings hold the organization's last write
 * alone, so `words`, why this one did not go through, are said only after a press here, and no other
 * is pressed (`busy`) while one is under way.
 */
export function useInstallationAccept(installationId: number): {
  readonly working: boolean;
  readonly busy: boolean;
  readonly words: string | null;
  readonly accept: () => void;
} {
  const { read, write } = useOrgTaskSource("hqGithub", false);
  const [pressed, setPressed] = useState(false);
  const { action } = read;
  const own = pressed && action.installationId === installationId;
  return {
    working: own && action.kind === "working",
    busy: action.kind === "working",
    words: own && (action.kind === "failed" || action.kind === "unresolved") ? action.words : null,
    accept: () => {
      setPressed(true);
      write({ kind: "github-accept", installationId });
    },
  };
}
