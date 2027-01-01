/**
 * Moving a Mate into an application, out of one, or into a new one: only the applications and
 * roles HQ's rule lets this person place it as are drawn (`moveChoices`). Its copy says "project"
 * for an application, as the menus that open it do; the Mate is named, its Zerops project never.
 */
import type { ZeropsEnvironmentRole } from "@t3tools/client-runtime/zerops";
import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import type { HqMoveServices } from "@t3tools/shared/hqOffers";
import type { ProjectServices } from "@t3tools/client-runtime/data";
import { useProjectServices } from "~/zerops/accountData";
import { useId, useState } from "react";

import { Button } from "../ui/button";
import { SpinnerOver } from "../ui/spinner";
import { Checkbox } from "../ui/checkbox";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { RadioCard, RadioGroup } from "../ui/radio-group";
import { environmentRoleLabel } from "./ZeropsGroupTree.logic";
import {
  initialMoveForm,
  moveReview,
  moveRolesFor,
  movesNothing,
  resolveMoveMembership,
  roleWithin,
  validateMoveForm,
  type MoveChoices,
  type MoveStart,
} from "./ZeropsMoveToGroupDialog.logic";
import { Text } from "~/components/ui/text";
import { useProjectNames, type ProjectNames } from "~/zerops/useProjectNames";
import { LeaveDialogContext } from "./gitBrowser/GitBrowserLink";
import { ProjectNameProblem } from "./ProjectNameProblem";

function ZeropsMoveToGroupForm({
  name,
  names,
  offers,
  live,
  choices,
  currentGroupId,
  currentRole,
  onCancel,
  onSubmit,
  held,
  detachHeld,
  pending = false,
  error = null,
  reading = false,
  readError,
  onReadAgain,
}: {
  /** The Mate's name, as its row in the left menu draws it. */
  readonly name: string;
  /** A new project's name as it is typed, against the organization's. */
  readonly names: ProjectNames;
  readonly choices: MoveChoices;
  readonly currentGroupId: string | undefined;
  readonly currentRole: ZeropsEnvironmentRole | undefined;
  readonly onCancel: () => void;
  readonly onSubmit: (start: MoveStart) => void;
  /** A Mate gets an empty map when HQ cannot say what the destinations need. */
  readonly offers: HqMoveServices | undefined;
  readonly live: ProjectServices;
  readonly held?: string | undefined;
  readonly detachHeld?: string | undefined;
  readonly pending?: boolean | undefined;
  readonly error?: string | null | undefined;
  readonly reading?: boolean | undefined;
  readonly readError?: string | undefined;
  readonly onReadAgain?: (() => void) | undefined;
}) {
  const id = useId();
  const [opened] = useState(() =>
    initialMoveForm(choices, { groupId: currentGroupId, role: currentRole }),
  );
  const [target, setTarget] = useState<string>(opened.target);
  const [newGroupName, setNewGroupName] = useState("");
  const [role, setRole] = useState<ZeropsEnvironmentRole | "">(opened.role);
  const [submitted, setSubmitted] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const form = { target, newGroupName, role };
  // A move on its way has its name already: HQ may list it as its own.
  const errors = validateMoveForm(form, pending ? () => ({ kind: "ok" }) : names.check);
  const showErrors = submitted;
  const nameError =
    errors.newGroupName?.kind === "empty" && !showErrors ? undefined : errors.newGroupName;
  const membership = resolveMoveMembership(form, errors, choices);
  const changesRole =
    membership !== undefined &&
    membership.kind !== "none" &&
    membership.role !== (currentRole ?? "dev");
  const destination =
    target === "new" ? newGroupName.trim() : choices.apps.find((app) => app.id === target)?.name;
  // A Mate that can only stay a Mate is asked no role, nor told of roles it cannot take.
  const roles = moveRolesFor(choices, target);
  const asksRole =
    offers === undefined ||
    roles.some((entry) => entry !== "dev") ||
    (currentRole ?? "dev") !== "dev";
  const stays =
    membership !== undefined &&
    movesNothing(membership, { groupId: currentGroupId, role: currentRole });
  const review =
    membership && !stays ? moveReview(membership, destination, name, offers, live) : undefined;
  const hold = target === "none" ? detachHeld : held;
  const canSubmit =
    hold === undefined &&
    !stays &&
    !review?.reading &&
    !pending &&
    !reading &&
    readError === undefined &&
    membership !== undefined &&
    (!changesRole || acknowledged);

  return (
    <form
      className="flex min-h-0 flex-col"
      data-zerops-surface="move-to-group-form"
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (canSubmit && review) onSubmit(review.start);
      }}
    >
      <DialogHeader>
        <DialogTitle>Move {name}</DialogTitle>
      </DialogHeader>

      <DialogPanel>
        <div className="flex flex-col gap-5">
          {reading ? <p role="status">Reading where it can move…</p> : null}
          {readError !== undefined ? (
            <div>
              <p role="alert">{readError}</p>
              {onReadAgain !== undefined ? (
                <Button onClick={onReadAgain} type="button" variant="secondary">
                  Try again
                </Button>
              ) : null}
            </div>
          ) : null}
          <div className="space-y-2">
            <span className="text-body">Project</span>
            <RadioGroup
              aria-label="Project"
              disabled={pending || reading || readError !== undefined}
              onValueChange={(value) => {
                const next = String(value);
                setTarget(next);
                setRole(roleWithin(choices, next, role));
                setAcknowledged(false);
              }}
              value={target}
            >
              {choices.apps.map((group) => (
                <RadioCard key={group.id} title={group.name} value={group.id} />
              ))}
              {choices.newApp.length > 0 ? <RadioCard title="New project" value="new" /> : null}
              {choices.none ? <RadioCard title="No project" value="none" /> : null}
            </RadioGroup>
            {target === "new" ? (
              <div className="space-y-1.5 pt-1">
                <Label htmlFor={`${id}-group`}>Project name</Label>
                <Input
                  aria-invalid={nameError !== undefined ? true : undefined}
                  autoFocus
                  id={`${id}-group`}
                  onChange={(event) => {
                    setNewGroupName(event.target.value);
                    setAcknowledged(false);
                  }}
                  value={newGroupName}
                  disabled={pending}
                />
                {nameError === undefined ? null : (
                  <Text render={<p />} role="alert" variant="error">
                    {nameError.kind === "empty" ? (
                      "Give the project a name."
                    ) : (
                      <LeaveDialogContext value={onCancel}>
                        <ProjectNameProblem
                          opensKeptCode={names.opensKeptCode}
                          problem={nameError}
                        />
                      </LeaveDialogContext>
                    )}
                  </Text>
                )}
              </div>
            ) : null}
          </div>

          {target === "none" || !asksRole ? null : (
            <div className="space-y-2">
              <span className="text-body">Role</span>
              <RadioGroup
                aria-label="Role"
                layout="row"
                disabled={pending || reading || readError !== undefined}
                onValueChange={(value) => {
                  setRole(value as ZeropsEnvironmentRole);
                  setAcknowledged(false);
                }}
                value={role}
              >
                {roles.map((entry) => (
                  <RadioCard
                    align="center"
                    key={entry}
                    title={environmentRoleLabel(entry) ?? entry}
                    value={entry}
                  />
                ))}
              </RadioGroup>
              {showErrors && errors.role !== undefined ? (
                <Text render={<p />} role="alert" variant="error">
                  {errors.role}
                </Text>
              ) : null}
            </div>
          )}
          {(asksRole ? (choices.refused ?? []) : [])
            .filter(
              (entry) =>
                entry.appId === target || !choices.apps.some((app) => app.id === entry.appId),
            )
            .map((entry) => (
              <p key={`${entry.appId}:${entry.role}`} className="text-body">
                {entry.appName} · {environmentRoleLabel(entry.role)}:{" "}
                {hqRefusalWords({ code: "forbidden", reason: entry.reason })}
              </p>
            ))}
          <p className="text-body">
            You can move it only within this organization: its container can't go to another one.
          </p>
          {membership !== undefined && !stays ? (
            <div className="space-y-2 text-body" data-zerops-surface="move-review">
              <p>
                {target === "none"
                  ? `${name} leaves its project and remains available as an ungrouped Mate.`
                  : !asksRole
                    ? `${name} moves to ${destination}.`
                    : `${name} becomes ${environmentRoleLabel(role || undefined) ?? role} in ${destination}.`}
              </p>
              <p>
                Its container stays in place. Its conversations and change history stay with {name}.
                Open changes stay with their repository.
              </p>
              {changesRole ? (
                <>
                  <p>
                    Source-project credentials, keys and jobs must be revoked and re-issued for the
                    destination by the move operation. The destination environment needs its own
                    setup and access.
                  </p>
                  <label className="flex items-start gap-2">
                    <Checkbox
                      checked={acknowledged}
                      disabled={pending}
                      onCheckedChange={(checked) => setAcknowledged(checked)}
                    />
                    I understand the role and access changes for {name}.
                  </label>
                </>
              ) : null}
            </div>
          ) : null}
          <Text render={<p />} variant="description">
            A move can't carry files or credentials over.
          </Text>
          {hold && <p role="status">{hold}</p>}
          {error !== null ? <p role="alert">{error}</p> : null}
        </div>
      </DialogPanel>

      {/* What Move also creates stays in sight beside it, however long the list of projects. */}
      {review?.line ? (
        <p
          className="shrink-0 border-t px-6 py-4 text-body wrap-anywhere"
          data-zerops-surface="move-services"
        >
          {review.line}
        </p>
      ) : null}
      <DialogFooter>
        <Button onClick={onCancel} type="button" variant="ghost">
          Cancel
        </Button>
        <Button
          aria-busy={pending || review?.reading || undefined}
          disabled={!canSubmit}
          type="submit"
        >
          <SpinnerOver waitsFor={review?.reading && !pending ? "Reading services" : undefined}>
            {pending ? "Moving…" : target === "none" ? "Leave the project" : "Move"}
          </SpinnerOver>
        </Button>
      </DialogFooter>
    </form>
  );
}

export function MoveMateView({
  open,
  onOpenChange,
  ...form
}: Parameters<typeof ZeropsMoveToGroupForm>[0] & {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogPopup className="max-w-md">
        <ZeropsMoveToGroupForm {...form} />
      </DialogPopup>
    </Dialog>
  );
}

export function ZeropsMoveToGroupDialog({
  projectId,
  ...form
}: Omit<Parameters<typeof MoveMateView>[0], "live" | "names"> & { readonly projectId: string }) {
  const names = useProjectNames();
  const live = useProjectServices(
    form.offers && Object.values(form.offers).some((list) => list.length) ? projectId : null,
  );
  return <MoveMateView {...form} names={names} live={live} />;
}
