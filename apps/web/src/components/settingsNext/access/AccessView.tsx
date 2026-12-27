import type { ProjectAccessRead } from "@t3tools/client-runtime/data/projections/project";
import type { ProjectPerson } from "@t3tools/client-runtime/zerops/projectPeople";
import { useMemo, type ReactNode } from "react";

import { AccessOperationRow } from "~/components/settings/AccessOperationRow";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { PersonAvatar } from "~/components/zerops/primitives/PersonAvatar";
import { PageBody } from "~/components/ui/page";
import {
  ADD_TROUBLE,
  ProjectAccessChips,
  type AccessChoice,
  type AccessPick,
} from "~/components/zerops/projects/ProjectAccessChips";

import { placeKey } from "./access.logic";

type People = Extract<ProjectAccessRead["people"], { readonly kind: "ready" }>;
type RequestActions = Pick<
  ReturnType<typeof import("~/zerops/useReadAccessRequests").useReadAccessRequests>,
  "busy" | "troubles" | "grant" | "decline" | "retry"
>;

interface GrantActions {
  /** A chip's menu choice on one place. */
  readonly onChoose: (projectId: string, person: ProjectPerson, choice: AccessChoice) => void;
  /** People added to one place. */
  readonly onAdd: (projectId: string, picks: ReadonlyArray<AccessPick>) => void;
  readonly onContinue: (id: string) => Promise<void>;
  readonly onDelete: (id: string) => Promise<void>;
  /** Presses being written now, and what a refusal said, by `placeKey`. */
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
    <PageBody data-part="project-access">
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
        {...(people.kind === "ready"
          ? { count: people.atLeast ? `at least ${String(people.count)}` : people.count }
          : {})}
        line={GRANT_RULE}
        title="Who can open it"
      >
        {people.kind === "reading" ? (
          <Card size="rows">
            <Loading count={2} label="Reading who can open it" />
          </Card>
        ) : people.kind === "unreadable" ? (
          <Failure cause={people.line} size="line" />
        ) : (
          <Places actions={grantActions} activeChanges={access.activeChanges} people={people} />
        )}
        {grantDetails}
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
    </PageBody>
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

/**
 * Who opens each place: one card, a section per place (Production, each Stage, each Mate), each
 * the same chip editor a Stage's *Who can open it* draws (`ProjectAccessChips`). A place's section
 * is anchored `#access-<projectId>`, where a place's own page links to change it.
 */
function Places({
  people,
  actions,
  activeChanges,
}: {
  readonly people: People;
  readonly actions: GrantActions | undefined;
  readonly activeChanges: ReadonlySet<string>;
}) {
  return (
    <Card size="sm">
      {people.places.map(({ projectId, label, view }) => (
        <PlaceChips
          actions={actions}
          activeChanges={activeChanges}
          key={projectId}
          label={label}
          projectId={projectId}
          view={view}
        />
      ))}
    </Card>
  );
}

function PlaceChips({
  projectId,
  label,
  view,
  actions,
  activeChanges,
}: {
  readonly projectId: string;
  readonly label: string;
  readonly view: People["places"][number]["view"];
  readonly actions: GrantActions | undefined;
  readonly activeChanges: ReadonlySet<string>;
}) {
  const saving = useMemo(() => {
    const held = new Set<string>();
    if (view.kind !== "people") return held;
    for (const { key, userId } of view.people)
      if (
        actions?.saving.has(placeKey(projectId, key)) === true ||
        (userId !== undefined && activeChanges.has(userId))
      )
        held.add(key);
    return held;
  }, [actions?.saving, activeChanges, projectId, view]);
  const troubles = useMemo(() => {
    const prefix = placeKey(projectId, "");
    return Object.fromEntries(
      Object.entries(actions?.troubles ?? {}).flatMap(([key, line]) =>
        key.startsWith(prefix) ? [[key.slice(prefix.length), line]] : [],
      ),
    );
  }, [actions?.troubles, projectId]);
  return (
    <ProjectAccessChips
      id={`access-${projectId}`}
      adding={actions?.saving.has(placeKey(projectId, ADD_TROUBLE)) === true}
      label={label}
      saving={saving}
      troubles={troubles}
      view={view}
      {...(actions === undefined
        ? {}
        : {
            onAdd: (picks: ReadonlyArray<AccessPick>) => actions.onAdd(projectId, picks),
            onChoose: (person: ProjectPerson, choice: AccessChoice) =>
              actions.onChoose(projectId, person, choice),
          })}
      // An owner or admin opens a person's own Team page from their chip.
      {...(view.kind === "people" && view.invite ? { personPage: LINKED } : {})}
    />
  );
}

const LINKED = () => true;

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
