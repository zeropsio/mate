import { useRef } from "react";

import { randomUUID } from "~/lib/utils";
import { usePersonaTemplateWriter } from "~/zerops/usePersonaTemplates";

export type TemplateSaveNotice =
  | { readonly kind: "pending" | "saved"; readonly message: string }
  | { readonly kind: "failed"; readonly message: string; readonly onCheck?: () => void };

/**
 * Saves a persona's text as one of the organization's templates, the Persona page's and the
 * sheet's alike, and says where that save stands.
 */
export function usePersonaTemplateSave() {
  const writer = usePersonaTemplateWriter();
  // One template id per text being saved, so a second press after an unconfirmed save resends it.
  const draft = useRef<{ readonly text: string; readonly id: string } | null>(null);
  const notice: TemplateSaveNotice | null = (() => {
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
    notice,
    clear: writer.reset,
    save: ({ name, instructions }: { readonly name: string; readonly instructions: string }) => {
      const text = JSON.stringify([name, instructions]);
      if (draft.current?.text !== text) draft.current = { text, id: randomUUID() };
      writer.save({
        templateId: draft.current.id,
        revision: 0,
        name,
        instructions,
        description: "",
      });
    },
  };
}
