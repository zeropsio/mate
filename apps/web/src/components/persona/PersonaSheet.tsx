import type { EnvironmentId } from "@t3tools/contracts";
import { Suspense, useEffect } from "react";
import { create } from "zustand";

import { MatePersonaSheet } from "../ConversationLazyPanels";

interface PersonaSheetTarget {
  readonly threadKey: string;
  readonly group?: "org";
}

// Transient like the sheet itself. Each conversation closes only its own opening.
const usePersonaSheetTarget = create<{ readonly target: PersonaSheetTarget | null }>(() => ({
  target: null,
}));

export function openConversationPersonaSheet(target: PersonaSheetTarget) {
  usePersonaSheetTarget.setState({ target });
}

export function ConversationPersonaSheet(props: {
  readonly threadKey: string;
  readonly environmentId: EnvironmentId;
  readonly mate: string;
  readonly automated: boolean;
  readonly writable: boolean;
}) {
  const { threadKey } = props;
  const target = usePersonaSheetTarget((state) =>
    state.target?.threadKey === threadKey ? state.target : null,
  );
  useEffect(() => () => closeConversationPersonaSheet(threadKey), [threadKey]);
  return (
    <PersonaSheet
      {...props}
      group={target?.group}
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) closeConversationPersonaSheet(threadKey);
      }}
    />
  );
}

function closeConversationPersonaSheet(threadKey: string) {
  if (usePersonaSheetTarget.getState().target?.threadKey === threadKey) {
    usePersonaSheetTarget.setState({ target: null });
  }
}

export function PersonaSheet({
  automated,
  environmentId,
  group,
  mate,
  open,
  onOpenChange,
  writable,
}: {
  readonly automated: boolean;
  readonly environmentId: EnvironmentId;
  readonly group?: "org" | undefined;
  readonly mate: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Choosing and editing it are its operator's (`mateReach`): anyone else reads it. */
  readonly writable: boolean;
}) {
  // One Mate's sheet: another Mate's draws afresh, no editor or draft carried over.
  return open ? (
    <Suspense fallback={null}>
      <MatePersonaSheet
        automated={automated}
        environmentId={environmentId}
        group={group}
        key={environmentId}
        mate={mate}
        onClose={() => onOpenChange(false)}
        writable={writable}
      />
    </Suspense>
  ) : null;
}
