/**
 * The organization's open read access requests, read while `shown`. A
 * person asks for read access to an environment Zerops does not show them; an Admin grants it — one
 * access change HQ runs (`start-access-changes`, `readAccess`), which gives `READ_ONLY` on that one
 * project unless the person reaches it already and then deletes the request — or declines it.
 */
import {
  NO_ACCESS_OPERATIONS,
  orgReadAccessRequests,
  type AccessOperationRow,
  type ReadAccessRead,
} from "@t3tools/client-runtime/data";
import type { ReadAccessRequest } from "@t3tools/client-runtime/zerops/hq";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { captureAccountLifetime } from "./accountLifetime";
import { useAccountOperationsOptional, type AccountOperations } from "./accountOperations";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";
import { randomUUID } from "~/lib/utils";
import { readAccessGrantChanges } from "./readAccessRequests.logic";
import { writeTrouble } from "./zeropsWrite";

type Intent = Parameters<AccountOperations["submit"]>[0];

const UNREAD = Atom.make<ReadAccessRead>({ state: "unread" });

export function useReadAccessRequests(
  shown: boolean,
  changes: ReadonlyArray<AccessOperationRow> = NO_ACCESS_OPERATIONS,
) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  const key = useMemo(() => (orgId === null ? null : { orgId }), [orgId]);
  const host = useSettingsReadHost("readAccessRequests");
  const read = useAtomValue(
    store === null || key === null ? UNREAD : store.data.project(orgReadAccessRequests, key),
  );
  useEffect(() => {
    if (shown && host !== null && key !== null) return host.demand(key);
  }, [host, key, shown]);

  // HQ closes the request when its grant finishes, including a grant continued from another page.
  const grants = useMemo(
    () => new Set(changes.filter(({ kind }) => kind === "readAccess").map(({ id }) => id)),
    [changes],
  );
  const previous = useRef({ key, grants });
  useEffect(() => {
    const last = previous.current;
    previous.current = { key, grants };
    if (
      host !== null &&
      key !== null &&
      last.key === key &&
      [...last.grants].some((id) => !grants.has(id))
    )
      void host.again(key);
  }, [grants, host, key]);

  /** Projects and requests being written now, and what a refusal said, by the same key. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [troubles, setTroubles] = useState<Readonly<Record<string, string>>>({});

  /**
   * One write; the list is read again after, and `at` stays busy until that read lands, so nothing
   * asks, grants or declines twice.
   */
  const run = useCallback(
    (at: string, intent: Intent) => {
      if (operations === null || host === null || key === null) return;
      const isCurrent = captureAccountLifetime();
      const said = (trouble: string | null) =>
        setTroubles(({ [at]: _was, ...rest }) =>
          trouble === null ? rest : { ...rest, [at]: trouble },
        );
      setBusy((held) => new Set(held).add(at));
      said(null);
      void operations
        .submit(intent)
        .then(({ progress, evidence }) => writeTrouble(progress, evidence))
        .then(
          (trouble) => {
            if (isCurrent()) said(trouble);
          },
          (cause: unknown) => {
            if (isCurrent()) said(zeropsErrorMessage(cause));
          },
        )
        .then(() => host.again(key))
        .finally(() => {
          if (!isCurrent()) return;
          setBusy((held) => {
            const left = new Set(held);
            left.delete(at);
            return left;
          });
        });
    },
    [host, key, operations],
  );

  const available = operations !== null && host !== null && key !== null;
  return {
    read,
    busy,
    troubles,
    available,
    retry: () => {
      if (host !== null && key !== null) void host.again(key);
    },
    ask: (projectId: string) => {
      if (key !== null) run(projectId, { kind: "ask-read-access", orgId: key.orgId, projectId });
    },
    /**
     * The request granted at HQ: the person's `READ_ONLY` on its project, or nothing at Zerops
     * where they reach it already, and the request ends with it.
     */
    grant: (request: ReadAccessRequest) => {
      if (key !== null)
        run(request.id, {
          kind: "start-access-changes",
          orgId: key.orgId,
          changes: readAccessGrantChanges(request, randomUUID()),
        });
    },
    decline: (request: ReadAccessRequest) => {
      if (key !== null)
        run(request.id, {
          kind: "close-read-access",
          orgId: key.orgId,
          id: request.id,
          outcome: "declined",
        });
    },
  };
}
