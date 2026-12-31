import { expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import {
  ForwardCompatibleUnion,
  ForwardCompatibleUnionArray,
  UnknownUnionMember,
} from "./baseSchemas.ts";
import { UsageIdentity } from "./agentUsage.ts";
import {
  ConversationId,
  EngineEvent,
  ENGINE_EVENT_VERSION,
  ItemBody,
  itemId,
  runId,
} from "./engine.ts";
import { ExecutionEnvironmentCapabilities } from "./environment.ts";
import { EngineAnswer, EngineConversationFrame } from "./engineWire.ts";
import { ReviewDiffFileContentsInput, ReviewDiffPreviewInput } from "./review.ts";
import { MateMessage, mateMessageItemOf, mateMessageNoticeHeading } from "./mateMessage.ts";
import { ServerSettings } from "./settings.ts";
import {
  CrewCommandInput,
  CrewFiles,
  CrewFilesPutAnswer,
  CrewTaskPageInput,
} from "./zeropsCrew.ts";
import { ZeropsComputerActed } from "./zerops.ts";

/** A decode's value, or the case fails on an assertion (never a thrown parse error) when it failed. */
const decoded = <A>(exit: Exit.Exit<A, unknown>): A => {
  if (Exit.isSuccess(exit)) return exit.value;
  return expect.fail(`expected the value to decode: ${String(exit.cause)}`);
};

const decodeMessage = Schema.decodeUnknownExit(MateMessage);
const conversation = ConversationId.make("mate");
const run = runId(conversation, 3);

// witness: packages/contracts/src/mateMessage.ts | about: MateMessageAbout, → about: Schema.optionalKey(MateMessageAbout),
it("CT7: A message of kind notice decodes with the change it is about and no sender; an ask or an answer without its sender, and a notice without its change, are refused", () => {
  const decode = Schema.decodeUnknownExit(MateMessage);
  const message = {
    id: "message-1",
    chainId: "chain-1",
    hop: 1,
    kind: "notice",
    about: {
      appId: "app-a",
      repo: "repo",
      number: 7,
      branch: "b",
      head: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      failed: ["github"],
    },
    words:
      "GitHub's checks failed on change #7 (repository repo, branch b): pull request #9 https://github.example/pull/9, commit aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.\n- build: failure, check run 1, https://github.example/runs/1",
    sentAt: "2026-11-24T00:00:00.000Z",
  };
  expect(decoded(decode(message))).toEqual(message);
  const { failed: _failed, ...withoutFailed } = message.about;
  expect(Exit.isFailure(decode({ ...message, about: withoutFailed }))).toBe(true);
  const { about: _about, ...withoutAbout } = message;
  expect(Exit.isFailure(decode(withoutAbout))).toBe(true);
  for (const kind of ["ask", "answer"]) {
    expect(Exit.isFailure(decode({ ...withoutAbout, kind })), kind).toBe(true);
    const from = { projectId: "project", projectName: "", mateName: "" };
    expect(Exit.isSuccess(decode({ ...withoutAbout, kind, from })), kind).toBe(true);
  }
});

// witness: packages/contracts/src/mateMessage.ts |   assistant: MateMessageAssistant, →   assistant: Schema.optionalKey(MateMessageAssistant),
it("CT-ASSISTANT: An ask of a connected assistant decodes with the assistant's name and no sending Mate, and its conversation item keeps the assistant and the person it asks for; an ask with neither a Mate nor an assistant is refused; breaks: an ask that names nobody is worked as if someone sent it", () => {
  const message = {
    id: "message-9",
    chainId: "message-9",
    hop: 1,
    kind: "ask",
    assistant: { name: "ChatGPT" },
    fromOwner: "user-ana",
    words: "Is the pricing page live?",
    sentAt: "2026-12-29T10:00:00.000Z",
  };
  expect(decoded(decodeMessage(message))).toEqual(message);
  expect(mateMessageItemOf(decoded(decodeMessage(message)))).toEqual({
    id: "message-9",
    kind: "ask",
    assistant: { name: "ChatGPT" },
    fromOwner: "user-ana",
  });
  const { assistant: _assistant, ...nobody } = message;
  expect(Exit.isFailure(decodeMessage(nobody))).toBe(true);
});

// witness: packages/contracts/src/mateMessage.ts | checks: Schema.optionalKey(Schema.Array(MateNoticeCheck)), → checks: Schema.optionalKey(Schema.Array(Schema.Never)),
it("CT9: A check notice keeps the failing checks HQ lists, in HQ's order, into the conversation item it opens; breaks: the notice falls back to one line for the pull request although HQ named each check", () => {
  const checks = [
    { name: "Release smoke", conclusion: "failure", url: "https://github.example/acme/web/job/1" },
    { name: "Unit tests", conclusion: "timed_out", url: "https://github.example/acme/web/job/2" },
  ];
  const message = decoded(
    decodeMessage({
      id: "message-1",
      chainId: "chain-1",
      hop: 1,
      kind: "notice",
      about: {
        appId: "app-a",
        repo: "web",
        number: 7,
        branch: "colours",
        head: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        failed: ["github"],
        checks,
      },
      words: "GitHub's checks failed on change #7.",
      sentAt: "2026-11-24T00:00:00.000Z",
    }),
  );
  const item = mateMessageItemOf(message);
  expect(item.kind === "notice" && "failed" in item.about ? item.about.checks : undefined).toEqual(
    checks,
  );
});

// witness: packages/contracts/src/mateMessage.ts |   MateRefusalNotice, →   MateConflictNotice,
it("CT-REFUSAL: A notice of Core's refusal to merge a setup change decodes with the change and the refusal HQ names, and is headed as HQ not merging that change; breaks: the Mate server never takes the notice that asks it to repair its setup change, so the change stays open with nobody asked", () => {
  const message = decoded(
    decodeMessage({
      id: "message-2",
      chainId: "message-2",
      hop: 1,
      kind: "notice",
      about: {
        appId: "app-a",
        repo: "group",
        number: 13,
        branch: "production-keeps-secrets",
        head: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        refused: "files_past_bound",
      },
      words:
        "HQ did not land change #13 in repository group at aaaaaaa: it names more files than HQ reads.",
      sentAt: "2026-12-16T00:00:00.000Z",
    }),
  );
  const item = mateMessageItemOf(message);
  expect(item.kind === "notice" && "refused" in item.about ? item.about.refused : undefined).toBe(
    "files_past_bound",
  );
  expect(item.kind === "notice" ? mateMessageNoticeHeading(item.about) : undefined).toBe(
    "#13 couldn’t be merged",
  );
});

// witness: packages/contracts/src/mateMessage.ts |   mergeStopped: Schema.optionalKey(Schema.Literal(true)), →
it("CT-MERGESTOPPED: A notice that a Merge stopped keeps HQ's mark of it (`mergeStopped`) through its decode and into its item, and a refusal without the mark decodes with none; breaks: the Mate reads a stopped Merge as a refusal somebody else repairs and drops it", () => {
  // As HQ's NoticeAbout writes the two (mate-hq T-MERGESTOP-ABOUT).
  const stop =
    '{"appId":"app","repo":"api","number":4,"branch":"adds-part","head":"abc","refused":"too_large","mergeStopped":true}';
  const refusal =
    '{"appId":"app","repo":"group","number":4,"branch":"adds-part","head":"abc","refused":"too_large"}';
  for (const about of [stop, refusal]) {
    const item = mateMessageItemOf(
      decoded(
        decodeMessage({
          id: "message-5",
          chainId: "message-5",
          hop: 1,
          kind: "notice",
          about: JSON.parse(about),
          words: "The Merge of change #4 stopped at repository api.",
          sentAt: "2026-12-30T00:00:00.000Z",
        }),
      ),
    );
    expect(item.kind === "notice" ? item.about : undefined).toEqual(JSON.parse(about));
  }
});

// witness: packages/contracts/src/mateMessage.ts | mergedChecks: Schema.Literals(["failed", "unread"]), → mergedChecks: Schema.Literals(["unread"]),
it("CT-MERGEDCHECKS: HQ's notice that a change merged unchecked and GitHub's checks then failed on main decodes as HQ sends it and is headed with the failed check, and one whose checks were not read says so; breaks: the Mate drops the notice of a forced merge that broke main and HQ resends it on every link", () => {
  const about = {
    appId: "app-a",
    repo: "fm-ci",
    number: 3,
    branch: "main",
    head: "1d93a92e00000000000000000000000000000000",
    mergedChecks: "failed",
    checks: [{ name: "verdict", conclusion: "failure", url: "https://github.com/o/r/runs/1" }],
  };
  const notice = (about: object) =>
    mateMessageItemOf(
      decoded(
        decodeMessage({
          id: "message-3",
          chainId: "message-3",
          hop: 1,
          kind: "notice",
          about,
          words: "Merged · GitHub's verdict failed on main.",
          sentAt: "2026-12-21T00:00:00.000Z",
        }),
      ),
    );
  const failed = notice(about);
  expect(failed.kind === "notice" ? mateMessageNoticeHeading(failed.about) : undefined).toBe(
    "Merged #3 in fm-ci · GitHub's verdict failed on main",
  );
  const unread = notice({
    appId: about.appId,
    repo: about.repo,
    number: about.number,
    branch: about.branch,
    head: about.head,
    mergedChecks: "unread",
  });
  expect(unread.kind === "notice" ? mateMessageNoticeHeading(unread.about) : undefined).toBe(
    "Merged #3 in fm-ci · GitHub's checks on main not read",
  );
});

// witness: packages/contracts/src/mateMessage.ts |   commentId: Schema.String, →   commentId: Schema.Number,
it("CT-COMMENTNOTICE: HQ's notice of a person's comment decodes as a comment, not as the check notice its empty failed also reads as, and is headed by the change; breaks: a change sent back with a note reads as failed checks, or its Mate refuses the note", () => {
  const about = {
    appId: "app-a",
    repo: "api",
    number: 3,
    branch: "greeting",
    head: "1d93a92e00000000000000000000000000000000",
    commentId: "comment-1",
  };
  const item = mateMessageItemOf(
    decoded(
      decodeMessage({
        id: "message-5",
        chainId: "message-5",
        hop: 0,
        kind: "notice",
        about: { ...about, failed: [] },
        words: "Ana commented on your change #3.",
        sentAt: "2026-12-27T00:00:00.000Z",
      }),
    ),
  );
  expect(
    item.kind === "notice" ? [item.about, mateMessageNoticeHeading(item.about)] : undefined,
  ).toEqual([about, "New comment on #3"]);
});

// witness: packages/contracts/src/mateMessage.ts | code: Schema.optionalKey(Schema.String), → code: Schema.String,
it("CT-SERVICENOTICE: HQ's notice that a service the project was made with did not come up decodes with its process and code, or without a code, and is headed by the service; breaks: the Mate drops the notice and nobody repairs the service", () => {
  const service = { name: "worker", serviceId: "s-1", processId: "p-1" };
  const headed = (about: object) => {
    const item = mateMessageItemOf(
      decoded(
        decodeMessage({
          id: "message-4",
          chainId: "message-4",
          hop: 0,
          kind: "notice",
          about,
          words: "The service did not come up.",
          sentAt: "2026-12-23T00:00:00.000Z",
        }),
      ),
    );
    return item.kind === "notice" ? [item.about, mateMessageNoticeHeading(item.about)] : undefined;
  };
  for (const about of [{ service: { ...service, code: "zeropsYamlSetupNotFound" } }, { service }])
    expect(headed(about)).toEqual([about, "worker didn’t build"]);
});

// witness: packages/contracts/src/baseSchemas.ts | (value: string) => !known.has(value) → (value: string) => true
it("CT1: A list or union member from a newer build is dropped or read as unknown, while a known member with a broken payload still fails", () => {
  const at = "2026-10-05T00:00:00.000Z";
  const members = [
    Schema.Struct({
      kind: Schema.Literal("circle"),
      radius: Schema.Number,
      at: Schema.DateTimeUtc,
    }),
    Schema.Struct({ kind: Schema.Literal("square"), side: Schema.Number }),
  ] as const;
  // Clients decode through the JSON wire codec over the runtime schema.
  const union = Schema.decodeUnknownExit(
    Schema.toCodecJson(ForwardCompatibleUnion(members, "kind")),
  );
  const list = Schema.decodeUnknownExit(
    Schema.toCodecJson(ForwardCompatibleUnionArray(members, "kind")),
  );

  expect(decoded(union({ kind: "triangle", corners: 3 }))).toEqual(
    new UnknownUnionMember("kind", "triangle"),
  );
  const circle = decoded(union({ kind: "circle", radius: 1, at }));
  expect(DateTime.isDateTime((circle as { at: unknown }).at)).toBe(true);
  expect(
    decoded(
      list([{ kind: "triangle" }, { kind: "circle", radius: 1, at }, { kind: "square", side: 2 }]),
    ).map((shape) => shape.kind),
  ).toEqual(["circle", "square"]);

  expect(Exit.isFailure(union({ kind: "square", side: "wide" }))).toBe(true);
  expect(Exit.isFailure(list([{ kind: "square", side: "wide" }]))).toBe(true);
});

// witness: packages/contracts/src/engine.ts | if (typeof tag !== "string" || known.has(tag)) return raw → if (typeof tag !== "string") return raw
it("CT2: An engine event from a newer build decodes as Unknown in its place and run, and a known event with a damaged body is refused", () => {
  const decode = Schema.decodeUnknownExit(EngineEvent);
  const header = {
    v: ENGINE_EVENT_VERSION,
    conversationId: "mate",
    seq: 4,
    at: 1_700_000_000_000,
    commandId: "cmd-1",
  };

  expect(
    decoded(decode({ ...header, _tag: "RunTeleported", runId: run, destination: "mars" })),
  ).toMatchObject({
    _tag: "Unknown",
    type: "RunTeleported",
    seq: 4,
    runId: run,
    conversationId: "mate",
  });
  expect(Exit.isFailure(decode({ ...header, _tag: "RunStarted", runId: 42 }))).toBe(true);
});

// witness: packages/contracts/src/engineWire.ts | const ItemRecords = ForwardCompatibleArray(Item); → const ItemRecords = Schema.Array(Item);
it("CT3: An older client reads a newer engine's frame: an unknown record kind keeps its place and a damaged record is dropped alone, never the frame", () => {
  const decode = Schema.decodeUnknownExit(EngineConversationFrame);
  const record = (n: number) => ({
    id: itemId(run, n),
    conversationId: "mate",
    runId: run,
    seq: n,
    rev: n,
    at: 1,
    by: { kind: "mate" },
  });
  const changes = (items: ReadonlyArray<unknown>) => ({
    type: "changes",
    epoch: 3,
    from: 0,
    to: 9,
    runs: [],
    items,
    requests: [],
  });

  expect(
    decoded(
      decode(
        changes([
          { ...record(1), kind: "note", text: "Done.", streaming: false, answer: true },
          { ...record(2), kind: "chart", series: [1, 2, 3], summary: "CPU over the hour" },
        ]),
      ),
    ),
  ).toMatchObject({
    type: "changes",
    items: [
      { kind: "note", seq: 1 },
      { kind: "unknown", type: "chart", seq: 2, summary: "CPU over the hour" },
    ],
  });
  expect(
    decoded(
      decode(
        changes([
          { ...record(1), kind: "note", text: 42, streaming: false, answer: true },
          { ...record(2), kind: "note", text: "Kept.", streaming: false, answer: false },
        ]),
      ),
    ),
  ).toMatchObject({ type: "changes", items: [{ id: itemId(run, 2), text: "Kept." }] });
});

// witness: packages/contracts/src/engineWire.ts | kind: Schema.Literal("secret"), → kind: Schema.Literal("secret"), value: Schema.optionalKey(Schema.String),
it("CT4: A secret's answer on the wire says only how it ended, and a value sent with it never decodes", () => {
  const decode = Schema.decodeUnknownExit(EngineAnswer);
  // Assembled, so no secret-shaped literal sits in the repository.
  const value = ["sk", "_live_", "Q".repeat(16)].join("");

  expect(decoded(decode({ kind: "secret", outcome: "saved", value }))).toEqual({
    kind: "secret",
    outcome: "saved",
  });
  expect(decoded(decode({ kind: "secret", outcome: "declined" }))).toEqual({
    kind: "secret",
    outcome: "declined",
  });
  expect(decoded(decode({ kind: "secret", outcome: "declined", empty: true }))).toEqual({
    kind: "secret",
    outcome: "declined",
    empty: true,
  });
});

// witness: packages/contracts/src/git.ts | Schema.isPattern(/^[^-]/) → Schema.isPattern(/^[^-]*/)
it("CT5: A ref name git would read as an option is refused wherever a ref crosses the wire", () => {
  const preview = Schema.decodeUnknownExit(ReviewDiffPreviewInput);
  const fileContents = Schema.decodeUnknownExit(ReviewDiffFileContentsInput);
  const fileRefs = {
    cwd: "/repo",
    sourceKind: "branch-range",
    changeType: "change",
    oldPath: "README.md",
    newPath: "README.md",
  };
  const entries: ReadonlyArray<readonly [string, (ref: string) => Exit.Exit<unknown, unknown>]> = [
    ["ReviewDiffPreviewInput.baseRef", (ref) => preview({ cwd: "/repo", baseRef: ref })],
    [
      "ReviewDiffFileContentsInput.baseRef",
      (ref) => fileContents({ ...fileRefs, baseRef: ref, headRef: "HEAD" }),
    ],
    [
      "ReviewDiffFileContentsInput.headRef",
      (ref) => fileContents({ ...fileRefs, baseRef: "main", headRef: ref }),
    ],
  ];

  const refused = ["--upload-pack=x", "--output=/tmp/x", "-b", "-"];
  const accepted = ["main", "feature/x-1", "origin/main", "0123456789abcdef"];
  const verdicts = entries.map(([name, decode]) => [
    name,
    [...refused, ...accepted].map((ref) => Exit.isSuccess(decode(ref))),
  ]);
  expect(verdicts).toEqual(
    entries.map(([name]) => [name, [...refused.map(() => false), ...accepted.map(() => true)]]),
  );
});

// witness: packages/contracts/src/agentUsage.ts | (/\p{Cs}/u.test(value) ? "Expected well-formed UTF-16" : undefined) → undefined
it("CT6: A usage identity with an unpaired surrogate is refused, so HQ is never sent a fact it cannot read", () => {
  const decode = Schema.decodeUnknownExit(UsageIdentity);
  const refused = ["turn-\uD800", "\uDC00-turn", "a\uDBFFb"].map((id) =>
    Exit.isSuccess(decode(id)),
  );
  expect(refused).toEqual([false, false, false]);
  expect(decoded(decode("turn-😀"))).toBe("turn-😀");
  expect(decoded(decode("turn-\uD800".toWellFormed()))).toBe("turn-�");
});

// witness: packages/contracts/src/engine.ts | source: Schema.optionalKey(ItemTaskSource), → source: Schema.optionalKey(MateTaskSource),
it("CT8: A person's message carrying a task whose source kind a newer build added is read with that task as unknown, while a known source with a broken payload drops the message alone; breaks: an older tab drops a task's whole message, the person's words with it", () => {
  const decode = Schema.decodeUnknownExit(EngineConversationFrame);
  const person = (n: number, task: unknown) => ({
    id: itemId(run, n),
    conversationId: "mate",
    runId: run,
    seq: n,
    rev: n,
    at: 1,
    by: { kind: "person", principal: { kind: "person", subject: "u-mara" } },
    kind: "person",
    text: "Print care labels for every pot",
    attachments: [],
    sendId: `send-${String(n)}`,
    delivery: { state: "delivered", at: 1 },
    from: { kind: "task", taskId: `task-${String(n)}`, source: task },
  });
  const frame = decoded(
    decode({
      type: "changes",
      epoch: 3,
      from: 0,
      to: 9,
      runs: [],
      items: [
        person(1, { kind: "jira-issue", key: "SHOP-4", title: "Print care labels" }),
        person(2, { kind: "board", putBy: 7, title: "Print care labels" }),
      ],
      requests: [],
    }),
  );
  expect(frame).toMatchObject({
    type: "changes",
    items: [
      {
        seq: 1,
        kind: "person",
        from: { kind: "task", source: { kind: "unknown", type: "jira-issue" } },
      },
    ],
  });
  expect((frame as { items: ReadonlyArray<unknown> }).items).toHaveLength(1);
});

// witness: packages/contracts/src/settings.ts | writtenPersona: Schema.optionalKey(WrittenMatePersona), → writtenPersona: WrittenMatePersona.pipe(Schema.withDecodingDefault(Effect.succeed(null))),
it("CT11: A Mate's settings that carry no written persona read as a Mate that keeps none, apart from a current Mate's empty one; breaks: an older Mate is offered a place for a written persona and the text written there is lost", () => {
  const decode = Schema.decodeUnknownExit(ServerSettings);
  const persona = { name: "Short and Czech", instructions: "Answer in Czech." };

  const older = decoded(decode({ persona }));
  expect(Object.hasOwn(older, "writtenPersona")).toBe(false);
  expect(decoded(decode({ persona, writtenPersona: null })).writtenPersona).toBeNull();
  expect(decoded(decode({ persona: null, writtenPersona: persona })).writtenPersona).toEqual(
    persona,
  );
});

// witness: packages/contracts/src/zeropsCrew.ts | { ...fields, crewId: CrewId, pressId → { ...fields, crewId: Schema.optionalKey(CrewId), pressId
it("CT-CREWNAMED: A crew press, a crew's files and a page of its finished work are refused unless they name their crew, since task ids and handles repeat across a Mate's crews; breaks: a press that names no crew reaches the Mate's first crew and lands another crew's #1", () => {
  const named = (schema: Schema.Codec<unknown>, input: object) => [
    Exit.isSuccess(Schema.decodeUnknownExit(schema)({ ...input, crewId: "crew2" })),
    Exit.isSuccess(Schema.decodeUnknownExit(schema)(input)),
  ];
  expect([
    named(CrewCommandInput as Schema.Codec<unknown>, { _tag: "land", taskId: "task-1" }),
    named(CrewCommandInput as Schema.Codec<unknown>, {
      _tag: "message",
      handle: "bram",
      text: "Go on",
      attachments: [],
    }),
    named(CrewFiles as Schema.Codec<unknown>, { files: [] }),
    named(CrewTaskPageInput as Schema.Codec<unknown>, { handle: "bram", before: null }),
  ]).toEqual([
    [true, false],
    [true, false],
    [true, false],
    [true, false],
  ]);
});

// witness: packages/contracts/src/zeropsCrew.ts | crewId: CrewId, pressId: Schema.optionalKey(CrewPressId) }, → crewId: CrewId },
it("CT-CREWPRESS: A direct crew command keeps the name its page gave the press, needs none, and is refused with a name no page makes; breaks: the Mate takes a press sent again as another one, and a message reaches its crewmate twice", () => {
  const decode = Schema.decodeUnknownExit(CrewCommandInput);
  const land = { _tag: "land", crewId: "crew2", taskId: "task-1" };
  const pressId = "3f0c8a52-7f0e-4b51-9d0c-6f1f6f3f8a10";
  expect(decoded(decode({ ...land, pressId }))).toEqual({ ...land, pressId });
  // A message sent again in new words by the page goes under its first id and a mark.
  expect(Exit.isSuccess(decode({ ...land, pressId: `${pressId}#again` }))).toBe(true);
  expect(decoded(decode(land))).toEqual(land);
  for (const broken of ["short", "a".repeat(257), "crew-press:0123456789", "0123456789abcdef "]) {
    expect(Exit.isSuccess(decode({ ...land, pressId: broken }))).toBe(false);
  }
});

// witness: packages/contracts/src/engine.ts | export const ItemBody = Schema.Unknown.pipe(Schema.decodeTo(ItemBodyNow, olderMateFrom)); → export const ItemBody = ItemBodyNow;
it("CT-FROM-OLD-MATE: A person item from a Mate older than from, which says its source in the eight keys it had, reads as the from they say, and one that says from reads as said; breaks: every message of a Mate not yet updated is unreadable on the new web, or its task cards and other Mates' messages draw as the person's own words", () => {
  const body = {
    kind: "person",
    text: "Hi",
    attachments: [],
    sendId: "s1",
    delivery: { state: "delivered", at: 1 },
  };
  const decodeExit = Schema.decodeUnknownExit(ItemBody);
  const decode = (input: unknown) => decoded(decodeExit(input));
  const source = { kind: "board", putBy: "ben", title: "Cache the menu" };
  expect(decode(body)).toMatchObject({ from: { kind: "person" } });
  expect(decode({ ...body, task: source, taskAsk: "Cache it.", taskId: "t1" })).toMatchObject({
    from: { kind: "task", taskId: "t1", source, ask: "Cache it." },
  });
  expect(decode({ ...body, forBoard: true })).toMatchObject({
    from: { kind: "aimed", board: true },
  });
  expect(decode({ ...body, from: { kind: "aimed", panel: true } })).toMatchObject({
    from: { kind: "aimed", panel: true },
  });
});

// witness: packages/contracts/src/engine.ts | export const Item = Schema.Unknown.pipe(Schema.decodeTo(ItemNow, olderMateFrom)); → export const Item = ItemNow;
it("CT-FROM-OLD-FRAME: A conversation frame from a Mate older than from carries its person items in the eight keys they had, and the client reads each as the from they say; breaks: every person message of a Mate not yet updated drops out of the new web's conversation", () => {
  const decode = Schema.decodeUnknownExit(EngineConversationFrame);
  const person = (n: number, keys: Record<string, unknown>) => ({
    id: itemId(run, n),
    conversationId: "mate",
    runId: run,
    seq: n,
    rev: n,
    at: 1,
    by: { kind: "person", principal: { kind: "person", subject: "u-mara" } },
    kind: "person",
    text: "Hi",
    attachments: [],
    sendId: `s${n}`,
    delivery: { state: "delivered", at: 1 },
    ...keys,
  });
  const source = { kind: "board", putBy: "ben", title: "Cache the menu" };
  expect(
    decoded(
      decode({
        type: "changes",
        epoch: 3,
        from: 0,
        to: 9,
        runs: [],
        items: [
          person(1, {}),
          person(2, { task: source, taskAsk: "Cache it.", taskId: "t1" }),
          person(3, { fromPanel: true }),
        ],
        requests: [],
      }),
    ),
  ).toMatchObject({
    items: [
      { seq: 1, from: { kind: "person" } },
      { seq: 2, from: { kind: "task", taskId: "t1", source, ask: "Cache it." } },
      { seq: 3, from: { kind: "aimed", panel: true } },
    ],
  });
});

const decodePutAnswer = Schema.decodeUnknownExit(CrewFilesPutAnswer);

// witness: packages/contracts/src/zeropsCrew.ts | export const CrewFilesPutAnswer = Schema.Union([CrewFilesSaved, Schema.Void]); → export const CrewFilesPutAnswer = CrewFilesSaved;
it("CT-PUTANSWER: A crew-files write is answered by the crew it wrote, or by nothing from a Mate from before it named new crews, and both are read; breaks: every crew editor's save to an older Mate fails as unreadable", () => {
  const read = (answer: unknown) => Exit.isSuccess(decodePutAnswer(answer));
  expect([read({ crewId: "crew2" }), read(undefined)]).toEqual([true, true]);
});

const decodeActed = Schema.decodeUnknownExit(Schema.toCodecJson(ZeropsComputerActed));

// witness: packages/contracts/src/zerops.ts | drop: Schema.optionalKey(Schema.Literal(true)), → drop: Schema.Literal(true),
it("CT-COMPUTERACTED: A press on the person's computer is answered by why it was kept back, or by nothing where it went in and from an older Mate, and both are read; breaks: every click and word in an older Mate's window fails as unreadable", () => {
  const read = (answer: unknown) => Exit.isSuccess(decodeActed(answer));
  const refused = "Another Mate is using apps.";
  expect([read({ refused }), read({ refused, drop: true }), read(null)]).toEqual([
    true,
    true,
    true,
  ]);
});

// witness: packages/contracts/src/environment.ts | originOnAsk: Schema.optionalKey(Schema.Boolean), →
it("CT-ORIGINASK: A Mate can advertise recovery of open repository asks independently of origin deliveries", () => {
  const read = Schema.decodeUnknownSync(ExecutionEnvironmentCapabilities);
  expect(read({ originTold: true }).originOnAsk).toBeUndefined();
  expect(read({ originOnAsk: true }).originOnAsk).toBe(true);
});
