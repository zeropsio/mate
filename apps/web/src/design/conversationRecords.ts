/**
 * A conversation's engine records written the way a moment is told: runs in order, each with what
 * the person, another Mate or the agent said in it and when, in minutes from the moment's start.
 * The records come out as the engine keeps them (`seq` in the order they were made), so the
 * conversation flow draws them through the projection the app reads. Fixtures only.
 */
import type { EngineRecords } from "@t3tools/client-runtime/data/fixtures";
import type {
  ChatAttachment,
  Item,
  MateMessageItem,
  MateTaskMessage,
  MateTaskSource,
  Request,
  RequestAsk,
  RunRecord,
} from "@t3tools/contracts";

/** The moments' clock: 27 Nov, 13:00 UTC. */
const BASE = Date.parse("2026-11-27T13:00:00.000Z");
const ms = (minute: number) => BASE + Math.round(minute * 60_000);

const PERSON = { kind: "person", principal: { kind: "person", subject: "user-ada" } } as const;

type Delivery = "delivered" | "steered" | "queued";

export interface PersonSpec {
  readonly at: number;
  /** When the agent took it: later than `at` for a message that waited behind a run. */
  readonly delivered?: number;
  readonly delivery?: Delivery;
  readonly mateMessage?: MateMessageItem;
  readonly pictures?: ReadonlyArray<ChatAttachment>;
  readonly fromPanel?: true;
  readonly task?: MateTaskSource;
  readonly taskAsk?: string;
  readonly taskMessage?: MateTaskMessage;
  /** HQ's id of the task it is the brief of, or something said about. */
  readonly taskId?: string;
}

interface RunSpec {
  readonly from: number;
  /** Null while it runs. */
  readonly to: number | null;
  readonly queuedAt?: number;
  readonly principal?: RunRecord["principal"];
  readonly trigger?: "person" | "imported" | { readonly wake: string };
  /** The run (by ordinal) this one continues. */
  readonly joins?: number;
  readonly end?: RunRecord["end"];
  readonly maintenance?: boolean;
  readonly state?: RunRecord["state"];
}

type Body = (run: RunWriter) => void;

export interface RunWriter {
  person(text: string, spec: PersonSpec): string;
  note(text: string, at: number, options?: { readonly answer?: boolean }): string;
  thought(text: string, at: number): void;
  call(
    at: number,
    fields?: {
      readonly tool?: string;
      readonly server?: string;
      readonly step?: string;
      readonly words?: string;
      readonly state?: "running" | "done" | "failed";
      /** What its row shows and a `zerops_*` call's result, as the engine records them. */
      readonly shows?: Readonly<Record<string, unknown>>;
      readonly result?: { readonly toolName: string; readonly resultText: string };
    },
  ): void;
  /** Several calls one after another, every `every` minutes from `at`. */
  calls(at: number, count: number, every: number, words?: string): void;
  marker(at: number, marker: Extract<Item, { kind: "marker" }>["marker"]): void;
  request(at: number, ask: RequestAsk, patch?: Partial<Request>): void;
}

interface Made {
  readonly at: number;
  readonly order: number;
  readonly record: RunRecord | Item | Request;
  readonly family: "run" | "item" | "request";
}

/** A conversation written run by run; `records()` gives what the engine would hold of it. */
export class ConversationWriter {
  private readonly made: Made[] = [];
  private order = 0;

  constructor(readonly conversationId: string) {}

  run(ordinal: number, spec: RunSpec, body: Body): this {
    const runId = `${this.conversationId}/r/${String(ordinal)}`;
    let item = 0;
    let answer: string | null = null;
    let firstPerson: string | null = null;
    const calls: Record<string, number> = {};
    const push = (at: number, record: Item | Request, family: "item" | "request") => {
      this.made.push({ at: ms(at), order: this.order++, record, family });
    };
    const base = (at: number) => {
      item += 1;
      return {
        id: `${runId}/i/${String(item)}`,
        conversationId: this.conversationId,
        runId,
        seq: 0,
        rev: 1,
        at: ms(at),
      };
    };
    const writer: RunWriter = {
      person: (text, person) => {
        const fields = base(person.at);
        firstPerson ??= fields.id;
        const delivery = person.delivery ?? "delivered";
        push(
          person.at,
          {
            ...fields,
            by: person.mateMessage
              ? { kind: "person", principal: { kind: "mate", messageId: person.mateMessage.id } }
              : PERSON,
            kind: "person",
            text,
            attachments: person.pictures ?? [],
            sendId: `send-${fields.id}`,
            delivery: {
              state: delivery,
              at: delivery === "queued" ? null : ms(person.delivered ?? person.at),
            },
            ...(person.mateMessage === undefined ? {} : { mateMessage: person.mateMessage }),
            ...(person.fromPanel === undefined ? {} : { fromPanel: true }),
            ...(person.task === undefined ? {} : { task: person.task }),
            ...(person.taskAsk === undefined ? {} : { taskAsk: person.taskAsk }),
            ...(person.taskMessage === undefined ? {} : { taskMessage: person.taskMessage }),
            ...(person.taskId === undefined ? {} : { taskId: person.taskId }),
          } as Item,
          "item",
        );
        return fields.id;
      },
      note: (text, at, options) => {
        const fields = base(at);
        if (options?.answer !== false) answer = fields.id;
        push(
          at,
          {
            ...fields,
            by: { kind: "mate" },
            kind: "note",
            text,
            streaming: false,
            answer: false,
          } as Item,
          "item",
        );
        return fields.id;
      },
      thought: (text, at) => {
        push(
          at,
          {
            ...base(at),
            by: { kind: "mate" },
            kind: "thought",
            preview: text,
            length: text.length,
            streaming: false,
          } as Item,
          "item",
        );
      },
      call: (at, fields = {}) => {
        const step = fields.step ?? "command";
        calls[step] = (calls[step] ?? 0) + 1;
        const state = fields.state ?? "done";
        push(
          at,
          {
            ...base(at),
            by: { kind: "mate" },
            kind: "call",
            step,
            tool: {
              name: fields.tool ?? "Bash",
              ...(fields.server === undefined ? {} : { server: fields.server }),
            },
            words: fields.words ?? "Ran command",
            state,
            endedAt: state === "running" ? null : ms(at) + 4_000,
            ...(fields.shows === undefined ? {} : { shows: fields.shows }),
            ...(fields.result === undefined ? {} : { result: fields.result }),
          } as Item,
          "item",
        );
      },
      calls: (at, count, every, words) => {
        for (let index = 0; index < count; index += 1) {
          writer.call(at + index * every, words === undefined ? {} : { words });
        }
      },
      marker: (at, marker) => {
        push(at, { ...base(at), by: { kind: "engine" }, kind: "marker", marker } as Item, "item");
      },
      request: (at, ask, patch = {}) => {
        const id = `${runId}/q/${String(this.made.filter((m) => m.family === "request").length + 1)}`;
        push(
          at,
          {
            id,
            conversationId: this.conversationId,
            runId,
            seq: 0,
            rev: 1,
            at: ms(at),
            ask,
            state: "open",
            answerable: true,
            principal: PERSON.principal,
            ...patch,
          } as Request,
          "request",
        );
      },
    };
    body(writer);
    const state = spec.state ?? (spec.to === null ? "running" : "ended");
    const end = spec.end ?? (spec.to === null ? null : { kind: "completed" as const });
    const run = {
      id: runId,
      conversationId: this.conversationId,
      ordinal,
      seq: 0,
      rev: 1,
      trigger:
        spec.trigger === undefined || spec.trigger === "person"
          ? { kind: "person", itemId: firstPerson ?? `${runId}/i/1` }
          : spec.trigger === "imported"
            ? { kind: "imported", from: "v1", turn: `v1-${runId}` }
            : { kind: "wake", cause: spec.trigger.wake, wakeId: null },
      joins: spec.joins === undefined ? null : `${this.conversationId}/r/${String(spec.joins)}`,
      principal: spec.principal ?? PERSON.principal,
      state,
      maintenance: spec.maintenance ?? false,
      waitingOn: null,
      stopAsked: null,
      end,
      endSource: end === null ? null : "agent",
      sessionId: null,
      providerTurnId: null,
      queuedAt: ms(spec.queuedAt ?? spec.from),
      admittedAt: state === "queued" ? null : ms(spec.from),
      startedAt: state === "queued" ? null : ms(spec.from),
      endedAt: spec.to === null ? null : ms(spec.to),
      unresponsiveSince: null,
      summary: {
        items: item,
        calls,
        answerItemId: spec.to === null ? null : answer,
        lastItemSeq: null,
      },
      turnState:
        state === "queued"
          ? null
          : spec.to === null
            ? "running"
            : end?.kind === "failed"
              ? "error"
              : end?.kind === "completed"
                ? "completed"
                : "interrupted",
    } as unknown as RunRecord;
    this.made.push({
      at: ms(spec.queuedAt ?? spec.from),
      order: this.order++,
      record: run,
      family: "run",
    });
    return this;
  }

  /** A marker the engine writes between runs (no run's): a Mate answer sent back, a rotation. */
  between(at: number, marker: Extract<Item, { kind: "marker" }>["marker"]): this {
    const id = `${this.conversationId}/b/${String(this.order)}`;
    this.made.push({
      at: ms(at),
      order: this.order++,
      record: {
        id,
        conversationId: this.conversationId,
        runId: null,
        seq: 0,
        rev: 1,
        at: ms(at),
        by: { kind: "engine" },
        kind: "marker",
        marker,
      } as unknown as Item,
      family: "item",
    });
    return this;
  }

  /** The records as the engine holds them: `seq` in the order each was made. */
  records(): EngineRecords {
    const ordered = this.made.toSorted((a, b) => a.at - b.at || a.order - b.order);
    const runs: RunRecord[] = [];
    const items: Item[] = [];
    const requests: Request[] = [];
    for (const [index, made] of ordered.entries()) {
      const seq = index + 1;
      if (made.family === "run") runs.push({ ...(made.record as RunRecord), seq });
      else if (made.family === "item") items.push({ ...(made.record as Item), seq });
      else requests.push({ ...(made.record as Request), seq });
    }
    const lastSeq = new Map<string, number>();
    for (const item of items) {
      if (item.runId !== null) lastSeq.set(item.runId, item.seq);
    }
    return {
      runs: runs
        .map((run) => ({
          ...run,
          summary: { ...run.summary, lastItemSeq: lastSeq.get(run.id) ?? null },
        }))
        .toSorted((a, b) => a.ordinal - b.ordinal),
      items,
      requests,
    };
  }
}

/** A Mate's message as its run opens with it (`MateMessageItem`). */
export function fromMate(
  mateName: string,
  kind: "ask" | "answer",
  fields: { readonly id: string; readonly inReplyTo?: string } = { id: `msg-${mateName}` },
): MateMessageItem {
  return {
    id: fields.id,
    kind,
    ...(fields.inReplyTo === undefined ? {} : { inReplyTo: fields.inReplyTo }),
    ...(kind === "answer" ? { end: "answered" as const } : {}),
    from: { projectId: `project-${mateName.toLowerCase()}`, projectName: "", mateName },
  } as MateMessageItem;
}

/** HQ's notice that a change's checks failed on GitHub. */
export function checksFailed(number: number, branch: string): MateMessageItem {
  return {
    id: `notice-${String(number)}`,
    kind: "notice",
    about: {
      appId: "app-harness",
      repo: "webdev",
      number,
      branch,
      head: "ea239cc3fd2346123d034cbaf2d1b4b55350c1db",
      failed: ["github"],
    },
  } as MateMessageItem;
}

/** A screenshot the person pasted: its id names it, the flow draws it from a stand-in. */
export function picture(id: string, width = 1280, height = 800): ChatAttachment {
  return {
    type: "image",
    id,
    name: `${id}.png`,
    mimeType: "image/png",
    sizeBytes: 182_000,
    width,
    height,
  } as ChatAttachment;
}
