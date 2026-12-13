import { useAtomValue } from "@effect/atom-react";
import { mateFeedReadsAtom } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";

import { useEnvironment } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { useOrgPersonaTemplates } from "~/zerops/usePersonaTemplates";
import type { MateName } from "./PersonaPanel.logic";
import type { PersonaSheetViewProps } from "./PersonaSheetView";
import { usePersonaTemplateSave } from "./usePersonaTemplateSave";
import { useWriteMatePersona, useWriteWrittenPersona } from "./useWriteMatePersona";

export interface ConnectedPersonaSheetProps {
  readonly environmentId: EnvironmentId;
  readonly mate: MateName;
  readonly automated: boolean;
  /** Choosing and writing it are its operator's (`mateReach`): anyone else reads it. */
  readonly writable: boolean;
}

export function usePersonaSheetProps({
  environmentId,
  mate,
  automated,
  writable,
}: ConnectedPersonaSheetProps): PersonaSheetViewProps {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const feeds = useAtomValue(mateFeedReadsAtom);
  const reading =
    settings === null ? null : { persona: settings.persona, written: settings.writtenPersona };
  const org = useOrgPersonaTemplates();
  const write = useWriteMatePersona(environmentId, mate);
  const writeWritten = useWriteWrittenPersona(environmentId, mate);
  const connection = useEnvironment(environmentId)?.connection.phase;
  const offline =
    connection === "offline" ||
    connection === "error" ||
    (reading !== null && connection === "reconnecting");
  const templates = usePersonaTemplateSave();
  return {
    automated,
    mate,
    offline,
    onClearTemplateNotice: templates.clear,
    onRetryMate: () => feeds?.retry({ family: "mateServerConfig", environmentId, input: {} }),
    onRetryOrg: org.retry,
    onSaveAsTemplate: templates.save,
    org,
    reading,
    templateNotice: templates.notice,
    writable,
    write,
    writeWritten,
  };
}
