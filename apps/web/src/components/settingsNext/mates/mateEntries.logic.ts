import type { MateEntriesPageRead } from "@t3tools/client-runtime/data";
import { clockWords, dayWords, sameDay, type HourClock } from "@t3tools/shared/dateWords";
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  activityFace,
  activityWho,
  bareAction,
  OUTCOMES,
  sentence,
  sessionReads,
  WAYS,
  type ActivityNames,
  type ActivityFace,
} from "~/components/settings/activitySettings.logic";
import { formatDayHeading } from "~/timestampFormat";

type Entry = Extract<MateEntriesPageRead, { state: "known" }>["page"]["entries"][number];

export function entriesAccess(mine: boolean | undefined, section: boolean) {
  if (mine === true) return "read";
  if (section) return "hidden";
  return mine === undefined ? "reading" : "withheld";
}

function date(at: string, short = false) {
  return `${new Date(at).getDate()} ${dayWords(at, short ? "monthShort" : "month")}`;
}

function duration(at: string, end: string) {
  const ms = Date.parse(end) - Date.parse(at);
  if (ms < 60_000) return "under a minute";
  const minutes = Math.round(ms / 60_000);
  if (minutes >= 2 * 24 * 60) return countWords(Math.round(minutes / (24 * 60)), "day");
  return [
    minutes >= 60 ? countWords(Math.floor(minutes / 60), "hour") : null,
    minutes % 60 ? countWords(minutes % 60, "minute") : null,
  ]
    .filter(Boolean)
    .join(" ");
}

function gapWords(
  { at, endedAt, now }: Entry,
  time: (at: string) => string,
  since: (at: string) => string,
) {
  if (!endedAt) return `Since ${since(at)}`;
  if (sameDay(at, endedAt)) return `${time(at)} to ${time(endedAt)}`;
  if (now === "changes") {
    const start = new Date(at),
      end = new Date(endedAt);
    const from =
      start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()
        ? start.getDate()
        : date(at);
    return `${from} to ${date(endedAt)}`;
  }
  return `${date(at)} ${time(at)} to ${date(endedAt)} ${time(endedAt)}`;
}

function reason(why: Entry["why"]) {
  const words = why?.trim().replace(/\.+$/, "");
  return words ? `${words}.` : "No reason kept.";
}

function entryWords(
  entry: Entry,
  names: ActivityNames,
  inNow: readonly string[],
  now: number,
  time: (at: string) => string,
  since: (at: string) => string,
) {
  const { at, endedAt, seenAt, actor, action, subjectLabel } = entry;
  const unknown = entry.unknownWho || actor.kind === "unknown";
  const who = unknown ? "Somebody" : activityWho(actor, names);
  const face: ActivityFace =
    unknown || action === "mate_knocked" ? { kind: "somebody" } : activityFace(actor, names);
  function row(title: string, line: string | null, outcome: string | null = null, here = false) {
    const heading = formatDayHeading(at, now);
    return {
      key: entry.id,
      at,
      face,
      title,
      line,
      outcome,
      here,
      nameless: unknown && action === "mate_entered",
      knock: action === "mate_knocked",
      gap: action === "mate_unwatched",
      time: time(at),
      day: heading === "Today" || heading === "Yesterday" ? heading : date(at, true),
    };
  }
  switch (action) {
    case "mate_entered": {
      const seen = seenAt ?? at;
      const present = !endedAt && inNow.includes(entry.id);
      const way =
        entry.way && Object.hasOwn(WAYS, entry.way) ? WAYS[entry.way] : "by a way we can't name";
      const when = endedAt
        ? `for ${duration(at, endedAt)}`
        : present
          ? `since ${since(at)}`
          : sameDay(at, seen)
            ? `last seen ${time(seen)}`
            : `at least until ${date(seen)} ${time(seen)}`;
      return row(
        `${who} ${present ? "is in now" : "came in"}`,
        `${sentence(way!)}, ${when}.`,
        null,
        present,
      );
    }
    case "mate_knocked": {
      const source = entry.fromService
        ? `The service ${entry.fromService}`
        : "Something in this project";
      const times = entry.times ?? 1;
      const tries = oneOrMany(times, "", `${countWords(times, "time")} since ${time(at)}. `);
      return row(`${source} tried to get in`, `${tries}It did not get in.`);
    }
    case "mate_unwatched":
      return row(
        entry.now === "changes" ? "Changes made at Zerops weren't seen" : "Nobody watched",
        gapWords(entry, time, since),
      );
    case "mate_variables_changed":
      return row(
        `${who} changed ${entry.now === "project" ? "the project's variables" : "a variable"} at Zerops`,
        null,
      );
    case "mate_deployed":
      return row(`${who} deployed to this Mate at Zerops`, null);
    case "diagnostic_session":
    case "operator_entry": {
      if (action === "operator_entry" && !endedAt)
        return now - Date.parse(at) < 12 * 3_600_000
          ? row("Mate's team may be in now", `Since ${since(at)}. ${reason(entry.why)}`, null, true)
          : row("Mate's team may have come in", reason(entry.why));

      const details = [
        endedAt ? `for ${duration(at, endedAt)}` : null,
        action === "diagnostic_session" ? sessionReads(subjectLabel) : null,
      ]
        .filter(Boolean)
        .join(", ");
      return row(
        "Mate's team was in",
        `${details ? sentence(details) + ". " : ""}${reason(entry.why)}`,
      );
    }
    case "mate_command_run": {
      const command =
        subjectLabel === "restart"
          ? "restarted it"
          : subjectLabel === "update"
            ? "updated it"
            : subjectLabel === "diagnostics"
              ? "ran diagnostics"
              : "ran a command";
      const outcome = entry.outcome;
      return row(
        `Mate's team ${command}`,
        reason(entry.why),
        outcome === "refused" || outcome === "failed" || outcome === "unknown"
          ? OUTCOMES[outcome]
          : null,
      );
    }
    default:
      return row(`${who} ${bareAction(action)}`, null);
  }
}
export type MateEntryLine = ReturnType<typeof entryWords>;

/** The three lines a Mate's page shows: whoever may be in now comes before a newer visit that is over. */
function latest(lines: readonly MateEntryLine[]) {
  return [...lines.filter((line) => line.here), ...lines.filter((line) => !line.here)].slice(0, 3);
}
export interface EntriesPage {
  readonly before: string | null;
  readonly read: MateEntriesPageRead;
}

export function mateEntriesFeed(
  pages: readonly EntriesPage[],
  names: ActivityNames,
  now: number,
  clock: HourClock,
) {
  if (pages.some(({ read }) => read.state === "withheld")) return { state: "withheld" } as const;
  const first = pages[0]?.read;
  if (!first || first.state === "unread" || first.state === "reading")
    return { state: "reading" } as const;
  if (first.state === "failed") return { state: "failed" } as const;
  if (first.state !== "known") return { state: "notKept" } as const;
  const { watchedSince, ownedFrom, changesUnreadSince } = first.page;
  let unwatchedSince: string | null = null;
  let newest = first;
  let newestUntil = -Infinity;
  for (const { read } of pages) {
    if (read.state !== "known") continue;
    unwatchedSince ??= read.page.unwatchedSince;
    const until = read.page.watchedUntil ? Date.parse(read.page.watchedUntil) : -Infinity;
    if (until > newestUntil || (until === newestUntil && newest.stale && !read.stale)) {
      newest = read;
      newestUntil = until;
    }
  }
  const current = !unwatchedSince && (!newest.stale || now - newestUntil <= 10 * 60_000);
  // An entry of ours changes the answer without a new word of the watcher.
  const contradicted = pages.some(
    ({ read }) =>
      read.state === "known" &&
      !read.page.nobodySince &&
      (newest.stale || !read.stale) &&
      read.page.watchedUntil === newest.page.watchedUntil,
  );
  const nobodySince = current && !contradicted ? newest.page.nobodySince : null;
  const inNow = current ? newest.page.inNow : [];
  const time = (at: string) => clockWords(at, "time", clock).replace(/^0/, "");
  const since = (at: string) => (sameDay(at, now) ? time(at) : `${date(at)} ${time(at)}`);
  const from = (at: string) => (sameDay(at, now) ? time(at) : date(at));
  const displayNames = {
    ...names,
    person: (id: string) =>
      names
        .person(id)
        ?.replace(/\s*\([^()]*@[^()]*\)$/, "")
        .replace(/\S+@\S+/g, "")
        .trim() || undefined,
  };
  const notices: string[] = [];
  const lines: MateEntryLine[] = [];
  let stale = false;
  for (const { read } of pages) {
    if (read.state !== "known") break;
    stale ||= read.stale;
    for (const entry of read.page.entries)
      lines.push(entryWords(entry, displayNames, inNow, now, time, since));
  }
  const changed = ownedFrom && watchedSince && Date.parse(ownedFrom) > Date.parse(watchedSince);
  if (watchedSince === null)
    notices.push("Entries are not kept for this Mate yet. They will be after its next update.");
  else if (nobodySince) {
    const start =
      changed && Date.parse(nobodySince) === Date.parse(ownedFrom)
        ? "this Mate became yours"
        : "we began to keep this";
    notices.push(`Nobody came in since ${from(nobodySince)}, when ${start}.`);
  }
  if (inNow.some((id) => !lines.some((line) => line.key === id)))
    notices.push("Somebody is in now, from an earlier visit.");
  if (unwatchedSince) notices.push(`Nobody has watched since ${since(unwatchedSince)}.`);
  if (changesUnreadSince)
    notices.push(`We couldn't read changes made at Zerops since ${since(changesUnreadSince)}.`);
  if (stale) notices.push("Couldn't read this again. Showing the last read.");
  if (watchedSince !== null && !lines.length && !nobodySince)
    notices.push("Nothing is kept here yet.");
  const last = pages.at(-1)!;
  const tail =
    last.read.state === "known"
      ? last.read.page.next === null
        ? "end"
        : "older"
      : last.read.state;
  return {
    state: "known",
    notices,
    lines,
    latest: latest(lines),
    // The notice that nobody came in names the same day.
    kept:
      watchedSince && nobodySince !== watchedSince
        ? `Kept since ${from(watchedSince)}.`
        : undefined,
    // Said once for the list: a visit names nobody, and a row repeating that would say nothing new.
    who: lines.some((line) => line.nameless)
      ? "Zerops doesn't tell us who came in, so those visits say “Somebody”."
      : undefined,
    foot: changed
      ? `Visits by Mate's team are listed from ${from(ownedFrom)}, when this Mate became yours.`
      : undefined,
    tail,
    before: last.before,
  } as const;
}
