import { makeReadAccessRequests } from "./hqReadAccess.ts";
import { readAccessLink, readAccessScope } from "../families/hqReadAccess.ts";
import { orgReadAccessRequests } from "../projections/readAccess.ts";
import type { HqAppTasksRead } from "../../zerops/hq/client.ts";
import { makeHqApi, type HqApi } from "../../zerops/hq/client.ts";
import type { PlatformSignals } from "../../zerops/knowledge/signals.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { recorded } from "../__fixtures__/recorded.ts";
import { activityId, activityLink, activityScope } from "../families/hqActivity.ts";
import { mateEntriesLink, mateEntriesScope } from "../families/hqMateEntries.ts";
import { settingId, settingLink, settingScope } from "../families/hqTaskSources.ts";
import type { LinkKey, ScopeKey } from "../model.ts";
import { mateEntriesPage } from "../projections/hqMateEntries.ts";
import { streamOf } from "../reducer.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { makeActivity } from "./hqActivity.ts";
import { makeMateEntries } from "./hqMateEntries.ts";
import { makeAccountSettingsReads } from "./hqSettingsReadHosts.ts";
import { makeSettingsReads } from "./hqSettingsReads.ts";
import { makeTaskSourceSettings } from "./hqTaskSources.ts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";

const hqAnswering = (
  status: number,
  body: unknown,
  requests?: Array<{ method: string | undefined; path: string }>,
) =>
  makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: "org",
    fetch: (url, init) => {
      requests?.push({ method: init?.method, path: new URL(String(url)).pathname });
      return Promise.resolve(Response.json(body, { status }));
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

// witness: packages/client-runtime/src/zerops/hq/client.ts | encodeURIComponent(installationId)}/accept → Number(installationId)}/accept
it("AD-INSTALL: Accept sends the exact installation id that Settings read for the waiting account", async () => {
  const view = recorded("GET /api/org/github 200", "mate-hq/org-github.connected");
  const app = view.apps[0]!;
  const id = "9007199254740993";
  const waiting = { ...app.installations[0], id, account: "account", state: "waiting" };
  const requests: Array<{ method: string | undefined; path: string }> = [];
  const api = hqAnswering(200, { apps: [{ ...app, installations: [waiting] }] }, requests);
  const installation = (await api.github()).apps[0]?.installations[0];
  if (installation?.state !== "waiting") throw new Error("Missing waiting installation");
  expect(installation.account).toBe("account");
  await api.githubAcceptInstallation(installation.id);
  expect(requests.at(-1)).toEqual({
    method: "POST",
    path: `/api/org/github/installations/${id}/accept`,
  });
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

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | try: spec.read, → try: () => spec.read(new AbortController().signal),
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
  const settings = makeAccountSettingsReads(store, () => "request", visible);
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

const visible: PlatformSignals = {
  hidden: () => false,
  online: () => true,
  listen: () => () => {},
};
const first = { orgId: "org", projectId: "p", before: null };
const second = { ...first, before: "7" };
const emptyPage = {
  entries: [],
  next: null,
  keptSince: null,
  watchedUntil: null,
  changesReadUntil: null,
  ownedFrom: null,
  watchedSince: null,
  unwatchedSince: null,
  changesUnreadSince: null,
  nobodySince: null,
  inNow: [],
};
function navigation(store: AccountStore, visits: number, mine = true) {
  seedHqNavigation(store, "org", {
    structure: {
      apps: [
        {
          id: "a",
          name: "Shop",
          births: [],
          projects: [{ projectId: "p", name: "Shop", kind: "mate", mate: { face: "rose:seal" } }],
        },
      ],
      ungrouped: [],
    },
    person: { mine, ownerUserId: mine ? "ana" : "lee", waitsOnViewer: false, unseen: null },
    visits: mine ? { p: visits } : {},
  });
}

const pageOf = (store: AccountStore) => mateEntriesPage.derive(readsOfState(store.state()), first);

// witness: packages/client-runtime/src/data/adapters/hqMateEntries.ts | cause.code === "http_404" → cause.code === "mate_not_found"
it("AD-ENTRIES-ACCESS: A missing route means HQ keeps no entries, while a missing Mate or a refusal withholds them", async () => {
  for (const [status, body, state] of [
    [404, {}, "notKept"],
    [404, { code: "mate_not_found" }, "withheld"],
    [403, { code: "not_owner" }, "withheld"],
    [403, {}, "withheld"],
    [403, { code: "forbidden", reason: "not_owner" }, "withheld"],
    [404, { code: "other" }, "failed"],
  ] as const) {
    const store = makeAccountStore(AtomRegistry.make());
    navigation(store, 1);
    const entries = makeMateEntries({ store, api: hqAnswering(status, body), signals: visible });
    entries.demand(first);
    try {
      await settled(store, mateEntriesLink(first));
      expect(pageOf(store).state, JSON.stringify(body)).toBe(state);
    } finally {
      entries.close();
      store.close();
    }
  }
});

// witness: packages/client-runtime/src/data/adapters/hqMateEntries.ts | accessGroup: mateEntriesId({ ...key, before: null }) → accessGroup: mateEntriesId(key)
it.live(
  "AD-ENTRIES-REFUSED: A refusal on any page withholds the Mate's entries until HQ allows the read again",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      navigation(store, 1);
      let api = hqAnswering(200, emptyPage);
      let wait: Promise<void> | undefined;
      const entries = makeMateEntries({
        store,
        api: {
          mateEntries: async (...args) => {
            const answer = api;
            api = hqAnswering(503, {});
            const pending = wait;
            wait = undefined;
            await pending;
            return answer.mateEntries(...args);
          },
        },
        signals: visible,
      });
      const release = entries.demand(first);
      try {
        yield* Effect.promise(() => settled(store, mateEntriesLink(first)));
        expect(pageOf(store).state).toBe("known");
        api = hqAnswering(403, { code: "forbidden", reason: "not_owner" });
        const releaseOlder = entries.demand(second);
        yield* Effect.promise(() => settled(store, mateEntriesLink(second)));
        expect(pageOf(store).state).toBe("withheld");
        releaseOlder();
        release();
        entries.demand(first);
        yield* Effect.sleep(20);
        expect(streamOf(store.state(), mateEntriesLink(first)).phase).toBe("recovering");
        expect(pageOf(store).state).toBe("withheld");
        api = hqAnswering(200, emptyPage);
        entries.again(first);
        yield* Effect.sleep(20);
        expect(pageOf(store).state).toBe("known");

        for (const status of [200, 403]) {
          const delayed = Promise.withResolvers<void>();
          wait = delayed.promise;
          api = status === 200 ? hqAnswering(200, emptyPage) : hqAnswering(403, {});
          entries.again(first);
          yield* Effect.sleep(20);
          if (status === 200) {
            api = hqAnswering(403, {});
            entries.demand(second);
            yield* Effect.sleep(20);
            expect(pageOf(store).state).toBe("withheld");
          } else entries.again(first);
          delayed.resolve();
          yield* Effect.sleep(20);
          expect.soft(pageOf(store).state, `Delayed ${status}`).toBe("withheld");
          api = hqAnswering(200, emptyPage);
          entries.again(first);
          yield* Effect.sleep(20);
          expect(pageOf(store).state).toBe("known");
        }
      } finally {
        entries.close();
        store.close();
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | if (refused) yield* supervisor.signal("manual-retry"); → if (refused) yield* supervisor.signal("resume");
it.live(
  "AD-ENTRIES-REOPEN: Reopening a refused page after release asks HQ once, even if it still refuses",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      navigation(store, 1);
      let api = hqAnswering(403, { code: "not_owner" });
      let calls = 0;
      const entries = makeMateEntries({
        store,
        signals: visible,
        api: {
          mateEntries: (...args) => {
            calls++;
            return api.mateEntries(...args);
          },
        },
      });
      try {
        for (const count of [1, 2, 3, 4]) {
          if (count === 4) api = hqAnswering(200, emptyPage);
          const release = entries.demand(first);
          yield* Effect.sleep(120);
          expect(calls).toBe(count);
          expect(pageOf(store).state).toBe(count === 4 ? "known" : "withheld");
          release();
          if (count !== 2) yield* Effect.sleep(120);
        }
      } finally {
        entries.close();
        store.close();
      }
    }),
);

// witness: packages/client-runtime/src/data/projections/hqMateEntries.ts | stale: fault !== null → stale: false
it("AD-ENTRIES-STALE: If HQ stops answering, the owner keeps the last page marked stale", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  navigation(store, 1);
  let api = hqAnswering(200, emptyPage);
  const entries = makeMateEntries({
    store,
    api: { mateEntries: (...args) => api.mateEntries(...args) },
    signals: visible,
  });
  entries.demand(first);
  try {
    await settled(store, mateEntriesLink(first));
    expect(pageOf(store)).toEqual({ state: "known", page: emptyPage, stale: false });
    api = hqAnswering(503, {});
    entries.again(first);
    await new Promise<void>((resolve) => {
      const stop = store.subscribe(() => {
        if (streamOf(store.state(), mateEntriesScope(first)).phase !== "stale") return;
        stop();
        resolve();
      });
    });
    expect(pageOf(store)).toEqual({ state: "known", page: emptyPage, stale: true });
  } finally {
    entries.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/projections/hqMateEntries.ts | if (!mine.includes(key.projectId)) → if (!mine.includes(key.projectId) && mine.length > 0)
it("AD-ENTRIES-HANDOVER: An answer that arrives after handover withholds the Mate's entries from the former owner", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const answer = Promise.withResolvers<typeof emptyPage>();
  const started = Promise.withResolvers<void>();
  const entries = makeMateEntries({
    store,
    api: {
      mateEntries: () => {
        started.resolve();
        return answer.promise;
      },
    },
    signals: visible,
  });
  expect(pageOf(store).state).toBe("unread");
  navigation(store, 1);
  entries.demand(first);
  try {
    await started.promise;
    navigation(store, 1, false);
    answer.resolve(emptyPage);
    await settled(store, mateEntriesLink(first));
    expect(pageOf(store)).toEqual({ state: "withheld" });
  } finally {
    entries.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqMateEntries.ts | if (next === seen) return; → if (next === seen || key.before !== null) return;
it("AD-ENTRIES-VISITS: A change to visits refreshes even the second page and changes during that read cause one more read", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  navigation(store, 1);
  const pending = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const asked: Array<string | null> = [];
  const entries = makeMateEntries({
    store,
    signals: visible,
    api: {
      mateEntries: async (_, before) => {
        asked.push(before);
        if (asked.length === 2) {
          started.resolve();
          await pending.promise;
        }
        return emptyPage;
      },
    },
  });
  entries.demand(second);
  try {
    await settled(store, mateEntriesLink(second));
    navigation(store, 2);
    expect(streamOf(store.state(), mateEntriesScope(second)).phase).not.toBe("live");
    await started.promise;
    navigation(store, 3);
    navigation(store, 4);
    pending.resolve();
    await settled(store, mateEntriesScope(second));
    expect(asked).toEqual(["7", "7", "7"]);
  } finally {
    entries.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/families/hqMateEntries.ts | 5 * 60_000 → 6 * 60_000
it("AD-ENTRIES-SEEN: A visible page checks for a silent watcher every five minutes and catches up on return from a hidden tab", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  navigation(store, 1);
  let now = 0;
  let hidden = false;
  let show = (_hidden: boolean) => {};
  let timer: { at: number; fire: () => void } | undefined;
  const pass = (ms: number) => {
    now += ms;
    if (timer && timer.at <= now) timer.fire();
  };
  let asked = 0;
  const entries = makeMateEntries({
    store,
    api: {
      mateEntries: async () => {
        asked++;
        return emptyPage;
      },
    },
    signals: {
      ...visible,
      hidden: () => hidden,
      listen: (hear) => {
        show = (value) => {
          hidden = value;
          hear({ type: "visibility", hidden });
        };
        return () => {};
      },
    },
    clock: {
      now: () => ({ wall: now, mono: now }),
      setTimer: (ms, fire) => {
        timer = { at: now + ms, fire };
        return () => {
          timer = undefined;
        };
      },
    },
  });
  const release = entries.demand(first);
  try {
    const settle = () => settled(store, mateEntriesScope(first));
    await settle();
    pass(299_999);
    await settle();
    expect(asked).toBe(1);
    pass(1);
    await settle();
    expect(asked).toBe(2);
    show(true);
    pass(310_000);
    await settle();
    expect(asked).toBe(2);
    show(false);
    await settle();
    expect(asked).toBe(3);
    release();
    pass(300_000);
    await settle();
    expect(asked).toBe(3);
  } finally {
    entries.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/projections/readAccess.ts | fact.value.answered ?? [] → []
it("AD-READASKS: Reopening the list shows my answer and a failed reread keeps it; breaks: I lose the reply when HQ stops answering", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: "org" };
  const request = { id: "ask", userId: "me", projectId: "stage", askedAt: "2026-12-01T10:00:00Z" };
  const answer = { ...request, notNow: { by: "dana", at: "2026-12-02T10:00:00Z" } };
  let api = hqAnswering(200, { requests: [] });
  const host = makeReadAccessRequests({
    store,
    api: { readAccessRequests: (signal) => api.readAccessRequests(signal) },
  });
  const release = host.demand(key);
  const read = () => readsOfState(store.state()).derived(orgReadAccessRequests, key);
  try {
    await settled(store, readAccessLink(key));
    api = hqAnswering(200, { requests: [], answered: [answer] });
    host.opened(key);
    await settled(store, readAccessScope(key));
    expect(read()).toEqual({ state: "known", requests: [], answered: [answer] });
    api = hqAnswering(503, {});
    host.accessChanged();
    await new Promise<void>((resolve) => {
      const stop = store.subscribe(() => {
        if (streamOf(store.state(), readAccessScope(key)).phase !== "stale") return;
        stop();
        resolve();
      });
    });
    expect(read()).toEqual({ state: "known", requests: [], answered: [answer] });
  } finally {
    release();
    host.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/store.ts | held.get(key)?.revision !== last.revision → held.get(key)?.content !== last.content
it("AD-READASKSPUSH: The asker's open page reads its list again at each delivery of the organization's waits, though to them the waits stay empty; breaks: a page left open goes on saying asked after an Admin said not now", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: "org" };
  let asked = 0;
  const api = hqAnswering(200, { requests: [] });
  const host = makeReadAccessRequests({
    store,
    api: {
      readAccessRequests: (signal) => {
        asked++;
        return api.readAccessRequests(signal);
      },
    },
  });
  const waits = (revision: string) =>
    store.dispatch({
      kind: "rows",
      scope: "hq:org:hq-org-waits",
      generation: 0,
      via: "hq-stream",
      method: "push",
      rows: [
        {
          family: "hqOrgWaits",
          id: "org",
          value: { rows: [] } as never,
          revision: { kind: "hq", incarnation: "i", revision } as never,
        },
      ],
    });
  const release = host.demand(key);
  const stop = host.follow(key);
  try {
    await settled(store, readAccessScope(key));
    waits("1");
    expect(asked).toBe(1);
    waits("2");
    await settled(store, readAccessScope(key));
    expect(asked).toBe(2);
    stop();
    waits("3");
    await settled(store, readAccessScope(key));
    expect(asked).toBe(2);
  } finally {
    release();
    host.close();
    store.close();
  }
});

// witness: packages/contracts/src/wire/hqAccess.ts | answered: Schema.optionalKey(Schema.Array(ReadAccessAnswer)) → answered: Schema.Array(ReadAccessAnswer)
it("AD-READASKSOLD: An older HQ can list open requests without any answers; breaks: the list fails or claims a reply nobody gave", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: "org" };
  const requests = [
    {
      id: "ask",
      userId: "me",
      projectId: "stage",
      askedAt: "2026-12-01T10:00:00Z",
      may: { grant: false, decline: false },
    },
  ];
  const host = makeReadAccessRequests({ store, api: hqAnswering(200, { requests }) });
  const release = host.demand(key);
  try {
    await settled(store, readAccessLink(key));
    expect(readsOfState(store.state()).derived(orgReadAccessRequests, key)).toEqual({
      state: "known",
      requests,
      answered: [],
    });
  } finally {
    release();
    host.close();
    store.close();
  }
});
