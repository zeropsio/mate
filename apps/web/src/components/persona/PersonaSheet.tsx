import type { EnvironmentId } from "@t3tools/contracts";
import { Suspense, useEffect } from "react";
import { create } from "zustand";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { PersonaPanel } from "../ConversationLazyPanels";
import { Loading } from "../ui/loading";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { personaScope } from "./PersonaPicker.logic";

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
  const phone = useMediaQuery("max-sm");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetPopup
        side={phone ? "bottom" : "right"}
        className={phone ? "h-[calc(100dvh-3rem)]" : "max-w-120"}
        data-composer-drawer-layer="true"
        data-persona-sheet=""
      >
        <SheetHeader>
          <SheetTitle>{mate}'s persona</SheetTitle>
          <SheetDescription>{personaScope(mate, automated)}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1">
          <Suspense fallback={<Loading shape="lines" label="Reading persona" />}>
            <PersonaPanel
              environmentId={environmentId}
              mate={mate}
              initialGroup={group}
              writable={writable}
            />
          </Suspense>
        </div>
      </SheetPopup>
    </Sheet>
  );
}
