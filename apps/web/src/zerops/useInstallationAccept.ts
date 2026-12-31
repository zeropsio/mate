import { useState } from "react";

import { useOrgTaskSource } from "./useTaskSourceSettings";

/**
 * Accepts or resumes a GitHub installation, from its row in Needs you or its repository. The row is
 * HQ's word, so the organization's GitHub settings are not read for it. The settings hold the
 * organization's last write alone, so `words`, why this one did not go through, are said only after
 * a press here, and no other is pressed (`busy`) while one is under way.
 */
export function useInstallationAction(
  installationId: string,
  verb: "github-accept" | "github-resume",
) {
  const { read, write } = useOrgTaskSource("hqGithub", false);
  const [pressed, setPressed] = useState(false);
  const { action } = read;
  const own = pressed && action.verb === verb && action.installationId === installationId;
  return {
    working: own && action.kind === "working",
    busy: action.kind === "working",
    words: own && (action.kind === "failed" || action.kind === "unresolved") ? action.words : null,
    press: () => {
      setPressed(true);
      write({ kind: verb, installationId });
    },
  };
}
