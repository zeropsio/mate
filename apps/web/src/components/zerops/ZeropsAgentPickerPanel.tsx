/**
 * The model picker's list area for an agent that is not `ready`: no models
 * to choose from, just what is going on and the one action that moves it
 * forward. Rendered through `ProviderModelPicker`'s `renderInstancePanel`
 * (`ChatComposer` supplies the callback), which also makes that agent's row
 * selectable even though it has nothing ready to pick.
 *
 * View logic lives in `ZeropsAgentPickerPanel.logic.ts`; this component only
 * renders what that resolves and wires the one action button to the caller's
 * callbacks — the same sign-in dialog flow `ZeropsMateEmptyState` and the
 * chat header's lifecycle band already open (`useZeropsAgentSignInDialog`).
 */
import type { ZeropsAgentAvailability } from "@t3tools/client-runtime/zerops/agentAvailability";
import type { ZeropsAgentId } from "@t3tools/contracts";

import { AgentPanelGround } from "../chat/AgentPanelGround";
import { Button } from "~/components/ui/button";
import {
  invokeZeropsAgentPickerPrimaryAction,
  resolveZeropsAgentPickerPanelView,
} from "./ZeropsAgentPickerPanel.logic";

export function ZeropsAgentPickerPanel({
  agentId,
  availability,
  signerName,
  continues = false,
  requestClosePicker,
  onOpenDialog,
  onCancel,
}: {
  readonly agentId: ZeropsAgentId;
  readonly availability: Exclude<ZeropsAgentAvailability, { readonly kind: "ready" }>;
  /** The recorded signer's display name, for `someone-else`. `undefined` when unknown. */
  readonly signerName?: string | undefined;
  /** Another agent runs the conversation now: this one would continue it. */
  readonly continues?: boolean;
  /** Closes the picker popover before `onOpenDialog` opens the sign-in dialog on top of it. */
  readonly requestClosePicker: () => void;
  /** "Sign in to X" / "Sign in again" / "Continue authorization" / "Use my account" — all open the same dialog. */
  readonly onOpenDialog: (agentId: ZeropsAgentId) => void;
  /** `signing-in`'s "Cancel" — stops the in-progress server-driven login session. */
  readonly onCancel: (agentId: ZeropsAgentId) => void;
}) {
  const view = resolveZeropsAgentPickerPanelView({
    agentId,
    availability,
    signerName,
    continues,
  });

  return (
    <AgentPanelGround
      data-zerops-agent-availability={availability.kind}
      data-zerops-surface="agent-picker-panel"
      note={view.continueNotice}
      words={view.statusLine}
    >
      {view.primaryAction === null && !view.showCancel ? null : (
        <>
          {view.primaryAction === null ? null : (
            <Button
              disabled={view.primaryAction.disabled}
              onClick={() =>
                invokeZeropsAgentPickerPrimaryAction({ agentId, requestClosePicker, onOpenDialog })
              }
              size="sm"
              variant={view.primaryAction.kind === "use-my-account" ? "secondary" : "primary"}
            >
              {view.primaryAction.label}
            </Button>
          )}
          {view.showCancel ? (
            <Button onClick={() => onCancel(agentId)} size="sm" variant="ghost">
              Cancel
            </Button>
          ) : null}
        </>
      )}
    </AgentPanelGround>
  );
}
