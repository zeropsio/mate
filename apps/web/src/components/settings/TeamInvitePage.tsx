/**
 * Inviting someone to the team, on one page: their e-mail and name — asked of every address alike,
 * so the page never tells whether an address has a Zerops account (Zerops makes one, with the name,
 * where it has none); their role, each card saying what it can do; the projects they get — the one
 * the invitation was opened from, or the organization's only one, already picked — at Full or Read,
 * asked only once a project is picked; then *Invite*. A press has the person confirm it's them in
 * Zerops where their session needs it, then starts the invitation at HQ, which checks the address
 * and sends it whatever becomes of this tab, saying a refusal beside it; once HQ took it the
 * page goes back to the team, where a toast says it is on its way and their row grows in — the name
 * typed kept for that row until they join.
 */
import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { presetMembership, type OrgMembership } from "@t3tools/client-runtime/zerops/teamRoles";
import { useEffect, useId, useState, type ComponentProps, type ReactNode } from "react";

import { rememberInvitedName } from "~/zerops/invitationMemory";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Checkbox } from "../ui/checkbox";
import { EmptyState } from "../ui/empty";
import { Failure } from "../ui/failure";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { PageHeader } from "../ui/page-header";
import { RadioCard, RadioGroup } from "../ui/radio-group";
import { Row } from "../ui/row";
import { ACCESS_LEVEL_LINES } from "@t3tools/client-runtime/zerops/projectPeople";
import { noteInvitationSent } from "./invitationSent";
import { SettingsPageContainer } from "./settingsLayout";
import { TeamRoleEditor } from "./TeamRoleEditor";
import {
  addressProblem,
  INVITE_UNCONFIRMED,
  inviteGrants,
  invitationChange,
  inviteLevels,
  invitePreselect,
  inviteReachLine,
  nameProblem,
  noPickLine,
  type InviteLevel,
  type InviteProject,
} from "./teamMember.logic";
import { useTeam } from "./useTeam";
import { SectionHeader } from "../ui/section";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";
import { cn } from "~/lib/utils";
import { Crumbs, type Crumb } from "../zerops/system/Crumbs";

/** What the invitation asks Zerops and HQ; each rejects with what to tell the person. */
interface TeamInviteActions {
  /** Zerops' confirmation that it's them, which an invitation needs; run first, from the press. */
  readonly confirm: () => Promise<"confirmed" | "cancelled">;
  readonly send: (input: {
    readonly email: string;
    /** The name typed, as the team shows them until they join. */
    readonly name: string;
    /** The names Zerops makes an account with, for an address that has none. */
    readonly names: { readonly firstName: string; readonly lastName: string };
    readonly membership: OrgMembership;
    readonly grants: ReturnType<typeof inviteGrants>;
  }) => Promise<void>;
}

const messageOf = (cause: unknown) => failureWords(cause, "Zerops didn't take the invitation.");

const LEVEL_WORDS: Readonly<Record<InviteLevel, string>> = { full: "Full", read: "Read" };

const lowerFirst = (line: string) => line.charAt(0).toLocaleLowerCase() + line.slice(1);

function TeamInviteView({
  organizationName,
  viewerRole,
  projects,
  from,
  actions,
  onSent,
  embedded,
  trail,
  initialEmail = "",
  initialMembership,
}: {
  readonly organizationName: string;
  readonly viewerRole: string | undefined;
  readonly projects: ReadonlyArray<InviteProject>;
  /** The project the invitation was opened from: picked to start with. */
  readonly from?: string | undefined;
  readonly actions: TeamInviteActions;
  /** Called with the address once HQ took the invitation and a toast said so: where to go next. */
  readonly onSent: (address: string) => void;
  readonly embedded?: boolean | undefined;
  /** The way back up, ending at this page: none where the form is drawn inside another. */
  readonly trail?: ReadonlyArray<Crumb> | undefined;
  /** The form's initial address and membership. */
  readonly initialEmail?: string;
  readonly initialMembership?: OrgMembership;
}) {
  const id = useId();
  const [email, setEmail] = useState(initialEmail);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [membership, setMembership] = useState<OrgMembership>(
    initialMembership ?? presetMembership("developer"),
  );
  // The person's own picks once they touch one; until then the preselection, as projects arrive.
  const [ownPicks, setOwnPicks] = useState<ReadonlyArray<string> | null>(null);
  const picked = ownPicks ?? invitePreselect({ projects, from });
  const [chosenLevel, setChosenLevel] = useState<InviteLevel | null>(null);
  const [sending, setSending] = useState(false);
  // What stops the address (under it), and what stops the invitation (beside Invite).
  const [addressTrouble, setAddressTrouble] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const offered = inviteLevels(membership);
  const level =
    chosenLevel !== null && offered.levels.includes(chosenLevel) ? chosenLevel : offered.level;

  const submit = async () => {
    if (sending) return;
    setTrouble(null);
    const wrongAddress = addressProblem(email);
    if (wrongAddress !== null) {
      setAddressTrouble(wrongAddress);
      return;
    }
    const missing = nameProblem(first, last);
    if (missing !== null) {
      setSubmitted(true);
      setTrouble(missing);
      return;
    }
    const address = email.trim();
    setSending(true);
    try {
      // First, while the press still lets a device login open its window.
      if ((await actions.confirm()) === "cancelled") {
        setTrouble(INVITE_UNCONFIRMED);
        return;
      }
      await actions.send({
        email: address,
        name: `${first.trim()} ${last.trim()}`,
        names: { firstName: first.trim(), lastName: last.trim() },
        membership,
        grants: level === null ? [] : inviteGrants({ projects, picked, level }),
      });
      noticeDoor.add({ type: "success", title: `Invitation sent to ${address}` });
      onSent(address);
    } catch (cause) {
      setTrouble(messageOf(cause));
    } finally {
      setSending(false);
    }
  };

  const pickedNone = picked.length === 0;

  return (
    <form
      className={cn("grid w-full", embedded ? "gap-11" : "gap-12")}
      data-zerops-surface="team-invite"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {trail === undefined ? null : (
        <PageHeader
          line="People you invite sign in with their own Zerops account."
          title={`Invite someone to ${organizationName}`}
          // A page under Team: its way back is the trail's first step.
          trail={<Crumbs trail={trail} />}
        />
      )}
      <Who embedded={embedded === true}>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-email`}>E-mail</Label>
          <Input
            aria-invalid={addressTrouble !== null ? true : undefined}
            autoComplete="off"
            autoFocus
            id={`${id}-email`}
            onChange={(event) => {
              setEmail(event.target.value);
              setAddressTrouble(null);
              setTrouble(null);
            }}
            readOnly={sending}
            type="email"
            value={email}
          />
          {addressTrouble === null ? (
            <span className="text-body leading-4.5 text-pretty text-muted-foreground">
              {`Zerops e-mails them a link to join ${organizationName}${organizationName.endsWith(".") ? "" : "."}`}
            </span>
          ) : (
            <Failure cause={addressTrouble} role="alert" size="line" />
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-first`}>First name</Label>
            <Input
              aria-invalid={submitted && first.trim() === "" ? true : undefined}
              id={`${id}-first`}
              onChange={(event) => setFirst(event.target.value)}
              readOnly={sending}
              value={first}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-last`}>Last name</Label>
            <Input
              aria-invalid={submitted && last.trim() === "" ? true : undefined}
              id={`${id}-last`}
              onChange={(event) => setLast(event.target.value)}
              readOnly={sending}
              value={last}
            />
          </div>
        </div>
      </Who>
      <section aria-label="Role" className="grid gap-3.5">
        <TeamRoleEditor
          editable={!sending}
          editorRole={viewerRole}
          onChange={setMembership}
          value={membership}
        />
      </section>
      <section aria-label="Projects" className="grid gap-3.5">
        <SectionHeader line={inviteReachLine(membership, projects.length)} title="Projects" />
        {level === null || projects.length === 0 ? null : (
          <>
            <Card
              aria-label="Projects to give"
              className="grid gap-0.5"
              render={<ul />}
              size="rows"
              variant="well"
            >
              {projects.map((project) => (
                <li key={project.key}>
                  <Row
                    lead={
                      <Checkbox
                        checked={picked.includes(project.key)}
                        disabled={sending}
                        onCheckedChange={(on) => {
                          const others = picked.filter((key) => key !== project.key);
                          setOwnPicks(on === true ? [...others, project.key] : others);
                        }}
                      />
                    }
                    pressable
                    render={<label />}
                    size="sm"
                    title={project.name}
                  />
                </li>
              ))}
            </Card>
            {pickedNone ? (
              <span
                className="text-body leading-4.5 text-pretty text-muted-foreground"
                data-part="no-pick"
              >
                {noPickLine(membership)}
              </span>
            ) : offered.levels.length > 1 ? (
              <div className="grid gap-2.5">
                <SectionHeader id={`${id}-level`} title="Access" />
                <RadioGroup
                  aria-labelledby={`${id}-level`}
                  layout="columns"
                  disabled={sending}
                  onValueChange={(picked) => {
                    const option = offered.levels.find((candidate) => candidate === picked);
                    if (option !== undefined) setChosenLevel(option);
                  }}
                  value={level}
                >
                  {offered.levels.map((option) => (
                    <RadioCard
                      className="min-h-24 max-sm:min-h-0"
                      key={option}
                      title={LEVEL_WORDS[option]}
                      value={option}
                    >
                      {ACCESS_LEVEL_LINES[option]}
                    </RadioCard>
                  ))}
                </RadioGroup>
              </div>
            ) : (
              <span className="text-body leading-4.5 text-pretty text-muted-foreground">
                {LEVEL_WORDS[level]} access: {lowerFirst(ACCESS_LEVEL_LINES[level])}
              </span>
            )}
          </>
        )}
      </section>
      <div className="flex items-center justify-end gap-2">
        {trouble === null ? null : (
          <Failure className="me-auto" cause={trouble} role="alert" size="line" />
        )}
        <Button aria-busy={sending || undefined} disabled={sending} type="submit">
          {sending ? "Inviting…" : "Invite"}
        </Button>
      </div>
    </form>
  );
}

type TeamInvitePageState =
  | { readonly kind: "refused" }
  | { readonly kind: "form"; readonly form: ComponentProps<typeof TeamInviteView> };

/**
 * Who is invited: on the page their address and names stand on a card as every page's settings do;
 * inside another surface (a dialog) they stand on its own ground.
 */
function Who({ embedded, children }: { readonly embedded: boolean; readonly children: ReactNode }) {
  return embedded ? (
    <section aria-label="Who" className="grid gap-3.5">
      {children}
    </section>
  ) : (
    <Card aria-label="Who" className="grid gap-3.5" render={<section />} size="md">
      {children}
    </Card>
  );
}

export function TeamInvitePageView({
  state,
  embedded,
}: {
  readonly state: TeamInvitePageState;
  readonly embedded?: boolean;
}) {
  const navigate = useNavigate();
  // On its own page the invitation stands under Team, whose step is the way back.
  const team: Crumb = { label: "Team", onClick: () => void navigate({ to: "/settings/team" }) };
  const content =
    state.kind === "refused" ? (
      <div className="grid gap-12">
        {embedded ? null : <Crumbs trail={[team]} />}
        <Card>
          <EmptyState>Only an organization owner or admin can invite.</EmptyState>
        </Card>
      </div>
    ) : (
      <TeamInviteView
        {...state.form}
        embedded={embedded}
        trail={embedded ? undefined : [team, { label: "Invite" }]}
      />
    );
  return embedded ? content : <SettingsPageContainer>{content}</SettingsPageContainer>;
}

/** Settings → Team → Invite; `?project=<group id>` picks the project it was opened from. */
export function TeamInvitePage() {
  const router = useRouter();
  const { project: from } = useSearch({ from: "/settings/team_/invite" });
  // The team is where this page leads back to: its code is fetched ahead, so it paints at once.
  useEffect(() => {
    void router.preloadRoute({ to: "/settings/team" }).catch(() => undefined);
  }, [router]);
  return (
    <TeamInvitation
      from={from}
      onSent={(address) => {
        noteInvitationSent(address);
        void router.navigate({ to: "/settings/team" });
      }}
    />
  );
}

export function TeamInvitation({
  from,
  embedded = false,
  onSent,
}: {
  readonly from: string | undefined;
  readonly embedded?: boolean;
  readonly onSent: (address: string) => void;
}) {
  const team = useTeam();
  const { clientId, startAccessChange, sudoAhead } = team;
  const actions: TeamInviteActions = {
    confirm: sudoAhead,
    send: async ({ email, name, names, membership, grants }) => {
      if (clientId === null) throw new Error("Zerops isn't reachable from here.");
      await startAccessChange(invitationChange({ email, names, membership, grants }));
      // Zerops lists the invitation by its address until they join: the typed name stands in.
      rememberInvitedName(clientId, email, name);
    },
  };
  if (team.view.kind === "people" && team.view.invite.length === 0)
    return <TeamInvitePageView embedded={embedded} state={{ kind: "refused" }} />;
  return (
    <TeamInvitePageView
      embedded={embedded}
      state={{
        kind: "form",
        form: {
          actions,
          from,
          onSent,
          organizationName: team.organizationName,
          projects: team.invitable,
          viewerRole: team.viewerRole,
        },
      }}
    />
  );
}
