/**
 * Renaming a project, wherever it is offered — the projects screen's row and the project's own page.
 *
 * Rename is one start at HQ (`useRenameGroup`): HQ renames the project, then each of its projects
 * in Zerops after it, as its operation, with or without this tab. The dialog says HQ's refusal of
 * the start, and then, on every device, how HQ's rename stands from its navigation
 * (`appRenameView`): each project's result while it runs, whose Continue it waits for, or the
 * projects it left, which keep their names until another start. It closes once HQ holds the new
 * name and shows no rename running or failed. Unless
 * dismissed — HQ runs on regardless.
 */
import { useAtomValue } from "@effect/atom-react";
import { hqOperationOf } from "@t3tools/client-runtime/data";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { useEffect, useRef, useState } from "react";

import { cn, randomUUID } from "~/lib/utils";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useZeropsInventory } from "~/zerops/inventoryContext";
import { useProjectNames } from "~/zerops/useProjectNames";
import { useRenameGroup } from "~/zerops/useRenameGroup";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { refusedStart } from "~/zerops/pressAttempt";
import { writeTrouble } from "~/zerops/zeropsWrite";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { Button } from "../ui/button";
import { LeaveDialogContext } from "./gitBrowser/GitBrowserLink";
import { ProjectNameProblem } from "./ProjectNameProblem";
import { ZeropsOperationEnd } from "./ZeropsOperationEnd";
import { endOperationIntent } from "./ZeropsOperationEnd.logic";
import { APP_RENAME, appRenameView, renameAttemptFor } from "./ZeropsRenameProjectDialog.logic";
import { ZeropsRenameDialog } from "./ZeropsRenameDialog";
import { useProjectName } from "~/zerops/projectDoor";
import { useProjection } from "~/zerops/accountData";
import { changeHeld } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";

const NOT_HELD = Atom.make<string | null>(null);

/** Whom a stopped rename waits for, by the member list's name of them; mounted only for one. */
function RenameWaitingWords({
  orgId,
  userId,
}: {
  readonly orgId: string;
  readonly userId: string;
}) {
  const name = useHqPersonNames(orgId)(userId);
  return `Renaming stopped: waiting for ${name ?? "the person who renamed it"}`;
}

export function ZeropsRenameProjectDialog({
  groupId,
  onClose,
}: {
  readonly groupId: string;
  readonly onClose: () => void;
}) {
  const rename = useRenameGroup();
  const names = useProjectNames(groupId);
  const operations = useAccountOperations();
  const { activeOrganization } = useZeropsSession();
  // Every project the account holds, one the grant withholds included: it is a member still.
  const { projects } = useZeropsInventory();
  const operation = useAtomValue(applicationOperationAtom(groupId));
  // A Stage or Production being added or removed holds the application: HQ would refuse the rename
  // `operation_in_flight`, so the dialog says which change runs before anything is typed.
  const heldOrg = activeOrganization?.id;
  const held =
    useProjection(
      changeHeld,
      heldOrg === undefined
        ? null
        : { orgId: heldOrg, appId: groupId, press: { act: "rename-project" } },
      NOT_HELD,
    ) ?? undefined;
  const standing = hqOperationOf(operation, APP_RENAME);
  // HQ's name of the application, the one it renames; absent while unread.
  const hqName = useProjectName(groupId);
  const view = appRenameView(
    standing,
    operation,
    (projectId) => projects.find((project) => project.id === projectId)?.name,
  );
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const close = () => {
    if (!active.current) return;
    active.current = false;
    onClose();
  };
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Reuse the id only for the same press, including another try after a lost answer.
  const start = useRef<ReturnType<typeof renameAttemptFor> | null>(null);
  // The name this dialog asked for: it closes once HQ holds it and shows nothing running.
  const [taken, setTaken] = useState<string | null>(null);
  useEffect(() => {
    if (taken !== null && hqName === taken && standing.kind === "none") close();
  }, [taken, hqName, standing.kind]);
  const settle = (press: Promise<void>, after?: () => void, failed?: () => void) => {
    setPending(true);
    setError(null);
    press.then(
      () => {
        if (!active.current) return;
        setPending(false);
        after?.();
      },
      (cause: unknown) => {
        if (!active.current) return;
        setPending(false);
        failed?.();
        setError(zeropsErrorMessage(cause));
      },
    );
  };
  const orgId = activeOrganization?.id;
  const end = endOperationIntent(standing, orgId, groupId);
  const beginRename = (name: string) => {
    setTaken(null);
    const after = standing.kind === "failed" ? operation?.id : undefined;
    start.current = renameAttemptFor(start.current, name, after, randomUUID);
    const { id } = start.current;
    settle(
      rename(groupId, name, id).then(({ progress, evidence }) => {
        if (refusedStart(progress, id, start.current?.id)) start.current = null;
        const trouble = writeTrouble(progress, evidence);
        if (trouble !== null) throw new Error(trouble);
      }),
      () => {
        start.current = null;
        setTaken(name);
      },
      // The answer may be lost after HQ took it: HQ holding the new name says so.
      () => {
        if (name !== hqName) setTaken(name);
      },
    );
  };

  return (
    <ZeropsRenameDialog
      description="Mate shows the new name, and its projects in Platform are renamed to match."
      // A rename HQ runs says how it goes below; a lost answer to its start says nothing more.
      error={standing.kind === "going" ? null : error}
      initialValue={hqName ?? ""}
      label="Project name"
      onCancel={close}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onSubmit={beginRename}
      open
      pending={pending}
      submitLabel="Rename"
      title="Rename the project"
      holds={(value) => {
        if (held !== undefined)
          return (
            <span data-zerops-surface="rename-held" role="status">
              {held}
            </span>
          );
        const check = names.check(value);
        return check.kind === "taken" || check.kind === "too_long" ? (
          <LeaveDialogContext value={close}>
            <ProjectNameProblem opensKeptCode={names.opensKeptCode} problem={check} />
          </LeaveDialogContext>
        ) : undefined;
      }}
      validate={(value) =>
        names.check(value).kind === "empty" ? "Give the project a name." : undefined
      }
    >
      {view.line === undefined && standing.kind !== "waiting" ? null : (
        <div className="mt-3 space-y-1 text-line" data-zerops-surface="rename-progress">
          {standing.kind === "waiting" ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <span className="me-auto">
                {standing.yours || orgId === undefined ? (
                  `Renaming stopped: ${standing.why}`
                ) : (
                  <RenameWaitingWords orgId={orgId} userId={standing.continueBy} />
                )}
              </span>
              {standing.yours && orgId !== undefined ? (
                <Button
                  disabled={pending}
                  onClick={() =>
                    settle(
                      operations
                        .submit({
                          kind: "continue-operation",
                          orgId,
                          id: standing.id,
                          appId: groupId,
                        })
                        .then(({ progress, evidence }) => {
                          const trouble = writeTrouble(progress, evidence);
                          if (trouble !== null) throw new Error(trouble);
                        }),
                    )
                  }
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  {standing.press}
                </Button>
              ) : null}
              {end === undefined ? null : (
                <ZeropsOperationEnd
                  disabled={pending}
                  kind={APP_RENAME}
                  name={hqName ?? ""}
                  onEnd={() =>
                    settle(
                      operations.submit(end).then(({ progress, evidence }) => {
                        const trouble = writeTrouble(progress, evidence);
                        if (trouble !== null) throw new Error(trouble);
                      }),
                    )
                  }
                />
              )}
            </div>
          ) : view.line === undefined ? null : (
            <p
              className={view.line.failed ? "text-status-failed-text" : "text-muted-foreground"}
              role="status"
            >
              {view.line.words}
            </p>
          )}
          {view.projects.length === 0 ? null : (
            <ul className="space-y-0.5">
              {view.projects.map((project) => (
                <li
                  className={cn(
                    "truncate",
                    project.failed ? "text-status-failed-text" : "text-muted-foreground",
                  )}
                  key={project.projectId}
                >
                  {project.words}
                </li>
              ))}
            </ul>
          )}
          {standing.kind === "failed" ? (
            <Button
              disabled={pending || hqName === undefined}
              onClick={() => {
                if (hqName !== undefined) beginRename(hqName);
              }}
              size="sm"
              type="button"
              variant="secondary"
            >
              Rename again
            </Button>
          ) : null}
        </div>
      )}
    </ZeropsRenameDialog>
  );
}
