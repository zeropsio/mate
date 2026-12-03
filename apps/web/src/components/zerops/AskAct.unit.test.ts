// @vitest-environment happy-dom
import { makeTaskSourceSettings } from "@t3tools/client-runtime/data";
import { makeHqApi } from "@t3tools/client-runtime/zerops/hq";
import { useLocation } from "@tanstack/react-router";
import { act, createElement, Fragment, useContext, useLayoutEffect, useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { legacyStateElement } from "~/design/mount";
import { projectApp, projectEvidence, projectFixtureOrg } from "~/design/project-page.fixtures";
import { AccountStoreContext } from "~/zerops/accountData";
import { closeAccountLifetime } from "~/zerops/accountLifetime";
import { TaskSourceSettingsContext, useBoardWaits } from "~/zerops/useTaskSourceSettings";
import { askAct } from "~/zerops/waiting.logic";

import { AskAct } from "./AskAct";

let host: HTMLDivElement;
let root: Root;
const actEnvironment = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean | undefined;
};
const previousActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT;

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(() => root.unmount());
  await closeAccountLifetime();
  host.remove();
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});

const app = projectApp("shop", "Shop");
const question = {
  appId: app.id,
  taskId: "restore",
  title: "Restore tags",
  askedAt: "2026-11-30T09:00:00Z",
};

// witness: apps/web/src/components/zerops/AskAct.tsx | if (!pending && text.trim() !== "") send?.(text.trim()); → if (!pending && text.trim() !== "") { send?.(text.trim()); setText(""); }
it("MN375: When a Mate asks me about a task I put on the Board, I answer in the question, wherever I see it, and the Mate goes on", async () => {
  const writes: unknown[] = [];
  let nextId = 0;
  const makeId = () => `answer-${++nextId}`;
  let reply = Promise.withResolvers<Response>();
  const expiresAt = "2026-12-01T00:00:00Z";
  const address = "https://hq.example.test";
  const api = makeHqApi({
    address,
    orgId: projectFixtureOrg,
    now: () => Date.parse(question.askedAt),
    accessToken: async () => ({ token: "fixture-person", expiresAt }),
    openSocket: () => {
      throw new Error("The answer does not open a socket.");
    },
    fetch: async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/api/door") return Response.json({ session: "fixture-session", expiresAt });
      writes.push([path, init?.method, JSON.parse(String(init?.body))]);
      return reply.promise;
    },
  });
  const withAsk = { ...app, asksYou: [question] };
  let publishAsk: ((asked: boolean, revision: number) => void) | undefined;
  function Places() {
    const store = useContext(AccountStoreContext);
    const taskSources = useMemo(
      () => (store === null ? null : makeTaskSourceSettings({ store, api, makeId })),
      [store],
    );
    useLayoutEffect(() => () => taskSources?.close(), [taskSources]);
    const [wait] = useBoardWaits().asksYou;
    useLayoutEffect(() => {
      publishAsk = (asked, revision) =>
        store?.dispatch({
          kind: "rows",
          scope: `hq:${projectFixtureOrg}:hq-apps`,
          generation: 0,
          method: "push",
          via: "hq-stream",
          rows: [
            {
              family: "hqApp",
              id: app.id,
              revision: { kind: "hq", incarnation: "fixture", revision },
              value: asked ? withAsk : { ...app, asksYou: [] },
            },
          ],
        });
    }, [store]);
    if (wait === undefined) return null;
    const answer = askAct({ kind: "asked", board: wait });
    return createElement(
      TaskSourceSettingsContext,
      { value: taskSources },
      createElement(AskAct, { act: answer }),
      createElement(AskAct, { act: answer }),
    );
  }
  await act(() =>
    root.render(legacyStateElement(createElement(Places), projectEvidence({ apps: [withAsk] }))),
  );
  const fields = () => [...host.querySelectorAll("textarea")];
  const forms = [...host.querySelectorAll("form")];
  const sends = [...host.querySelectorAll<HTMLButtonElement>('button[type="submit"]')];
  expect(fields()).toHaveLength(2);
  const words = "Bring the tags back too.";
  await act(() => {
    const field = fields()[0]!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
      field,
      words,
    );
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(fields().map(({ value }) => value)).toEqual([words, words]);
  const write = ["/api/apps/shop/tasks/restore/messages", "POST", { text: words }];
  await act(() => {
    forms[0]!.requestSubmit();
    forms[1]!.requestSubmit();
  });
  expect(writes).toEqual([write]);
  expect(sends.map(({ disabled }) => disabled)).toEqual([true, true]);

  await act(() =>
    reply.resolve(Response.json({ code: "forbidden", reason: "not_task_putter" }, { status: 403 })),
  );
  expect(host.querySelectorAll('[role="alert"]')).toHaveLength(2);
  expect(fields().map(({ value }) => value)).toEqual([words, words]);
  expect(sends.map(({ disabled }) => disabled)).toEqual([false, false]);
  expect(writes).toEqual([write]);

  reply = Promise.withResolvers();
  await act(() => sends[1]!.click());
  await act(() => reply.resolve(new Response(null, { status: 503 })));
  expect(host.querySelectorAll('[role="alert"]')).toHaveLength(2);
  expect(fields().map(({ value }) => value)).toEqual([words, words]);
  expect(writes).toEqual([write, write]);

  reply = Promise.withResolvers();
  await act(() => sends[0]!.click());
  await act(() => reply.resolve(new Response(null, { status: 204 })));
  expect(writes).toEqual([write, write, write]);
  expect(sends.map(({ disabled }) => disabled)).toEqual([true, true]);
  await act(() => publishAsk?.(false, 2));
  expect(fields()).toHaveLength(0);
  await act(() => publishAsk?.(true, 3));
  expect(fields().map(({ value }) => value)).toEqual(["", ""]);
});

// witness: apps/web/src/components/zerops/AskAct.tsx | params: buildThreadRouteParams(thread) → params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, "main" as ThreadId))
it("MN376: When my own Mate asks me in its conversation, one press takes me to that question", async () => {
  const visited: string[] = [];
  function Place() {
    const pathname = useLocation({ select: (location) => location.pathname });
    return createElement(
      Fragment,
      null,
      createElement("output", null, pathname),
      createElement(AskAct, {
        act: askAct({ kind: "change", change: { press: "Merge" } }),
        onPress: () => visited.push("change"),
      }),
      createElement(AskAct, {
        act: askAct({ kind: "sign-in" }),
        onPress: () => visited.push("sign-in"),
      }),
      createElement(AskAct, {
        act: askAct({
          kind: "question",
          mate: {
            projectId: "anya",
            environmentId: "remote-env",
            threadId: "restore-questions",
            turnId: "restore-turn",
          },
        }),
      }),
    );
  }
  await act(() =>
    root.render(
      legacyStateElement(createElement(Place), projectEvidence({ apps: [app] }), {
        path: "/$environmentId/$threadId",
        entry: "/remote-env/different-thread",
      }),
    ),
  );
  const actions = [...host.querySelectorAll<HTMLButtonElement>("button")];
  expect(actions).toHaveLength(3);
  expect(host.querySelectorAll("textarea")).toHaveLength(0);
  await act(() => actions[0]!.click());
  await act(() => actions[1]!.click());
  expect(visited).toEqual(["change", "sign-in"]);
  await act(() => actions[2]!.click());
  expect(host.querySelector("output")?.textContent).toBe("/remote-env/restore-questions");
});
