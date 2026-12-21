/**
 * Activity in a person's words, with routine Git credential issuances folded by Mate and day.
 */
import type { ActivityPageRead } from "@t3tools/client-runtime/data";
import type { HqActivityActor, HqActivityEntry } from "@t3tools/shared/hqActivity";
import { listWords } from "@t3tools/shared/listWords";

export interface ActivityNames {
  /** A person's name by their Zerops user id. */
  readonly person: (userId: string) => string | undefined;
  /** The name HQ gives a Mate, by its project id. */
  readonly mate: (projectId: string) => string | undefined;
  /** A project's Zerops name by its id. */
  readonly project: (projectId: string) => string | undefined;
  /** Membership in HQ's current, complete placement answer, when it has one. */
  readonly listedByHq: ((projectId: string) => boolean) | null;
}

export interface ActivityPage {
  readonly before: string | null;
  readonly read: ActivityPageRead;
}

type ActivityReference =
  | { readonly kind: "named"; readonly name: string }
  | { readonly kind: "removed" }
  | { readonly kind: "unknown"; readonly target: "Mate" | "project" };

interface ActivityLine {
  readonly key: string;
  readonly at: string;
  readonly who: string;
  readonly what: string;
  /** What it was done to. */
  readonly subject: ActivityReference | null;
  /** How it ended, when not as asked: `null` for an act that took effect. */
  readonly outcome: string | null;
}

const READS: Readonly<Record<string, string>> = {
  "chief.projects": "the organization's projects",
  "chief.services": "the services",
  "chief.members": "the organization's members",
};

/** What an operator's Mate command did, by the kind HQ records as its label (never the command). */
const COMMAND_KINDS: Readonly<Record<string, (mate: string) => string>> = {
  restart: (mate) => `restarted ${mate}`,
  update: (mate) => `updated ${mate}`,
  diagnostics: (mate) => `ran diagnostics on ${mate}`,
};

/** What an operator's diagnostic session read, by the words HQ records as its label. */
const SESSION_READS: Readonly<Record<string, string>> = {
  conversations: "conversations",
  directory: "folders",
  files: "files",
  journal: "the service log",
  state: "the Mate's state",
};

/** How long a diagnostic session went on, from its first command to the end of its last. */
function sessionLength(at: string, endedAt: string): string {
  const minutes = Math.round((Date.parse(endedAt) - Date.parse(at)) / 60_000);
  if (!(minutes >= 1)) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
}

/** A diagnostic session's length and what it read, as its line's note. */
function sessionNote(entry: {
  readonly at: string;
  readonly endedAt?: string | null;
  readonly subjectLabel: string | null;
}): string {
  const length =
    entry.endedAt === undefined || entry.endedAt === null
      ? null
      : sessionLength(entry.at, entry.endedAt);
  const reads = (entry.subjectLabel ?? "")
    .split(",")
    .flatMap((word) => (SESSION_READS[word] === undefined ? [] : [SESSION_READS[word]]));
  const read = reads.length === 0 ? null : `read ${listWords(reads)}`;
  return [length, read].filter((part) => part !== null).join(", ") || "read the Mate";
}

const OUTCOMES: Readonly<Record<HqActivityEntry["outcome"], string | null>> = {
  ok: null,
  refused: "Refused",
  failed: "Failed",
  unknown: "No result: it may have run",
};

function projectReference(
  names: ActivityNames,
  projectId: string,
  target: "Mate" | "project",
): ActivityReference {
  const name =
    names.mate(projectId) ?? (target === "project" ? names.project(projectId) : undefined);
  if (name !== undefined) return { kind: "named", name };
  if (names.listedByHq?.(projectId) === false) return { kind: "removed" };
  return { kind: "unknown", target };
}

export function activityReferenceLabel(reference: ActivityReference): string {
  switch (reference.kind) {
    case "named":
      return reference.name;
    case "removed":
      return "a removed project";
    case "unknown":
      return `a ${reference.target}`;
  }
}

function activityWho(actor: HqActivityActor, names: ActivityNames): string {
  switch (actor.kind) {
    case "person":
      return names.person(actor.userId) ?? "A person";
    case "mate": {
      const mate = activityReferenceLabel(projectReference(names, actor.mateProjectId, "Mate"));
      return actor.forUserId === null
        ? mate
        : `${mate} for ${names.person(actor.forUserId) ?? "a person"}`;
    }
    case "github":
      return "GitHub";
    case "core":
      return "HQ";
    case "operator":
      return "A Zerops operator";
  }
}

function activityWhat(entry: HqActivityEntry, names: ActivityNames): string {
  const change = entry.number === null ? "a change" : `change #${entry.number}`;
  switch (entry.action) {
    case "opened":
      return `opened ${change}`;
    case "merged":
      return `merged ${change}`;
    case "closed":
      return `closed ${change}`;
    case "handed":
      return `handed ${change} to a Mate`;
    case "git_password_issued":
      return "made a Git password";
    case "git_password_revoked":
      return "revoked a Git password";
    case "mate_git_credential_issued":
      return "got a Git credential";
    case "mate_git_credential_revoked":
      return "revoked a Mate's Git credential";
    case "project_key_revoked":
      return "revoked a project's key";
    case "value_revealed":
      return "showed a hidden value";
    case "escalated_read": {
      const read = (entry.subjectLabel !== null && READS[entry.subjectLabel]) || "the organization";
      return `read ${read} with a person's rights`;
    }
    case "mate_command_run": {
      const mate =
        entry.subjectId === null
          ? "a Mate"
          : activityReferenceLabel(projectReference(names, entry.subjectId, "Mate"));
      const kind = entry.subjectLabel === null ? undefined : COMMAND_KINDS[entry.subjectLabel];
      return kind === undefined ? `ran a command on ${mate}` : kind(mate);
    }
    case "diagnostic_session": {
      const mate =
        entry.subjectId === null
          ? "a Mate"
          : activityReferenceLabel(projectReference(names, entry.subjectId, "Mate"));
      return `held a diagnostic session on ${mate}`;
    }
    // HQ follows GitHub's default branch: its switch moves what Mate calls main, told once here
    // (`zeropsio/mate-hq:spec/git.md`), its branches as "old → new".
    case "main_branch_switched":
      return "switched the default branch Mate's main follows";
    default:
      return entry.action.replaceAll("_", " ");
  }
}

function activitySubject(entry: HqActivityEntry, names: ActivityNames): ActivityLine["subject"] {
  switch (entry.action) {
    case "opened":
    case "merged":
    case "closed":
    case "handed": {
      const where = entry.repo ?? "";
      const title = entry.subjectLabel ?? "";
      const text = [where, title].filter((part) => part.length > 0).join(": ");
      return text.length > 0 ? { kind: "named", name: text } : null;
    }
    case "mate_command_run":
      return null;
    case "main_branch_switched": {
      const text = [entry.repo ?? "", entry.subjectLabel ?? ""].filter(Boolean).join(": ");
      return text.length > 0 ? { kind: "named", name: text } : null;
    }
    case "diagnostic_session":
      return { kind: "named", name: sessionNote(entry) };
    case "escalated_read":
    case "project_key_revoked":
    case "value_revealed":
      return entry.subjectId === null ? null : projectReference(names, entry.subjectId, "project");
    case "mate_git_credential_issued":
    case "mate_git_credential_revoked":
      return entry.subjectId === null ? null : projectReference(names, entry.subjectId, "Mate");
    default:
      return entry.subjectLabel === null ? null : { kind: "named", name: entry.subjectLabel };
  }
}

function activityLine(entry: HqActivityEntry, names: ActivityNames): ActivityLine {
  return {
    key: entry.id,
    at: entry.at,
    who: activityWho(entry.actor, names),
    what: activityWhat(entry, names),
    subject: activitySubject(entry, names),
    outcome: OUTCOMES[entry.outcome],
  };
}

/** HQ pages come newest first. Keep the latest routine issuance on each day in the viewer's time
 * zone, including when that day's entries straddle a cursor. Other outcomes remain individual. */
export function activityLines(pages: ReadonlyArray<ActivityPage>, names: ActivityNames) {
  const seen = new Set<string>();
  return pages.map((page) => {
    const lines: ActivityLine[] = [];
    if (page.read.state === "known") {
      for (const entry of page.read.page.entries) {
        if (
          entry.action === "mate_git_credential_issued" &&
          entry.outcome === "ok" &&
          entry.actor.kind === "mate" &&
          entry.actor.forUserId === null
        ) {
          const key = `${new Date(entry.at).toDateString()}:${entry.actor.mateProjectId}`;
          if (seen.has(key)) continue;
          seen.add(key);
        }
        lines.push(activityLine(entry, names));
      }
    }
    return { ...page, lines };
  });
}
