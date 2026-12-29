import type { HqAppTasksRead } from "../../zerops/hq/client.ts";
import { expect, it } from "@effect/vitest";
import { AtomRegistry } from "effect/reactivity";
import { makeHqApi, type HqApi } from "../../zerops/hq/client.ts";
import { recorded } from "../__fixtures__/recorded.ts";
import { activityId, activityLink, activityScope } from "../families/hqActivity.ts";
import { settingId, settingLink, settingScope } from "../families/hqTaskSources.ts";
import type { LinkKey, ScopeKey } from "../model.ts";
import { streamOf } from "../reducer.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { makeActivity } from "./hqActivity.ts";
import { makeAccountSettingsReads } from "./hqSettingsReadHosts.ts";
import { makeTaskSourceSettings } from "./hqTaskSources.ts";
import { makeSettingsReads } from "./hqSettingsReads.ts";

const hqAnswering = (status: number, body: unknown) =>
  makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: "org",
    fetch: () => Promise.resolve(Response.json(body, { status })),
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

const settled = (store: AccountStore, link: LinkKey | ScopeKey) =>
  new Promise<void>((resolve) => {
    const check = () => {
      const { phase } = streamOf(store.state(), link);
      if (phase === "live" || phase === "refused" || phase === "recovering") {
        unsubscribe();
        resolve();
      }
    };
    const unsubscribe = store.subscribe(check);
    check();
  });

// witness: packages/client-runtime/src/zerops/hq/client.ts | readGithub(await authorized("/api/org/github", detailReadInit(signal))) → readGithub({ apps: await authorized("/api/org/github", detailReadInit(signal)) })
it("AD2: The organization's GitHub apps, as HQ sends them, are held whole when a screen asks for them: each app, each installation and each repository with what uses it; HQ's answer is never refused as unreadable", async () => {
  const answer = recorded("GET /api/org/github 200", "mate-hq/org-github.connected");
  const store = makeAccountStore(AtomRegistry.make());
  const settings = makeTaskSourceSettings({
    store,
    api: hqAnswering(200, answer),
    makeId: () => "request",
  });
  const key = { orgId: "org" };
  const release = settings.demandOrg("hqGithub", key);
  try {
    await settled(store, settingLink("hqGithub", key));
    const fact = readsOfState(store.state()).fact("hqGithub", '["org"]');
    expect(fact).toMatchObject({ kind: "known", value: answer });
    const usedBy = { application: "v114", repo: "v115", githubAppId: 1 };
    expect(fact).toMatchObject({
      value: {
        apps: [
          {
            appId: 1,
            installations: [
              {
                state: "accepted",
                repositories: expect.arrayContaining([
                  expect.objectContaining({ usedBy: null }),
                  expect.objectContaining({ usedBy }),
                ]),
              },
            ],
          },
        ],
      },
    });
  } finally {
    release();
    settings.close();
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | const silent = response.status >= 500 || → const silent = response.status >= 400 ||
it("AD3: HQ's refusal of the organization's activity to a person it does not let read it, as HQ sends it, ends the read as denied: it waits for the person and is never asked again as an outage", async () => {
  const refusal = recorded("GET /api/activity 403", "mate-hq/activity.not-structure-writer");
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: "org", show: "people", before: null } as const;
  const activity = makeActivity({ store, api: hqAnswering(403, refusal) });
  const release = activity.demand(key);
  try {
    await settled(store, activityLink(key));
    expect(streamOf(store.state(), activityLink(key))).toMatchObject({
      phase: "refused",
      fault: { outcome: "authoritative-denial", code: "forbidden" },
    });
  } finally {
    release();
    activity.close();
  }
});

/** Resolves once no screen demands the setting. */
const letGo = (store: AccountStore, link: LinkKey) =>
  new Promise<void>((resolve) => {
    const check = () => {
      if (streamOf(store.state(), link).demanded) return;
      stop();
      resolve();
    };
    const stop = store.subscribe(check);
    check();
  });

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | Effect.runFork(Effect.delay(Effect.sync(end), TAKE_OVER_MS)); → end();
it("AD-TAKE-OVER: A read a page's stand-in lets go of, under way or answered, is taken over by the page that asks for it next: HQ is asked once and its answer stands; breaks: a page drawn after its stand-in asks HQ for the same tasks and follow settings twice", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const started = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<HqAppTasksRead>();
  const landed = Promise.withResolvers<void>();
  let asked = 0;
  const reads = makeSettingsReads(store);
  const key = { orgId: "org", appId: "app" };
  const spec = {
    family: "hqAppTasks" as const,
    id: settingId(key),
    link: settingLink("hqAppTasks", key),
    scope: settingScope("hqAppTasks", key),
    read: (): Promise<HqAppTasksRead> => {
      asked++;
      started.resolve();
      return answer.promise;
    },
  } as const;
  store.subscribe(() => {
    if (store.state().facts.get(`hqAppTasks:${spec.id}`)?.content.kind === "value")
      landed.resolve();
  });
  try {
    const standIn = reads.demand(spec);
    await started.promise;
    standIn();
    const page = reads.demand(spec);
    answer.resolve({ tasks: [] });
    await landed.promise;
    expect(asked).toBe(1);
    page();
    const moved = reads.demand(spec);
    await settled(store, spec.link);
    expect(asked).toBe(1);
    moved();
  } finally {
    reads.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | if (answer.failure.outcome === "transient") made.again = true; →
it("AD-PASSING: A setting read again over the value held, when that read fails in passing, is asked for again and shows HQ's answer; breaks: the old value is called live and stands until the page is opened again", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const reads = makeSettingsReads(store);
  const key = { orgId: "org", appId: "app" };
  const now = { tasks: [{ id: "new" }] } as unknown as HqAppTasksRead;
  let asked = 0;
  const spec = {
    family: "hqAppTasks" as const,
    id: settingId(key),
    link: settingLink("hqAppTasks", key),
    scope: settingScope("hqAppTasks", key),
    read: async (): Promise<HqAppTasksRead> => {
      asked++;
      if (asked === 2) throw new Error("HQ is restarting");
      return asked === 1 ? { tasks: [] } : now;
    },
  };
  const release = reads.demand(spec);
  try {
    await settled(store, spec.scope);
    reads.again(spec);
    let failed = false;
    await new Promise<void>((resolve) => {
      const stop = store.subscribe(() => {
        const { phase } = streamOf(store.state(), spec.scope);
        failed ||= phase === "stale";
        if (!failed || phase !== "live") return;
        stop();
        resolve();
      });
    });
    expect(readsOfState(store.state()).fact("hqAppTasks", spec.id)).toMatchObject({ value: now });
    expect(asked).toBe(3);
  } finally {
    release();
    reads.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | ["live", "refused"].includes(streamOf(store.state(), spec.scope).phase) → false
it("AD-OPENED: Activity opened over the page settings read ahead asks HQ again and shows what was done since, and asks nothing more while the first read is still to answer; breaks: a person opens Activity after an act and does not find it", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: "org", show: "people", before: null } as const;
  const answers = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  let asked = 0;
  const activity = makeActivity({
    store,
    api: {
      activity: async () => {
        const nth = asked++;
        await answers[nth]?.promise;
        return { entries: [], next: String(nth) };
      },
    },
  });
  const held = () => readsOfState(store.state()).fact("hqActivity", activityId(key));
  const ahead = activity.demand(key);
  try {
    activity.opened(key);
    answers[0]!.resolve();
    await settled(store, activityScope(key));
    expect(held()).toMatchObject({ value: { next: "0" } });
    const page = activity.demand(key);
    activity.opened(key);
    answers[1]!.resolve();
    await settled(store, activityScope(key));
    expect(held()).toMatchObject({ value: { next: "1" } });
    page();
  } finally {
    ahead();
    activity.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/families/hqActivity.ts | [key.orgId, key.show, key.before] → [key.orgId, key.before]
it("AD-ACTIVITY-SHOW: What people did and everything are held apart, each read by its own question; breaks: the switch shows one view's entries under the other's name", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const activity = makeActivity({
    store,
    api: {
      activity: async (show, before) => ({ entries: [], next: `${show} ${String(before)}` }),
    },
  });
  const keys = [
    { orgId: "org", show: "people", before: null },
    { orgId: "org", show: "everything", before: null },
    { orgId: "org", show: "people", before: "7" },
  ] as const;
  const releases = keys.map(activity.demand);
  try {
    for (const key of keys) await settled(store, activityScope(key));
    expect(
      keys.map((key) => readsOfState(store.state()).fact("hqActivity", activityId(key))),
    ).toMatchObject([
      { value: { next: "people null" } },
      { value: { next: "everything null" } },
      { value: { next: "people 7" } },
    ]);
  } finally {
    releases.forEach((release) => release());
    activity.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | try: spec.read, catch: credentialFailure → try: () => spec.read(new AbortController().signal), catch: credentialFailure
it("AD119: Releasing the last HQ detail demand cancels its outstanding read", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const started = Promise.withResolvers<AbortSignal>();
  const reads = makeSettingsReads(store);
  const key = { orgId: "before", appId: "app" };
  const spec = {
    family: "hqAppTasks",
    id: settingId(key),
    link: settingLink("hqAppTasks", key),
    scope: settingScope("hqAppTasks", key),
    read: (signal: AbortSignal): Promise<HqAppTasksRead> => {
      started.resolve(signal);
      return new Promise(() => {});
    },
  } as const;
  const first = reads.demand(spec);
  const last = reads.demand(spec);
  try {
    const signal = await started.promise;
    first();
    expect(signal.aborted).toBe(false);
    last();
    await letGo(store, spec.link);
    expect(signal.aborted).toBe(true);
  } finally {
    reads.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | hosts[kind] ??= factories[kind] → hosts[kind] = factories[kind]
it("AD132: Settings views of the same kind share one host and outstanding reads end when the organization changes or the account closes", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const settings = makeAccountSettingsReads(store, () => "request");
  const beforeRead = Promise.withResolvers<AbortSignal | undefined>();
  const afterRead = Promise.withResolvers<AbortSignal | undefined>();
  const api: HqApi = {
    ...hqAnswering(200, []),
    observeCredential: (projectId, signal) => {
      (projectId === "first" ? beforeRead : afterRead).resolve(signal);
      return new Promise(() => {});
    },
  };

  try {
    const before = settings.show({ orgId: "before", api })!;
    const first = before.settingsReadHost(api, "observeCredential")!;
    expect(before.settingsReadHost(api, "observeCredential")).toBe(first);
    first.demand({ orgId: "before", projectId: "first" });
    const oldSignal = await beforeRead.promise;
    expect(oldSignal?.aborted).toBe(false);

    const after = settings.show({ orgId: "after", api })!;
    const second = after.settingsReadHost(api, "observeCredential")!;
    expect(second).not.toBe(first);
    expect(oldSignal?.aborted).toBe(true);
    expect(before.settingsReadHost(api, "observeCredential")).toBeNull();
    second.demand({ orgId: "after", projectId: "second" });
    const newSignal = await afterRead.promise;
    expect(newSignal?.aborted).toBe(false);

    store.close();
    expect(newSignal?.aborted).toBe(true);
  } finally {
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts |           return api.github(signal); →           return api.github();
it("AD-GITHUB-LEAVES: The organization's GitHub apps are read with the page's own cancellation: when the last screen asking for them goes, HQ's read of GitHub ends too, and while it waits it stays bounded by HQ's deadline; breaks: a sheet left open on a slow GitHub keeps its request running with nothing to end it (Karel 12-21 16:25)", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const asked = Promise.withResolvers<AbortSignal | null | undefined>();
  const api = makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: "org",
    fetch: (_input, init) => {
      asked.resolve(init?.signal);
      return new Promise(() => {});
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
  const settings = makeTaskSourceSettings({ store, api, makeId: () => "request" });
  const release = settings.demandOrg("hqGithub", { orgId: "org" });
  try {
    const signal = await asked.promise;
    expect(signal?.aborted).toBe(false);
    release();
    await letGo(store, settingLink("hqGithub", { orgId: "org" }));
    expect(signal?.aborted).toBe(true);
  } finally {
    settings.close();
    store.close();
  }
});
