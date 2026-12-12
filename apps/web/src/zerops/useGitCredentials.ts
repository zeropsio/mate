import { gitCredentials } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { captureAccountLifetime } from "./accountLifetime";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";

const UNREAD = Atom.make({ credentials: { state: "unread" }, action: { kind: "idle" } } as const);

export function useGitCredentials(appId: string) {
  const account = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const key = useMemo(() => (orgId === null ? null : { orgId, appId }), [orgId, appId]);
  const host = useSettingsReadHost("gitCredentials");
  const state = useAtomValue(
    account === null || key === null ? UNREAD : account.data.project(gitCredentials, key),
  );
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (host !== null && key !== null) return host.demand(key);
  }, [host, key]);
  return {
    state,
    onIssue: () => {
      setCopied(null);
      if (host !== null && key !== null) void host.issue(key);
    },
    onRevoke: (id: string) => {
      setCopied(null);
      if (host !== null && key !== null) void host.revoke(key, id);
    },
    onAgain: () => {
      if (host !== null && key !== null) host.again(key);
    },
    onCopy: () => {
      const current = captureAccountLifetime();
      if (state.action.kind !== "issued") return;
      void writeTextToClipboard(state.action.credential.token, "password").then(
        () => {
          if (current()) setCopied("Password copied.");
        },
        () => {
          if (current()) setCopied("Could not copy. Select the password and copy it.");
        },
      );
    },
    copied,
  };
}
