import { Link } from "@tanstack/react-router";
import {
  activeAccessChangeTargets,
  type AccessOperationRow as Operation,
  type ReadAccessRead,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import type { ZeropsMateFaceTag } from "@t3tools/shared/mateFaces";
import { agoWords } from "@t3tools/shared/timeWords";
import { ChevronDownIcon } from "lucide-react";

import { AccessOperationRow } from "~/components/settings/AccessOperationRow";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { Text } from "~/components/ui/text";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PersonAvatar } from "~/components/zerops/primitives/PersonAvatar";
import { AddAccess, type AccessPick } from "~/components/zerops/projects/ProjectAccessChips";
import { cellKey, ProjectGrantCell } from "~/components/zerops/projects/ProjectAccessTable";
import { ReadAccessRequestActions } from "~/components/zerops/projects/ReadAccessRequestActions";
import {
  CELL_WORDS,
  rowSummary,
  type AccessCell,
  type AccessColumn,
  type AccessRow,
  type AccessTableView,
  type CellChoice,
  type CellLevel,
} from "~/components/zerops/projects/accessTable.logic";
import { useNowMs } from "~/zerops/useNowMs";

import { accessActivity, addAccessKey, offeredAdditions, offeredGrantCell } from "./access.logic";
import { StageAccess } from "./StageAccess";

type Faces = Readonly<Record<string, ZeropsMateFaceTag | undefined>>;
type Granted = Extract<AccessTableView, { readonly kind: "table" }>;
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
  access,
  changes,
  faces,
  gitStages,
  grantActions,
  grants,
  groupId,
  onContinue,
  onDelete,
  projectIds,
  requestActions,
  requests,
}: {
  readonly access: SettingsAccessRead;
  readonly changes: ReadonlyArray<Operation>;
  readonly faces: Faces;
  readonly gitStages: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly grantActions?: GrantActions;
  readonly grants: AccessTableView;
  readonly groupId: string;
  readonly onContinue?: (id: string) => Promise<void>;
  readonly onDelete?: (id: string) => Promise<void>;
  readonly projectIds: ReadonlyArray<string>;
  readonly requestActions?: RequestActions;
  readonly requests: ReadAccessRead;
}) {
  const activity = accessActivity({ appId: groupId, projectIds }, requests, changes);
  const people = new Map(
    grants.kind === "table"
      ? [...grants.rows, ...grants.candidates].map((person) => [person.userId, person])
      : [],
  );
  const columns = grants.kind === "table" ? grants.columns : [];
  const activeChanges = activeAccessChangeTargets(changes);
  const now = useNowMs(false);

  return (
    <div className="@container grid min-w-0 gap-4" data-part="project-access">
      <SectionHeader title="Access" />
      {requests.state === "failed" ? <Failure cause={requests.words} size="line" /> : null}
      {activity.requests.length > 0 ? (
        <section aria-label="Read access requests" className="grid min-w-0 gap-1">
          <SectionHeader level={3} size="panel" title="Read access requests" />
          <Card size="rows" variant="flat">
            <List render={<ul />}>
              {activity.requests.map((request) => {
                const person = people.get(request.userId);
                const place = columns.find(({ projectId }) => projectId === request.projectId);
                const granting = activity.changes.some(
                  ({ kind, userId, projectIds }) =>
                    kind === "readAccess" &&
                    userId === request.userId &&
                    projectIds?.includes(request.projectId) === true,
                );
                const trouble = requestActions?.troubles[request.id];
                return (
                  <li
                    className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-2 py-2"
                    key={request.id}
                  >
                    <Text variant="heading">
                      {person?.name ?? "Someone"} asks for read access to{" "}
                      {place?.label ?? "a place in this project"}
                    </Text>
                    <Text render={<time dateTime={request.askedAt} />} variant="meta">
                      {agoWords(request.askedAt, now, { style: "compact" })}
                    </Text>
                    {requestActions === undefined ? null : (
                      <ReadAccessRequestActions
                        busy={requestActions.busy.has(request.id)}
                        granting={granting}
                        onDecline={requestActions.decline}
                        onGrant={requestActions.grant}
                        request={request}
                      />
                    )}
                    {trouble === undefined ? null : <Failure cause={trouble} size="line" />}
                  </li>
                );
              })}
            </List>
          </Card>
        </section>
      ) : null}
      <section aria-label="People with access" className="grid min-w-0 gap-1">
        <SectionHeader level={3} size="panel" title="People with access" />
        {access.organization.state === "known" && access.organization.may.invite ? (
          <div>
            <Button
              render={
                <Link
                  params={{ groupId }}
                  search={{ setup: "people", invite: true }}
                  to="/group/$groupId/settings"
                />
              }
              size="sm"
              variant="secondary"
            >
              Invite someone
            </Button>
          </div>
        ) : null}
        {access.organization.state === "failed" ? (
          <Failure cause={access.organization.words} size="line" />
        ) : null}
        {grants.kind === "reading" ? (
          <Loading count={3} label="Who has access" shape="rows" />
        ) : grants.kind === "unreadable" ? (
          <Failure cause={grants.line} size="line" />
        ) : (
          <AccessGrants
            actions={grantActions}
            activeChanges={activeChanges}
            faces={faces}
            grants={grants}
            offers={access.projects}
          />
        )}
        {gitStages.map(({ id, label }) => (
          <StageAccess access={access.stages[id]} key={id} label={label} />
        ))}
      </section>
      {activity.changes.length > 0 ? (
        <section aria-label="Access changes" className="grid min-w-0 gap-1">
          <SectionHeader level={3} size="panel" title="Access changes" />
          <List render={<ul />}>
            {activity.changes.map((change) => {
              const person = change.userId === null ? undefined : people.get(change.userId);
              return (
                <li className="grid gap-1 py-2" key={change.id}>
                  {person === undefined ? null : <Text variant="heading">{person.name}</Text>}
                  <AccessOperationRow
                    address={person?.email ?? null}
                    operation={change}
                    {...(onContinue === undefined ? {} : { onContinue })}
                    {...(onDelete === undefined ? {} : { onDelete })}
                  />
                </li>
              );
            })}
          </List>
        </section>
      ) : null}
    </div>
  );
}

function AccessGrants({
  actions,
  activeChanges,
  faces,
  grants,
  offers,
}: {
  readonly actions: GrantActions | undefined;
  readonly activeChanges: ReadonlySet<string>;
  readonly faces: Faces;
  readonly grants: Granted;
  readonly offers: SettingsAccessRead["projects"];
}) {
  const { columns, rows } = grants;
  const partial = columns.some(({ unread }) => unread);
  const additions = actions === undefined ? [] : offeredAdditions(grants, offers);
  const grant = (person: AccessRow, column: AccessColumn, cell: AccessCell) => {
    const offered = offeredGrantCell(person, cell, offers[column.projectId]);
    if (actions === undefined || offered === null) return <Grant level={cell.level} />;
    return (
      <ProjectGrantCell
        busy={
          actions.saving.has(cellKey(person, column.projectId)) ||
          (person.userId !== undefined && activeChanges.has(person.userId))
        }
        cell={offered}
        column={column}
        onChoose={(choice) => actions.changeGrant(person, column.projectId, choice)}
        row={person}
      />
    );
  };
  return (
    <>
      {rows.length === 0 && !partial ? (
        <EmptyState size="line">No people have access to this project</EmptyState>
      ) : null}
      {rows.length > 0 ? (
        <Card className="min-w-0 wrap-anywhere @lg:hidden" size="rows" variant="flat">
          <List render={<ul />}>
            {rows.map((person) => (
              <Collapsible key={person.key} render={<li />}>
                <Row
                  className="group"
                  lead={<PersonAvatar name={person.name} picture={person.avatarUrl} size={24} />}
                  line={[personRole(person), rowSummary(person, columns)]
                    .filter(Boolean)
                    .join(" · ")}
                  lineWraps
                  meta={
                    <ChevronDownIcon
                      aria-hidden="true"
                      className="size-4 group-aria-expanded:rotate-180"
                    />
                  }
                  pressable
                  render={<CollapsibleTrigger />}
                  size="sm"
                  title={personName(person)}
                />
                <CollapsiblePanel>
                  <dl className="grid gap-1 pb-2 ps-10 pe-2">
                    {columns.map((column, index) => (
                      <div
                        className="flex min-w-0 items-center justify-between gap-2"
                        key={column.projectId}
                      >
                        <Text render={<dt />} variant="remark">
                          {column.label}
                        </Text>
                        <dd>{grant(person, column, person.cells[index]!)}</dd>
                      </div>
                    ))}
                  </dl>
                </CollapsiblePanel>
              </Collapsible>
            ))}
          </List>
        </Card>
      ) : null}
      {rows.length > 0 ? (
        <Card className="hidden min-w-0 @lg:block" variant="flat">
          <Table aria-label="People with access" size="md">
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-36" scope="col" sticky>
                  Person
                </TableHead>
                {columns.map(({ label, projectId }) => {
                  const face = faces[projectId];
                  return (
                    <TableHead key={projectId} scope="col">
                      <span className="flex items-center gap-1.5">
                        {face?.tint === undefined ? null : (
                          <MateFace shape={face.shape} size={16} state="idle" tint={face.tint} />
                        )}
                        {label}
                      </span>
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((person) => (
                <TableRow key={person.key}>
                  <TableHead scope="row" sticky>
                    <span className="flex items-center gap-2">
                      <PersonAvatar name={person.name} picture={person.avatarUrl} size={24} />
                      <span className="grid min-w-0">
                        <Text variant="heading">{personName(person)}</Text>
                        <Text variant="meta">{personRole(person)}</Text>
                      </span>
                    </span>
                  </TableHead>
                  {columns.map((column, index) => (
                    <TableCell key={column.projectId}>
                      {grant(person, column, person.cells[index]!)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : null}
      {partial ? (
        <Text render={<p />} variant="remark">
          Access is unknown for some places.
        </Text>
      ) : null}
      {actions === undefined
        ? null
        : additions.map(({ column, candidates }) => (
            <div className="flex flex-wrap items-center gap-1" key={column.projectId}>
              <Text variant="remark">{column.label}</Text>
              <AddAccess
                adding={actions.saving.has(addAccessKey(column.projectId))}
                candidates={candidates}
                empty="No people are available to add."
                label={`Add access to ${column.label}`}
                onAdd={(picks) => actions.addAccess(column.projectId, picks)}
              />
            </div>
          ))}
      {columns.map((column) => {
        const offer = offers[column.projectId];
        return offer?.state === "failed" ? (
          <Failure cause={`${column.label} · ${offer.words}`} key={column.projectId} size="line" />
        ) : null;
      })}
      {Object.entries(actions?.troubles ?? {}).map(([key, trouble]) => (
        <Failure cause={trouble} key={key} size="line" />
      ))}
    </>
  );
}

const personName = (person: AccessRow) => (person.you ? `${person.name} (you)` : person.name);
const personRole = (person: AccessRow) =>
  person.pending ? `${person.role} · Invited` : person.role;

function Grant({ level }: { readonly level: CellLevel }) {
  return level === "none" ? (
    <Text aria-label="No access" variant="meta">
      —
    </Text>
  ) : (
    <Text variant={level === "unknown" ? "meta" : "heading"}>{CELL_WORDS[level]}</Text>
  );
}
