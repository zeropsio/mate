import { Link } from "@tanstack/react-router";
import { agoWords } from "@t3tools/shared/timeWords";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";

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
import { List } from "~/components/ui/list";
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
import { useNowMs } from "~/zerops/useNowMs";

import {
  addAccessKey,
  projectAccessPanel,
  type AccessFacts,
  type AccessPanel,
} from "./access.logic";
import { StageAccess } from "./StageAccess";

type People = Extract<AccessPanel["people"], { readonly kind: "ready" }>;
type RequestActions = Pick<
  ReturnType<typeof import("~/zerops/useReadAccessRequests").useReadAccessRequests>,
  "busy" | "troubles" | "grant" | "decline"
>;

interface GrantActions {
  readonly changeGrant: (row: AccessRow, projectId: string, choice: CellChoice) => void;
  readonly addAccess: (projectId: string, picks: ReadonlyArray<AccessPick>) => void;
  readonly saving: ReadonlySet<string>;
  readonly troubles: Readonly<Record<string, string>>;
}

export function AccessView({
  facts,
  organization,
  gitStages,
  grantActions,
  requestActions,
  onContinue,
  onDelete,
  onMerging,
}: {
  readonly facts: AccessFacts;
  readonly organization: string | undefined;
  readonly gitStages: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly grantActions?: GrantActions;
  readonly requestActions?: RequestActions;
  readonly onContinue?: (id: string) => Promise<void>;
  readonly onDelete?: (id: string) => Promise<void>;
  readonly onMerging?: () => void;
}) {
  const panel = projectAccessPanel(facts, {
    grants: grantActions !== undefined,
    requests: requestActions !== undefined,
    merging: onMerging !== undefined,
  });
  const { people, requests } = panel;
  const now = useNowMs(false);
  const grantDetails = (
    <>
      {gitStages.map(({ id, label }) => (
        <StageAccess
          access={facts.access.stages[id]}
          expandable={panel.canManage}
          key={id}
          label={label}
        />
      ))}
      {panel.changes.length === 0 ? null : (
        <List aria-label="Access changes" render={<ul />}>
          {panel.changes.map(({ operation, person }) => (
            <li className="grid gap-1 py-2" key={operation.id}>
              {person === undefined ? null : <Text variant="heading">{person.name}</Text>}
              <AccessOperationRow
                address={person?.email ?? null}
                operation={operation}
                {...(panel.canRecover && onContinue !== undefined ? { onContinue } : {})}
                {...(panel.canRecover && onDelete !== undefined ? { onDelete } : {})}
              />
            </li>
          ))}
        </List>
      )}
    </>
  );

  return (
    <div className={cn(PAGE_TAB_BODY, "@container")} data-part="project-access">
      {panel.requestFailure === undefined ? null : (
        <Failure cause={panel.requestFailure} size="line" />
      )}
      {requests.length === 0 ? null : (
        <Section count={requests.length} title="Asking for access">
          <Card size="rows" tone="attention">
            <List render={<ul />}>
              {requests.map(({ request, person, place, canGrant, canDecline, granting }) => {
                const name = person?.name ?? "Someone";
                const busy = requestActions?.busy.has(request.id) === true;
                const trouble = requestActions?.troubles[request.id];
                return (
                  <li key={request.id}>
                    <Row
                      control={
                        canDecline || canGrant ? (
                          <>
                            {canDecline && requestActions ? (
                              <Button
                                disabled={busy}
                                onClick={() => requestActions.decline(request)}
                                size="sm"
                                variant="ghost"
                              >
                                Decline
                              </Button>
                            ) : null}
                            {canGrant && requestActions ? (
                              <Button
                                disabled={busy || granting}
                                onClick={() => requestActions.grant(request)}
                                size="sm"
                                variant="secondary"
                              >
                                Let them read
                              </Button>
                            ) : null}
                          </>
                        ) : null
                      }
                      lead={<PersonAvatar name={name} picture={person?.avatarUrl} size={32} />}
                      line={
                        <>
                          Asks to read {place ?? "a place in this project"} ·{" "}
                          <time dateTime={request.askedAt}>
                            {agoWords(request.askedAt, now, { style: "compact" })}
                          </time>
                        </>
                      }
                      lineWraps
                      size="md"
                      title={name}
                    />
                    {trouble === undefined ? null : <Failure cause={trouble} size="line" />}
                  </li>
                );
              })}
            </List>
          </Card>
        </Section>
      )}

      <Section
        count={people.kind === "ready" ? people.count : undefined}
        line={panel.readOnlyLine}
        title="People"
      >
        {people.kind === "reading" ? (
          <Loading count={3} label="Who has access" shape="rows" />
        ) : people.kind === "unreadable" ? (
          <Failure cause={people.line} size="line" />
        ) : people.roles.length === 0 ? null : (
          <Card size="rows">
            <List render={<ul />}>
              {people.roles.map(({ role, title, line, people: members }) => (
                <Row
                  control={<PersonAvatarStack people={members} shown={4} />}
                  controlStays
                  key={role}
                  line={line}
                  lineWraps
                  render={<li />}
                  size="md"
                  title={`${members.length} ${title}`}
                />
              ))}
            </List>
          </Card>
        )}
        <Text className="px-1" render={<p />} variant="remark">
          Roles and invitations belong to {organization ?? "your organization"}:{" "}
          <Link className="text-foreground underline-offset-2 hover:underline" to="/settings/team">
            Team
          </Link>
        </Text>
      </Section>

      {people.kind === "ready" ? (
        <Grants
          people={people}
          organization={organization}
          actions={grantActions}
          activeChanges={panel.activeChanges}
        >
          {grantDetails}
        </Grants>
      ) : (
        grantDetails
      )}

      <Section title="Merging">
        <Card size="rows">
          <Row
            control={
              panel.merging.canChange ? (
                <Button onClick={onMerging} size="sm" variant="secondary">
                  Change
                </Button>
              ) : null
            }
            line={
              panel.merging.line ?? (
                <Skeleton aria-label="Reading merge permissions" className="h-4 w-32" />
              )
            }
            lineWraps
            size="sm"
            title="Who merges and releases"
          />
        </Card>
      </Section>
    </div>
  );
}

function Grants({
  people,
  organization,
  actions,
  activeChanges,
  children,
}: {
  readonly people: People;
  readonly organization: string | undefined;
  readonly actions: GrantActions | undefined;
  readonly activeChanges: ReadonlySet<string>;
  readonly children: React.ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  const give =
    people.giveAccessAt === null ? null : (
      <Button onClick={() => setAdding(true)} size="sm" variant="secondary">
        Give access
      </Button>
    );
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
      action={people.giveAccessAt === "header" ? give : undefined}
      actionWraps
      count={people.grantCount || undefined}
      line="Developers reach a place or a Mate here only when someone gives it to them."
      title="By a grant"
    >
      {people.empty ? (
        <Card size="rows" variant="slot">
          <Row
            control={give}
            line={`${people.developersWithoutGrants} ${people.developersWithoutGrants === 1 ? "Developer" : "Developers"} in ${organization ?? "your organization"} ${people.developersWithoutGrants === 1 ? "has" : "have"} none here`}
            lineWraps
            size="sm"
            title="No grants"
          />
        </Card>
      ) : people.grants.length === 0 ? null : (
        <Card size="rows">
          <List render={<ul />}>
            {people.grants.map(grantRow)}
            {people.more.length === 0 ? null : people.canOpenMore ? (
              <Collapsible render={<li />}>
                <Row
                  control={
                    <PersonAvatarStack people={people.more.map(({ person }) => person)} shown={3} />
                  }
                  meta={<DisclosureMark />}
                  pressable
                  render={<CollapsibleTrigger className="group w-full" />}
                  size="md"
                  title={`${people.more.length} more`}
                />
                <CollapsiblePanel>
                  <List edges="top" render={<ul />}>
                    {people.more.map(grantRow)}
                  </List>
                </CollapsiblePanel>
              </Collapsible>
            ) : (
              <Row
                control={
                  <PersonAvatarStack people={people.more.map(({ person }) => person)} shown={3} />
                }
                render={<li />}
                size="md"
                title={`${people.more.length} more`}
              />
            )}
          </List>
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
      {Object.entries(actions?.troubles ?? {}).map(([key, trouble]) => (
        <Failure cause={trouble} key={key} size="line" />
      ))}
      {children}
      {adding && actions && people.giveAccessAt !== null ? (
        <GiveAccessDialog
          actions={actions}
          additions={people.additions}
          close={() => setAdding(false)}
        />
      ) : null}
    </Section>
  );
}

function DisclosureMark() {
  return <ChevronRightIcon aria-hidden="true" className="size-4 group-aria-expanded:rotate-90" />;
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
  const { person, places, line, editable } = grant;
  const row = {
    badges: person.you ? <Badge>You</Badge> : person.pending ? <Badge>Invited</Badge> : null,
    lead: <PersonAvatar name={person.name} picture={person.avatarUrl} size={32} />,
    line,
    lineWraps: true,
    size: "md",
    title: person.name,
  } as const;

  if (!editable || actions === undefined) return <Row {...row} render={<li />} />;
  return (
    <Collapsible render={<li />}>
      <Row
        {...row}
        meta={<DisclosureMark />}
        pressable
        render={<CollapsibleTrigger className="group w-full" />}
      />
      <CollapsiblePanel>
        <dl className="grid gap-1 pb-2 ps-12 pe-2">
          {places.map(({ column, level, edit }) => (
            <div
              className="flex min-w-0 flex-wrap items-center justify-between gap-x-2"
              key={column.projectId}
            >
              <Text render={<dt />} variant="remark">
                {column.label}
              </Text>
              <dd>
                {edit === null ? (
                  <Text variant="remark">{level}</Text>
                ) : (
                  <ProjectGrantCell
                    busy={
                      actions.saving.has(cellKey(person, column.projectId)) ||
                      (person.userId !== undefined && activeChanges.has(person.userId))
                    }
                    cell={edit}
                    column={column}
                    onChoose={(choice) => actions.changeGrant(person, column.projectId, choice)}
                    row={person}
                  />
                )}
              </dd>
            </div>
          ))}
        </dl>
      </CollapsiblePanel>
    </Collapsible>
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
