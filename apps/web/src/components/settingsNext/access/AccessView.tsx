import type { ProjectAccessRead } from "@t3tools/client-runtime/data/projections/project";
import { ChevronDownIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { AccessOperationRow } from "~/components/settings/AccessOperationRow";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { PersonAvatar, PersonAvatarStack } from "~/components/zerops/primitives/PersonAvatar";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";
import { AddAccessPicker, type AccessPick } from "~/components/zerops/projects/ProjectAccessChips";
import { cellKey, ProjectGrantCell } from "~/components/zerops/projects/ProjectAccessTable";
import type { AccessRow, CellChoice } from "@t3tools/client-runtime/zerops/accessTable";

import { addAccessKey } from "./access.logic";

type People = Extract<ProjectAccessRead["people"], { readonly kind: "ready" }>;
type RequestActions = Pick<
  ReturnType<typeof import("~/zerops/useReadAccessRequests").useReadAccessRequests>,
  "busy" | "troubles" | "grant" | "decline" | "retry"
>;

interface GrantActions {
  readonly changeGrant: (row: AccessRow, projectId: string, choice: CellChoice) => void;
  readonly addAccess: (projectId: string, picks: ReadonlyArray<AccessPick>) => void;
  readonly onContinue: (id: string) => Promise<void>;
  readonly onDelete: (id: string) => Promise<void>;
  readonly saving: ReadonlySet<string>;
  readonly troubles: Readonly<Record<string, string>>;
}

const GRANT_RULE = "Developers reach only what they are given here";
const MERGING_RULE = "Developers merge only inside the limit set here";

/** The Access tab: a view of `projectAccess`; the presses arrive only where HQ offers them. */
export function AccessView({
  access,
  grantActions,
  requestActions,
  onInvite,
  merging,
}: {
  readonly access: ProjectAccessRead;
  readonly grantActions?: GrantActions | undefined;
  readonly requestActions?: RequestActions | undefined;
  readonly onInvite?: (() => void) | undefined;
  /** Who merges and releases, as its row unfolds it in place to change; absent to a reader. */
  readonly merging?: ReactNode;
}) {
  const { people, requests } = access;
  const recovery = access.canRecover ? grantActions : undefined;
  const grantDetails =
    access.changes.length === 0 ? null : (
      <Card aria-label="Access changes" render={<ul role="list" />} size="rows">
        {access.changes.map(({ operation, person }) => (
          <li className="grid gap-1 px-2.5 py-2" key={operation.id}>
            {person === undefined ? null : <Text variant="heading">{person.name}</Text>}
            <AccessOperationRow
              address={person?.email ?? null}
              operation={operation}
              {...(recovery === undefined
                ? {}
                : { onContinue: recovery.onContinue, onDelete: recovery.onDelete })}
            />
          </li>
        ))}
      </Card>
    );

  return (
    <div className={PAGE_TAB_BODY} data-part="project-access">
      {access.requestFailure === undefined || requestActions === undefined ? null : (
        <Section title="Asks to read">
          <Failure
            action={
              <Button onClick={requestActions.retry} size="sm" variant="secondary">
                Try again
              </Button>
            }
            cause={access.requestFailure}
            size="line"
          />
        </Section>
      )}
      {requests.length > 0 && requestActions ? (
        <AccessRequests actions={requestActions} requests={requests} />
      ) : null}
      <Section
        action={
          access.canInvite && people.kind !== "reading" ? (
            <Button onClick={onInvite} size="sm" variant="secondary">
              Invite a person…
            </Button>
          ) : null
        }
        actionWraps
        {...(people.kind === "ready" ? { count: people.count } : {})}
        title="By role"
      >
        {people.kind === "reading" ? (
          <Card size="rows">
            <Loading count={2} label="Reading people by role" />
          </Card>
        ) : people.kind === "unreadable" ? (
          <Failure cause={people.line} size="line" />
        ) : (
          <Roles roles={people.roles} />
        )}
      </Section>
      {/* While people are read only their stand-in stands: its answer is taller than any stand-in, so
          blocks drawn below it would jump down when it lands. They come in under it instead. */}
      {people.kind === "reading" ? null : (
        <Section title="Who merges and releases">
          <Card size="rows">
            <MergingRow
              limited={access.merging.limited === true}
              panel={access.merging.canChange ? merging : undefined}
              words={
                access.merging.words ?? (
                  <Skeleton aria-label="Reading merge permissions" className="h-4 w-32" />
                )
              }
            />
          </Card>
        </Section>
      )}
      {people.kind === "reading" ? null : people.kind === "ready" ? (
        <Grants actions={grantActions} activeChanges={access.activeChanges} people={people}>
          {grantDetails}
        </Grants>
      ) : (
        grantDetails
      )}
    </div>
  );
}

function AccessRequests({
  requests,
  actions,
}: {
  readonly requests: ProjectAccessRead["requests"];
  readonly actions: RequestActions;
}) {
  return (
    <Section count={requests.length} title="Asks to read">
      <Card render={<ul role="list" />} size="rows">
        {requests.map(({ request, person, place, canGrant, canDecline, granting }) => {
          const name = person?.name ?? "Someone";
          const busy = granting || actions.busy.has(request.id);
          const trouble = actions.troubles[request.id];
          return (
            <Row
              className="max-sm:*:data-[slot=row-control]:basis-full max-sm:*:data-[slot=row-control]:justify-end sm:items-center sm:*:data-[slot=row-body]:flex-row sm:*:data-[slot=row-body]:items-center sm:*:data-[slot=row-body]:gap-3"
              control={
                canDecline || canGrant ? (
                  <>
                    {canDecline ? (
                      <Button
                        disabled={busy}
                        onClick={() => actions.decline(request)}
                        size="sm"
                        variant="ghost"
                      >
                        Decline
                      </Button>
                    ) : null}
                    {canGrant ? (
                      <Button
                        disabled={busy}
                        onClick={() => actions.grant(request)}
                        size="sm"
                        variant="secondary"
                      >
                        Let them read
                      </Button>
                    ) : null}
                  </>
                ) : null
              }
              key={request.id}
              lead={<PersonAvatar name={name} picture={person?.avatarUrl} size={32} />}
              line={
                trouble === undefined ? (
                  `Asks to read ${place ?? "a place in this project"}`
                ) : (
                  <Failure cause={trouble} role="alert" size="line" />
                )
              }
              lineWraps={trouble !== undefined}
              render={<li />}
              title={name}
            />
          );
        })}
      </Card>
    </Section>
  );
}

/** Up to this many people, every role stands open, so their names read without a press. */
const ROLES_OPEN_UP_TO = 8;

function Roles({ roles }: { readonly roles: People["roles"] }) {
  type Role = People["roles"][number]["role"];
  const [opened, setOpened] = useState<ReadonlySet<Role>>(() =>
    roles.reduce((sum, { people }) => sum + people.length, 0) <= ROLES_OPEN_UP_TO
      ? new Set(roles.map(({ role }) => role))
      : new Set(),
  );
  return (
    <Card render={<ul role="list" />} size="rows">
      {roles.map(({ role, title, line, people }) => (
        <Collapsible
          key={role}
          onOpenChange={(open) =>
            setOpened((was) => {
              const next = new Set(was);
              if (open) next.add(role);
              else next.delete(role);
              return next;
            })
          }
          open={opened.has(role)}
          render={<li />}
        >
          <Row
            line={line}
            meta={
              <span className="flex items-center gap-2">
                {/* Open, the role's names stand below, so its faces step aside. */}
                <span className="group-aria-expanded:hidden">
                  <PersonAvatarStack people={people} shown={4} />
                </span>
                <DisclosureMark />
              </span>
            }
            pressable
            render={<CollapsibleTrigger className="group" />}
            size="sm"
            title={title}
          />
          <CollapsiblePanel>
            <ul className="ps-4" role="list">
              {people.map((person) => (
                <Row
                  badges={
                    person.you ? <Badge>You</Badge> : person.pending ? <Badge>Invited</Badge> : null
                  }
                  // Their role is changed on their Team page, where the viewer may change it.
                  control={
                    person.roleChange ? (
                      <Button
                        render={
                          <Link
                            params={{ clientUserId: person.key }}
                            to="/settings/team/$clientUserId"
                          />
                        }
                        size="sm"
                        variant="secondary"
                      >
                        Change role…
                      </Button>
                    ) : null
                  }
                  controlStays
                  key={person.key}
                  lead={<PersonAvatar name={person.name} picture={person.avatarUrl} size={20} />}
                  render={<li />}
                  size="sm"
                  title={person.name}
                />
              ))}
            </ul>
          </CollapsiblePanel>
        </Collapsible>
      ))}
    </Card>
  );
}

function Grants({
  people,
  actions,
  activeChanges,
  children,
}: {
  readonly people: People;
  readonly actions: GrantActions | undefined;
  readonly activeChanges: ReadonlySet<string>;
  readonly children: ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  const give = people.additions.length > 0 && actions !== undefined;
  const grantRow = (grant: People["grants"][number]) => (
    <GrantRow
      actions={actions}
      activeChanges={activeChanges}
      grant={grant}
      key={grant.person.key}
    />
  );

  return (
    <Section
      action={
        give ? (
          <Button onClick={() => setAdding(true)} size="sm" variant="secondary">
            Give access…
          </Button>
        ) : null
      }
      actionWraps
      count={people.granted}
      line={GRANT_RULE}
      title="By a grant"
    >
      <div className="grid min-w-0 grid-cols-1 content-start gap-2">
        {people.empty ? (
          <Card size="rows">
            <EmptyState size="row">No grants.</EmptyState>
          </Card>
        ) : people.grants.length === 0 ? null : (
          <Card render={<ul role="list" />} size="rows">
            {people.grants.map(grantRow)}
            {people.more.length === 0 ? null : (
              <Collapsible render={<li />}>
                <Row
                  meta={<DisclosureMark />}
                  pressable
                  render={<CollapsibleTrigger className="group" />}
                  size="sm"
                  title="All grants"
                />
                <CollapsiblePanel>
                  <ul role="list">{people.more.map(grantRow)}</ul>
                </CollapsiblePanel>
              </Collapsible>
            )}
          </Card>
        )}
        {people.partial ? (
          <Text render={<p />} variant="remark">
            Access is unknown for some places.
          </Text>
        ) : null}
        {people.grantFailures.map(({ projectId, cause }) => (
          <Failure cause={cause} key={projectId} size="line" />
        ))}
        {Object.entries(actions?.troubles ?? {})
          .filter(([key]) => key.startsWith("add:"))
          .map(([key, trouble]) => (
            <Failure cause={trouble} key={key} size="line" />
          ))}
        {children}
      </div>
      {adding && give ? (
        <GiveAccessDialog
          actions={actions}
          additions={people.additions}
          close={() => setAdding(false)}
        />
      ) : null}
    </Section>
  );
}

/**
 * Who merges and releases: its words, and for who may change them `Change…`, which unfolds the
 * choices under the row and saves on choice.
 */
function MergingRow({
  words,
  limited,
  panel,
}: {
  readonly words: ReactNode;
  /** Only the people named merge: the rule under the words says what that means for Developers. */
  readonly limited: boolean;
  readonly panel: ReactNode | undefined;
}) {
  const rule = limited ? MERGING_RULE : undefined;
  if (panel === undefined) return <Row line={rule} lineWraps size="sm" title={words} titleWraps />;
  return (
    <Collapsible>
      <Row
        control={
          <CollapsibleTrigger render={<Button size="sm" variant="secondary" />}>
            Change…
          </CollapsibleTrigger>
        }
        line={rule}
        lineWraps
        size="sm"
        title={words}
        titleWraps
      />
      <CollapsiblePanel>
        <div className="px-4 pb-4">{panel}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function DisclosureMark() {
  return (
    <ChevronDownIcon
      aria-hidden="true"
      className="size-4 text-muted-foreground group-aria-expanded:rotate-180"
    />
  );
}

function GrantRow({
  grant,
  actions,
  activeChanges,
}: {
  readonly grant: People["grants"][number];
  readonly actions: GrantActions | undefined;
  readonly activeChanges: ReadonlySet<string>;
}) {
  const [changing, setChanging] = useState(false);
  const { person, places, line, editable, roleChange } = grant;
  const change = editable && actions !== undefined;
  const busy = person.userId !== undefined && activeChanges.has(person.userId);
  const trouble = places
    .map(({ column }) => actions?.troubles[cellKey(person, column.projectId)])
    .find((cause) => cause !== undefined);
  return (
    <li>
      <Row
        badges={person.you ? <Badge>You</Badge> : person.pending ? <Badge>Invited</Badge> : null}
        // Their grants change in the dialog, their role on their Team page, where the viewer may change it.
        control={
          change ? (
            <Button onClick={() => setChanging(true)} size="sm" variant="secondary">
              Change…
            </Button>
          ) : roleChange ? (
            <Button
              render={
                <Link params={{ clientUserId: person.key }} to="/settings/team/$clientUserId" />
              }
              size="sm"
              variant="secondary"
            >
              Change role…
            </Button>
          ) : null
        }
        controlStays
        lead={<PersonAvatar name={person.name} picture={person.avatarUrl} size={32} />}
        line={trouble === undefined ? line : <Failure cause={trouble} role="alert" size="line" />}
        lineWraps
        title={person.name}
      />
      {changing && change ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setChanging(false);
          }}
        >
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>Change access for {person.name}</DialogTitle>
            </DialogHeader>
            <DialogPanel>
              <Card render={<ul role="list" />} size="rows">
                {roleChange ? (
                  <Row
                    control={
                      <Button
                        render={
                          <Link
                            params={{ clientUserId: person.key }}
                            to="/settings/team/$clientUserId"
                          />
                        }
                        size="sm"
                        variant="secondary"
                      >
                        Change role…
                      </Button>
                    }
                    controlStays
                    line="Changed on their Team page"
                    render={<li />}
                    size="sm"
                    title={`Role: ${person.role}`}
                  />
                ) : null}
                {places.map(({ column, level, edit }) => {
                  const key = cellKey(person, column.projectId);
                  const failure = actions.troubles[key];
                  return (
                    <Row
                      control={
                        edit === null ? (
                          <Text variant="remark">{level}</Text>
                        ) : (
                          <ProjectGrantCell
                            busy={busy || actions.saving.has(key)}
                            cell={edit}
                            column={column}
                            onChoose={(choice) =>
                              actions.changeGrant(person, column.projectId, choice)
                            }
                            row={person}
                          />
                        )
                      }
                      controlStays
                      key={key}
                      line={
                        failure === undefined ? undefined : (
                          <Failure cause={failure} role="alert" size="line" />
                        )
                      }
                      lineWraps
                      render={<li />}
                      size="sm"
                      title={column.label}
                    />
                  );
                })}
              </Card>
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      ) : null}
    </li>
  );
}

function GiveAccessDialog({
  actions,
  additions,
  close,
}: {
  readonly actions: GrantActions;
  readonly additions: People["additions"];
  readonly close: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const place = additions.find(({ column }) => column.projectId === selected) ?? additions[0];
  if (place === undefined) return null;
  const { projectId, label } = place.column;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Give access</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {additions.length > 1 ? (
            <Select value={projectId} onValueChange={setSelected}>
              <SelectTrigger aria-label="Place or Mate">
                <SelectValue>{label}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {additions.map(({ column }) => (
                  <SelectItem key={column.projectId} value={column.projectId}>
                    {column.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          ) : (
            <Text render={<p />} variant="heading">
              {label}
            </Text>
          )}
          {actions.saving.has(addAccessKey(projectId)) ? (
            <Loading label="Giving access" shape="rows" />
          ) : (
            <AddAccessPicker
              candidates={place.candidates}
              empty="No people are available to add."
              key={projectId}
              onAdd={(picks) => {
                actions.addAccess(projectId, picks);
                close();
              }}
            />
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
