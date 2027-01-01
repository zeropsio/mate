import { expect, it } from "vite-plus/test";

import { makeHqApi } from "../../zerops/hq/client.ts";

const answering = (status: number, body: unknown) => {
  const asked: Array<unknown> = [];
  const api = makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: "org",
    fetch: (input, init) => {
      asked.push([init?.method ?? "GET", String(input), JSON.parse(String(init?.body))]);
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    },
    accessToken: () => Promise.reject(new Error("no door")),
    openSocket: () => {
      throw new Error("no socket");
    },
    now: () => 0,
    kept: {
      read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
      keep: () => {},
      forget: () => {},
    },
  });
  return { api, asked };
};

const PLAN = {
  appId: "shop",
  act: "app_deletion",
  parts: [
    {
      part: "production",
      id: "p",
      name: "Shop",
      fate: "goes",
      may: ["goes", "stays"],
      line: "It goes.",
      confirm: "slide",
    },
    {
      part: "repo",
      id: "web",
      name: "web",
      fate: "stays",
      may: [],
      why: "push_source",
      line: "It stays.",
    },
    { part: "unread", fate: "stays", may: [], line: "HQ could not read a part." },
  ],
  may: { act: "app_deletion", basis: "b-1" },
  summary: "Shop goes.",
} as const;

// witness: packages/client-runtime/src/zerops/hq/client.ts | body: JSON.stringify({ choices }), → body: JSON.stringify({ choices: [] }),
it("WEB-PLAN: A project's deletion is asked of HQ with exactly the choices the person made, and its answer reads as the plan with every part, what may be chosen and the press's basis; breaks: the page shows a plan of other choices than the ones on it", async () => {
  const { api, asked } = answering(200, PLAN);
  const choices = [{ part: "production", id: "p", fate: "stays" }] as const;
  expect(await api.deletionPlan("shop", choices)).toEqual(PLAN);
  expect(asked).toEqual([["POST", "https://hq.invalid/api/apps/shop/deletion/plan", { choices }]]);
});

// witness: packages/client-runtime/src/zerops/hq/deletionPlan.ts | plan.appId === appId && → true &&
it("WEB-PLAN-UNREAD: An answer that is another project's plan, has no basis or reason, asks a confirmation this version does not know, or names no Mate for a Mate's deletion is refused whole; breaks: a person deletes on a plan drawn in part", async () => {
  for (const body of [
    { ...PLAN, appId: "other" },
    { ...PLAN, may: { act: "app_deletion" } },
    { ...PLAN, may: { act: "mate_deletion", basis: "b-1" } },
    { ...PLAN, act: "mate_deletion", may: { act: "mate_deletion", basis: "b-1" } },
    { ...PLAN, parts: [{ ...PLAN.parts[0], confirm: "type" }] },
    { ...PLAN, parts: [{ ...PLAN.parts[0], fate: "moves" }] },
    { error: "nothing" },
  ])
    expect(
      await answering(200, body)
        .api.deletionPlan("shop", [])
        .then(
          () => "read",
          (cause: { readonly code?: string }) => cause.code,
        ),
    ).toBe("unreadable");
});
