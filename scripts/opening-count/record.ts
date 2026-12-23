#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalTimers:off globalDate:off -- Host tooling for the openings count.
/**
 * Renews `recording.json`, what HQ, Zerops and a Mate answered while each page of the openings count
 * opened once in production. Only the public form (`public-form.ts`) is ever written or printed.
 *
 *   node scripts/opening-count/record.ts <DevTools address of a browser signed in to Zerops>
 *
 * The browser stands in the testing organisation; the page opened is the first application that has a
 * Mate with a change, and that Mate's conversation.
 */
import * as NodePath from "node:path";
import * as NodeTimersPromises from "node:timers/promises";
import { DevTools, type PageEvent } from "../kit-render.ts";
import { publicForm, sourceWords } from "./public-form.ts";
import { type Question, type Recording, sameQuestion, writeRecording } from "./recording.ts";

const web = "https://mate.zerops.io";
const hq = "mate-hq.zerops.io";
const zerops = "api.app-prg1.zerops.io";
/** A list longer than this lends no more to a count than its first rows. */
const longest = 40;
const restMs = 10_000;

type Json = Record<string, unknown>;
const parsed = (text: string | undefined): unknown => {
  try {
    return text === undefined || text === "" ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
};
const partyOf = (host: string) =>
  host === hq ? "hq" : host === zerops ? "zerops" : host.endsWith(".zerops.app") ? "mate" : null;

/** One page of a browser, however its driver talks to Chrome (an address or a pipe). */
export interface RecordedPage {
  readonly send: <T>(method: string, params?: Json) => Promise<T>;
  readonly observe: (listener: (event: PageEvent) => void) => void;
}

/** What production said, as it said it: private, so it is only ever handed to `publicRecording`. */
export async function gather({ send, observe }: RecordedPage) {
  const open = new Map<string, { question: Question; status: number }>();
  const answers = new Map<string, Question & { status: number; answer: unknown }>();
  const sockets = new Map<string, "hq" | "zerops" | "mate">();
  const scopes = new Map<string, unknown[]>();
  const calls = new Map<string, string>();
  const said = new Map<string, unknown[]>();
  const waits: Promise<void>[] = [];
  const keep = (question: Question, status: number, answer: unknown) => {
    const key = JSON.stringify(question);
    const before = answers.get(key);
    if (before === undefined) answers.set(key, { ...question, status, answer });
  };
  observe((event) => {
    // The one reader of these events: their fields are Chrome's own, by its protocol.
    const p = event.params as any;
    if (event.method === "Network.requestWillBeSent") {
      const url = new URL(p.request.url);
      const to = partyOf(url.host);
      if (to === null || p.request.method === "OPTIONS") return;
      open.set(p.requestId, {
        status: 0,
        question: {
          to,
          method: p.request.method,
          path: url.pathname + url.search,
          ask: parsed(p.request.postData),
        },
      });
    } else if (event.method === "Network.responseReceived") {
      const held = open.get(p.requestId);
      if (held) held.status = p.response.status;
    } else if (event.method === "Network.loadingFinished") {
      const held = open.get(p.requestId);
      if (!held) return;
      waits.push(
        send<{ body: string }>("Network.getResponseBody", { requestId: p.requestId }).then(
          ({ body }) => keep(held.question, held.status, parsed(body) ?? null),
          () => {},
        ),
      );
    } else if (event.method === "Network.webSocketCreated") {
      const to = partyOf(new URL(p.url).host);
      if (to !== null) sockets.set(p.requestId, to);
    } else if (event.method === "Network.webSocketFrameSent") {
      const frame = parsed(p.response.payloadData) as Json | undefined;
      if (sockets.get(p.requestId) === "mate" && frame?.["_tag"] === "Request")
        calls.set(`${p.requestId} ${String(frame["id"])}`, String(frame["tag"]));
    } else if (event.method === "Network.webSocketFrameReceived") {
      const frame = parsed(p.response.payloadData) as Json | undefined;
      if (frame === undefined) return;
      const to = sockets.get(p.requestId);
      if (to === "hq" && /^scope-(?:reset|ready)$/u.test(String(frame["type"]))) {
        const key = JSON.stringify(frame["scope"]);
        const held = scopes.get(key) ?? [];
        if (!held.some((one) => (one as Json)["type"] === frame["type"]))
          scopes.set(key, [...held, frame]);
      } else if (to === "mate" && "requestId" in frame) {
        const call = `${p.requestId} ${String(frame["requestId"])}`;
        const tag = calls.get(call);
        if (tag === undefined) return;
        const key = `${tag} ${call}`;
        const { requestId: _, ...reply } = frame;
        said.set(key, [...(said.get(key) ?? []), reply]);
      }
    }
  });
  await send("Network.enable", { maxTotalBufferSize: 400e6, maxResourceBufferSize: 100e6 });
  await send("Page.enable");
  await send("Runtime.enable");
  const visit = async (path: string) => {
    await send("Page.navigate", { url: web + path });
    await NodeTimersPromises.setTimeout(restMs);
  };
  await visit("/");
  const menu = (scopes.get(JSON.stringify({ kind: "navigation" }))?.[0] ?? {}) as {
    values?: ReadonlyArray<{ key: string; value: any }>;
  };
  const values = new Map((menu.values ?? []).map(({ key, value }) => [key, value]));
  const places = [...values].flatMap(([key, value]) => {
    if (!key.startsWith("structure:")) return [];
    const app = key.slice("structure:".length);
    const mate = (value.projectIds as string[]).find(
      (project) => values.get(`mate:${project}`)?.presence?.online === true,
    );
    return mate === undefined
      ? []
      : [{ app, mate, changes: values.get(`changes:${app}`)?.changes?.length ?? 0 }];
  });
  const place = places.toSorted((a, b) => b.changes - a.changes)[0];
  if (place === undefined)
    throw new Error("The organisation has no application with a Mate online");
  await visit(`/group/${place.app}`);
  await visit(`/mate/${place.mate}`);
  await visit("/git");
  await visit("/settings/general");
  await Promise.all(waits);
  return {
    place,
    answers: [...answers.values()],
    scopes: [...scopes].map(([scope, frames]) => ({ scope: JSON.parse(scope) as unknown, frames })),
    calls: [...said],
  };
}

export function publicRecording({
  place,
  answers: heard,
  scopes,
  calls,
}: Awaited<ReturnType<typeof gather>>) {
  const answers = new Map(heard.map((one) => [sameQuestion(one), one]));
  const menu = scopes.find(({ scope }) => (scope as Json)["kind"] === "navigation")!.frames[0] as {
    values: ReadonlyArray<{ key: string; value: any }>;
  };
  const values = new Map(menu.values.map(({ key, value }) => [key, value]));

  // The organisation is its applications: a project no application holds is left out of every list.
  const projects = new Set(
    [...values].flatMap(([key, value]) =>
      key.startsWith("structure:") ? (value.projectIds as string[]) : [],
    ),
  );
  const known = (row: any) => {
    const project = row?.projectId ?? row?.project?.id;
    return project === undefined || project === null || projects.has(project);
  };
  const organisation = heard
    .map(({ path }) => /\/client\/([\w-]{22})(?:[/?]|$)/u.exec(path)?.[1])
    .find((id) => id !== undefined);
  const trimmed = (path: string, answer: any): unknown => {
    // The person stands in other organisations too: none of them is anyone's business here.
    if (path.endsWith("/user/info"))
      return {
        ...answer,
        clientUserList: answer.clientUserList.filter(
          (one: { clientId: string }) => one.clientId === organisation,
        ),
      };
    for (const list of ["items", "list"]) {
      if (!Array.isArray(answer?.[list])) continue;
      const rows = answer[list].filter((row: any) =>
        /\/(?:project|project-status)\/search$|\/client\/[^/]+\/project\?/u.test(path)
          ? projects.has(row.projectId ?? row.id)
          : known(row),
      );
      const kept = /transaction-debit|stats|process/u.test(path) ? rows.slice(0, longest) : rows;
      const total = "totalHits" in answer ? { totalHits: kept.length } : {};
      return { ...answer, ...total, [list]: kept };
    }
    return answer;
  };
  const form = publicForm(sourceWords(NodePath.resolve(import.meta.dirname, "../..")));
  for (const { path, answer: whole } of answers.values()) {
    const answer = trimmed(path, whole);
    if (/\/user\/(?:info|list)|client-user|\/billing\/|client-status/u.test(path))
      form.keep(answer);
  }
  for (const { path, answer } of answers.values()) form.of(trimmed(path, answer));
  for (const said of [...scopes, ...calls]) form.of(said);
  const users = [...answers.values()].find(({ path }) => path.endsWith("/user/info"));
  const recording = {
    $provenance: {
      producer: "mate-hq, Zerops and a Mate, in production",
      command: "node scripts/opening-count/record.ts <DevTools address>",
      form: "public-form.ts: made-up ids and words",
      recordedAt: new Date().toISOString(),
    },
    person: form.of((users?.answer as Json | undefined)?.["id"]),
    organisation: form.of(organisation),
    app: form.of(place.app),
    mate: form.of(place.mate),
    answers: [...answers.values()].map(({ to, method, path, ask, status, answer }) => ({
      to,
      method,
      path: form.text(path),
      ask: form.of(ask),
      status,
      answer: form.of(trimmed(path, answer)),
    })),
    scopes: scopes.map(({ scope, frames }) => ({
      scope: form.of(scope),
      frames: form.of(frames),
    })),
    calls: Object.fromEntries(
      calls
        .toSorted((a, b) => a[1].length - b[1].length)
        .map(([key, replies]) => [key.split(" ", 1)[0], form.of(replies)]),
    ),
  };
  const said = JSON.stringify(recording);
  const kept = [...form.written].filter((text) => said.includes(JSON.stringify(text)));
  if (kept.length > 0)
    throw new Error(`${kept.length} texts a person wrote stand in the recording`);
  return recording as unknown as Recording;
}

export function publish(recording: Recording) {
  writeRecording(recording);
  console.log(
    `recorded ${recording.answers.length} answers, ${recording.scopes.length} scopes, ${Object.keys(recording.calls).length} calls of a Mate`,
  );
}

if (import.meta.main) {
  const [address] = process.argv.slice(2);
  if (address === undefined) throw new Error("Usage: record.ts <DevTools address>");
  const devTools = new DevTools(address, new AbortController().signal);
  await devTools.opened.promise;
  const { targetId } = await devTools.send<{ targetId: string }>("Target.createTarget", {
    url: "about:blank",
  });
  const { sessionId } = await devTools.send<{ sessionId: string }>("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  const heard = await gather({
    send: (method, params) => devTools.send(method, params, sessionId),
    observe: (listener) => devTools.observe(sessionId, listener),
  });
  publish(publicRecording(heard));
  await devTools.send("Target.closeTarget", { targetId });
  process.exit(0);
}
