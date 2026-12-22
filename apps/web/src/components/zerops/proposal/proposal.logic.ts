/**
 * A proposal on its card: what the person decided of it, as HQ keeps it (`hq/chief.ts`), how an
 * approved one is carried out, the words a message to another Mate — or to the person's own
 * Chief — is sent in, and how far an approved domain is from answering. Nothing here acts; the card's container carries out an approval as the
 * person.
 */
import { productionStanding } from "@t3tools/client-runtime/zerops/work/placeLine";
import type {
  DomainDns,
  DomainFace,
  PlaceAddresses,
} from "@t3tools/client-runtime/data/projections/place";
import {
  isMateOwned,
  isVaultHidden,
  type ProjectGrantsRead,
  type VaultScopeRef,
  type VaultView,
  type VaultWrite,
} from "@t3tools/client-runtime/data";
import type {
  ZeropsAccessLevel,
  ZeropsChiefMessageParams,
  ZeropsMessageProposalParams,
  ZeropsProposal,
} from "@t3tools/client-runtime/zerops/model";

import { REVIEW_RELEASE_LABEL } from "@t3tools/client-runtime/zerops";
import { needsRecords } from "../addresses/addresses.logic";
import { isTokenMember } from "@t3tools/client-runtime/zerops/mateAccess";
import type { ProjectAccessChange } from "@t3tools/client-runtime/zerops/projectAccess";
import { asOrgRole, projectReach, type ProjectReach } from "@t3tools/shared/zeropsRoles";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import { type AskState, type AskWhere, answeredWords, notNowWords } from "../../ask/ask.logic";
import { accessChanges } from "@t3tools/client-runtime/zerops/projectPeople";
import { releaseOfferTitle } from "./productionAsk.logic";
import { FAILED_WORDS, type ProposalDecision } from "~/zerops/proposalRecord";

/**
 * What a card shows: `open` offers Approve and Decline; `unseen` is one approved before a reload,
 * whose end this tab did not see.
 */
export type ProposalStage = "open" | "running" | "unseen" | "done" | "failed" | "declined";

export function proposalStage(
  decision: ProposalDecision | undefined,
  runningHere: boolean,
): ProposalStage {
  if (decision === undefined) return "open";
  if (decision.state === "running" && !runningHere) return "unseen";
  return decision.state;
}

/**
 * The stage of a card whose approval HQ carries out for every tab: running from the press on (a
 * value's write from this tab first, then its start at HQ), and as long as HQ's decision has no
 * end, wherever it was pressed.
 */
export function proposalCardStage(input: {
  readonly decision: ProposalDecision | undefined;
  /** Its approval is under way here and HQ has not answered its start yet. */
  readonly sending: boolean;
}): ProposalStage {
  if (input.sending) return "running";
  return proposalStage(input.decision, true);
}

/** The most services an approved value's restarts name at HQ (mate-hq effects.MaxReaders). */
export const ENV_SET_MAX_READERS = 20;

/** How an approval HQ carried out ended, by the code HQ wrote as its outcome's words. */
const APPROVAL_ENDS: Readonly<Record<string, string>> = {
  service_failed: "Zerops shows the service as failed, and a failed service is not restarted.",
  domain_taken: "Another service already holds some of these addresses.",
  effect_failed: "Zerops could not finish it.",
  restart_failed: "Zerops could not restart a service that reads it.",
  busy: "A service that reads it was busy in Zerops, so HQ stopped without restarting it.",
  token_expired: "Your Zerops sign-in ran out before it finished.",
};

/**
 * A failed approval in words: HQ writes the code its end failed with, which this says as a
 * sentence (a code this build does not know as itself); words a person's tab wrote stay as they
 * are. A value is in the vault whatever its restarts did, so its card says so and where the rest
 * restart.
 */
export function approvalFailureWords(proposal: ZeropsProposal, words: string): string {
  if (!/^[a-z][a-zA-Z0-9_]*$/u.test(words)) return words;
  const said = APPROVAL_ENDS[words] ?? `Zerops could not finish it (${words}).`;
  return proposal.kind === "env.set"
    ? `${proposal.params.key} is in the vault. ${said} Restart what still runs the previous value from the Vault.`
    : said;
}

/** The message another Mate is sent: the words, then the attachment titled and quoted whole. */
export function proposalMessage(
  params: ZeropsMessageProposalParams | ZeropsChiefMessageParams,
): string {
  const { attachment } = params;
  if (attachment === undefined) return params.words;
  const text = attachment.text.replace(/\s+$/u, "");
  return `${params.words}\n\n${attachment.title}:\n\`\`\`\n${text}\n\`\`\``;
}

/**
 * The vault write an approved value is, read off the vault as it stands: a key held there is
 * updated in place, any other added. Refused where the vault is not read yet, where the value
 * has nowhere to go, or where a plain value would overwrite a secret.
 */
export function envProposalWrite(
  view: VaultView,
  proposal: Extract<ZeropsProposal, { kind: "env.set" }>,
): { readonly scope: VaultScopeRef; readonly write: VaultWrite } | { readonly refused: string } {
  const { params } = proposal;
  // The vault never lists such a name: the value would be written where nobody sees or removes it.
  if (isMateOwned(params.key)) {
    return {
      refused: `${params.key} is a name Mate keeps for itself: the Vault wouldn't list it.`,
    };
  }
  if (view.status === "unread") return { refused: "Reading the vault…" };
  const id = params.scope === "project" ? "shared" : proposal.serviceId;
  const scope = view.scopes.find((each) => each.id === id);
  if (scope === undefined) {
    return {
      refused:
        view.status === "failed"
          ? "The vault could not be read."
          : "That service is not in the project's vault.",
    };
  }
  if (!scope.editable) {
    return {
      refused: `Zerops sets ${scope.hostname ?? "its"}'s values; they cannot be written here.`,
    };
  }
  // In the Mate's own vault its container's own names are kept too.
  if (isVaultHidden(scope.kind, params.key)) {
    return {
      refused: `${params.key} is a name Mate keeps for itself: the Vault wouldn't list it.`,
    };
  }
  const held = scope.values.find((each) => each.key === params.key);
  // A plain write would store the secret unmasked: a secret stays the person's, in the Vault.
  if (held?.sensitive === true && !params.secret) {
    return { refused: `${params.key} is a secret: change it in the Vault.` };
  }
  return {
    scope: scope.ref,
    write:
      held === undefined
        ? { kind: "add", key: params.key, value: params.value, sensitive: params.secret }
        : {
            kind: "update",
            id: held.id,
            key: params.key,
            value: params.value,
            sensitive: params.secret,
          },
  };
}

/** The kinds whose approval runs on the card's own project with the approving person's token. */
const RUNS_ON_TARGET: ReadonlySet<ZeropsProposal["kind"]> = new Set([
  "service.restart",
  "service.start",
  "service.stop",
  "env.set",
  "domain.add",
]);

/** HQ's words where the asked Mate is a person's Chief. */
const OWNER_SENDS = "Only its owner can send it.";

/**
 * Why a question to another Mate waits, on one short line: HQ says who cannot open the asked Mate's
 * project and who can send it in two sentences; the card keeps who lacks it and drops the rest, which
 * its Send (or its waiting line) already says; but that only its owner can send it, a Chief's, stays,
 * since another who works in both projects is shown the Send too. Words of another shape stand whole, never cut.
 */
export function peerAskWhy(reason: string): string {
  const lacks = /^(.+?) cannot open (.+?)'s project in Zerops and would read the answer\b/.exec(
    reason.trim(),
  );
  if (lacks === null) return reason;
  const ownerSends = reason.trim().endsWith(OWNER_SENDS) ? ` ${OWNER_SENDS}` : "";
  return `${lacks[1]} would read the answer but can't open ${lacks[2]}.${ownerSends}`;
}

/**
 * Why the viewer may not decide a card: HQ keeps a decision only from someone who works in the
 * conversation's Mate, and an approval runs on its project as the person who approves — each Basic
 * user or above there (`projectOperator`). Nothing while Zerops is not read yet: Zerops still
 * refuses what they may not do.
 */
export function approveAuthority(
  proposal: ZeropsProposal,
  operatesHome: boolean | undefined,
  operatesTarget: boolean | undefined,
  asked?: { readonly operates: boolean | undefined; readonly project: string },
): string | undefined {
  if (operatesHome === false) return "Only someone who can work in this Mate can decide this.";
  // Another Mate's ask goes as the person who sends it, so HQ takes it from one who works in
  // both projects (Basic user and up), whoever's Mate this is.
  if (proposal.kind === "mate.message" && asked?.operates === false)
    return `Waiting for someone who can open ${asked.project}`;
  if (RUNS_ON_TARGET.has(proposal.kind) && operatesTarget === false) {
    return `Only someone who can change ${proposal.projectName ?? "this project"} can approve this.`;
  }
  return undefined;
}

const SERVICE_VERBS = {
  "service.restart": ["Restarting", "Restarted"],
  "service.start": ["Starting", "Started"],
  "service.stop": ["Stopping", "Stopped"],
} as const;

/**
 * What the person's Chief is sent when a project's Mate asks it: who asks and from where, then the
 * words and what they hand along.
 */
export function chiefAsk(
  params: ZeropsChiefMessageParams,
  from: { readonly mateName: string; readonly projectName: string },
): string {
  return `From ${from.mateName} in ${from.projectName}:\n\n${proposalMessage(params)}`;
}

/** Where an ask goes: the source Mate's person's Chief, none, or not known yet. */
export function chiefMessageTarget(
  own: string | null | undefined,
):
  | { readonly kind: "chief"; readonly projectId: string }
  | { readonly kind: "none" }
  | { readonly kind: "unknown" } {
  if (own === undefined) return { kind: "unknown" };
  return own === null ? { kind: "none" } : { kind: "chief", projectId: own };
}

/**
 * What a card says of an approved proposal; a failed one says the platform's own words instead,
 * and Not now says who and when (`proposalAskState`).
 */
function proposalOutcomeWords(
  proposal: ZeropsProposal,
  stage: Exclude<ProposalStage, "open" | "failed" | "declined">,
): string {
  // Its end was not seen in this tab: the card says what is known, the approval, and no more.
  if (stage === "unseen") return "Approved.";
  const running = stage === "running";
  switch (proposal.kind) {
    case "service.restart":
    case "service.start":
    case "service.stop": {
      const [going, gone] = SERVICE_VERBS[proposal.kind];
      const service = proposal.serviceName ?? "the service";
      return running ? `${going} ${service}…` : `${gone} ${service}.`;
    }
    case "env.set":
      return running
        ? `Writing ${proposal.params.key} to the vault…`
        : `${proposal.params.key} is in the vault.`;
    case "mate.message":
      return running
        ? `Sending to ${proposal.params.to.mateName}…`
        : `Sent to ${proposal.params.to.mateName}.`;
    case "chief.message":
      return running ? "Sending to your Chief…" : "Sent to your Chief.";
    case "domain.add": {
      const names = domainNames(proposal.params.domains);
      return running ? `Adding ${names}…` : `Added ${names}.`;
    }
    case "access.set": {
      const place = proposal.projectName ?? "the project";
      return running ? `Changing access to ${place}…` : `Access to ${place} changed.`;
    }
    case "mcp.add": {
      const { title } = proposal.params.server;
      return running ? `Adding ${title}…` : `${title} is added.`;
    }
    case "env.reveal": {
      // zcp titles a reveal "Show <what the value is>": the done line names that, never the key.
      const what = proposal.summary.replace(/^Show /u, "");
      if (running) return "Revealing…";
      return what === proposal.summary
        ? "Revealed."
        : `${what.charAt(0).toUpperCase()}${what.slice(1)} was revealed.`;
    }
    case "release.offer":
      return running
        ? productionStanding({ inFlight: proposal.params.suggestion }).text
        : `${proposal.params.suggestion} was released.`;
  }
}

type DomainProposal = Extract<ZeropsProposal, { kind: "domain.add" }>;

/** The domains in a sentence, a name before its www.: "a.com and www.a.com", "a, b and c". */
function domainNames(domains: ReadonlyArray<string>): string {
  const ordered = domains.toSorted(
    (left, right) => Number(left === `www.${right}`) - Number(right === `www.${left}`),
  );
  return listWords(ordered);
}

/**
 * A domain title names the project it puts on the domains. A release title names the release.
 * Other proposals use their summary.
 */
export function proposalTitle(proposal: ZeropsProposal): string {
  if (proposal.kind === "release.offer") return releaseOfferTitle(proposal.params.suggestion);
  if (proposal.kind !== "domain.add") return proposal.summary;
  return `Put ${proposal.projectName ?? "the project"} on ${domainNames(proposal.params.domains)}`;
}

/** How far each face is from answering: the furthest behind speaks for the proposal's domains. */
const FACE_ORDER: ReadonlyArray<DomainFace> = [
  "removing",
  "adding",
  "setting-up",
  "checking",
  "dns",
  "elsewhere",
  "certificate-failed",
  "certificate",
  "live",
];

/** An approved domain's state in words, and whether it waits on the person, works or answers. */
export interface DomainProposalState {
  readonly tone: "working" | "waiting" | "problem" | "live";
  readonly words: string;
}

/**
 * The records an approved domain still needs at the person's DNS provider: those of its domains
 * waiting for DNS or pointing elsewhere, as a place's Addresses page lists them. Nothing once each
 * answers, or while the project's IP addresses are unread.
 */
export function domainProposalRecords(
  place: PlaceAddresses,
  proposal: DomainProposal,
): DomainDns | undefined {
  if (place.state !== "ready") return undefined;
  const waiting = place.domains.filter(
    (each) => proposal.params.domains.includes(each.domainName) && needsRecords(each.face),
  );
  if (waiting.length === 0) return undefined;
  // Each waiting domain's records, as one list the provider's form takes.
  const records = waiting.flatMap(({ dns }) => dns.records);
  if (records.length === 0) return undefined;
  return {
    records,
    bothRequired: waiting.some(({ dns }) => dns.bothRequired),
    cnames: waiting.flatMap(({ dns }) => dns.cnames),
    certificates: waiting.flatMap(({ dns }) => dns.certificates),
  };
}

/**
 * How far an approved domain is from answering, as the project's addresses show it: the one of its
 * domains furthest behind speaks for them. Undefined while the addresses are read, or where the
 * project holds none of them.
 */
export function domainProposalState(
  place: PlaceAddresses,
  proposal: DomainProposal,
): DomainProposalState | undefined {
  if (place.state !== "ready") return undefined;
  const held = place.domains
    .filter((each) => proposal.params.domains.includes(each.domainName))
    .toSorted((left, right) => FACE_ORDER.indexOf(left.face) - FACE_ORDER.indexOf(right.face));
  const behind = held[0];
  if (behind === undefined) return undefined;
  const name = behind.domainName;
  switch (behind.face) {
    case "removing":
      return { tone: "waiting", words: `${name} is being removed.` };
    case "adding":
      return { tone: "working", words: `Putting ${name} in place…` };
    case "setting-up":
      return {
        tone: "working",
        words: `Zerops is putting ${name} in place. Add its records at your DNS provider now.`,
      };
    case "checking":
      return { tone: "working", words: `Zerops is looking up ${name}'s DNS…` };
    case "dns":
      return {
        tone: "waiting",
        words: `Waiting for your DNS. Add ${name}'s records at your DNS provider.`,
      };
    case "elsewhere":
      return {
        tone: "problem",
        words: `${name} points elsewhere. Change its records at your DNS provider.`,
      };
    case "certificate":
      return { tone: "working", words: `Your DNS is right. ${name}'s certificate is on its way…` };
    case "certificate-failed":
      return {
        tone: "problem",
        words: `${name}'s certificate could not be installed.${behind.sslError === undefined ? "" : ` ${behind.sslError}`}`,
      };
    case "live": {
      const names = held.map((each) => each.domainName);
      return {
        tone: "live",
        words: `${domainNames(names)} ${oneOrMany(names.length, "is", "are")} live.`,
      };
    }
  }
}

/** Where a proposal acts, in the vault's and the menu's words; a message's Mate is drawn instead. */
export function proposalWhere(proposal: ZeropsProposal): string | null {
  const project = proposal.projectName;
  const within = (words: string) => (project === undefined ? words : `${words} · ${project}`);
  switch (proposal.kind) {
    case "service.restart":
    case "service.start":
    case "service.stop":
      return within(proposal.serviceName ?? "A service");
    case "env.set":
    case "env.reveal":
      return proposal.params.scope === "project"
        ? `Shared vault${project === undefined ? "" : ` in ${project}`}`
        : within(`${proposal.serviceName ?? "A service"} vault`);
    case "domain.add":
      return `→ ${proposal.serviceName ?? "its service"} · port ${proposal.params.port}`;
    case "access.set":
      // An application's places are one place to the person: never its projects one by one.
      return spansApplication(proposal)
        ? `All of ${project ?? "the application"}: its environments and Mates`
        : (proposal.params.projects[0]?.name ?? project ?? null);
    case "mcp.add":
      return "This Mate's agents";
    case "release.offer":
      return "Production";
    case "mate.message":
    case "chief.message":
      return null;
  }
}

/**
 * The Mate a message goes to, among the Mates the menu knows: the one of that name in its project,
 * else the project's only Mate; nobody where neither says which.
 */
export function proposalRecipient<
  T extends { readonly projectId?: string | undefined; readonly name: string },
>(identities: Iterable<T | null>, to: ZeropsMessageProposalParams["to"]): T | undefined {
  const here = [...identities].filter(
    (identity): identity is T => identity !== null && identity.projectId === to.projectId,
  );
  const wanted = to.mateName.trim().toLowerCase();
  return (
    here.find((identity) => identity.name.trim().toLowerCase() === wanted) ??
    (here.length === 1 ? here[0] : undefined)
  );
}

type AccessProposal = Extract<ZeropsProposal, { kind: "access.set" }>;

/** Access set on several of the application's projects at once: the whole application's. */
function spansApplication(proposal: AccessProposal): boolean {
  return proposal.params.projects.length > 1;
}

/** An organization member as the access card finds people among them. */
export interface AccessMember {
  /** The membership (`clientUser`) id each grant is written on. */
  readonly id: string;
  readonly userId?: string | undefined;
  readonly roleCode?: string | undefined;
  readonly canCreateProjects?: boolean | undefined;
  readonly user?:
    | {
        readonly id?: string | undefined;
        readonly fullName?: string | undefined;
        readonly firstName?: string | undefined;
        readonly email?: string | undefined;
      }
    | undefined;
}

/** What approving an access proposal writes, or why Approve waits. */
type AccessProposalPlan =
  | {
      readonly kind: "ready";
      readonly changes: ReadonlyArray<ProjectAccessChange>;
      /** The projects it names that are never written, each saying why. */
      readonly dropped: ReadonlyArray<string>;
      /** What it gives, one line per person and project, with what changes from today. */
      readonly lines: ReadonlyArray<string>;
    }
  | { readonly kind: "held"; readonly words: string };

const ACCESS_READS_MEMBERS = "Reading your organization's members…";
const ACCESS_READS_PROJECTS = "Reading your organization's projects…";
const ACCESS_READS_OWNERS = "Reading who owns these Mates…";

/**
 * Held for a read that is under way now: its lines come with the answer, and its card grows by
 * them. A read that failed, was refused or was never asked for is no wait: nothing is coming.
 */
export function accessPlanReading(
  plan: AccessProposalPlan | null,
  /** Which of its reads is under way. */
  underWay: { readonly members: boolean; readonly projects: boolean; readonly owners: boolean },
): boolean {
  if (plan?.kind !== "held") return false;
  return (
    (plan.words === ACCESS_READS_MEMBERS && underWay.members) ||
    (plan.words === ACCESS_READS_PROJECTS && underWay.projects) ||
    (plan.words === ACCESS_READS_OWNERS && underWay.owners)
  );
}

const folded = (text: string | undefined) => text?.trim().replace(/\s+/gu, " ").toLowerCase();

/**
 * The members a name means — people only, never HQ's or anyone's token: an address is one
 * member's; a name is the members of that full name, else of that first name.
 */
function membersNamed(
  members: ReadonlyArray<AccessMember>,
  person: string,
): ReadonlyArray<AccessMember> {
  const list = members.filter((member) => !isTokenMember(member));
  const wanted = folded(person);
  if (person.includes("@")) return list.filter((one) => folded(one.user?.email) === wanted);
  const full = list.filter((one) => folded(one.user?.fullName) === wanted);
  return full.length > 0 ? full : list.filter((one) => folded(one.user?.firstName) === wanted);
}

/** A level as an access change's card says it. */
const LEVEL_SAYS: Readonly<Record<ZeropsAccessLevel, string>> = {
  full: "Full",
  read: "Read",
  none: "Hidden",
  remove: "Their role's access",
};

/** Each person the Mate named at their level on each project, as it asked: while it is read. */
export function accessAskLines(proposal: AccessProposal): ReadonlyArray<string> {
  return proposal.params.people.flatMap(({ person, level }) =>
    proposal.params.projects.map(({ name }) => `${person} · ${LEVEL_SAYS[level]} on ${name}`),
  );
}

const REACH_RANK: Readonly<Record<ProjectReach, number>> = {
  none: 0,
  read: 1,
  work: 2,
  administer: 3,
};

const reach = (role: string | undefined) => REACH_RANK[projectReach(role)];

const LEVEL_REACH: Readonly<Record<Exclude<ZeropsAccessLevel, "remove">, number>> = {
  full: 3,
  read: 1,
  none: 0,
};

/** What a level changes from what the person reaches there today. */
function changeWord(today: number, after: number): string {
  if (today === after) return "unchanged";
  if (today === 0) return "new";
  if (after === 0) return "removed";
  return after > today ? "raised" : "lowered";
}

/** A Guest — no role of their own, creating nothing — only ever reads. */
const isGuest = (member: AccessMember) =>
  asOrgRole(member.roleCode) === "NO_ACCESS" && member.canCreateProjects !== true;

/**
 * An access proposal against the organization: each person the Chief named found by their address
 * or name among its people, and their level written on every project the proposal names that the
 * organization holds — never the Headquarters project, never a Mate they own (as an application's
 * People write it), and a Guest at Read at most. Approve waits while the members, the projects or
 * whose each Mate is are read, and for a name that finds nobody or several.
 */
export function accessProposalPlan(input: {
  readonly proposal: AccessProposal;
  readonly members: { readonly known: boolean; readonly list: ReadonlyArray<AccessMember> };
  /**
   * Whose each project's Mate is, as HQ names its owner: projectId → their user id, `null` for
   * nobody's; `undefined` while HQ has not said.
   */
  readonly owners: Readonly<Record<string, string | null | undefined>>;
  /** The organization's projects, id → name; `undefined` while they are read. */
  readonly projects: ReadonlyMap<string, string> | undefined;
  /** Each project's own grants as far as read: what each person reaches there today. */
  readonly grants: Readonly<Record<string, ProjectGrantsRead | undefined>>;
}): AccessProposalPlan {
  if (!input.members.known) return { kind: "held", words: ACCESS_READS_MEMBERS };
  const inventory = input.projects;
  if (inventory === undefined) return { kind: "held", words: ACCESS_READS_PROJECTS };
  const dropped: Array<string> = [];
  const projectIds = input.proposal.params.projects.flatMap(({ id, name }) => {
    if (!inventory.has(id)) {
      dropped.push(`${name}: not a project in your organization`);
      return [];
    }
    return [id];
  });
  if (projectIds.length === 0)
    return { kind: "held", words: "None of these projects can be given from here." };
  if (projectIds.some((id) => input.owners[id] === undefined))
    return { kind: "held", words: ACCESS_READS_OWNERS };
  const changes: Array<ProjectAccessChange> = [];
  const lines: Array<string> = [];
  for (const { person, level } of input.proposal.params.people) {
    const found = membersNamed(input.members.list, person);
    if (found.length === 0)
      return {
        kind: "held",
        words: `No one in your organization is ${person}. Invite them from Team, then ask again.`,
      };
    if (found.length > 1)
      return {
        kind: "held",
        words: `Several people here are ${person}. Ask again with their email address.`,
      };
    const member = found[0]!;
    const userId = member.user?.id ?? member.userId;
    const owned = projectIds.filter((id) => userId !== undefined && input.owners[id] === userId);
    const capped = level === "full" && isGuest(member);
    const given = capped ? "read" : level;
    changes.push(...accessChanges({ clientUserId: member.id, projectIds, owned, choice: given }));
    const who = member.user?.fullName?.trim() || person;
    for (const projectId of projectIds) {
      const project = inventory.get(projectId) ?? projectId;
      if (owned.includes(projectId)) {
        lines.push(`${who} · ${project} stays as it is: their own Mate`);
        continue;
      }
      const read = input.grants[projectId];
      const today =
        read?.status === "ready"
          ? reach(
              read.grants?.find((grant) => grant.clientUserId === member.id)?.roleCode ??
                member.roleCode,
            )
          : undefined;
      const after = given === "remove" ? reach(member.roleCode) : LEVEL_REACH[given];
      lines.push(
        [
          `${who} · ${LEVEL_SAYS[given]} on ${project}`,
          ...(today === undefined ? [] : [changeWord(today, after)]),
          ...(capped ? ["a guest only reads"] : []),
        ].join(" · "),
      );
    }
  }
  return { kind: "ready", changes, dropped, lines };
}

// ---------------------------------------------------------------------------
// The proposal on the ask card
// ---------------------------------------------------------------------------

/** Stage or Production, where the proposal's project is one of its application's environments. */
type Tier = "stage" | "production" | null;

/** The main press, named for what it does: "Restart medusa", "Set on production", "Send to Rossy". */
export function proposalPress(proposal: ZeropsProposal, tier: Tier): string {
  switch (proposal.kind) {
    case "service.restart":
      return `Restart ${proposal.serviceName ?? "it"}`;
    case "service.start":
      return `Start ${proposal.serviceName ?? "it"}`;
    case "service.stop":
      return `Stop ${proposal.serviceName ?? "it"}`;
    case "env.set":
      return tier === null ? `Set ${proposal.params.key}` : `Set on ${tier}`;
    case "domain.add":
      return oneOrMany(proposal.params.domains.length, "Add the domain", "Add the domains");
    case "access.set":
      return "Change access";
    case "mate.message":
      return `Send to ${proposal.params.to.mateName}`;
    case "chief.message":
      return "Ask your Chief";
    case "mcp.add":
      return `Add ${proposal.params.server.title ?? proposal.params.server.name}`;
    case "env.reveal":
      return tier === "production" ? "Reveal production value" : "Reveal";
    case "release.offer":
      return REVIEW_RELEASE_LABEL;
  }
}

/** Where a proposal acts inside its project: the service, or every app's or a service's values. */
function placeIn(proposal: ZeropsProposal): string | null {
  switch (proposal.kind) {
    case "service.restart":
    case "service.start":
    case "service.stop":
    case "domain.add":
    case "env.reveal":
      return proposal.serviceName ?? null;
    case "env.set":
      return proposal.params.scope === "project" ? "every app" : (proposal.serviceName ?? null);
    case "access.set":
      return proposalWhere(proposal);
    case "mate.message":
    case "chief.message":
    case "mcp.add":
    case "release.offer":
      return null;
  }
}

/**
 * The chip: Stage or Production where the proposal's project is one (HQ's structure says), this
 * Mate where it is the conversation's own project (`home`), else the project — the title names
 * which —, each with the service or values it acts on; a message, the Mate it goes to.
 */
export function proposalAskWhere(
  proposal: ZeropsProposal,
  tier: Tier,
  home: string | null,
): AskWhere | null {
  // A message acts in the Mate it goes to: the chip names it.
  if (proposal.kind === "mate.message")
    return { scope: "otherMate", detail: proposal.params.to.mateName };
  if (proposal.kind === "chief.message") return { scope: "otherMate", detail: "Your Chief" };
  if (proposal.kind === "release.offer") return { scope: "production", detail: null };
  const place = placeIn(proposal);
  // Access over the application's projects together is no one environment's: never production's
  // for the project the proposal happens to name.
  if (proposal.kind === "access.set" && spansApplication(proposal))
    return { scope: "project", detail: place };
  if (tier !== null) return { scope: tier, detail: place };
  if (proposal.projectId === home) return { scope: "mate", detail: place };
  return { scope: "project", detail: place };
}

/**
 * The card's state, from HQ's decision record: undecided, someone else's to decide, approved and
 * running, done with who and when, failed in the platform's words, Not now with who and when, or
 * approved before a reload with its end unseen.
 */
export function proposalAskState(input: {
  readonly proposal: ZeropsProposal;
  readonly stage: ProposalStage;
  readonly failure: string | undefined;
  readonly readOnlyReason: string | undefined;
  /** Who decided it, by name, and when, as the conversation's clock says it. */
  readonly by: string | null;
  readonly at: string | null;
  /** What else a done one did, after its own line ("app restarted"). */
  readonly doneWords?: string | undefined;
}): AskState {
  const { proposal, stage, by, at } = input;
  switch (stage) {
    case "open":
      return input.readOnlyReason === undefined
        ? { kind: "waiting" }
        : { kind: "othersToAnswer", words: input.readOnlyReason };
    case "running":
      return { kind: "working", words: proposalOutcomeWords(proposal, "running"), pressed: "main" };
    case "done": {
      const own = proposalOutcomeWords(proposal, "done").replace(/\.$/u, "");
      const words = input.doneWords === undefined ? own : `${own} · ${input.doneWords}`;
      return { kind: "done", words: answeredWords(words, by, at), told: null };
    }
    case "failed":
      return { kind: "failed", words: input.failure ?? FAILED_WORDS };
    case "declined":
      return { kind: "notNow", words: notNowWords(by, at) };
    case "unseen":
      return {
        kind: "replaced",
        words: answeredWords(proposalOutcomeWords(proposal, "unseen").replace(/\.$/u, ""), by, at),
      };
  }
}
