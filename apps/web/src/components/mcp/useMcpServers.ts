/**
 * A Mate's tool list, read from the Mate and changed through it.
 *
 * Read when the Tools view opens and when the conversation's run key changes. A successful
 * action that returns the list supplies its new value. The last answer per Mate and
 * conversation is remembered for the session, so reopening Tools can show it while
 * the current read runs.
 */
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type {
  EnvironmentId,
  McpServerAddInput,
  McpServerAuth,
  McpServerSignIn,
  ThreadId,
} from "@t3tools/contracts";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";

import { useEnvironment } from "../../state/environments";
import { mcpServersEnvironment } from "../../state/mcpServers";
import { zeropsAgentAuthView } from "@t3tools/client-runtime/zerops/agentLogin";
import { useZeropsAgentAuth } from "../../zerops/useZeropsFeeds";
import { describeMcpFailure, mcpRunKey, type McpTabState } from "./McpServers.logic";
import { useThreadShell } from "../../state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { McpLogins, McpSigner } from "./mcpSignIns";

const NO_LOGINS: McpLogins = [];

export type McpAction =
  | { readonly kind: "add"; readonly input: McpServerAddInput }
  | { readonly kind: "remove"; readonly name: string }
  | { readonly kind: "reconnect"; readonly name: string }
  /** `signer`: that login's sign-in; absent, the conversation's agent's. */
  | { readonly kind: "signOut"; readonly name: string; readonly signer?: McpSigner }
  /** Replaces its environment or headers; names in `keep` keep their stored values. */
  | {
      readonly kind: "update";
      readonly name: string;
      readonly values: Readonly<Record<string, string>>;
      readonly keep: ReadonlyArray<string>;
      /** Stored values kept under a new name, new name → stored name. */
      readonly renamed?: Readonly<Record<string, string>>;
      /** A URL server's sign-in, changed; absent leaves it as it is. */
      readonly auth?: McpServerAuth;
    }
  | { readonly kind: "setEnabled"; readonly name: string; readonly enabled: boolean }
  /** Finishes a sign-in with the address the person's browser landed on. */
  | {
      readonly kind: "finishSignIn";
      readonly name: string;
      readonly flow: string;
      readonly landed: string;
    };

export type McpSignInResult =
  | { readonly ok: true; readonly signIn: McpServerSignIn }
  | { readonly ok: false; readonly message: string };

export type McpActionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

interface UseMcpServers {
  readonly state: McpTabState;
  /** The Mate's logins, as its agent-auth feed lists them: what names each login (`mcpSignIns`). */
  readonly logins: McpLogins;
  readonly refresh: () => void;
  readonly act: (action: McpAction) => Promise<McpActionResult>;
  /**
   * Starts a login's sign-in to a server: the page to open. `signer` names the login; `null`
   * signs in the conversation's.
   */
  readonly signIn: (name: string, signer: McpSigner | null) => Promise<McpSignInResult>;
  /**
   * Waits until a sign-in landing on the Mate's own page finished, its list then in place; `null`
   * where the Mate can't tell (no `capabilities.mcpSignInAwait`): its next read shows it.
   */
  readonly awaitSignIn: ((name: string, flow: string) => Promise<McpActionResult>) | null;
}

/** A conversation's run as `mcpRunKey` reads it; none for a conversation not known. */
function shellRunKey(shell: EnvironmentThreadShell | null): string {
  return shell === null
    ? ""
    : mcpRunKey({
        phase: shell.session?.status ?? "",
        turnId: shell.latestTurn?.turnId ?? null,
        completedAt: shell.latestTurn?.completedAt ?? null,
      });
}

/**
 * Reads again whenever `key` changes after the first paint (the conversation's session and turns,
 * `mcpRunKey`): the agent's own events say when its tools may stand differently, so nothing polls.
 * Every view of one conversation asks on the same change; the workspace reads share one read of
 * it (`makeWorkspaceReads.refresh`).
 */
function useReadAgainWhen(key: string, read: () => void): void {
  const last = useRef(key);
  const latestRead = useRef(read);
  latestRead.current = read;
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    latestRead.current();
  }, [key]);
}

export function useMcpServers(input: {
  readonly environmentId: EnvironmentId;
  /** The conversation whose session and turns (`mcpRunKey`) read the list again as they change. */
  readonly threadId: ThreadId | undefined;
}): UseMcpServers {
  const { environmentId, threadId } = input;
  const threadRef = useMemo(
    () => (threadId === undefined ? null : scopeThreadRef(environmentId, threadId)),
    [environmentId, threadId],
  );
  // Only the key, so a card renders again when its conversation's run moves, not on every change.
  const runKey = useThreadShell(threadRef, shellRunKey);
  const registry = useContext(RegistryContext);
  const target = useMemo(
    () => ({ environmentId, input: threadId === undefined ? {} : { threadId } }),
    [environmentId, threadId],
  );
  const atom = mcpServersEnvironment.list(target);
  const reading = useAtomValue(atom);
  const refresh = useCallback(() => registry.refresh(atom), [registry, atom]);
  const [pending, setPending] = useState(0);
  const act = useCallback(
    async (action: McpAction): Promise<McpActionResult> => {
      setPending((count) => count + 1);
      try {
        const scope = target.input;
        const options = { reportFailure: false };
        const result =
          action.kind === "add"
            ? await runAtomCommand(
                registry,
                mcpServersEnvironment.add,
                { environmentId, input: { ...action.input, ...scope } },
                options,
              )
            : action.kind === "setEnabled"
              ? await runAtomCommand(
                  registry,
                  mcpServersEnvironment.setEnabled,
                  {
                    environmentId,
                    input: { name: action.name, enabled: action.enabled, ...scope },
                  },
                  options,
                )
              : action.kind === "update"
                ? await runAtomCommand(
                    registry,
                    mcpServersEnvironment.update,
                    {
                      environmentId,
                      input: {
                        name: action.name,
                        values: { ...action.values },
                        keep: [...action.keep],
                        ...(action.renamed !== undefined ? { renamed: { ...action.renamed } } : {}),
                        ...(action.auth !== undefined ? { auth: action.auth } : {}),
                        ...scope,
                      },
                    },
                    options,
                  )
                : action.kind === "signOut"
                  ? await runAtomCommand(
                      registry,
                      mcpServersEnvironment.signOut,
                      {
                        environmentId,
                        input: {
                          name: action.name,
                          ...(action.signer === undefined
                            ? {}
                            : { instanceId: action.signer.instanceId }),
                          ...scope,
                        },
                      },
                      options,
                    )
                  : action.kind === "finishSignIn"
                    ? await runAtomCommand(
                        registry,
                        mcpServersEnvironment.finishSignIn,
                        {
                          environmentId,
                          input: {
                            name: action.name,
                            flow: action.flow,
                            landed: action.landed,
                            ...scope,
                          },
                        },
                        options,
                      )
                    : await runAtomCommand(
                        registry,
                        // Remove and reconnect: each the command of its own name.
                        mcpServersEnvironment[action.kind],
                        { environmentId, input: { name: action.name, ...scope } },
                        options,
                      );
        if (result._tag === "Success") return { ok: true };
        if (action.kind !== "reconnect") refresh();
        return { ok: false, message: describeMcpFailure(squashAtomCommandFailure(result)) };
      } finally {
        setPending((count) => count - 1);
      }
    },
    [environmentId, refresh, registry, target],
  );
  const signIn = useCallback(
    async (name: string, signer: McpSigner | null): Promise<McpSignInResult> => {
      setPending((count) => count + 1);
      try {
        const scope = target.input;
        // A login only where the Mate named one: an older Mate, which names none, never gets one.
        const login = signer === null ? {} : { instanceId: signer.instanceId };
        const result = await runAtomCommand(
          registry,
          mcpServersEnvironment.signIn,
          { environmentId, input: { name, ...login, ...scope } },
          { reportFailure: false },
        );
        if (result._tag === "Success") return { ok: true, signIn: result.value };
        return { ok: false, message: describeMcpFailure(squashAtomCommandFailure(result)) };
      } finally {
        setPending((count) => count - 1);
      }
    },
    [environmentId, registry, target],
  );
  const awaitSignIn = useCallback(
    async (name: string, flow: string): Promise<McpActionResult> => {
      const result = await runAtomCommand(
        registry,
        mcpServersEnvironment.awaitSignIn,
        { environmentId, input: { name, flow, ...target.input } },
        { reportFailure: false },
      );
      if (result._tag === "Success") return { ok: true };
      refresh();
      return { ok: false, message: describeMcpFailure(squashAtomCommandFailure(result)) };
    },
    [environmentId, refresh, registry, target],
  );
  useReadAgainWhen(runKey, refresh);
  const tells =
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities.mcpSignInAwait === true;
  // Logins only name a login: until they are read, each is called by its agent alone.
  const logins =
    zeropsAgentAuthView(useZeropsAgentAuth(environmentId)).snapshot?.logins ?? NO_LOGINS;
  return {
    logins,
    state: {
      list: Option.getOrNull(AsyncResult.value(reading)),
      error:
        reading._tag === "Failure"
          ? reading.cause.reasons
              .map((reason) =>
                reason._tag === "Fail"
                  ? reason.error.message
                  : "The Mate could not read MCP servers.",
              )
              .join(" ")
          : null,
      busy: reading.waiting || pending > 0,
    },
    refresh,
    act,
    signIn,
    awaitSignIn: tells ? awaitSignIn : null,
  };
}
