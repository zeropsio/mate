/**
 * One person's own page on the team, as legacy Zerops draws it: their face, name and e-mail; their
 * role — four cards, *Advanced*, *Update user* waiting until something changed; their *Project
 * access* — the projects whose own level differs from what their role gives, as chips, *Set custom
 * accesses* to add more, *Save project access*; and the *Danger zone*, which takes them off the
 * team — or withdraws an invitation — after asking.
 *
 * Who may: an organization owner changes anyone but their own role; an admin changes developers,
 * guests and anyone below admin, and their own project access; everyone else reads the page with
 * no control. Each press starts the change at HQ, which runs it whatever becomes of this tab, waits
 * for HQ's answer and says a refusal under it; the change's row under their name says how it goes
 * (`AccessOperationRow`). A person Zerops names no account of can't be changed from here.
 */
import { ConfirmDialog } from "~/components/ConfirmDialog";
import { useNavigate } from "@tanstack/react-router";
import {
  activeAccessChangeTargets,
  type AccessOperationRow as AccessOperation,
} from "@t3tools/client-runtime/data";
import type { OrgMembership } from "@t3tools/client-runtime/zerops/teamRoles";
import { mayChangeAccess } from "@t3tools/client-runtime/zerops/projectAccess";
import { Trash2Icon } from "lucide-react";
import { useMemo, useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "../ui/button";
import { PageHeader } from "../ui/page-header";
import { PersonAvatar } from "../zerops/primitives";
import { selfLowerWords } from "@t3tools/client-runtime/zerops/projectPeople";
import { AccessOperationRow } from "./AccessOperationRow";
import { MemberProjectAccess } from "./MemberProjectAccess";
import { SettingsGroup, SettingsPageContainer, SettingsRow } from "./settingsLayout";
import { TeamRoleEditor } from "./TeamRoleEditor";
import {
  draftOf,
  editedAccess,
  hiddenAsAdminLine,
  membershipChanged,
  NO_EDITS,
  pickerLevels,
  projectChips,
  protectedMates,
  refusedAccess,
  showsSent,
  withChoice,
  withAccessEdits,
  withPicks,
  type AccessDraft,
  type AccessEdits,
  type AccessProject,
  type SentAccess,
} from "./teamMember.logic";
import {
  ACCESS_CHANGES_REFUSED,
  NO_ACCOUNT_LINE,
  teamMemberChange,
  type TeamMemberPress,
  type TeamRemoval,
  type TeamPerson,
  type TeamView,
} from "./teamSettings.logic";
import { Failure } from "../ui/failure";
import { Loading } from "../ui/loading";
import { useTeam } from "./useTeam";
import { MemberTakeOverView } from "./MemberTakeOver";
import { useMemberTakeOver } from "../../zerops/useMemberTakeOver";
import { EmptyState } from "../ui/empty";
import { Card } from "../ui/card";
import { Crumbs, type Crumb } from "../zerops/system/Crumbs";
import { failureWords } from "@t3tools/shared/failureWords";

type Confirmation = {
  readonly change: TeamRemoval;
  readonly name: string;
  readonly end: "withdraw" | "remove";
};

/** What the page asks HQ to start; each rejects with what to tell the person. */
interface TeamMemberActions {
  readonly updateMembership: (membership: OrgMembership) => Promise<void>;
  readonly saveAccess: (changes: ReturnType<typeof editedAccess>) => Promise<void>;
  readonly remove: (change: TeamRemoval) => Promise<void>;
  /** Continue on the person's access change, and its *Dismiss* or *Cancel the change*. */
  readonly continueChange: (id: string) => Promise<void>;
  readonly deleteChange: (id: string) => Promise<void>;
}

const messageOf = (cause: unknown) => failureWords(cause, "Zerops didn't take the change.");

const NO_OPERATIONS: ReadonlyArray<AccessOperation> = [];

/** One press: pending until Zerops answered, its refusal said under it. */
function usePress() {
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const press = (run: () => Promise<void>, then?: () => void) => {
    setPending(true);
    setTrouble(null);
    run()
      .then(then, (cause: unknown) => setTrouble(messageOf(cause)))
      .finally(() => setPending(false));
  };
  return { pending, trouble, press };
}

/** If HQ refuses the start, the latest choice still applies to the grant the person first saw. */
function restoreAccessEdits(sent: AccessEdits, later: AccessEdits): AccessEdits {
  const restored = { ...sent };
  for (const [id, edit] of Object.entries(later)) {
    const from = sent[id] === undefined ? edit.from : sent[id].from;
    if (edit.to === from) delete restored[id];
    else restored[id] = { from, to: edit.to };
  }
  return restored;
}

/** HQ stopped or gave up what was sent: later choices apply to the grants from before it again. */
function editsWithoutSent(edits: AccessEdits, { draft, before }: SentAccess): AccessEdits {
  if (before === null) return edits;
  return Object.fromEntries(
    Object.entries(edits).flatMap(([id, { from, to }]) => {
      const was = from === (draft[id] ?? null) ? (before[id] ?? null) : from;
      return to === was ? [] : [[id, { from: was, to }]];
    }),
  );
}

/** The page drawn from what is known of the person; the drafts are its own. */
function MemberEditor({
  asking,
  setAsking,
  person,
  viewerRole,
  grants,
  grantsUnread,
  onGrantsAgain,
  projects,
  organizationName,
  actions,
  onRemoved,
  takeOver,
  initialPickerOpen,
  operations = NO_OPERATIONS,
  projectAccess,
  trail,
}: {
  readonly asking: Confirmation | null;
  readonly setAsking: (value: Confirmation | null) => void;
  readonly person: TeamPerson;
  readonly viewerRole: string | undefined;
  /** Their own level on each project; `null` while it is read. */
  readonly grants: AccessDraft | null;
  /** Why their grants could not be read, when the read failed or was refused with none held. */
  readonly grantsUnread?: string;
  /** The person's *Try again* where that read failed; absent where Zerops refused it. */
  readonly onGrantsAgain?: () => void;
  readonly projects: ReadonlyArray<AccessProject>;
  readonly organizationName: string;
  /** Absent: nothing is changed from here. */
  readonly actions?: TeamMemberActions;
  readonly onRemoved?: () => void;
  /** What the member made that keeps Zerops refusing their removal, shown above the Danger zone. */
  readonly takeOver?: ComponentProps<typeof MemberTakeOverView>;
  readonly initialPickerOpen: boolean;
  /** The viewer's access changes for this person, as HQ shows them. */
  readonly operations?: ReadonlyArray<AccessOperation>;
  /** Another layout for the person's read-only project access. */
  readonly projectAccess?: ((person: TeamPerson) => ReactNode) | undefined;
  /** The way back up, ending at the person: none where the page is drawn inside another. */
  readonly trail?: ((name: string) => ReadonlyArray<Crumb>) | undefined;
}) {
  // HQ changes a person by their Zerops account: one Zerops doesn't name can't be changed.
  const unnamed = person.userId === undefined;
  const roleEditable = actions !== undefined && person.change !== null;
  const memberRole = person.membership.roleCode;
  const accessEditable =
    projectAccess === undefined &&
    actions !== undefined &&
    mayChangeAccess({ viewerRole, memberRole, self: person.you });

  const [membership, setMembership] = useState(person.membership);
  const role = usePress();
  const [edits, setEdits] = useState(NO_EDITS);
  // What was saved, held on screen until their grants are read again: a page never paints a
  // list it takes back, unless HQ stopped the change. It is held from the press, so a choice made
  // while HQ has not answered starts from the level on screen and is kept for the next save.
  const [sentAccess, setSentAccess] = useState<SentAccess | null>(null);
  const refused = refusedAccess(operations);
  const held = sentAccess !== null && showsSent(sentAccess, grants, refused) ? sentAccess : null;
  if (sentAccess !== null && held === null) {
    setSentAccess(null);
    if (grants === sentAccess.before) setEdits(editsWithoutSent(edits, sentAccess));
  }
  const saved = grants ?? {};
  const base = held?.draft ?? saved;
  const shownDraft = withAccessEdits(base, edits);
  const access = usePress();
  const owned = protectedMates(projects, person.userId, base, memberRole);
  const changes = editedAccess(base, edits, owned);
  const staysHidden = hiddenAsAdminLine({
    from: memberRole,
    to: membership.roleCode,
    held: base,
    projects,
  });
  const [askingSelf, setAskingSelf] = useState(false);
  const removal = usePress();
  const offer = person.change?.removal;
  const change = typeof offer === "object" ? offer : null;
  const sending = role.pending || access.pending || removal.pending;
  const busy =
    unnamed ||
    activeAccessChangeTargets(operations, sending ? [person.userId] : []).has(person.userId);
  const saveDisabled = busy || changes.length === 0;

  const chips =
    projectAccess === undefined
      ? projectChips({
          owned,
          userId: person.userId,
          draft: shownDraft,
          saved: base,
          projects,
          memberRole,
          viewerRole,
          editable: accessEditable,
          self: person.you,
        })
      : [];
  const candidates = projects.filter(
    ({ projectId }) => !owned.has(projectId) && shownDraft[projectId] === undefined,
  );
  const lowersSelf =
    person.you &&
    changes.some(({ roleCode }) => roleCode === "READ_ONLY" || roleCode === "NO_ACCESS");
  const saveAccess = () => {
    setSentAccess({ draft: shownDraft, before: grants, refused });
    setEdits(NO_EDITS);
    access.press(async () => {
      try {
        await actions?.saveAccess(changes);
      } catch (cause) {
        setSentAccess(held);
        setEdits((later) => restoreAccessEdits(edits, later));
        throw cause;
      }
    });
  };
  /** *Cancel the change* leaves nothing for HQ to say about it, so the page itself stops holding it. */
  const deleteChange = async (id: string) => {
    await actions?.deleteChange(id);
    const change = operations.find((operation) => operation.id === id);
    if (sentAccess === null || change?.kind !== "projects" || refused.includes(id)) return;
    setSentAccess(null);
    setEdits((later) => editsWithoutSent(later, sentAccess));
  };
  const end = person.change?.end ?? (person.pending ? "withdraw" : "remove");
  const intent = asking?.end ?? end;
  const name = asking?.name ?? person.name;
  const selfWords = selfLowerWords(viewerRole);

  return (
    <div className="grid w-full gap-12" data-zerops-surface="team-member">
      <PageHeader
        lead={<PersonAvatar name={person.name} picture={person.avatarUrl} size={64} />}
        // A page under Team: its way back is the trail's first step.
        trail={trail === undefined ? undefined : <Crumbs trail={trail(person.name)} />}
        line={
          [
            ...(person.email === null || person.email === person.name ? [] : [person.email]),
            ...(person.pending ? ["Invited · not joined yet"] : []),
          ].join(" · ") || undefined
        }
        title={person.name}
      />
      {operations.map((operation) => (
        <AccessOperationRow
          address={person.email}
          key={operation.id}
          operation={operation}
          {...(actions === undefined
            ? {}
            : { onContinue: actions.continueChange, onDelete: deleteChange })}
        />
      ))}
      {unnamed && (roleEditable || accessEditable) ? (
        <Failure cause={NO_ACCOUNT_LINE} data-part="unnamed" size="line" />
      ) : null}

      <section aria-label="Role" className="grid gap-3.5">
        <TeamRoleEditor
          editable={roleEditable}
          editorRole={viewerRole}
          held={person.membership}
          onChange={setMembership}
          value={membership}
        />
        {staysHidden === null ? null : (
          <p className="text-callout text-muted-foreground" data-part="stays-hidden">
            {staysHidden}
          </p>
        )}
        {roleEditable ? (
          <div className="flex items-center justify-end gap-2">
            {role.trouble === null ? null : (
              <Failure className="me-auto" cause={role.trouble} role="alert" size="line" />
            )}
            <Button
              aria-busy={role.pending || undefined}
              disabled={busy || !membershipChanged(person.membership, membership)}
              onClick={() => role.press(() => actions.updateMembership(membership))}
            >
              {role.pending ? "Updating…" : "Update user"}
            </Button>
          </div>
        ) : null}
      </section>

      <section aria-label="Project access" className="grid gap-3.5">
        {projectAccess !== undefined && (person.reach !== null || grants !== null) ? (
          projectAccess(person)
        ) : grants === null && held === null ? (
          grantsUnread === undefined ? (
            <Loading height={112} label="Their projects" shape="area" />
          ) : (
            <Failure
              action={
                onGrantsAgain === undefined ? undefined : (
                  <Button onClick={onGrantsAgain} size="sm" variant="secondary">
                    Try again
                  </Button>
                )
              }
              cause={grantsUnread}
            />
          )
        ) : (
          <MemberProjectAccess
            memberRole={memberRole}
            createsProjects={person.membership.canCreateProjects}
            viewerGives={accessEditable}
            candidates={candidates}
            chips={chips}
            editable={accessEditable}
            initialPickerOpen={initialPickerOpen}
            levels={pickerLevels(memberRole)}
            onAdd={(picks) => setEdits((now) => withPicks(now, base, picks))}
            onChoose={(projectId, choice) =>
              setEdits((now) => withChoice(now, base, projectId, choice))
            }
          />
        )}
        {projectAccess === undefined && grants !== null && chips.length === 0 && !accessEditable ? (
          <EmptyState size="row">Every project as their role gives it.</EmptyState>
        ) : null}
        {accessEditable ? (
          <div className="flex items-center justify-end gap-2">
            {access.trouble === null ? null : (
              <Failure className="me-auto" cause={access.trouble} role="alert" size="line" />
            )}
            <Button
              aria-busy={access.pending || undefined}
              disabled={saveDisabled}
              onClick={() => (lowersSelf ? setAskingSelf(true) : saveAccess())}
            >
              {access.pending ? "Saving…" : "Save project access"}
            </Button>
          </div>
        ) : null}
      </section>

      {roleEditable ? (
        <>
          {end === "remove" && takeOver !== undefined ? <MemberTakeOverView {...takeOver} /> : null}
          <SettingsGroup title="Danger zone">
            <SettingsRow
              control={
                <Button
                  aria-busy={removal.pending || undefined}
                  disabled={busy || change === null}
                  onClick={() => {
                    if (change !== null) setAsking({ change, name: person.name, end });
                  }}
                  size="sm"
                  variant="destructive"
                >
                  <Trash2Icon aria-hidden="true" />
                  {end === "withdraw" ? "Withdraw" : "Remove"}
                </Button>
              }
              description={
                offer === "failed" && !unnamed && grantsUnread === undefined ? (
                  <Failure
                    cause="Couldn't read their full access from Zerops. Reload the page and try again."
                    size="line"
                  />
                ) : offer === "reading" ? (
                  ACCESS_CHANGES_REFUSED.unread
                ) : removal.trouble === null ? (
                  end === "withdraw" ? (
                    "The invitation stops working at once; you can invite them again later."
                  ) : (
                    `They lose access to every project in ${organizationName} at once. Their Mates stay in the organization.`
                  )
                ) : (
                  <Failure cause={removal.trouble} role="alert" size="line" />
                )
              }
              title={end === "withdraw" ? "Withdraw invite" : `Remove from ${organizationName}`}
            />
          </SettingsGroup>
        </>
      ) : null}

      <ConfirmDialog
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        open={asking !== null && roleEditable}
        disabled={busy}
        title={
          intent === "withdraw"
            ? `Withdraw ${name}'s invitation?`
            : `Remove ${name} from ${organizationName}?`
        }
        description={
          intent === "withdraw"
            ? "Their invitation link stops working."
            : "They lose access to every project here, and their Mates stay in the organization."
        }
        confirm={intent === "withdraw" ? "Withdraw" : "Remove"}
        tone="destructive"
        onConfirm={() => {
          if (asking !== null && roleEditable && !busy)
            removal.press(() => actions.remove(asking.change), onRemoved);
        }}
      />

      <ConfirmDialog
        onOpenChange={setAskingSelf}
        open={askingSelf}
        disabled={saveDisabled}
        title={selfWords.title}
        description={selfWords.description}
        confirm="Give it up"
        tone="destructive"
        onConfirm={saveAccess}
      />
    </div>
  );
}

function TeamMemberView(props: Omit<ComponentProps<typeof MemberEditor>, "asking" | "setAsking">) {
  const [asking, setAsking] = useState<Confirmation | null>(null);
  return (
    <MemberEditor
      key={JSON.stringify(props.person.membership)}
      {...props}
      asking={asking}
      setAsking={setAsking}
    />
  );
}

type TeamMemberPageState =
  | Exclude<TeamView, { readonly kind: "people" }>
  | { readonly kind: "missing" }
  | { readonly kind: "member"; readonly detail: ComponentProps<typeof TeamMemberView> };

export function TeamMemberPageView({
  state,
  embedded,
}: {
  readonly state: TeamMemberPageState;
  readonly embedded?: boolean;
}) {
  const navigate = useNavigate();
  // On its own page the person stands under Team, whose step is the way back.
  const team: Crumb = { label: "Team", onClick: () => void navigate({ to: "/settings/team" }) };
  const trail = embedded ? undefined : (name: string) => [team, { label: name }];
  const content =
    state.kind === "member" ? (
      <TeamMemberView
        key={JSON.stringify([
          state.detail.person.key,
          state.detail.person.userId,
          state.detail.actions !== undefined && state.detail.person.change !== null,
        ])}
        {...state.detail}
        trail={trail}
      />
    ) : (
      <div className="grid gap-12">
        {embedded ? null : <Crumbs trail={[team]} />}
        {state.kind === "reading" ? (
          <Loading height={320} label="Who is on the team" shape="area" />
        ) : state.kind === "unreadable" ? (
          <Card>
            <Failure cause={state.line} />
          </Card>
        ) : (
          <Card>
            <EmptyState>They're no longer on the team.</EmptyState>
          </Card>
        )}
      </div>
    );
  return embedded ? content : <SettingsPageContainer>{content}</SettingsPageContainer>;
}

/** Settings → Team → one person. */
export function TeamMemberPage({ clientUserId }: { readonly clientUserId: string }) {
  const navigate = useNavigate();
  return (
    <TeamMember
      clientUserId={clientUserId}
      onRemoved={() => void navigate({ to: "/settings/team" })}
    />
  );
}

function TeamMember({
  clientUserId,
  embedded = false,
  onRemoved,
  projectAccess,
}: {
  readonly clientUserId: string;
  readonly embedded?: boolean;
  readonly onRemoved: () => void;
  readonly projectAccess?: ComponentProps<typeof TeamMemberView>["projectAccess"];
}) {
  const ids = useMemo(() => [clientUserId], [clientUserId]);
  const team = useTeam(ids);
  const { view, clientId, startAccessChange } = team;
  const person =
    view.kind === "people" ? view.people.find(({ key }) => key === clientUserId) : null;
  const read = team.grants[clientUserId];
  // A read held from before stands while it is read again.
  const value = read?.value;
  // One object per read: the page tells a read-back from the read a save started from.
  const grants = useMemo(() => (value === undefined ? null : draftOf(value)), [value]);
  // A refused or failed read with nothing held says so; reading forever would be a lie.
  const grantsUnread =
    value !== undefined || read === undefined
      ? undefined
      : read.refused
        ? "Zerops didn't let you read their project access."
        : read.status === "failed"
          ? "Couldn't read their project access from Zerops."
          : undefined;
  // Only an Owner or Admin takes over what a member made, and never their own.
  const takesOver =
    (team.viewerRole === "OWNER" || team.viewerRole === "ADMIN") &&
    person != null &&
    !person.you &&
    !person.pending;
  const takeOver = useMemberTakeOver(takesOver ? person?.userId : undefined);
  const people = useMemo(() => {
    if (view.kind !== "people") return [];
    const members = new Map(team.members.map((member) => [member.id, member]));
    return view.people.flatMap(({ key, userId, name, pending }) =>
      userId === undefined || pending ? [] : [{ userId, name, membership: members.get(key) }],
    );
  }, [team.members, view]);
  // HQ names the person by their Zerops account (ZEROPS-067); without one the presses are disabled.
  const userId = person?.userId;
  const { continueAccessChange, deleteAccessChange } = team;
  const start = (press: TeamMemberPress) => {
    const change = person == null ? null : teamMemberChange(person, press);
    return change === null ? Promise.reject(new Error(NO_ACCOUNT_LINE)) : startAccessChange(change);
  };
  const actions: TeamMemberActions | undefined =
    !team.writable || clientId === null
      ? undefined
      : {
          updateMembership: (membership) =>
            person == null
              ? Promise.reject(new Error(NO_ACCOUNT_LINE))
              : start({ kind: "role", membership, from: person.membership }),
          saveAccess: (changes) =>
            person == null
              ? Promise.reject(new Error(NO_ACCOUNT_LINE))
              : start({ kind: "projects", set: changes, from: person.membership }),
          remove: startAccessChange,
          continueChange: continueAccessChange,
          deleteChange: deleteAccessChange,
        };
  const operations = useMemo(
    () =>
      userId === undefined
        ? NO_OPERATIONS
        : team.operations.filter((candidate) => candidate.userId === userId),
    [team.operations, userId],
  );

  if (view.kind !== "people") return <TeamMemberPageView embedded={embedded} state={view} />;
  if (person == null) return <TeamMemberPageView embedded={embedded} state={{ kind: "missing" }} />;
  return (
    <TeamMemberPageView
      key={JSON.stringify([clientId, team.viewerUserId])}
      embedded={embedded}
      state={{
        kind: "member",
        detail: {
          ...(actions === undefined ? {} : { actions }),
          grants,
          ...(grantsUnread === undefined ? {} : { grantsUnread }),
          ...(grantsUnread === undefined || read?.refused === true
            ? {}
            : { onGrantsAgain: () => team.retryGrants(clientUserId) }),
          onRemoved,
          operations,
          organizationName: team.organizationName,
          person,
          projectAccess,
          projects: team.projects,
          ...(takesOver && person.userId !== undefined
            ? {
                takeOver: {
                  member: person.userId,
                  memberName: person.name,
                  onAgain: takeOver.again,
                  onReplace: takeOver.replace,
                  people,
                  grants: takeOver.grants,
                  read: takeOver.read,
                },
              }
            : {}),
          initialPickerOpen: false,
          viewerRole: team.viewerRole,
        },
      }}
    />
  );
}
