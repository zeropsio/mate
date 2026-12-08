import { useAtomValue } from "@effect/atom-react";
import { mateFeedReadsAtom } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";
import { useRef } from "react";

import { randomUUID } from "~/lib/utils";
import { useEnvironment } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { useOrgPersonaTemplates, usePersonaTemplateWriter } from "~/zerops/usePersonaTemplates";
import type { MateName } from "./PersonaPanel.logic";
import type { PersonaSheetViewProps, TemplateSaveNotice } from "./PersonaSheetView";
import { useWriteMatePersona, useWriteWrittenPersona } from "./useWriteMatePersona";

export interface ConnectedPersonaSheetProps {
  readonly environmentId: EnvironmentId;
  readonly mate: MateName;
  readonly automated: boolean;
  /** Choosing and writing it are its operator's (`mateReach`): anyone else reads it. */
  readonly writable: boolean;
  readonly group?: "org" | undefined;
  readonly onClose: () => void;
}

export function usePersonaSheetProps({
  environmentId,
  mate,
  automated,
  writable,
  group,
  onClose,
}: ConnectedPersonaSheetProps): PersonaSheetViewProps {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const feeds = useAtomValue(mateFeedReadsAtom);
  const reading =
    settings === null ? null : { persona: settings.persona, written: settings.writtenPersona };
  const org = useOrgPersonaTemplates();
  const writer = usePersonaTemplateWriter();
  const write = useWriteMatePersona(environmentId, mate);
  const writeWritten = useWriteWrittenPersona(environmentId, mate);
  const connection = useEnvironment(environmentId)?.connection.phase;
  const offline =
    connection === "offline" ||
    connection === "error" ||
    (reading !== null && connection === "reconnecting");
  // One template id per text being saved, so a second press after an unconfirmed save resends it.
  const templateDraft = useRef<{ readonly text: string; readonly id: string } | null>(null);
  const templateNotice: TemplateSaveNotice | null = (() => {
    const operation = writer.write;
    switch (operation.stage) {
      case "idle":
        return null;
      case "pending":
        return { kind: "pending", message: "Saving the template…" };
      case "done":
        return { kind: "saved", message: "Template saved." };
      case "failed":
        return { kind: "failed", message: `Couldn’t save the template: ${operation.reason}` };
      case "unconfirmed":
        return { kind: "failed", message: operation.reason, onCheck: writer.askAgain };
      case "conflict":
        return { kind: "failed", message: "HQ already has a template at that address." };
    }
  })();
  return {
    automated,
    mate,
    offline,
    onClearTemplateNotice: writer.reset,
    onClose,
    onRetryMate: () => feeds?.retry({ family: "mateServerConfig", environmentId, input: {} }),
    onRetryOrg: org.retry,
    onSaveAsTemplate: ({ name, instructions }) => {
      const text = JSON.stringify([name, instructions]);
      if (templateDraft.current?.text !== text) templateDraft.current = { text, id: randomUUID() };
      writer.save({
        templateId: templateDraft.current.id,
        revision: 0,
        name,
        instructions,
        description: "",
      });
    },
    org,
    reading,
    startGroup: group,
    templateNotice,
    writable,
    write,
    writeWritten,
  };
}
