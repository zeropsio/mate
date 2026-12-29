// @vitest-environment happy-dom

import { CHANGED_SINCE_SEEN } from "@t3tools/client-runtime/zerops/hq";
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { weather } from "~/design/project-code.fixtures";
import { NOW } from "~/design/time.fixtures";

import { RepositoryUpkeepView } from "./github/RepositoryUpkeep";
import { KeptCodeQuestion } from "./KeptCodeQuestion";

const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
beforeAll(() => {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
});
afterAll(() => {
  if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
  else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
});

async function mounted(run: (render: (element: ReactNode) => Promise<void>) => Promise<void>) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await run(async (element) => act(async () => root.render(element)));
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
}
const button = (words: string) =>
  [...document.body.querySelectorAll("button")].find((each) => each.textContent?.trim() === words);
const press = (words: string) => act(async () => button(words)?.click());

// witness: apps/web/src/components/zerops/github/RepositoryUpkeep.tsx | actions.sendDisconnect(shown) → actions.sendDisconnect(entry)
it("MN-PANEL-SEEN: A repository's open Disconnect panel disconnects the address it was opened on, also once somebody connected another; breaks: the press cuts a connection its person never saw", async () => {
  const at = (url: string) => ({
    ...weather,
    remote: {
      url,
      repositoryId: "7",
      keptAt: "2026-11-01T00:00:00Z",
      keptBy: "Alex",
      expiresAt: null,
      invalidSince: null,
      via: "token" as const,
      githubAppId: null,
    },
  });
  const sent: Array<string | undefined> = [];
  const view = (url: string) =>
    createElement(RepositoryUpkeepView, {
      actions: {
        sendDisconnect: (shown) => {
          sent.push(shown.remote?.url);
          return { requestId: "r1", sent: Promise.resolve() };
        },
      },
      admin: true,
      apps: null,
      arrival: "disconnect",
      dependencies: [],
      entry: at(url),
      now: NOW,
      onSetUpGithub: () => {},
      orgId: "org",
      orgName: "Org",
      pressState: { kind: "none" },
      project: "kettle",
      projectName: "Kettle",
      storage: {
        view: { state: "withheld" },
        offer: { kind: "refused", reason: "role" },
        set: undefined,
      },
      writes: true,
      children: ({ menu }) => createElement("div", null, menu),
    });
  await mounted(async (render) => {
    await render(view("https://github.com/o/old.git"));
    await render(view("https://github.com/o/new.git"));
    await press("Disconnect");
  });
  expect(sent).toEqual(["https://github.com/o/old.git"]);
});

// witness: apps/web/src/components/zerops/KeptCodeQuestion.tsx | (changed ? CHANGED_SINCE_SEEN : null) → null
it("MN-KEPT-TOLD: A confirm of Delete code that closes because the question is asked anew says that it changed, until the person presses again; breaks: the confirm, or HQ's refusal, vanishes and nobody says why", async () => {
  const view = (askedAt: string) =>
    createElement(KeptCodeQuestion, {
      view: {
        question: {
          appId: "shop",
          appName: "Shop",
          projectId: "shop-project",
          projectName: null,
          askedAt,
        },
        requestId: askedAt,
        pending: false,
        message: null,
      },
      answer: async () => {},
      children: ({ presses, lines }) => createElement("div", null, lines, presses),
    });
  const told = () => document.body.textContent?.includes(CHANGED_SINCE_SEEN);
  await mounted(async (render) => {
    await render(view("2026-12-01T00:00:00Z"));
    await press("Delete code…");
    expect(told()).toBe(false);
    await render(view("2026-12-02T00:00:00Z"));
    expect(told()).toBe(true);
    await press("Delete code…");
    expect(told()).toBe(false);
  });
});

// witness: apps/web/src/components/zerops/KeptCodeQuestion.tsx | const confirmDelete = confirmed === view.question.askedAt; → const confirmDelete = confirmed !== null;
it("MN-KEPT-SEEN: The confirm of Delete code closes once the question is asked anew; breaks: Delete code answers a question its person never read", async () => {
  const view = (askedAt: string) =>
    createElement(KeptCodeQuestion, {
      view: {
        question: {
          appId: "shop",
          appName: "Shop",
          projectId: "shop-project",
          projectName: null,
          askedAt,
        },
        requestId: askedAt,
        pending: false,
        message: null,
      },
      answer: async () => {},
      children: ({ presses, lines }) => createElement("div", null, lines, presses),
    });
  await mounted(async (render) => {
    await render(view("2026-12-01T00:00:00Z"));
    await press("Delete code…");
    expect(button("Delete code")).toBeDefined();
    await render(view("2026-12-02T00:00:00Z"));
    expect(button("Delete code")).toBeUndefined();
    expect(button("Delete code…")).toBeDefined();
  });
});
