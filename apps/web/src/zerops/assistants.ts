/**
 * Connected apps as their surfaces read them from HQ (mate-hq `spec/assistants.md`): the person's own
 * apps and the organization's switch from navigation, an app's request on its approval page, and
 * the presses that remove one or turn the switch. Every state is the data layer's.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  type ActState,
  assistantRequestRead,
  type AssistantRequestRead,
  orgAssistants,
} from "@t3tools/client-runtime/data";
import {
  ASSISTANT_REQUEST_STALE,
  ASSISTANTS_OFF,
  type HqAssistant as WireAssistant,
  type HqAssistantRequest as WireRequest,
  type HqAssistants as WireAssistants,
} from "@t3tools/shared/hqAssistants";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useState } from "react";

import { actView } from "./act";
import { useAccountOrgId, useAccountStoreForAdapters, useProjection } from "./accountData";
import { configuredHq } from "./accountHq";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "./accountOperations";
import { useSettingsReadHost } from "./accountSettingsReads";
import { OPERATION_PRESS_REFUSED } from "./useOperationPresses";

/** One app the person connected, as HQ's navigation says it. */
export type ConnectedApp = WireAssistant;
/** The person's apps and the organization's switch, as HQ's navigation says them. */
export type ConnectedApps = WireAssistants;
/** What an app asks, as its approval page shows it. */
export type ConnectRequest = WireRequest;

const UNREAD = Atom.make<ConnectedApps | null>(null);
const READING = Atom.make<AssistantRequestRead>({ state: "reading" });
const NO_PRESS = Atom.make<ActState | null>(null);

/**
 * The person's connected apps in the organization shown, and its switch; `null` while HQ has not
 * said, and from an HQ that does not say it: nothing about connected apps is offered then.
 */
export function useHqAssistants(): ConnectedApps | null {
  return useProjection(orgAssistants, useAccountOrgId(), UNREAD);
}

/** The address an app is given to reach Mate: HQ's own, as this build names it. */
export function mcpAddress(): string {
  const origin = configuredHq().address || window.location.origin;
  return `${origin}/mcp`;
}

/** What an app asks of the person, read while the page shows it; `again` after HQ was away. */
export function useAssistantRequest(request: string | null): {
  readonly read: AssistantRequestRead;
  readonly again: () => void;
} {
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("assistantRequest");
  const store = useAccountStoreForAdapters();
  const key = useMemo(
    () => (orgId === null || request === null ? null : { orgId, request }),
    [orgId, request],
  );
  useEffect(() => {
    if (host !== null && key !== null) return host.demand(key);
  }, [host, key]);
  const read = useAtomValue(
    store === null || key === null ? READING : store.data.project(assistantRequestRead, key),
  );
  const again = useCallback(() => {
    if (host !== null && key !== null) host.again(key);
  }, [host, key]);
  return { read, again };
}

/** How an approval ended: where the page goes next, or why it stays. */
export type AssistantConnectAnswer =
  | { readonly kind: "connected"; readonly returnUrl: string }
  /** HQ no longer takes the request: not its own, or too old. */
  | { readonly kind: "stale" }
  | { readonly kind: "off" }
  | { readonly kind: "failed"; readonly words: string };

/** Lets the app in, as the request asked or with less; `null` until an account and a request stand. */
export function useAssistantConnect(
  request: string | null,
): ((mayAsk: boolean) => Promise<AssistantConnectAnswer>) | null {
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  if (request === null || orgId === null || operations === null) return null;
  return async (mayAsk) => {
    const { progress, connected } = await operations.connectAssistant({ orgId, request, mayAsk });
    if (connected !== undefined) return { kind: "connected", returnUrl: connected.returnUrl };
    const code = "code" in progress ? progress.code : undefined;
    if (code === ASSISTANT_REQUEST_STALE) return { kind: "stale" };
    if (code === ASSISTANTS_OFF) return { kind: "off" };
    return {
      kind: "failed",
      words:
        progress.stage === "uncertain"
          ? HQ_UNFOLLOWED
          : (("reason" in progress ? progress.reason : undefined) ?? "It wasn't connected."),
    };
  };
}

const REMOVE_WORDS = {
  label: "Remove",
  working: "Removing…",
  waitsOn: "Mate's servers",
  unconfirmed: HQ_UNFOLLOWED,
  failed: ({ reason }: { readonly reason: string | null }) => reason ?? OPERATION_PRESS_REFUSED,
};

/** Removing one app: under way until the person's list holds it no more; why it did not go. */
export function useAssistantRemove(id: string): {
  readonly removing: boolean;
  readonly failure: string | null;
  readonly remove: () => void;
} {
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  const intent = orgId === null ? null : ({ kind: "remove-assistant", orgId, id } as const);
  // A family of the intent's body: the same atom on every render.
  const act = useAtomValue(
    operations === null || intent === null ? NO_PRESS : operations.actOf(intent),
  );
  const view = actView(REMOVE_WORDS, act, 0);
  return {
    removing: view.busy,
    failure: view.failure ?? view.line,
    remove: () => {
      if (operations === null || intent === null) return;
      // Its state is the account's record of it; the promise says nothing more.
      void operations.press(intent).catch(() => undefined);
    },
  };
}

const SWITCH_WORDS = { ...REMOVE_WORDS, label: "Save", working: "Saving…" };

/** The organization's switch: whether members may connect apps, as set while it saves. */
export interface AssistantsSwitch {
  readonly allowed: boolean;
  readonly saving: boolean;
  readonly trouble: string | null;
  readonly set: (allowed: boolean) => void;
}

/** The switch where HQ says it; `null` from an HQ that does not. */
export function useAssistantsSwitch(): AssistantsSwitch | null {
  const orgId = useAccountOrgId();
  const assistants = useHqAssistants();
  const operations = useAccountOperationsOptional();
  const [picked, setPicked] = useState<boolean | null>(null);
  const intent =
    orgId === null || picked === null
      ? null
      : ({ kind: "set-assistants-allowed", orgId, allowed: picked } as const);
  // A family of the intent's body: the same atom on every render.
  const act = useAtomValue(
    operations === null || intent === null ? NO_PRESS : operations.actOf(intent),
  );
  if (assistants === null) return null;
  const view = actView(SWITCH_WORDS, act, 0);
  return {
    allowed: view.busy && picked !== null ? picked : assistants.allowed,
    saving: view.busy,
    // A save HQ was not heard to keep says so until HQ's own switch is the one picked.
    trouble: view.busy
      ? null
      : (view.failure ?? (assistants.allowed === picked ? null : view.line)),
    set: (allowed) => {
      if (operations === null || orgId === null) return;
      setPicked(allowed);
      void operations
        .press({ kind: "set-assistants-allowed", orgId, allowed })
        .catch(() => undefined);
    },
  };
}
