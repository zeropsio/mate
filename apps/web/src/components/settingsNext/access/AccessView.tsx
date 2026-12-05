import type { AccessOperationRow as Operation, ReadAccessRead } from "@t3tools/client-runtime/data";
import type { ZeropsMateFaceTag } from "@t3tools/shared/mateFaces";
import { agoWords } from "@t3tools/shared/timeWords";
import { ChevronDownIcon } from "lucide-react";

import { AccessOperationRow } from "~/components/settings/AccessOperationRow";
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
import {
  CELL_WORDS,
  rowSummary,
  type AccessRow,
  type AccessTableView,
  type CellLevel,
} from "~/components/zerops/projects/accessTable.logic";

import { accessActivity } from "./access.logic";

type Faces = Readonly<Record<string, ZeropsMateFaceTag | undefined>>;
type Granted = Extract<AccessTableView, { readonly kind: "table" }>;

export function AccessView({
  changes,
  faces,
  gitStage,
  grants,
  groupId,
  onContinue,
  onDelete,
  projectIds,
  requests,
}: {
  readonly changes: ReadonlyArray<Operation>;
  readonly faces: Faces;
  readonly gitStage: boolean | undefined;
  readonly grants: AccessTableView;
  readonly groupId: string;
  readonly onContinue?: (id: string) => Promise<void>;
  readonly onDelete?: (id: string) => Promise<void>;
  readonly projectIds: ReadonlyArray<string>;
  readonly requests: ReadAccessRead;
}) {
  const activity = accessActivity({ appId: groupId, projectIds }, requests, changes);
  const people = new Map(
    grants.kind === "table"
      ? [...grants.rows, ...grants.candidates].map((person) => [person.userId, person])
      : [],
  );
  const columns = grants.kind === "table" ? grants.columns : [];
  const now = Date.now();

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
                  </li>
                );
              })}
            </List>
          </Card>
        </section>
      ) : null}
      <section aria-label="People with access" className="grid min-w-0 gap-1">
        <SectionHeader level={3} size="panel" title="People with access" />
        {grants.kind === "reading" ? (
          <Loading count={3} label="Who has access" shape="rows" />
        ) : grants.kind === "unreadable" ? (
          <Failure cause={grants.line} size="line" />
        ) : (
          <AccessGrants faces={faces} grants={grants} />
        )}
        {gitStage === true ? (
          <Text render={<p />} variant="remark">
            Check the Stage repository for Git access.
          </Text>
        ) : null}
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
  faces,
  grants: { columns, rows },
}: {
  readonly faces: Faces;
  readonly grants: Granted;
}) {
  const partial = columns.some(({ unread }) => unread);
  if (rows.length === 0 && !partial)
    return <EmptyState size="line">No people have access to this project</EmptyState>;
  return (
    <>
      {rows.length > 0 ? (
        <Card className="@lg:hidden" size="rows" variant="flat">
          <List render={<ul />}>
            {rows.map((person) => (
              <Collapsible key={person.key} render={<li />}>
                <Row
                  className="group"
                  lead={<PersonAvatar name={person.name} picture={person.avatarUrl} size={24} />}
                  line={[personRole(person), rowSummary(person, columns)]
                    .filter(Boolean)
                    .join(" · ")}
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
                    {columns.map(({ label, projectId }, index) => (
                      <div
                        className="flex min-w-0 items-center justify-between gap-2"
                        key={projectId}
                      >
                        <Text render={<dt />} variant="remark">
                          {label}
                        </Text>
                        <dd>
                          <Grant level={person.cells[index]!.level} />
                        </dd>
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
                  {person.cells.map(({ level, projectId }) => (
                    <TableCell key={projectId}>
                      <Grant level={level} />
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
