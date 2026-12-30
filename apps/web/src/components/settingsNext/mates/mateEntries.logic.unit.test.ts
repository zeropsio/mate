import { expect, it } from "vite-plus/test";
import type { HqMateEntryRow } from "@t3tools/shared/hqActivity";
import {
  entriesNames,
  entriesPage,
  mateEntriesFixtures,
  visitor,
} from "~/design/mate-entries.fixtures";
import { minutesAgo, NOW } from "~/design/time.fixtures";
import { entriesAccess, mateEntriesFeed, type EntriesPage } from "./mateEntries.logic";

const feed = (key: keyof typeof mateEntriesFixtures) =>
  mateEntriesFeed(mateEntriesFixtures[key].pages, entriesNames, NOW, "24-hour");

// witness: apps/web/src/components/settingsNext/mates/mateEntries.logic.ts | if (mine === true) → if (mine !== undefined)
it("SNM-ENTRIES-ACCESS: Only the Mate's owner opens the read, even when they are an ordinary member.", () => {
  expect(entriesAccess(false, true)).toBe("hidden");
  expect(entriesAccess(false, false)).toBe("withheld");
  expect(entriesAccess(undefined, false)).toBe("reading");
  expect(entriesAccess(true, true)).toBe("read");
  expect(entriesAccess(true, false)).toBe("read");
});

// witness: apps/web/src/components/settingsNext/mates/mateEntries.logic.ts | if (first.state === "failed") → if (first.state === "reading")
it("SNM-ENTRIES-EVIDENCE: A failed read or a gap in watching never says that nobody came in.", () => {
  expect(feed("failed")).toMatchObject({ state: "failed" });
  expect(feed("unwatched")).toMatchObject({
    state: "known",
    notices: [],
    lines: [{ title: "Nobody watched" }],
  });
  expect(feed("silent-now")).toMatchObject({
    notices: [
      expect.stringContaining("Nobody has watched"),
      expect.stringContaining("couldn't read changes"),
      "Nothing is kept here yet.",
    ],
  });
  expect(feed("deployed-by-person")).toMatchObject({ who: undefined });
  expect(feed("nobody")).toMatchObject({
    who: undefined,
    notices: [expect.stringContaining("Nobody came in since")],
  });
  expect(feed("new-owner")).toMatchObject({
    notices: [expect.stringContaining("became yours")],
    foot: expect.stringContaining("Visits by Mate's team"),
  });
  expect(feed("knock")).toMatchObject({
    notices: [expect.stringContaining("Nobody came in since")],
  });
});

// witness: apps/web/src/components/settingsNext/mates/mateEntries.logic.ts | inNow.includes(entry.id) → entry.seenAt != null
it("SNM-ENTRIES-WORDS: Visits distinguish a known end, presence and last sighting, and keep unknown acts, refusals and reasons readable.", () => {
  const at = "2026-01-03T14:02:00",
    endedAt = "2026-01-03T14:06:00";
  const team = { actor: { kind: "operator" }, unknownWho: false } as const;
  const person = { actor: { kind: "person", userId: "river" }, unknownWho: false } as const;
  const cases: [Partial<HqMateEntryRow>, string, string | null, string?][] = [
    [{}, "Somebody came in", "Over SSH, for 4 minutes."],
    [{ id: "here", endedAt: null }, "Somebody is in now", "Over SSH, since 14:02."],
    [
      { id: "here", at: "2026-01-02T14:02:00", endedAt: null },
      "Somebody is in now",
      "Over SSH, since 2 January 14:02.",
    ],
    [
      { endedAt: null, seenAt: "2026-01-03T14:20:00" },
      "Somebody came in",
      "Over SSH, last seen 14:20.",
    ],
    [
      { endedAt: null, seenAt: "2026-01-04T03:16:00" },
      "Somebody came in",
      "Over SSH, at least until 4 January 3:16.",
    ],
    [
      { way: "future", endedAt: at },
      "Somebody came in",
      "By a way we can't name, for under a minute.",
    ],
    [
      { way: "code", endedAt: "2026-01-03T15:07:00" },
      "Somebody came in",
      "In VS Code, for 1 hour 5 minutes.",
    ],
    [
      { way: "zerops", endedAt: "2026-01-05T14:02:00" },
      "Somebody came in",
      "From Zerops, for 2 days.",
    ],
    [{ action: "mate_knocked" }, "Something in this project tried to get in", "It did not get in."],
    [
      { action: "mate_knocked", fromService: "other", times: 214 },
      "The service other tried to get in",
      "214 times since 14:02. It did not get in.",
    ],
    [{ action: "mate_unwatched" }, "Nobody watched", "14:02 to 14:06"],
    [{ action: "mate_unwatched", endedAt: null }, "Nobody watched", "Since 14:02"],
    [
      { action: "mate_unwatched", now: "changes", endedAt: "2026-01-09T14:02:00" },
      "Changes made at Zerops weren't seen",
      "3 to 9 January",
    ],
    [
      { action: "mate_variables_changed", subjectLabel: "hidden" },
      "Somebody changed a variable at Zerops",
      null,
    ],
    [
      { ...person, action: "mate_variables_changed", now: "project" },
      "River changed the project's variables at Zerops",
      null,
    ],
    [{ ...person, action: "mate_deployed" }, "River deployed to this Mate at Zerops", null],
    [
      { ...team, action: "diagnostic_session", subjectLabel: "journal", why: "A build stopped." },
      "Mate's team was in",
      "For 4 minutes, to read the service log. A build stopped.",
    ],
    [
      { ...team, action: "operator_entry", endedAt: null, why: "A build stopped" },
      "Mate's team may be in now",
      "Since 14:02. A build stopped.",
    ],
    [
      { ...team, action: "operator_entry", at: "2026-01-03T02:02:00", endedAt: null, why: " " },
      "Mate's team may have come in",
      "No reason kept.",
    ],
    [{ ...team, action: "operator_entry" }, "Mate's team was in", "For 4 minutes. No reason kept."],
    [
      { ...team, action: "mate_command_run", subjectLabel: "restart", outcome: "refused" },
      "Mate's team restarted it",
      "No reason kept.",
      "Refused",
    ],
    [
      { ...team, action: "mate_command_run", subjectLabel: "update", outcome: "failed" },
      "Mate's team updated it",
      "No reason kept.",
      "Failed",
    ],
    [
      { ...team, action: "mate_command_run", subjectLabel: "diagnostics", outcome: "unknown" },
      "Mate's team ran diagnostics",
      "No reason kept.",
      "No result: it may have run",
    ],
    [{ ...team, action: "mate_command_run", why: "Check." }, "Mate's team ran a command", "Check."],
    [
      { action: "other_action", actor: { kind: "unknown" }, unknownWho: false },
      "Somebody other action",
      null,
    ],
  ];
  const page = entriesPage(
    cases.map(([patch], i) => ({ ...visitor, id: String(i), at, endedAt, ...patch })),
    { inNow: ["here"] },
  );
  const result = mateEntriesFeed(
    [{ before: null, read: { state: "known", page, stale: false } }],
    entriesNames,
    Date.parse("2026-01-03T15:00:00"),
    "24-hour",
  );
  expect(result).toMatchObject({
    who: "Zerops doesn't tell us who came in, so those visits say “Somebody”.",
    lines: cases.map(([, title, line, outcome]) => ({ title, line, outcome: outcome ?? null })),
  });
});

// witness: apps/web/src/components/settingsNext/mates/mateEntries.logic.ts | 10 * 60_000 → 30 * 60_000
it("SNM-ENTRIES-NOW: Current visits lead, and a stale answer describes the present for ten minutes after the last watch.", () => {
  const at = (hour: number) => `2026-01-03T${hour}:02:00`;
  const page = entriesPage(
    [14, 13, 12, 11].map((hour) => ({
      ...visitor,
      id: String(hour),
      at: at(hour),
      endedAt: hour === 11 ? null : at(hour),
    })),
    { inNow: ["11"], watchedSince: at(10) },
  );
  const read = mateEntriesFeed(
    [{ before: null, read: { state: "known", page, stale: false } }],
    entriesNames,
    Date.parse(at(15)),
    "24-hour",
  );
  expect(read).toMatchObject({
    kept: "Kept since 10:02.",
    latest: [{ key: "11" }, { key: "14" }, { key: "13" }],
  });
  for (const age of [5, 10, 11, null]) {
    const watchedUntil = age === null ? null : minutesAgo(age);
    const current = age !== null && age <= 10;
    const stale = (page: ReturnType<typeof entriesPage>) =>
      mateEntriesFeed(
        [{ before: null, read: { state: "known", page, stale: true } }],
        entriesNames,
        NOW,
        "24-hour",
      );
    const open = {
      ...visitor,
      at: minutesAgo(90),
      endedAt: null,
      seenAt: age === 10 ? minutesAgo(60) : watchedUntil,
    };
    const visits = entriesPage([{ ...visitor, id: "over" }, open], {
      watchedUntil,
      inNow: [open.id, "earlier"],
    });
    const warning = expect.stringContaining("Showing the last read");
    expect.soft(stale(visits), String(age)).toMatchObject({
      lines: [
        {},
        current ? { title: "Somebody is in now" } : { line: expect.stringContaining("last seen") },
      ],
      latest: [{ key: current ? open.id : "over" }, {}],
      notices: current ? [expect.stringContaining("from an earlier visit"), warning] : [warning],
    });
    const nobody = entriesPage([], { watchedUntil, nobodySince: minutesAgo(90) });
    expect.soft(stale(nobody), String(age)).toMatchObject({
      notices: current
        ? [expect.stringContaining("Nobody came in"), warning]
        : [warning, "Nothing is kept here yet."],
    });
  }
  const unseen = entriesPage([{ ...visitor, id: "over" }], { inNow: ["7"] });
  for (const stale of [true, false])
    expect(
      mateEntriesFeed(
        [{ before: null, read: { state: "known", page: unseen, stale } }],
        entriesNames,
        NOW,
        "24-hour",
      ),
    ).toMatchObject({
      notices: [
        stale
          ? "Couldn't read this again. Showing the last read."
          : "Somebody is in now, from an earlier visit.",
      ],
    });
});

// witness: apps/web/src/components/settingsNext/mates/mateEntries.logic.ts | until > newestUntil → until < newestUntil
it("SNM-ENTRIES-WHOLE: The latest watch answers for every visit unless any page reports a gap.", () => {
  const read = (over: Parameters<typeof entriesPage>[1]) => ({
    state: "known" as const,
    page: entriesPage([visitor], over),
    stale: false,
  });
  const notices = (...reads: EntriesPage["read"][]) => {
    const result = mateEntriesFeed(
      reads.map((one, i) => ({ before: i === 0 ? null : String(i), read: one })),
      entriesNames,
      NOW,
      "24-hour",
    );
    return result.state === "known" ? result.notices : result.state;
  };
  const at = "2026-01-03T10:02:00";
  const open = { ...visitor, id: "7", endedAt: null };
  for (const here of [false, true]) {
    const first = entriesPage([], { watchedUntil: minutesAgo(2), inNow: here ? ["7"] : [] });
    const second = entriesPage([open], { watchedUntil: minutesAgo(5), inNow: here ? [] : ["7"] });
    expect
      .soft(
        mateEntriesFeed(
          [
            { before: null, read: { state: "known", page: first, stale: false } },
            { before: "7", read: { state: "known", page: second, stale: true } },
          ],
          entriesNames,
          NOW,
          "24-hour",
        ),
      )
      .toMatchObject({ lines: [{ here }] });
  }
  const nobody = read({ watchedUntil: minutesAgo(2), nobodySince: at });
  const present = read({ watchedUntil: minutesAgo(2), inNow: ["7"] });
  const operator = read({ watchedUntil: minutesAgo(2), nobodySince: null });
  expect.soft(notices(nobody, operator)).toEqual([]);
  expect
    .soft(notices(read({ watchedUntil: minutesAgo(5) }), present))
    .toEqual([expect.stringContaining("from an earlier visit")]);
  expect
    .soft(notices({ ...present, stale: true }, nobody))
    .toEqual([
      expect.stringContaining("Nobody came in"),
      expect.stringContaining("Showing the last read"),
    ]);
  expect(notices(read({ nobodySince: at }), read({ unwatchedSince: at }))).toEqual([
    expect.stringContaining("Nobody has watched since"),
  ]);
  expect(notices(read({ inNow: ["further"] }))).toEqual([
    "Somebody is in now, from an earlier visit.",
  ]);
  expect(notices(read({ inNow: [visitor.id] }))).toEqual([]);
  const { watchedSince: _, ...earlier } = entriesPage([visitor]);
  expect(notices({ state: "known", page: earlier, stale: false })).toEqual([]);
  expect(notices(read({ watchedSince: null }))).toEqual([
    expect.stringContaining("Entries are not kept for this Mate yet"),
  ]);
});

// witness: apps/web/src/components/settingsNext/mates/mateEntries.logic.ts | before: last.before → before: pages[0]!.before
it("SNM-ENTRIES-OLDER: A failed older page keeps the newest lines and retries its own cursor, while a refusal hides every page.", () => {
  const older = (read: EntriesPage["read"]) =>
    mateEntriesFeed(
      [...mateEntriesFixtures.older.pages, { before: "previous", read }],
      entriesNames,
      NOW,
      "24-hour",
    );
  expect(older({ state: "failed", words: "Read failed" })).toMatchObject({
    state: "known",
    tail: "failed",
    before: "previous",
    lines: expect.arrayContaining([expect.objectContaining({ key: visitor.id })]),
  });
  expect(older({ state: "withheld" })).toEqual({ state: "withheld" });
  expect(feed("stale")).toMatchObject({
    notices: [expect.stringContaining("Showing the last read")],
  });
});
