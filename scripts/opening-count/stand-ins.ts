// @effect-diagnostics globalDate:off -- Host tooling for the openings count.
/**
 * HQ, Zerops and a Mate as the openings count meets them: each answers from `recording.json`, in a
 * made-up organisation once or ten times as large. An id carries which copy of the organisation's
 * projects it belongs to (`public-form.ts` writes `00`, or `ff` for what every copy shares), so a
 * question about one copy's project is the recorded one, and its answer is that copy's.
 */
import {
  AUTO_UPDATE_POLICY_PROTOCOL,
  APP_WORK_PROTOCOL,
  HQ_NAVIGATION_PROTOCOL,
  MATE_COMPUTERS_PROTOCOL,
} from "@t3tools/shared/hqStream";
import { AGENT_USAGE_REPORT_PROTOCOL } from "@t3tools/contracts";
import { type Question, type Recording, sameQuestion } from "./recording.ts";

type Json = Record<string, unknown>;

const copyMark = /(00000000-0000-4000-8000-|Openings)(\d\d)(?=\d{10})/gu;
/** The one copy a text is about; null when it is about none, or about several. */
const copyIn = (text: string) => {
  const copies = new Set([...text.matchAll(copyMark)].map(([, , copy]) => copy!));
  return copies.size === 1 ? [...copies][0]! : null;
};
/** A question naming every copy's projects names the first copy's alone, as a small organisation does. */
const withoutRepeats = (_: string, value: any) => {
  if (Array.isArray(value))
    return [...new Map(value.map((one) => [JSON.stringify(one), one])).values()];
  return value?.operator === "in" && value.value.length === 1
    ? { ...value, operator: "eq", value: value.value[0] }
    : value;
};
const inCopy = <T>(value: T, copy: string): T =>
  value === undefined || copy === "00"
    ? value
    : (JSON.parse(JSON.stringify(value).replace(copyMark, (_, head) => head + copy)) as T);
const inFirst = (text: string) => text.replace(copyMark, (_, head) => `${head}00`);

/** The second organisation of the made-up person: the same one under another id. */
export const otherOrganisation = "Openingsff999999999999";

export interface Answer {
  readonly status: number;
  readonly body: unknown;
}

/** What HQ says of the Mates' computers, made of the menu's Mates and Zerops' own rows. */
function computersOf(
  scopes: Recording["scopes"],
  rows: readonly Json[],
): Recording["scopes"][number] {
  const scope = { kind: "mate-computers" };
  const menu = (scopes.find((one) => (one.scope as Json)["kind"] === "navigation")?.frames ??
    []) as readonly Json[];
  const mates = menu
    .flatMap((frame) => (frame["values"] ?? []) as readonly { readonly key: string }[])
    .flatMap(({ key }) => (key.startsWith("mate:") ? [key.slice("mate:".length)] : []));
  const values = mates.map((id) => ({
    key: `computer:${id}`,
    value: {
      id,
      project: rows.find((row) => row["id"] === id)?.["status"] ?? "ACTIVE",
      containers: [
        ...new Map(
          rows
            .filter((row) => row["projectId"] === id && String(row["base"]).startsWith("zcp@"))
            .map((row) => [row["id"], { id: row["id"], status: row["status"] }]),
        ).values(),
      ],
    },
  }));
  return {
    scope,
    frames: [
      { type: "scope-reset", scope, values, removals: [] },
      { type: "scope-ready", scope, core: {} },
    ],
  };
}

/**
 * The scope with each Mate's address, which HQ names since this recording was made: a Mate that has
 * linked once has the address of its project. A recording that holds an address keeps it. One of the
 * recorded test Mates stood with a word for its container's id; HQ names none of it today.
 */
function withOrigins(
  { scope, frames }: Recording["scopes"][number],
  rows: readonly Json[],
): Recording["scopes"][number] {
  const originOf = (id: string) => {
    const project = rows.find((row) => row["id"] === id);
    const region = /\.([\w-]+)-zerops\.zone$/u.exec(String(project?.["publicZone"]))?.[1];
    return region === undefined
      ? {}
      : {
          origin: `https://zcp-${String(project?.["zeropsSubdomainHost"])}-8080.${region}.zerops.app`,
        };
  };
  const addressed = ({ key, value }: { readonly key: string; readonly value: Json }) =>
    key.startsWith("mate:") && value["presence"] !== undefined
      ? { key, value: { ...originOf(key.slice("mate:".length)), ...value } }
      : { key, value };
  const contained = ({ key, value }: { readonly key: string; readonly value: Json }) => {
    const mate = value["mate"] as Json | null | undefined;
    return typeof mate?.["serviceId"] === "string" && !mate["serviceId"].startsWith("Openings")
      ? { key, value: { ...value, mate: { ...mate, serviceId: null } } }
      : { key, value };
  };
  return {
    scope,
    frames: frames.map((frame) =>
      Array.isArray(frame["values"])
        ? { ...frame, values: frame["values"].map(addressed).map(contained) }
        : frame,
    ),
  };
}

/** What HQ lets the recorded person do, by the kind of subject (mate-hq `spec/live.md`, `may`). */
const rights = (...acts: readonly string[]) => ({ may: acts.map((act) => ({ act })) });
const mateRights = rights(
  "mate_rename",
  "mate_restart",
  "mate_stop",
  "mate_start",
  "mate_handover",
  "mate_deletion",
);
const rightsOf = (key: string, value: Json): Json => {
  if (key === "org") return rights("create_app", "structure", "access", "any_task", "hand_over");
  if (key.startsWith("structure:"))
    return rights(
      "add_mate",
      "push_repo",
      "merge_change",
      "add_stage",
      "create_production",
      "put_live",
      "app_rename",
      "app_deletion",
    );
  if (!key.startsWith("project:")) return {};
  const mate = value["mate"] as Json | null | undefined;
  return mate == null
    ? rights("observe_mate", "delete_project", "project_move", "detach")
    : {
        ...rights("observe_mate", "edit_mate_record", "project_move", "detach"),
        mate: { ...mateRights, ...mate },
      };
};

/**
 * The menu with what its reader may do, which HQ says since this recording was made and the web
 * waits for: the recorded person is the organisation's Owner. A recording that holds a list keeps it.
 */
function withRights({ scope, frames }: Recording["scopes"][number]): Recording["scopes"][number] {
  if ((scope as Json)["kind"] !== "navigation") return { scope, frames };
  const allowed = ({ key, value }: { readonly key: string; readonly value: Json }) => ({
    key,
    value: { ...value, ...rightsOf(key, value), ...("may" in value ? { may: value["may"] } : {}) },
  });
  return {
    scope,
    frames: frames.map((frame) =>
      Array.isArray(frame["values"]) ? { ...frame, values: frame["values"].map(allowed) } : frame,
    ),
  };
}

/** The version the recorded Mate says here: newer than any floor of the web. */
const NEWEST = "99.0.0";
/**
 * The recording with its Mate on the newest server. The web refuses a Mate below its floor
 * (`MINIMUM_MATE_SERVER_VERSION`), and no opening would stand; a floor raised since the recording
 * says nothing of what an opening asks.
 */
const onNewest = (recording: Recording) =>
  JSON.parse(
    JSON.stringify(recording).replace(/("serverVersion":)"[^"]*"/gu, `$1"${NEWEST}"`),
  ) as Recording;

export function standIns(recorded: Recording, size: number) {
  const recording = onNewest(recorded);
  const copies = Array.from({ length: size }, (_, index) => String(index).padStart(2, "0"));
  const answers = new Map(recording.answers.map((one) => [sameQuestion(one), one]));
  /**
   * A Zerops list by what it lists, however it is asked for: its rows are the same in another order
   * of the question's words, under another limit, or read once instead of followed.
   */
  const listed = ({ path = "", ask }: Partial<Question>) =>
    `${path} ${JSON.stringify((ask as { readonly search?: unknown } | undefined)?.search)}`;
  const lists = new Map(
    recording.answers
      .filter(({ answer }) => (answer as { readonly items?: unknown } | null)?.items !== undefined)
      .map((one) => [listed(one), one]),
  );
  const rows = recording.answers.flatMap(
    ({ answer }) => (answer as { readonly items?: readonly Json[] } | null)?.items ?? [],
  );
  /** The organisation's services in the asked states, out of the service rows recorded. */
  const inStatus = ({ path, ask }: Question) => {
    const { search } = (ask ?? {}) as {
      readonly search?: readonly { readonly name: string; readonly value: unknown }[];
    };
    const states = search?.find(({ name }) => name === "status")?.value;
    if (!path.endsWith("/public/service-stack/search") || !Array.isArray(states)) return undefined;
    const items = [
      ...new Map(
        rows
          .filter((row) => "serviceStackTypeInfo" in row && states.includes(row["status"]))
          .map((row) => [row["id"], row]),
      ).values(),
    ];
    return { status: 200, answer: { items, totalHits: items.length, limit: 2000, offset: 0 } };
  };
  const zerops = (question: Question): { status: number; answer: unknown } | undefined => {
    const { method, path, ask } = question;
    // Following a list without its rows answers only that it is followed.
    if ((ask as { readonly disableOutput?: boolean } | undefined)?.disableOutput === true)
      return { status: 200, answer: { success: true } };
    const id = method === "GET" ? /\/public\/[^/]+\/([^/?]+)$/u.exec(path)?.[1] : undefined;
    const row = id === undefined ? undefined : rows.find((one) => one["id"] === id);
    return (
      lists.get(listed(question)) ?? (row && { status: 200, answer: row }) ?? inStatus(question)
    );
  };
  const scopes = new Map(
    [
      ...recording.scopes.map((one) => withRights(withOrigins(one, rows))),
      computersOf(recording.scopes, rows),
    ].map(({ scope, frames }) => [sameQuestion({ ask: scope }), frames]),
  );
  /**
   * A project's own list where only the whole organisation's was recorded: which of the two a page
   * reads depends on which answer comes first.
   */
  const ofProject = (path: string) => {
    const [, project, family] = /\/project\/([^/]+)\/([^/?]+)\?/u.exec(inFirst(own(path))) ?? [];
    // The same question is recorded twice: asked to follow it answers only that it is followed.
    const whole = recording.answers
      .filter(({ path: known }) => known.endsWith(`/public/${family}/search`))
      .flatMap(({ answer }) => {
        const { items } = answer as { readonly items?: readonly Json[] };
        return items === undefined ? [] : [items];
      })[0];
    if (whole === undefined) return undefined;
    const items = whole.filter((item) => item["projectId"] === project);
    return { status: 200, answer: { items, totalHits: items.length, limit: 500, offset: 0 } };
  };
  const own = (text: string) => text.replaceAll(otherOrganisation, recording.organisation);
  /** An answer about the whole organisation, holding every copy of what is a project's. */
  const grown = (value: unknown): unknown => {
    if (Array.isArray(value))
      return value.flatMap((one) =>
        JSON.stringify(one).search(copyMark) < 0
          ? [grown(one)]
          : copies.map((copy) => inCopy(one, copy)),
      );
    if (typeof value !== "object" || value === null) return value;
    const said = Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, grown(inner)]),
    );
    for (const [total, list] of [
      ["totalHits", said["items"]],
      ["total", said["list"]],
      ["count", said["list"]],
    ] as const)
      if (total in said && Array.isArray(list)) said[total] = list.length;
    return said;
  };
  const answered = (value: unknown, asked: string): unknown => {
    const copy = copyIn(asked);
    const said = copy === null ? grown(value) : inCopy(value, copy);
    return asked.includes(otherOrganisation)
      ? (JSON.parse(
          JSON.stringify(said).replaceAll(recording.organisation, otherOrganisation),
        ) as unknown)
      : said;
  };
  return {
    /** HTTP: null when nothing was recorded for the question. */
    http: (question: Question, organisation: string): Answer | null => {
      const { to, path } = question;
      const asked = JSON.stringify(question);
      if (to === "hq" && path === "/api/door") {
        const { orgId } = question.ask as { readonly orgId: string };
        return {
          status: 200,
          body: { session: `session-${orgId}`, orgId, expiresAt: laterThan(recording) },
        };
      }
      const first = JSON.parse(inFirst(own(asked)), withoutRepeats) as Question;
      const one =
        answers.get(sameQuestion(first)) ??
        (to === "zerops" ? zerops(first) : undefined) ??
        ofProject(path);
      if (one === undefined) return null;
      const body = answered(one.answer, `${asked} ${to === "hq" ? organisation : ""}`);
      if (path.endsWith("/user/info")) {
        const person = body as { readonly clientUserList: readonly unknown[] };
        const second = JSON.parse(
          JSON.stringify(person.clientUserList)
            .replaceAll(recording.organisation, otherOrganisation)
            .replaceAll("Openingsff000000000002", "Openingsff999999999998"),
        ) as readonly unknown[];
        return {
          status: one.status,
          body: { ...person, clientUserList: [...person.clientUserList, ...second] },
        };
      }
      return { status: one.status, body };
    },
    /** One scope of HQ's socket: its frames, null when none was recorded. */
    scope: (scope: unknown, organisation: string): readonly unknown[] | null => {
      const asked = JSON.stringify(scope);
      const frames = scopes.get(sameQuestion({ ask: JSON.parse(inFirst(asked)) as unknown }));
      if (frames === undefined) return null;
      return frames.map((frame) => ({
        ...(answered(frame, `${asked} ${organisation}`) as Json),
        scope,
        ...("core" in frame
          ? {
              core: {
                ...(frame["core"] as Json),
                protocol: HQ_NAVIGATION_PROTOCOL,
                autoUpdatePolicy: AUTO_UPDATE_POLICY_PROTOCOL,
                agentUsage: AGENT_USAGE_REPORT_PROTOCOL,
                appWork: APP_WORK_PROTOCOL,
                mateComputers: MATE_COMPUTERS_PROTOCOL,
              },
            }
          : {}),
      }));
    },
    /** One call of a Mate's socket: the replies recorded for its tag. */
    call: (tag: string): readonly Json[] | null => recording.calls[tag] ?? null,
  };
}
export type StandIns = ReturnType<typeof standIns>;

const laterThan = (recording: Recording) =>
  new Date(Date.parse(recording.$provenance.recordedAt) + 8 * 3_600_000).toISOString();

export const sessionOf = (recording: Recording) => ({
  accessToken: "openings",
  userId: recording.person,
  expiresAt: laterThan(recording),
  expiresIn: 8 * 3600,
  tokenType: "Bearer",
  twoFAMethods: [],
  twoFAVerified: true,
});
