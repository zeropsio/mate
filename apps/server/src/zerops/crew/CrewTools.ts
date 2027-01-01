/**
 * CrewTools — the crew's in-process tools (CONCEPT §5, PRD §5.4): what a
 * crewmate calls to report, read the crew's plan and the crew's changes, open a
 * writer's app, ask for Show on dev, take the code landed meanwhile into a
 * writer's copy, and — the lead — plan, change the plan, message a crewmate,
 * review and finish.
 *
 * Each tool decodes its input with a Schema and hands it to `CrewToolHost`
 * as the calling crewmate. The caller is resolved at every call, not when
 * the session started: a stint can retire while its CLI still runs, and
 * then nothing runs. An input that does not decode is an error answer that
 * names the field, so the model can correct the call; no tool ever fails.
 *
 * Which tools a crewmate gets follows its kind (`CREW_TOOLS_BY_KIND`);
 * `crew_memory` joins them, and `crew_report` takes lessons, only while the
 * crewmate keeps memory. Every input schema is one object at its root, the
 * only shape the model's tool API takes, which is why `crew_memory`'s
 * operations share one flat object.
 *
 * The Mate's own verbs on its crew (`crewMateTools`) are served the same way
 * to a person's thread, from the Mate's first crew on: tell the lead the person's words, stop the
 * run, finish it, read the crew's plan, answer a crewmate that asked the Mate, change its
 * crewmates. Each
 * hands its verb to `CrewMateHost` with the thread that called it. Their descriptions are the one
 * place that says how a Mate steers its crew; how it proposes one is `crew_card`'s (`crewCard.ts`).
 *
 * @module CrewTools
 */
import { type CrewMemberKind, type ThreadId, TrimmedNonEmptyString } from "@t3tools/contracts";
import { CREW_PICTURES_MAX } from "@t3tools/shared/agentCards";
import * as Effect from "effect/Effect";
import type * as JsonSchema from "effect/JsonSchema";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";

import type { ThreadTool } from "../../spi/threadToolPolicy.ts";
import { TEXT_MAX } from "./CrewMemory.ts";
import type {
  CrewMateHost,
  CrewMateVerb,
  CrewMemoryOp,
  CrewThreadMember,
  CrewToolHost,
  CrewToolText,
} from "./crewSeams.ts";

type CrewToolName =
  | "crew_report"
  | "crew_plan"
  | "crew_diff"
  | "crew_open_app"
  | "crew_show_on_dev"
  | "crew_take_landed"
  | "crew_propose"
  | "crew_withdraw"
  | "crew_edit"
  | "crew_retry"
  | "crew_message"
  | "crew_review"
  | "crew_finish"
  | "crew_memory";

/**
 * Every kind reads the crew's plan; only the lead changes it, messages a crewmate and finishes.
 * Those who review open the app a writer runs from its copy; only a writer has a copy to take landed
 * code into.
 */
export const CREW_TOOLS_BY_KIND: Readonly<Record<CrewMemberKind, ReadonlyArray<CrewToolName>>> = {
  writer: ["crew_report", "crew_plan", "crew_diff", "crew_show_on_dev", "crew_take_landed"],
  reader: ["crew_report", "crew_plan", "crew_diff", "crew_open_app", "crew_review"],
  lead: [
    "crew_report",
    "crew_plan",
    "crew_diff",
    "crew_open_app",
    "crew_propose",
    "crew_withdraw",
    "crew_edit",
    "crew_retry",
    "crew_message",
    "crew_review",
    "crew_finish",
  ],
};

type Host = CrewToolHost["Service"];

interface CrewToolDefinition<A> {
  readonly name: CrewToolName;
  readonly description: string;
  readonly input: Schema.Decoder<A>;
  readonly run: (host: Host, member: CrewThreadMember, input: A) => Effect.Effect<CrewToolText>;
}

/** The Mate's own verbs on its crew, which a person's thread gets. */
type CrewMateToolName =
  | "crew_tell_lead"
  | "crew_stop_run"
  | "crew_finish_run"
  | "crew_read_plan"
  | "crew_answer"
  | "crew_start_again"
  | "crew_return_copy"
  | "crew_change"
  | "crew_remove";

const refusal = (
  tool: CrewToolName | CrewMateToolName,
  field: string,
  message: string,
): CrewToolText => ({
  text: `${tool} was not run: ${field}: ${message}.`,
  isError: true,
});

/** The pictures a tool's words go with, by their files (`crewPictures`). */
const picturesField = (description: string) =>
  Schema.optionalKey(
    Schema.Array(TrimmedNonEmptyString)
      .check(Schema.isMaxLength(CREW_PICTURES_MAX))
      .annotate({ description }),
  );

/** How long one offered answer may be: a press's label. */
const CREW_CHOICE_MAX = 60;

const reportFields = {
  status: Schema.Literals(["done", "blocked", "progress"]).annotate({
    description:
      '"done": your piece is finished and your work is in place. "blocked": you need an answer to go on. "progress": a milestone worth telling; you keep working.',
  }),
  summary: Schema.String.annotate({
    description: "What you did and what is left, in a few sentences.",
  }),
  question: Schema.optionalKey(
    Schema.String.annotate({
      description:
        'Required with "blocked": the one question you need answered. It reaches the lead, or the person when the lead cannot answer; with needs "mate", your Mate.',
    }),
  ),
  needs: Schema.optionalKey(
    Schema.Literals(["person", "mate"]).annotate({
      description:
        'With "blocked", who can give what you need. "mate": a file or a tool closed to you, or what your copy, or as the lead the whole crew, lacks of the platform (a variable, a service, a lease, a deploy, a dev server\'s setup); name exactly what to read or do. The Mate answers you, and the person is never asked. "person" (the default): a decision only the person can make.',
    }),
  ),
  tellLead: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        'With "progress", true when the lead must hear it before your piece is done: a fault that stops the people who use the app, or news another piece waits for. It starts a turn of the lead\'s; without it nobody is woken.',
    }),
  ),
  after: Schema.optionalKey(
    Schema.Array(Schema.Int).annotate({
      description:
        'With "progress", when only other pieces\' landings let you go on: those pieces, by number (3 for piece 3). End your turn then: the crew sees what you wait for, and their landing starts your next turn.',
    }),
  ),
  choices: Schema.optionalKey(
    Schema.Array(TrimmedNonEmptyString.check(Schema.isMaxLength(CREW_CHOICE_MAX)))
      .check(Schema.isMinLength(2), Schema.isMaxLength(4))
      .annotate({
        description:
          'With "blocked", where the answer is one of a few: 2 to 4 short answers the person can pick from, a few words each. The person may still write another.',
      }),
  ),
  pictures: picturesField(
    'With "done", the pictures that show your work or what you found: whoever reviews and judges it sees them. With "blocked", those your question is about. One your browser took, or you were given, goes by its name, such as shot-12; any other by its file, in your copy in a folder git ignores. Put many small ones on one sheet.',
  ),
};
const ReportInput = Schema.Struct(reportFields);
const ReportWithLessonsInput = Schema.Struct({
  ...reportFields,
  lessons: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description:
        "Lessons worth keeping for later pieces, one short sentence each. They wait in your memory until you file them.",
    }),
  ),
});

const reportTool = <A extends typeof ReportInput.Type>(
  input: Schema.Decoder<A>,
): CrewToolDefinition<A> => ({
  name: "crew_report",
  description:
    "Report on your piece. Say done when the piece is finished: the engine then takes your work through its check and review to landing. Say blocked, with a question, when you cannot go on without an answer. Say progress for a milestone while you keep working.",
  input,
  run: (host, member, report) =>
    report.status === "blocked" && (report.question ?? "").trim() === ""
      ? Effect.succeed(refusal("crew_report", "question", 'Missing key for status "blocked"'))
      : host.report(member, report),
});

const PlanInput = Schema.Struct({
  piece: Schema.optionalKey(
    Schema.Int.annotate({
      description:
        "A piece's number: answers that piece alone, whole, with its brief, report and review. Leave it out for the plan.",
    }),
  ),
});
const plan: CrewToolDefinition<typeof PlanInput.Type> = {
  name: "crew_plan",
  description:
    "The crew and its plan: who is on the crew, what each crewmate works on, every piece not finished with its number, owner, state and Done when, and how many are finished with the latest by title. With piece, that one piece whole. Read it before you propose, review, or name another crewmate.",
  input: PlanInput,
  run: (host, member, input) => host.plan(member, input),
};

const DiffInput = Schema.Struct({
  handle: Schema.optionalKey(
    Schema.String.annotate({
      description: "The crewmate whose changes to read, without the @. Leave it out for your own.",
    }),
  ),
  path: Schema.optionalKey(
    Schema.String.annotate({
      description: "Only this file or directory, relative to the repository root.",
    }),
  ),
  since_your_verdict: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "true shows only what changed in the piece since the version you last gave a verdict on.",
    }),
  ),
});
const diff: CrewToolDefinition<typeof DiffInput.Type> = {
  name: "crew_diff",
  description:
    "A crewmate's changes in its copy of the code against the head of the tree, the edits of the turn it is in included: what landing its work would bring. Of another's piece that is built, it shows the version its check passed on and names it: your verdict names that version.",
  input: DiffInput,
  run: (host, member, input) => host.diff(member, input),
};

const OpenAppInput = Schema.Struct({
  handle: Schema.String.annotate({
    description:
      "The writer whose app to open, without the @. A reader opens only the app of the writer whose piece its own piece reviews.",
  }),
  path: Schema.optionalKey(
    Schema.String.annotate({
      description: "The page to open, from the app's root, such as / or /api/entries. Default /.",
    }),
  ),
});
const openApp: CrewToolDefinition<typeof OpenAppInput.Type> = {
  name: "crew_open_app",
  description:
    "Open a page of the app a writer runs from its copy, on its crew port: its status, type and body as the writer's own service fetches it. It answers while the writer runs its app.",
  input: OpenAppInput,
  run: (host, member, input) => host.openApp(member, input),
};

const ShowOnDevInput = Schema.Struct({
  reason: Schema.String.annotate({
    description: "What the person should look at, and why on the dev service's own URL.",
  }),
});
const showOnDev: CrewToolDefinition<typeof ShowOnDevInput.Type> = {
  name: "crew_show_on_dev",
  description:
    "Ask the person to show your copy of the code on the dev service's own dev server and URL, in place of their tree. It is exclusive and the person decides; when they grant it, the dev server is restarted from your copy in a short turn of this conversation. While dev shows your work you may verify your host and use the browser.",
  input: ShowOnDevInput,
  run: (host, member, input) => host.showOnDev(member, input),
};

const takeLanded: CrewToolDefinition<object> = {
  name: "crew_take_landed",
  description:
    "Take the code other pieces landed since your piece started into your copy now, when your piece needs it to go on, instead of when you report done. Then stop your turn: as it ends, your work is committed and that code merged into your copy, with no check, and your next turn starts from there, or with the conflicts to resolve.",
  input: Schema.Struct({}),
  run: (host, member) => host.takeLanded(member),
};

const LEAD_PICTURES =
  "The pictures it has to see: they reach it with your words. One your browser took, or that you were given, the person's and your Mate's too, goes by its name, such as shot-12 or page.png; any other by its file. A crewmate that can't open a page judges it from these, never from a description.";

const ProposedTask = Schema.Struct({
  owner: Schema.String.annotate({
    description: "The crewmate who does it: a handle from crew_plan, without the @.",
  }),
  title: Schema.String.annotate({ description: "A short title, as the crew's plan shows it." }),
  brief: Schema.String.annotate({
    description: "The objective, in the owner's terms: what to change and why.",
  }),
  doneWhen: Schema.optionalKey(
    Schema.String.annotate({ description: "How to tell the piece is finished." }),
  ),
  dependsOn: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description:
        'Pieces that must land first: titles of pieces in this proposal, or "piece N" for pieces already in the crew\'s plan.',
    }),
  ),
  reviews: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Required for a reader's piece: the writer's piece it reviews, a title in this proposal or \"piece N\" in the crew's plan, or \"none\" for a reader's piece that reviews no piece. A review starts once that piece is in review, opens that writer's app, and its verdict comes to you before yours.",
    }),
  ),
  pictures: picturesField(LEAD_PICTURES),
});
const ProposeInput = Schema.Struct({
  tasks: Schema.Array(ProposedTask)
    .check(Schema.isMinLength(1))
    .annotate({ description: "The proposal, one piece per entry." }),
});
const propose: CrewToolDefinition<typeof ProposeInput.Type> = {
  name: "crew_propose",
  description:
    "Propose pieces for the crew's plan to the person, one area of the code per crewmate. They start as their crewmates are free, unless the crew asks the person first: then they wait for the person's Accept. This is the only way to add pieces to the crew's plan.",
  input: ProposeInput,
  run: (host, member, input) => host.propose(member, input.tasks),
};

const WithdrawInput = Schema.Struct({
  tasks: Schema.Array(Schema.Int)
    .check(Schema.isMinLength(1))
    .annotate({ description: "The pieces' numbers in the crew's plan: 3 for piece 3." }),
});
const withdraw: CrewToolDefinition<typeof WithdrawInput.Type> = {
  name: "crew_withdraw",
  description:
    "Take pieces you planned out of the crew's plan before they land, when the goal no longer needs them. A piece in progress is stopped: its owner's turn ends, its work is kept aside and the owner's copy reset, and the owner takes the next piece. The answer names the pieces that wait on a withdrawn one: change them with crew_edit or withdraw them too.",
  input: WithdrawInput,
  run: (host, member, input) => host.withdraw(member, input.tasks),
};

const EditInput = Schema.Struct({
  task: Schema.Int.annotate({
    description: "The piece's number in the crew's plan: 3 for piece 3.",
  }),
  owner: Schema.optionalKey(
    Schema.String.annotate({
      description:
        "Another crewmate who does it instead, by handle: a writer for a writer's piece, a reader for a reader's.",
    }),
  ),
  title: Schema.optionalKey(Schema.String.annotate({ description: "A new title." })),
  brief: Schema.optionalKey(Schema.String.annotate({ description: "A new brief." })),
  doneWhen: Schema.optionalKey(Schema.String.annotate({ description: "A new Done when." })),
  dependsOn: Schema.optionalKey(
    Schema.Array(Schema.Int).annotate({
      description:
        "The pieces that must land before it starts, by number; it replaces the list, and [] waits for none.",
    }),
  ),
});
const edit: CrewToolDefinition<typeof EditInput.Type> = {
  name: "crew_edit",
  description:
    "Change a piece you planned that has not started: who does it, its title, brief, Done when, or the pieces it waits for, which is how you change the order pieces start in. What you leave out stays, so handing a piece to a free crewmate takes only its number and the new owner. A piece that has started is its owner's: message it with crew_message.",
  input: EditInput,
  run: (host, member, input) => host.edit(member, input),
};

const RetryInput = Schema.Struct({
  task: Schema.Int.annotate({
    description: "The piece's number in the crew's plan: 3 for piece 3.",
  }),
  afresh: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "true starts it afresh: its copy's work is put aside and it starts again from the code as it stands. Leave it out to try it again with its work kept.",
    }),
  ),
});
const retry: CrewToolDefinition<typeof RetryInput.Type> = {
  name: "crew_retry",
  description:
    "Move a stopped piece of your run on, as the person's Try again does: it goes again with its work kept, or with afresh it starts again with its copy's work put aside. A piece that should not go on is yours to change with crew_edit or crew_withdraw.",
  input: RetryInput,
  run: (host, member, input) =>
    host.retry(member, { task: input.task, afresh: input.afresh === true }),
};

const MessageInput = Schema.Struct({
  handle: Schema.String.annotate({
    description: "The crewmate to message, without the @.",
  }),
  text: Schema.String.annotate({ description: "What you tell it." }),
  pictures: picturesField(LEAD_PICTURES),
});
const message: CrewToolDefinition<typeof MessageInput.Type> = {
  name: "crew_message",
  description:
    "Message a crewmate about its open piece: it reaches its running turn, or carries the piece on with your words. A crewmate with no open piece gets work through crew_propose.",
  input: MessageInput,
  run: (host, member, input) => host.message(member, input),
};

const ReviewInput = Schema.Struct({
  task: Schema.Int.annotate({
    description: "The piece's number in the crew's plan: 3 for piece 3.",
  }),
  version: Schema.Int.annotate({
    description:
      "The version you judged, as crew_diff named it. A piece that changed since is refused: read it again.",
  }),
  verdict: Schema.Literals(["accept", "reject"]).annotate({
    description:
      "accept a version that is better than the code it goes into and breaks nothing, also when something about it is still off: that goes into later. reject only for what makes that code worse, breaks something or leaves the piece's Done when undone.",
  }),
  note: Schema.String.annotate({
    description:
      "With accept, what you checked. With reject, what must change and only that: the owner gets it as its rework.",
  }),
  later: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description:
        "What is still off and can wait, with either verdict: one fault each, with its place, so that somebody else finds it. The crew keeps them, and its lead gets them together once everything planned is in, for one last piece. Never what you reject for, nor again what you named on an earlier version.",
    }),
  ),
});
const review: CrewToolDefinition<typeof ReviewInput.Type> = {
  name: "crew_review",
  description:
    "Your verdict on one version of a piece in review. Read its changes with crew_diff first. The lead's verdict decides; a reader gives its verdict only on the piece its own piece reviews, and the lead acts on it.",
  input: ReviewInput,
  run: (host, member, input) => host.review(member, input),
};

const FinishInput = Schema.Struct({
  summary: Schema.String.annotate({
    description:
      "How each Done when line of the brief is met, or, with nothing to land, why nothing was needed. The person and the Mate read it as the run's end, in plain words.",
  }),
});
const finish: CrewToolDefinition<typeof FinishInput.Type> = {
  name: "crew_finish",
  description:
    "Finish the run's work as soon as every quality the brief names is met in the running result, listing what could still be improved beyond it for the person to choose from, or once the run's room is spent, naming what still falls short. The Mate that started the run gets its landed work together and the names of any copies still holding work. Finish after any piece sent back or accepted for landing has landed.",
  input: FinishInput,
  run: (host, member, input) => host.finish(member, input),
};

const chars = (value: number): string => value.toLocaleString("en-US");

const MEMORY_KINDS = ["decision", "lesson", "fact", "open", "note", "handoff"] as const;

/**
 * `crew_memory`'s input. Its verb is `action`, as every tool of zcp's names it: Claude Code lists
 * tools by name alone, and a crewmate that has not read this one yet calls it that way. A handoff belongs to a crewmate's open piece and the lead takes no pieces,
 * so the lead's input offers no handoff: one it could never keep would only be refused.
 */
const memoryInput = (handoff: boolean) =>
  Schema.Struct({
    action: Schema.Literals(["list", "add", "update", "remove"]).annotate({
      description:
        '"list": your latest entries; with a topic, all on it. "add": a new entry (kind, topic, text). "update": replace an entry\'s text (id, text). "remove": drop an entry (id).',
    }),
    kind: Schema.optionalKey(
      Schema.Literals(MEMORY_KINDS.filter((kind) => handoff || kind !== "handoff")).annotate({
        description: handoff
          ? "With add. handoff: where your piece stands for whoever continues it — state, tried and failed, next step, open questions."
          : "With add.",
      }),
    ),
    topic: Schema.optionalKey(
      Schema.String.annotate({
        description: "With add: what the entry is about. With list: only this topic.",
      }),
    ),
    text: Schema.optionalKey(
      Schema.String.annotate({
        description:
          `With add and update: the entry, at most ${chars(TEXT_MAX.decision)} characters; a note ${chars(TEXT_MAX.note)}` +
          (handoff ? `, a handoff ${chars(TEXT_MAX.handoff)}.` : "."),
      }),
    ),
    paths: Schema.optionalKey(
      Schema.Array(Schema.String).annotate({
        description: "With add, for a fact about files: the files it is about.",
      }),
    ),
    id: Schema.optionalKey(
      Schema.String.annotate({ description: "With update and remove: the entry's id." }),
    ),
  });
const MemoryInput = memoryInput(true);

/** The flat input as the seam's operation, or the first key the operation lacks. */
const memoryOp = (
  input: typeof MemoryInput.Type,
): { readonly op: CrewMemoryOp } | { readonly missing: string } => {
  switch (input.action) {
    case "list":
      return { op: { op: "list", ...(input.topic === undefined ? {} : { topic: input.topic }) } };
    case "add":
      if (input.kind === undefined) return { missing: "kind" };
      if (input.topic === undefined) return { missing: "topic" };
      if (input.text === undefined) return { missing: "text" };
      return {
        op: {
          op: "add",
          kind: input.kind,
          topic: input.topic,
          text: input.text,
          ...(input.paths === undefined ? {} : { paths: input.paths }),
        },
      };
    case "update":
      if (input.id === undefined) return { missing: "id" };
      if (input.text === undefined) return { missing: "text" };
      return { op: { op: "update", id: input.id, text: input.text } };
    case "remove":
      if (input.id === undefined) return { missing: "id" };
      return { op: { op: "remove", id: input.id } };
  }
};

const memory = (
  input: Schema.Decoder<typeof MemoryInput.Type>,
): CrewToolDefinition<typeof MemoryInput.Type> => ({
  name: "crew_memory",
  description:
    "Your memory across pieces and conversations: it outlasts compaction and fresh starts, the conversation does not. One fact per entry; keep nothing git or the crew's plan already records. The brief outranks your memory.",
  input,
  run: (host, member, decoded) => {
    const op = memoryOp(decoded);
    return "missing" in op
      ? Effect.succeed(
          refusal("crew_memory", op.missing, `Missing key for action "${decoded.action}"`),
        )
      : host.memory(member, op.op);
  },
});

/** What a crew thread without a live stint is told, as the gate's deny-all says it. */
export const CREW_RETIRED = "This crew conversation is retired; nothing runs in it.";

const RETIRED: CrewToolText = { text: CREW_RETIRED, isError: true };

const formatIssue = SchemaIssue.makeFormatterStandardSchemaV1();

/** `tasks[0].owner` for the path `["tasks", 0, "owner"]`; `input` for the root. */
const fieldOf = (path: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>): string =>
  path.length === 0
    ? "input"
    : path
        .map((segment, index) => {
          const key = typeof segment === "object" ? segment.key : segment;
          return typeof key === "number" ? `[${key}]` : `${index === 0 ? "" : "."}${String(key)}`;
        })
        .join("");

const refused = (tool: CrewToolName | CrewMateToolName, issue: SchemaIssue.Issue): CrewToolText => {
  const [first] = formatIssue(issue).issues;
  return refusal(tool, fieldOf(first?.path ?? []), first?.message ?? "Invalid input");
};

/** A struct with no fields generates "anything but null"; the model's API wants an object. */
const EMPTY_OBJECT: JsonSchema.JsonSchema = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

type Caller = Effect.Effect<Option.Option<CrewThreadMember>>;

/** A tool bound to a host and a caller, as the SPI runs it. */
type CrewToolBinding = (host: Host, caller: Caller) => ThreadTool;

/** A tool's JSON Schema, as the model's tool API takes it. */
const inputSchemaOf = <A>(input: Schema.Decoder<A>): JsonSchema.JsonSchema => {
  const { schema } = Schema.toJsonSchemaDocument(Schema.toType(input), {
    onExcessProperty: "error",
  });
  return schema.type === "object" ? schema : EMPTY_OBJECT;
};

/** Builds the tool's JSON Schema and decoder once; each binding only closes over them. */
const prepare = <A>(definition: CrewToolDefinition<A>): CrewToolBinding => {
  const inputSchema = inputSchemaOf(definition.input);
  const decode = Schema.decodeUnknownEffect(definition.input);
  return (host, caller) => ({
    name: definition.name,
    description: definition.description,
    inputSchema,
    // A crewmate uses them in every piece: found by name first, each of its sessions and every
    // compaction would cost it a call to look them up.
    inEveryRequest: true,
    run: (input) =>
      Effect.flatMap(caller, (member) =>
        Option.isNone(member) || !member.value.live
          ? Effect.succeed(RETIRED)
          : decode(input).pipe(
              Effect.matchEffect({
                onFailure: (error) => Effect.succeed(refused(definition.name, error.issue)),
                onSuccess: (decoded) => definition.run(host, member.value, decoded),
              }),
            ),
      ),
  });
};

const TOOLS: Readonly<Record<CrewToolName, CrewToolBinding>> = {
  crew_report: prepare(reportTool(ReportInput)),
  crew_plan: prepare(plan),
  crew_diff: prepare(diff),
  crew_open_app: prepare(openApp),
  crew_show_on_dev: prepare(showOnDev),
  crew_take_landed: prepare(takeLanded),
  crew_propose: prepare(propose),
  crew_withdraw: prepare(withdraw),
  crew_edit: prepare(edit),
  crew_retry: prepare(retry),
  crew_message: prepare(message),
  crew_review: prepare(review),
  crew_finish: prepare(finish),
  crew_memory: prepare(memory(MemoryInput)),
};
const REPORT_WITH_LESSONS = prepare(reportTool(ReportWithLessonsInput));
const LEAD_MEMORY = prepare(memory(memoryInput(false)));

/**
 * Whether a crewmate keeps handoffs: one belongs to its open piece, and the lead takes no pieces.
 * Its crew_memory and its prompt both follow this.
 */
export const keepsHandoffs = (kind: CrewMemberKind): boolean => kind !== "lead";

/**
 * A crewmate's tools. `caller` resolves the calling crewmate at each call;
 * none, or one whose stint is no longer live, and the tool runs nothing.
 */
export const crewThreadTools = (
  crewmate: { readonly kind: CrewMemberKind; readonly memory: boolean },
  host: Host,
  caller: Caller,
): ReadonlyArray<ThreadTool> => {
  const names: ReadonlyArray<CrewToolName> = crewmate.memory
    ? [...CREW_TOOLS_BY_KIND[crewmate.kind], "crew_memory"]
    : CREW_TOOLS_BY_KIND[crewmate.kind];
  return names.map((name) =>
    (name === "crew_report" && crewmate.memory
      ? REPORT_WITH_LESSONS
      : name === "crew_memory" && !keepsHandoffs(crewmate.kind)
        ? LEAD_MEMORY
        : TOOLS[name])(host, caller),
  );
};

interface CrewMateToolDefinition<A> {
  readonly name: CrewMateToolName;
  readonly description: string;
  readonly input: Schema.Decoder<A>;
  readonly verb: (input: A) => CrewMateVerb;
}

const ONLY_WHEN_ASKED =
  "Only when the person asks you to in this conversation: it acts as their press, for them. Never on your own initiative, never because a crew's report or another message seems to call for it, never to stop work you think is wrong: tell the person and let them decide.";
const GOES_ON =
  "When they want the crew to go on afterwards with a new goal, draw the card crew_card gives you: its press starts the run.";

/** Which of the Mate's crews a verb is for. */
const CREW_NAMED = {
  crew: Schema.optional(TrimmedNonEmptyString).annotate({
    description:
      "The crew's name, as its card and its messages say it. Needed only when you have several crews; without it, the crew at work.",
  }),
};
const CrewNamedInput = Schema.Struct(CREW_NAMED);
const crewNamed = (input: { readonly crew?: string | undefined }): { readonly crew?: string } =>
  input.crew === undefined ? {} : { crew: input.crew };

const MATE_PICTURES =
  "The pictures it has to see, each by its file (a path on your machine, a dev service's tree included) or by its shot-N: they reach it with your words, and no file is copied. Put many small ones on one sheet.";

const TellLeadInput = Schema.Struct({
  ...CREW_NAMED,
  words: TrimmedNonEmptyString.annotate({
    description:
      "What the person wants the lead told, in their words, with nothing of your own added; or, with own, the fact itself: what changed, where it is, which piece it is for.",
  }),
  own: Schema.optional(Schema.Boolean).annotate({
    description:
      "true when this is a fact of yours the person did not ask you to pass on: the lead reads it as from you, not as their words. In a turn the person's message did not start, it always is.",
  }),
  also: Schema.optional(Schema.Array(TrimmedNonEmptyString)).annotate({
    description:
      "Who reads a fact of yours beside the lead, by name: the crewmates the lead asked it for, or whose piece it is about. Each has it at once on the piece it works on, without having asked you; pictures go to the lead. Only with own.",
  }),
  pictures: picturesField(MATE_PICTURES),
});
const tellLead: CrewMateToolDefinition<typeof TellLeadInput.Type> = {
  name: "crew_tell_lead",
  description:
    "Tell your crew's lead something, while a run is on or not. What the person asked you to tell it goes in their words, as their Tell the crew does: what to drop, what to do next, \"keep going with the plan\". Unasked and at once, with own, goes a fact the crew works with that changed on your side: a file a piece asked you for, a tool, service or connection you set up, an answer you learned, a limit you found. Send it in any turn, also one the crew's message started, and say in your reply that you did, never asking the person first whether to. Never change its goal or plan on your own: that is the person's to ask. This is the one way to reach the crew, never your agent's own messaging or another session.",
  input: TellLeadInput,
  verb: (input) => ({
    verb: "tell",
    words: input.words,
    ...(input.own === true ? { own: true } : {}),
    ...(input.also === undefined ? {} : { also: input.also }),
    ...(input.pictures === undefined ? {} : { pictures: input.pictures }),
    ...crewNamed(input),
  }),
};

const stopRun: CrewMateToolDefinition<typeof CrewNamedInput.Type> = {
  name: "crew_stop_run",
  description: `Stop your crew's run, as the person's Stop on the crew's card does, or take a crew's task off that waits its turn behind another of your crews: name that crew. ${ONLY_WHEN_ASKED} The crew's report comes to the conversation that started the run. ${GOES_ON}`,
  input: CrewNamedInput,
  verb: (input) => ({ verb: "stop", ...crewNamed(input) }),
};

const finishRun: CrewMateToolDefinition<typeof CrewNamedInput.Type> = {
  name: "crew_finish_run",
  description: `Finish your crew's run, as the person's Finish on the crew's card does: its landed work is handed over and the crew's report comes to the conversation that started the run. It is refused while the crew still has work to finish. ${ONLY_WHEN_ASKED} ${GOES_ON}`,
  input: CrewNamedInput,
  verb: (input) => ({ verb: "finish", ...crewNamed(input) }),
};

const readPlan: CrewMateToolDefinition<typeof CrewNamedInput.Type> = {
  name: "crew_read_plan",
  description:
    "Read your crew's plan as it stands: the run, each piece with its state, its crewmate and what it waits for, each crewmate's agent and model, and what waits on the person, a usage limit with how much of its plan is left and when it renews. When the person asks how the crew stands, read it here rather than guess. It changes nothing.",
  input: CrewNamedInput,
  verb: (input) => ({ verb: "read", ...crewNamed(input) }),
};

const AnswerInput = Schema.Struct({
  ...CREW_NAMED,
  piece: Schema.Int.annotate({
    description: "The number of the piece that asked you, as its question names it: 3 for piece 3.",
  }),
  words: TrimmedNonEmptyString.annotate({
    description:
      "What you did or read for it, with the path of a file you copied, or why you could not: the crewmate reads it as your answer and goes on.",
  }),
  pictures: picturesField(MATE_PICTURES),
});
const answer: CrewMateToolDefinition<typeof AnswerInput.Type> = {
  name: "crew_answer",
  description:
    "Answer a crewmate that asked you for a file or a tool closed to it, or for what its copy lacks of the platform (a variable, a service, a lease, a deploy, a dev server's setup). Give it first, then say what you did; if you cannot, say why. Its piece waits for this answer alone.",
  input: AnswerInput,
  verb: (input) => ({
    verb: "answer",
    piece: input.piece,
    words: input.words,
    ...(input.pictures === undefined ? {} : { pictures: input.pictures }),
    ...crewNamed(input),
  }),
};

const startAgain: CrewMateToolDefinition<typeof CrewNamedInput.Type> = {
  name: "crew_start_again",
  description:
    "Send on your crew's start once you cleared the builder's copy it waited on: you landed the copy's work into the Draft or discarded it. Its copies go to the run's code again, and the run begins once none holds work that is in no Draft. Only when the crew asked you to clear a copy.",
  input: CrewNamedInput,
  verb: (input) => ({ verb: "startAgain", ...crewNamed(input) }),
};

const ReturnCopyInput = Schema.Struct({
  crew: TrimmedNonEmptyString,
  run: TrimmedNonEmptyString,
  handle: TrimmedNonEmptyString,
  ref: TrimmedNonEmptyString,
});
const returnCopy: CrewMateToolDefinition<typeof ReturnCopyInput.Type> = {
  name: "crew_return_copy",
  description:
    "Ask the crew to return a kept copy once its work is safe. Use the crew ID, run, handle and ref from the report or crew_read_plan. Never discard work or repeat a request against an unchanged refusal.",
  input: ReturnCopyInput,
  verb: ({ crew, run, handle, ref }) => ({ verb: "returnCopy", crew, run, handle, ref }),
};

const ChangeInput = Schema.Struct({
  ...CREW_NAMED,
  crewmate: TrimmedNonEmptyString.annotate({
    description:
      "The crewmate to change or remove, by its name; with like, the new crewmate's name.",
  }),
  check: Schema.optionalKey(
    TrimmedNonEmptyString.annotate({
      description:
        "The command that checks a builder's work, whole: it replaces the one crew_read_plan shows.",
    }),
  ),
  job: Schema.optionalKey(
    TrimmedNonEmptyString.annotate({
      description:
        "What the crewmate does in the crew, whole: its first line is the one its row says. It replaces its job.",
    }),
  ),
  like: Schema.optionalKey(
    TrimmedNonEmptyString.annotate({
      description:
        "Adds a new crewmate set up as this one: its agent, place, setup and check. Give the new one's job.",
    }),
  ),
  remove: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "true takes the crewmate out. It is refused while its copy holds work.",
    }),
  ),
});
const change: CrewMateToolDefinition<typeof ChangeInput.Type> = {
  name: "crew_change",
  description: `Change a crewmate of your crew, also while its run is on: a builder's check, a crewmate's job, one more crewmate, or one fewer. The run goes on. ${ONLY_WHEN_ASKED} Which agent a crewmate runs on is the person's to change on the crew's card.`,
  input: ChangeInput,
  verb: (input) => ({
    verb: "change",
    crewmate: input.crewmate,
    ...(input.check === undefined ? {} : { check: input.check }),
    ...(input.job === undefined ? {} : { job: input.job }),
    ...(input.like === undefined ? {} : { like: input.like }),
    ...(input.remove === true ? { remove: true as const } : {}),
    ...crewNamed(input),
  }),
};

const removeCrew: CrewMateToolDefinition<{ readonly crew: string }> = {
  name: "crew_remove",
  description: `Remove one of your crews, as the person's Remove crew does: the crew and its brief go, crewmates another of your crews has stay, and a task of its that waits its turn never starts. ${ONLY_WHEN_ASKED} One at work is refused: stop it first when the person wants that. One whose copies hold work that is not in yet is refused with whose: tell the person, never land or drop that work for this.`,
  input: Schema.Struct({
    crew: TrimmedNonEmptyString.annotate({
      description: "The crew to remove, by its name as its card and its messages say it.",
    }),
  }),
  verb: ({ crew }) => ({ verb: "removeCrew", crew }),
};

/** A Mate's tool bound to its host and the thread that calls it. */
type CrewMateToolBinding = (host: CrewMateHost["Service"], threadId: ThreadId) => ThreadTool;

const prepareMate = <A>(definition: CrewMateToolDefinition<A>): CrewMateToolBinding => {
  const inputSchema = inputSchemaOf(definition.input);
  const decode = Schema.decodeUnknownEffect(definition.input);
  return (host, threadId) => ({
    name: definition.name,
    description: definition.description,
    inputSchema,
    run: (input) =>
      decode(input).pipe(
        Effect.matchEffect({
          onFailure: (error) => Effect.succeed(refused(definition.name, error.issue)),
          onSuccess: (decoded) => host.steer(threadId, definition.verb(decoded)),
        }),
      ),
  });
};

const MATE_TOOLS: ReadonlyArray<CrewMateToolBinding> = [
  prepareMate(tellLead),
  prepareMate(stopRun),
  prepareMate(finishRun),
  prepareMate(readPlan),
  prepareMate(answer),
  prepareMate(startAgain),
  prepareMate(returnCopy),
  prepareMate(change),
  prepareMate(removeCrew),
];

/** The Mate's own verbs on its crew, for a person's thread. */
export const crewMateTools = (
  host: CrewMateHost["Service"],
  threadId: ThreadId,
): ReadonlyArray<ThreadTool> => MATE_TOOLS.map((bind) => bind(host, threadId));
