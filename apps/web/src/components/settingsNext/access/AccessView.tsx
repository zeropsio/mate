import { ChevronDownIcon } from "lucide-react";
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
import type { AccessRow, CellChoice } from "~/components/zerops/projects/accessTable.logic";
import { cn } from "~/lib/utils";

import {
  addAccessKey,
  projectAccessPanel,
  type AccessFacts,
  type AccessPanel,
} from "./access.logic";

type People = Extract<AccessPanel["people"], { readonly kind: "ready" }>;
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

// The two sections share their header and card tracks on wide pages. In one column, the
// merge setting stays with the roles above it.
const ACCESS_COLUMNS = "grid min-w-0 grid-cols-1 gap-8 @2xl:grid-cols-2 @2xl:gap-x-5 @2xl:gap-y-2";
const ACCESS_COLUMN =
  "@2xl:row-span-2 @2xl:grid @2xl:grid-rows-subgrid @2xl:*:data-[slot=section-header]:self-start";
const TITLE_CONTROL = "*:data-[slot=row-control]:self-start";
const GRANT_RULE = "Developers reach only what they are given here.";

export function AccessView({
  facts,
  grantActions,
  requestActions,
  onInvite,
  merging,
}: {
  readonly facts: AccessFacts;
  readonly grantActions?: GrantActions;
  readonly requestActions?: RequestActions;
  readonly onInvite?: (() => void) | undefined;
  /** Who merges and releases, as its row unfolds it in place to change; absent to a reader. */
  readonly merging?: ReactNode;
}) {
  const panel = projectAccessPanel(facts, {
    grants: grantActions !== undefined,
    requests: requestActions !== undefined,
    merging: merging !== undefined,
    invite: onInvite !== undefined,
  });
  const { people, requests } = panel;
  const recovery = panel.canRecover ? grantActions : undefined;
  const grantDetails =
    panel.changes.length === 0 ? null : (
      <Card aria-label="Access changes" render={<ul role="list" />} size="rows">
        {panel.changes.map(({ operation, person }) => (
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
    <div className={cn(PAGE_TAB_BODY, "@container")} data-part="project-access">
      {panel.requestFailure === undefined || requestActions === undefined ? null : (
        <Section title="Asking for access">
          <Failure
            action={
              <Button onClick={requestActions.retry} size="sm" variant="secondary">
                Try again
              </Button>
            }
            cause={panel.requestFailure}
            size="line"
          />
        </Section>
      )}
      {requests.length > 0 && requestActions ? (
        <AccessRequests actions={requestActions} requests={requests} />
      ) : null}
      <div className={ACCESS_COLUMNS}>
        <Section
          action={
            panel.canInvite && people.kind !== "reading" ? (
              <Button onClick={onInvite} size="sm" variant="secondary">
                Invite a person…
              </Button>
            ) : null
          }
          actionWraps
          className={ACCESS_COLUMN}
          title="By role"
        >
          <div className="grid min-w-0 grid-cols-1 content-start gap-8">
            {people.kind === "reading" ? (
              <Card size="rows">
                <Loading count={4} label="Reading people by role" />
              </Card>
            ) : people.kind === "unreadable" ? (
              <Failure cause={people.line} size="line" />
            ) : (
              <Roles roles={people.roles} />
            )}
            <Card size="rows">
              {people.kind === "reading" ? (
                <Loading count={1} label="Reading who merges and releases" />
              ) : (
                <MergingRow
                  line={
                    panel.merging.line ?? (
                      <Skeleton aria-label="Reading merge permissions" className="h-4 w-32" />
                    )
                  }
                  panel={panel.merging.canChange ? merging : undefined}
                />
              )}
            </Card>
          </div>
        </Section>
        {people.kind === "reading" ? (
          <Section className={ACCESS_COLUMN} line={GRANT_RULE} title="By a grant">
            <Card className="self-start" size="rows">
              <Loading count={2} label="Reading grants" />
            </Card>
          </Section>
        ) : people.kind === "ready" ? (
          <Grants actions={grantActions} activeChanges={panel.activeChanges} people={people}>
            {grantDetails}
          </Grants>
        ) : null}
      </div>
      {people.kind === "unreadable" ? grantDetails : null}
    </div>
  );
}

function AccessRequests({
  requests,
  actions,
}: {
  readonly requests: AccessPanel["requests"];
  readonly actions: RequestActions;
}) {
  return (
    <Section title="Asking for access">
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

function Roles({ roles }: { readonly roles: People["roles"] }) {
  const [opened, setOpened] = useState<People["roles"][number]["role"] | null>(null);
  return (
    <Card render={<ul role="list" />} size="rows">
      {roles.map(({ role, title, line, people }) => (
        <Collapsible
          key={role}
          onOpenChange={(open) => setOpened(open ? role : null)}
          open={opened === role}
          render={<li />}
        >
          <Row
            line={line}
            meta={
              <span className="flex items-center gap-2">
                <PersonAvatarStack people={people.slice(0, 3)} shown={3} />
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
      className={ACCESS_COLUMN}
      line={GRANT_RULE}
      title="By a grant"
    >
      <div className="grid min-w-0 grid-cols-1 content-start gap-2">
        {people.empty ? (
          <Card size="rows" variant="slot">
            <Row size="sm" title="No grants" />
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

/** Who merges and releases: a closed set of choices, unfolded under its row and saved on choice. */
function MergingRow({
  line,
  panel,
}: {
  readonly line: ReactNode;
  readonly panel: ReactNode | undefined;
}) {
  if (panel === undefined)
    return <Row className={TITLE_CONTROL} line={line} size="sm" title="Who merges and releases" />;
  return (
    <Collapsible>
      <Row
        line={line}
        meta={<DisclosureMark />}
        pressable
        render={<CollapsibleTrigger className="group" />}
        size="sm"
        title="Who merges and releases"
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
  const { person, places, line, editable } = grant;
  const change = editable && actions !== undefined;
  const busy = person.userId !== undefined && activeChanges.has(person.userId);
  const trouble = places
    .map(({ column }) => actions?.troubles[cellKey(person, column.projectId)])
    .find((cause) => cause !== undefined);
  return (
    <li>
      <Row
        badges={person.you ? <Badge>You</Badge> : person.pending ? <Badge>Invited</Badge> : null}
        className={TITLE_CONTROL}
        control={
          change ? (
            <Button onClick={() => setChanging(true)} size="sm" variant="secondary">
              Change…
            </Button>
          ) : null
        }
        controlStays
        lead={<PersonAvatar name={person.name} picture={person.avatarUrl} size={32} />}
        line={trouble === undefined ? line : <Failure cause={trouble} role="alert" size="line" />}
        lineWraps={trouble !== undefined}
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
