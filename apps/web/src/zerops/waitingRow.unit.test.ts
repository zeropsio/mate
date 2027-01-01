import { githubConnectionLocation } from "~/components/zerops/gitMirror.logic";
import { mateServiceAsks } from "@t3tools/client-runtime/zerops/mateServiceAsks";
import type { NeedsYouItem } from "@t3tools/client-runtime/data";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  isOrgWait,
  needsYouIn,
  needsYouEntries,
  needsYouList,
  projectWaitLabel,
} from "~/zerops/waiting.logic";
import {
  needsYouRow,
  readAccessLocation,
  resumableInstallation,
  waitAskers,
  waitingProjectId,
  waitingAct,
  waitingPhrase,
} from "~/zerops/waitingKinds";
import { useCrewViewAskStore } from "~/zerops/crew/crewTab";
import { mediaNotNowWord } from "~/zerops/made/madeStanding";
import { openCrewWait } from "~/zerops/waitingOpens";
import { sharedAccountsOf, waitingRowOf, type WaitingRowFacts } from "~/zerops/waitingRow";

const since = "2026-01-15T08:15:00.000Z";
const facts: WaitingRowFacts = {
  mates: new Map([
    [
      "juno",
      {
        place: { projectId: "juno", name: "Juno", tint: "olive", shape: "hexagon" } as const,
        appName: "Coffee",
      },
    ],
  ]),
  faceOf: () => ({ name: "Juno", tint: "olive", shape: "hexagon" }),
  crews: new Map(),
  appNames: new Map([["tea", "Tea"]]),
  sharedAccounts: new Set(),
};
const asked = (
  kind: "answer" | "merge" | "take" | "mark-done",
  task?: string,
): Extract<NeedsYouItem, { kind: "work" }> => ({
  kind: "work",
  appId: "tea",
  projectId: "juno",
  sourceKey: "c:17",
  title: "Which tea first",
  ask: { kind, since },
  ...(task === undefined ? {} : { task }),
});

// witness: apps/web/src/zerops/waitingRow.ts | outcome: item.kind, → outcome: "release-failed",
it("CDS-RELEASE-UNKNOWN: An unknown deploy opens its own project's release even when another project uses the same tag", () => {
  const row = (appId: string, kind: "release-unknown" | "release-failed") =>
    waitingRowOf({ kind, appId, sourceKey: "release:v4", tag: "v4" }, facts);
  const unknown = row("tea", "release-unknown");
  const other = row("coffee", "release-unknown");
  const failed = row("tea", "release-failed");
  expect(unknown.key).toBe(failed.key);
  expect(unknown.key).not.toBe(other.key);
  const { work } = needsYouList([other, unknown]);
  for (const groupId of ["tea", "coffee"]) {
    expect(needsYouIn(work, groupId, new Set())).toMatchObject([
      {
        item: { kind: "release", release: { groupId, tag: "v4" } },
        row: { title: "Deploy status unknown for v4", word: "See why" },
      },
    ]);
  }
  expect(projectWaitLabel(work.find((entry) => entry.key === unknown.key)!)).toBe(
    "Check Tea's release",
  );
  expect(waitingPhrase(unknown)).toBe("Check Tea's release");
  expect(waitingAct(unknown)).toEqual({ press: "go" });
  expect(needsYouRow(failed)).toMatchObject({ title: "Release v4 failed", word: "See why" });
});

// witness: apps/web/src/zerops/waitingRow.ts |   if (item.task === undefined && ref.change !== null) { →   if (ref.change !== null) {
it("CDS-TASKASK: An ask of a task that has a change already opens the task: its question where it is answered, its Take with the task's id; the change's own ask opens the change; breaks: a press on a Mate's question opens the change, where nothing can be answered", () => {
  const question = waitingRowOf(asked("answer", "gifts"), facts);
  expect(question).toMatchObject({
    kind: "asked",
    board: { appId: "tea", taskId: "gifts", title: "Which tea first" },
  });
  expect(waitingRowOf(asked("take", "gifts"), facts)).toMatchObject({
    kind: "given",
    mate: { given: { appId: "tea", taskId: "gifts" } },
  });
  expect(waitingRowOf(asked("merge"), facts)).toMatchObject({
    kind: "change",
    mate: { change: { groupId: "tea", number: 17, need: "merge" } },
  });
});

// witness: apps/web/src/zerops/waitingRow.ts | if (need === "answer" && task != null && view !== undefined) { → if (false && need === "answer" && task != null && view !== undefined) {
it("CDS-SOURCEOPEN: A question of the task a Mate is on opens that task on the Board of its application, whoever put it; breaks: the one asked for a schedule's task lands in the Mate's chat, where nothing answers it", () => {
  const juno = facts.mates.get("juno");
  if (juno === undefined) throw new Error("Missing Mate");
  const task = { id: "gifts", title: "Gift notes", url: null };
  const held = { ...facts, mates: new Map([["juno", { ...juno, task }]]) };
  expect(waitingRowOf(asked("answer", "gifts"), held)).toMatchObject({
    kind: "task",
    task: { appId: "tea", taskId: "gifts", title: "Gift notes" },
  });
});

// witness: apps/web/src/zerops/waitingRow.ts | ("appId" in item ? appNames.get(item.appId) : undefined) ?? "Project" → view?.appName ?? "Project"
it("CDS-MOVEDMATE: An ask names the project it is of, though its Mate has moved to another; what the Mate itself asks names the Mate's; breaks: a change of one project reads as another project's", () => {
  const rows = [
    waitingRowOf(asked("take", "gifts"), facts),
    waitingRowOf(asked("merge"), facts),
    waitingRowOf(
      { kind: "mate", projectId: "juno", sourceKey: "main", question: "input", turnId: null },
      facts,
    ),
  ];
  expect(rows.map((row) => ("mate" in row ? row.mate.appName : null))).toEqual([
    "Tea",
    "Tea",
    "Coffee",
  ]);
});

// witness: apps/web/src/zerops/waitingKinds.ts | : { press: "open", body: "send" }, → : GO,
it("CDS-SENDASK: A Mate's question that waits for a Send says who wants to ask whom, its press Send, and opens in place to the card of its conversation; where the Mate's conversation is not known, the press goes to the Mate; breaks: the row names no asked Mate, or its press leaves the overview", () => {
  const item = {
    kind: "send",
    projectId: "juno",
    sourceKey: "p-1",
    threadId: "main",
    to: "Shop - Dispo",
    since,
  } as const;
  const place = { projectId: "juno", name: "Juno", tint: "olive", shape: "hexagon" } as const;
  const held = waitingRowOf(item, {
    ...facts,
    mates: new Map([["juno", { place: { ...place, environmentId: "env" }, appName: "Coffee" }]]),
  });
  expect(held).toMatchObject({
    kind: "send",
    since,
    mate: { threadId: "main", send: { proposalId: "p-1", to: "Dispo" } },
  });
  expect(needsYouRow(held)).toMatchObject({
    title: "Juno wants to ask Dispo",
    word: "Send",
  });
  expect(waitingAct(held)).toEqual({ press: "open", body: "send" });
  expect(waitingAct(waitingRowOf(item, facts))).toEqual({ press: "go" });
});

// witness: apps/web/src/zerops/waitingRow.ts | ...(item.stopped ? { stopped: true as const } : {}), → ...{},
it("CDS-REPOASK: A question about a repository's GitHub names the repository to the Owner or Admin who may answer it, and its press goes to the conversation that asks; the Mate's own person, who may not, reads whom it waits for; a stopped Mate's says that it is stopped and opens it, where it starts; breaks: the member is asked to answer what Mate refuses from them, or Answer opens a Mate that cannot take one", () => {
  const place = { projectId: "juno", name: "Juno", tint: "olive", shape: "hexagon" } as const;
  const named = {
    ...facts,
    mates: new Map([["juno", { place: { ...place, environmentId: "env" }, appName: "Coffee" }]]),
  };
  const asked = (on: "origin" | "mirror", repository: string, stopped?: true) =>
    waitingRowOf(
      {
        ...(stopped === undefined ? {} : { stopped }),
        kind: "repo",
        on,
        projectId: "juno",
        sourceKey: "q-1",
        threadId: "side",
        repository,
        since,
      },
      named,
    );
  const origin = asked("origin", "acme/shop");
  expect(origin).toMatchObject({ kind: "repo", since, mate: { threadId: "side" } });
  expect(needsYouRow(origin)).toMatchObject({
    title: "Juno asks where to keep acme/shop",
    word: "Answer",
  });
  expect(waitingAct(origin)).toEqual({ press: "go" });
  expect(needsYouRow(asked("mirror", "shop")).title).toBe("Juno asks to connect shop to GitHub");
  const stopped = asked("origin", "acme/shop", true);
  expect(needsYouRow(stopped)).toMatchObject({
    title: "Juno asks where to keep acme/shop · Juno is stopped",
    word: "Open",
  });
  expect(waitingPhrase(stopped)).toBe("Start Juno");
  const heldOn = (on: "origin" | "mirror", name: string) =>
    waitingRowOf(
      {
        kind: "mate",
        projectId: "juno",
        sourceKey: "side",
        question: "input",
        turnId: null,
        held: { on, name },
      },
      named,
    );
  const held = heldOn("origin", "acme/shop");
  expect(needsYouRow(heldOn("mirror", "shop")).title).toBe(
    "Juno waits for an Owner or Admin to connect shop to GitHub",
  );
  expect(needsYouRow(held)).toMatchObject({
    title: "Juno waits for an Owner or Admin to bring in acme/shop",
    word: "Open",
  });
  expect(waitingAct(held)).toEqual({ press: "go" });
});

// witness: apps/web/src/zerops/waitingRow.ts | (projectId === null ? undefined : crews.get(projectId)?.environmentId) → undefined
it("CDS-ASKFIRSTVISIT: What a Mate asks opens in place in a browser that has never connected to that Mate, by the environment HQ names; breaks: a question's press leaves the overview until its Mate was opened once", () => {
  const read = {
    ...facts,
    crews: new Map([["juno", { environmentId: "env", standing: undefined }]]),
  };
  const asks = [
    { kind: "send", projectId: "juno", sourceKey: "p-1", threadId: "main", to: "Dispo", since },
    { kind: "mate", projectId: "juno", sourceKey: "main", question: "input", turnId: null },
  ] as const;
  expect(asks.map((item) => waitingAct(waitingRowOf(item, read)))).toEqual([
    { press: "open", body: "send" },
    { press: "open", body: "answer" },
  ]);
});

// witness: apps/web/src/zerops/waitingRow.ts | { text: activity?.question }), → { text: activity?.question ?? activity?.snippet }),
it("CDS-ASKNOTSAID: A row whose Mate's question is not read yet says only that the Mate asks, never its last message; breaks: a press on Answer puts a message about something else where the question stood", () => {
  const item = {
    kind: "mate",
    projectId: "juno",
    sourceKey: "main",
    question: "input",
    turnId: null,
  } as const;
  const place = { projectId: "juno", name: "Juno", tint: "olive", shape: "hexagon" } as const;
  const said = { threadId: "main", kind: "input", snippet: "#12 is merged" };
  const titleWith = (activity: object) =>
    needsYouRow(
      waitingRowOf(item, {
        ...facts,
        mates: new Map([["juno", { place, activity: activity as never }]]),
      }),
    ).title;
  expect([titleWith(said), titleWith({ ...said, question: "Which tea?" })]).toEqual([
    "Juno asks you",
    "Juno asks: Which tea?",
  ]);
});

// witness: apps/web/src/zerops/waitingRow.ts |       view?.place ?? faceOf(item.projectId); →       faceOf(item.projectId);
it("CDS-OLDKEY: A handed-over Mate's old key names the Mate as its menu row does and its project, its press Delete old key on the deletion HQ holds; breaks: an Owner reads whose key it is wrongly, or their press continues nothing", () => {
  const row = waitingRowOf(
    { kind: "old-key", appId: "tea", projectId: "juno", sourceKey: "op-1" },
    { ...facts, faceOf: () => ({ name: "Mate", tint: "slate", shape: "seal" }) },
  );
  expect(row).toMatchObject({
    kind: "old-key",
    oldKey: {
      groupId: "tea",
      appName: "Tea",
      projectId: "juno",
      name: "Juno",
      operationId: "op-1",
    },
  });
  expect(needsYouRow(row)).toEqual({
    title: "Juno no longer uses its old key, but it still works in Zerops",
    word: "Delete old key",
  });
});

// witness: apps/web/src/zerops/waitingRow.ts | provider: openCodeKeyProviderOfModel(item.sourceKey)?.name ?? item.sourceKey, → provider: item.sourceKey,
it("CDS-ORGWAITS: What waits in the organization names the GitHub account to accept and the model provider by its own name, each with its press, and stands on the organization's own card; breaks: an Owner reads an id, or the row stands among a project's", () => {
  const rows = [
    waitingRowOf({ kind: "installation", sourceKey: "7", account: "leaf-labs", since }, facts),
    waitingRowOf({ kind: "installation", sourceKey: "8" }, facts),
    waitingRowOf({ kind: "model-key", sourceKey: "nebius", since }, facts),
  ];
  expect(rows[0]).toMatchObject({ installationId: "7", since });
  expect(rows.map((row) => needsYouRow(row))).toEqual([
    { title: "leaf-labs added Mate on GitHub and waits for your OK", word: "Accept" },
    { title: "A GitHub account added Mate and waits for your OK", word: "Open" },
    { title: "Nebius Token Factory refused the organization's API key", word: "Replace" },
  ]);
  expect(needsYouEntries(needsYouList(rows)).map(isOrgWait)).toEqual([true, true, true]);
});

// witness: apps/web/src/zerops/waiting.logic.ts | return item === first ? [{ ...item, people }] : []; → return [item];
it("CDS-VOICEWAITS: Everybody who asks for voice stands in one row, since one key answers them all, and a broken voice key says which press mends it; breaks: an admin answers three rows with one key, or reads somebody's id", () => {
  const asks = (sourceKey: string, called?: string) =>
    waitingRowOf(
      {
        kind: "voice-ask",
        sourceKey,
        since,
        ...(called === undefined ? {} : { person: { called, avatarUrl: null } }),
      },
      facts,
    );
  const list = needsYouList([
    asks("u-1", "Eva"),
    waitingRowOf({ kind: "voice-key", sourceKey: "openai", need: "raise-limit", since }, facts),
    asks("u-2", "Tom"),
    asks("u-3"),
  ]);
  const entries = needsYouEntries(list);
  expect(entries.map(isOrgWait)).toEqual([true, true]);
  expect(list.count).toBe(2);
  expect(
    entries.map((entry) => (entry.kind === "one" ? needsYouRow(entry.item).title : null)),
  ).toEqual([
    "Eva, Tom and Somebody want to talk with their Mates.",
    "The organization’s voice key has no OpenAI credit or limit left. Nobody can call on it.",
  ]);
});

// witness: apps/web/src/zerops/waiting.logic.ts | if (item.kind !== kind) return [item]; → if (item.kind === "voice-ask") return [item];
it("CDS-PICTURESWAITS: Everybody who asks for pictures stands in one row, apart from who asks for voice, as HQ counts them, and a broken OpenRouter key says what is wrong and what mends it; breaks: an admin turns on voice for somebody who asked for pictures, or the number and the rows differ", () => {
  const asks = (kind: "voice-ask" | "pictures-ask", sourceKey: string, called: string) =>
    waitingRowOf({ kind, sourceKey, since, person: { called, avatarUrl: null } }, facts);
  const key = (need: "replace" | "raise-limit") =>
    waitingRowOf({ kind: "pictures-key", sourceKey: "openrouter", need, since }, facts);
  const list = needsYouList([
    asks("pictures-ask", "pictures:u-1", "Eva"),
    asks("voice-ask", "calls:u-1", "Eva"),
    asks("pictures-ask", "pictures:u-2", "Tom"),
    key("raise-limit"),
  ]);
  const entries = needsYouEntries(list);
  expect(entries.map(isOrgWait)).toEqual([true, true, true]);
  expect(list.count).toBe(3);
  expect(entries.map((entry) => (entry.kind === "one" ? needsYouRow(entry.item) : null))).toEqual([
    { title: "Eva and Tom want to make pictures with their Mates.", word: "Turn on pictures" },
    { title: "Eva wants to talk with their Mate.", word: "Turn on voice" },
    {
      title: "OpenRouter has no credit left on the organization’s key. Nothing is made on it.",
      word: "Add credit",
    },
  ]);
  expect(needsYouRow(key("replace"))).toEqual({
    title: "OpenRouter no longer accepts the organization’s key. Nothing is made on it.",
    word: "Replace it",
  });
});

// witness: apps/web/src/zerops/made/madeStanding.ts | asked[other].length > 0 → asked[asksFor].length > 1
it("CDS-MEDIANOTNOW: While somebody asks for voice and somebody for pictures, the press that turns one down says that it turns down the other too; breaks: an admin turns down pictures and turns down voice without knowing it", () => {
  const both = { voice: ["Eva"], pictures: ["Tom"] };
  expect([
    mediaNotNowWord("voice", both),
    mediaNotNowWord("pictures", both),
    mediaNotNowWord("voice", { voice: ["Eva"], pictures: [] }),
    mediaNotNowWord("pictures", { voice: [], pictures: ["Tom"] }),
  ]).toEqual(["Not now to pictures too", "Not now to voice too", "Not now", "Not now"]);
});

// witness: apps/web/src/zerops/waitingKinds.ts | const { press } = waitingWords(operation.code); → const press = "Continue";
it("CDS-OPERATIONWAITS: An operation of the viewer's that stopped stands in the organization's waits by its name, with the press its cause asks for; breaks: its maker never learns where to continue it, or is told to continue what only wants another try", () => {
  const stopped = (sourceKey: string, code: string, what?: string) =>
    waitingRowOf(
      { kind: "operation", sourceKey, code, since, ...(what === undefined ? {} : { what }) },
      facts,
    );
  const list = needsYouList([
    stopped("op-1", "token_expired", "Renaming a Mate"),
    stopped("op-2", "zerops_not_answering"),
  ]);
  const entries = needsYouEntries(list);
  expect(entries.map(isOrgWait)).toEqual([true, true]);
  expect(list.count).toBe(2);
  expect(
    entries.map((entry) =>
      entry.kind === "one"
        ? [needsYouRow(entry.item).title, needsYouRow(entry.item).word, projectWaitLabel(entry)]
        : null,
    ),
  ).toEqual([
    [
      "Renaming a Mate waits for you",
      "Continue",
      "Continue in your organization: Renaming a Mate waits for you",
    ],
    [
      "Something you started waits for you",
      "Try again",
      "Try again in your organization: Something you started waits for you",
    ],
  ]);
  expect(entries.map((entry) => (entry.kind === "one" ? waitingPhrase(entry.item) : null))).toEqual(
    ["Continue: Renaming a Mate", "Try again"],
  );
});

// witness: apps/web/src/zerops/waitingKinds.ts | what === undefined || place === undefined ? what → what === undefined || place !== undefined ? what
it("CDS-OPERATIONPLACE: Two waiting removals are two rows that name their places, in their sentence, their button and the notice, and one whose place the viewer does not see stands in the organization; breaks: a person continues the removal that deletes a Zerops project believing it is the other one", () => {
  const entries = needsYouEntries(
    needsYouList(
      ["Shop production", "Tea production", undefined].map((place, index) =>
        waitingRowOf(
          {
            kind: "operation",
            sourceKey: String(index),
            code: "token_expired",
            what: "Removing Production",
            ...(place === undefined ? {} : { place }),
            since,
          },
          facts,
        ),
      ),
    ),
  );
  expect(
    entries.map((entry) =>
      entry.kind === "one"
        ? [needsYouRow(entry.item).title, projectWaitLabel(entry), waitingPhrase(entry.item)]
        : null,
    ),
  ).toEqual([
    [
      "Removing Production (Shop production) waits for you",
      "Continue in Shop production: Removing Production waits for you",
      "Continue: Removing Production (Shop production)",
    ],
    [
      "Removing Production (Tea production) waits for you",
      "Continue in Tea production: Removing Production waits for you",
      "Continue: Removing Production (Tea production)",
    ],
    [
      "Removing Production waits for you",
      "Continue in your organization: Removing Production waits for you",
      "Continue: Removing Production",
    ],
  ]);
});

// witness: apps/web/src/zerops/waitingRow.ts | unclear: item.account === undefined || sharedAccounts.has(item.account), → unclear: item.account === undefined,
it("CDS-SAMEACCOUNT: Two installations that wait on one GitHub account are opened in Settings, which names their apps, and one that stands alone is accepted in place; breaks: an Owner accepts one of two rows that read the same, not knowing which app they let in", () => {
  const items = ["leaf-labs", "leaf-labs", "acme"].map(
    (account, index) =>
      ({ kind: "installation", sourceKey: String(index), account, since }) as const,
  );
  const read = { ...facts, sharedAccounts: sharedAccountsOf(items) };
  expect(items.map((item) => needsYouRow(waitingRowOf(item, read)).word)).toEqual([
    "Open",
    "Open",
    "Accept",
  ]);
});

// witness: apps/web/src/zerops/waitingRow.ts | proposal: { id: item.sourceKey, title: item.title }, →
it("CDS-PROPOSALWAIT: A change a Mate proposes is a row of that Mate in HQ's words, whose press reviews the card it names in its conversation; breaks: the row says nothing of what would change, or its press opens the conversation's end", () => {
  const row = waitingRowOf(
    {
      kind: "proposal",
      projectId: "juno",
      sourceKey: "p-1",
      threadId: "main",
      title: "Restart api",
      since,
    },
    facts,
  );
  expect(needsYouRow(row)).toEqual({ title: "Restart api", word: "Review" });
  expect(row).toMatchObject({
    since,
    mate: { projectId: "juno", threadId: "main", proposal: { id: "p-1" } },
  });
});

// witness: apps/web/src/zerops/waitingKinds.ts | return `${name} proposes a schedule: ${schedule.name}${when}`; → return `${name} proposes a schedule: ${schedule.name}`;
it("CDS-MATEOWNWAITS: A proposed schedule says whose it is, its name and when it would run, and a refused key whose it is and what brings the Mate back, each with its press; breaks: the row does not say which Mate, or a schedule whose time is not read says a wrong one", () => {
  const schedule = {
    kind: "schedule",
    projectId: "juno",
    sourceKey: "s",
    threadId: "main",
  } as const;
  const rule = { every: "week", day: 1, at: "09:00" } as const;
  const rows = [
    waitingRowOf({ ...schedule, name: "Check the orders", rule, since }, facts),
    waitingRowOf(
      { ...schedule, threadId: "two", name: "Tidy", rule: { ...rule, timeZone: "Asia/Tokyo" } },
      facts,
    ),
    waitingRowOf({ ...schedule, name: "Check the orders" }, facts),
    waitingRowOf({ kind: "mate-key", projectId: "juno", sourceKey: "juno" }, facts),
    waitingRowOf(
      { kind: "mate-key", projectId: "juno", sourceKey: "juno", keyWithoutProject: true },
      facts,
    ),
  ];
  expect(rows[0]).toMatchObject({ mate: { projectId: "juno", threadId: "main" }, since });
  expect(rows[0]!.key).not.toBe(rows[1]!.key);
  expect(rows.map((row) => needsYouRow(row))).toEqual([
    { title: "Juno proposes a schedule: Check the orders, every Monday 09:00", word: "Review" },
    { title: "Juno proposes a schedule: Tidy, every Monday 09:00, Asia/Tokyo", word: "Review" },
    { title: "Juno proposes a schedule: Check the orders", word: "Review" },
    { title: "Zerops refused Juno's key. Hand it over to connect it again", word: "Hand over" },
    {
      title: "Juno's key has no access to its project. If the key is gone, hand it over",
      word: "Hand over",
    },
  ]);
  expect(needsYouEntries(needsYouList(rows)).some(isOrgWait)).toBe(false);
});

// witness: apps/web/src/zerops/waiting.logic.ts | const crew = item.crewId === undefined ? {} : { crewId: item.crewId }; → const crew = {};
it("CDS-WAITCREW: A question, a finished piece and a stopped row of a Mate's second crew each open that crew on the crewmate that waits; breaks: the press opens the first crew, where nothing waits", () => {
  const thread = { environmentId: EnvironmentId.make("env"), threadId: ThreadId.make("main") };
  const wait = {
    kind: "crew",
    projectId: "juno",
    sourceKey: "second/builder",
    handle: "builder",
    name: "Builder",
    crewId: "second",
  } as const;
  const items = [
    { ...wait, need: "chat", turnId: undefined },
    { ...wait, need: "ready" },
    { ...wait, need: "attention", code: "stalled" },
  ] satisfies ReadonlyArray<NeedsYouItem>;
  for (const item of items) {
    const row = waitingRowOf(item, facts);
    if (row?.kind !== "crew") throw new Error(`no crew row for ${JSON.stringify(item)}`);
    openCrewWait(thread, row.crew);
    expect(useCrewViewAskStore.getState().asked.get(thread.environmentId)).toEqual({
      kind: "crewmate",
      handle: "builder",
      crew: "second",
    });
    useCrewViewAskStore.getState().ask(thread.environmentId, null);
  }
});

// witness: apps/web/src/zerops/waitingKinds.ts | phrase: ({ services }) => services.phrase, → phrase: ({ services }) => services.title,
it("CDS-SERVICES: A service wait names the Mate in the menu and offers both answers for exactly the services it asks about", () => {
  const services = mateServiceAsks(
    {
      answersServices: true,
      serviceAsks: [
        { id: "a", hostname: "cache", type: "", answer: "asked" },
        { id: "b", hostname: "worker", type: "", answer: "create" },
        { id: "c", hostname: "db", type: "", answer: "asked" },
      ],
    },
    "Juno",
  )!;
  const row = waitingRowOf(
    { kind: "services", projectId: "juno", sourceKey: "juno", services },
    facts,
  );
  expect(row).toMatchObject({
    kind: "services",
    mate: { projectId: "juno" },
    services: {
      create: { answer: "create", asks: ["a", "c"] },
      notNow: { answer: "not_now", asks: ["a", "c"] },
    },
  });
  expect(waitingPhrase(row)).toBe("Create cache and db for Juno?");
});

// witness: apps/web/src/zerops/waitingKinds.ts | hash: `read-ask-${sourceKey}` → hash: `access-${place.appId}`
it("CDS-READASK: Each read ask opens its own row on its application's Access tab and waits on the organization card until then; breaks: an Admin reviews the wrong place", () => {
  const person = { called: "Kim", avatarUrl: null };
  const ask = { kind: "read-access", person, since } as const;
  const stage = { ...ask, sourceKey: "one", projectId: "qa" };
  const rows = [
    waitingRowOf({ ...stage, place: { appId: "tea", kind: "stage", name: "Tasting" } }, facts),
    waitingRowOf(
      {
        ...ask,
        sourceKey: "two",
        projectId: "live",
        place: { appId: "coffee", kind: "production" },
      },
      facts,
    ),
  ];
  const entries = needsYouEntries(needsYouList(rows));
  expect(entries.map(isOrgWait)).toEqual([false, false]);
  for (const [groupId, title, hash] of [
    ["tea", "Kim asks to read Tasting", "read-ask-one"],
    ["coffee", "Kim asks to read Production", "read-ask-two"],
  ] as const) {
    const card = needsYouIn(entries, groupId, new Set());
    expect(card).toHaveLength(1);
    const [entry] = card;
    if (entry?.kind !== "one" || entry.item.kind !== "read-access")
      throw new Error("Missing read ask");
    expect(entry.row.title).toBe(title);
    expect(waitAskers(entry.item)).toEqual([person]);
    expect(waitingProjectId(entry.item)).toBeUndefined();
    expect(readAccessLocation(entry.item)).toEqual({
      to: "/group/$groupId/settings",
      params: { groupId },
      search: { tab: "access" },
      hash,
    });
  }
  const unknown = waitingRowOf({ kind: "read-access", sourceKey: "one", projectId: "qa" }, facts);
  if (unknown.kind !== "read-access") throw new Error("Missing read ask");
  expect(unknown.key).toBe(rows[0]?.key);
  expect(needsYouRow(unknown).title).toBe("Somebody asks to read a place");
  expect(needsYouEntries(needsYouList([unknown])).map(isOrgWait)).toEqual([true]);
  expect(readAccessLocation(unknown)).toBeUndefined();
});

// witness: apps/web/src/zerops/waitingRow.ts | connection: item.connection, → connection: undefined,
it("CDS-OVERLAP: Installation acceptance keeps the decimal id and the repair count beside old Work and installation rows", () => {
  const connection = { appId: "a", repo: "code", count: 10, word: "not_accepted" };
  const sourceKey = "9007199254740993";
  const installation = waitingRowOf(
    { kind: "installation", sourceKey, connection, account: "account" },
    facts,
  );
  expect(installation).toMatchObject({ installationId: sourceKey, unclear: false });
  expect(needsYouRow(installation).word).toBe("Accept");
  expect(needsYouRow(installation).title).toContain("10 repositories");
  const repair = waitingRowOf(
    {
      kind: "connection",
      sourceKey: "installation/31/124",
      need: "resume-installation",
      connection: { ...connection, word: "suspended" },
    },
    facts,
  );
  expect(needsYouRow(repair).title).toContain("Resume the GitHub app for 10 repositories");
  if (repair.kind !== "connection") throw new Error("Missing connection");
  expect([needsYouRow(repair).word, resumableInstallation(repair)]).toEqual(["Resume", "124"]);
  const elsewhere = { ...repair, need: "unarchive" as const };
  expect([needsYouRow(elsewhere).word, resumableInstallation(elsewhere)]).toEqual([
    "Open",
    undefined,
  ]);
  const old = waitingRowOf(
    { ...asked("merge"), ask: { kind: "reconnect", since }, repo: "code" },
    facts,
  );
  const list = needsYouList([
    installation,
    repair,
    old,
    waitingRowOf({ kind: "installation", sourceKey: "8" }, facts),
  ]);
  expect(list.count).toBe(4);
  expect(needsYouEntries(list).filter(isOrgWait)).toHaveLength(3);
  const moved = { ...connection, appId: "b", repo: "next", count: 9, word: "suspended" };
  const destination = (need: typeof repair.need, target: typeof connection) => {
    const row = waitingRowOf({ ...repair, need, connection: target }, facts);
    if (row.kind !== "connection") throw new Error("Missing connection");
    return githubConnectionLocation(row);
  };
  expect(destination("resume-installation", repair.connection)).toEqual({
    to: "/git",
    search: { appId: "a", repo: "code" },
  });
  expect(destination("resume-installation", moved)).toEqual({
    to: "/git",
    search: { appId: "b", repo: "next" },
  });
  expect(destination("github-settings", moved)).toEqual({ to: "/settings/automation" });
});

// witness: apps/web/src/zerops/waitingRow.ts | ...(item.basis === undefined ? {} : { basis: item.basis }), → ...{},
it("CDS-REPLYTAKE: A reply's row keeps the take its ask was listed for, which its Mark done names; breaks: Mark done on an old reply ends the task for whoever has it now", () => {
  const replied = { ...asked("mark-done", "gifts"), basis: "41" };
  expect(waitingRowOf(replied, facts)).toMatchObject({
    kind: "replied",
    mate: { boardTask: { appId: "tea", taskId: "gifts", basis: "41" } },
  });
});
