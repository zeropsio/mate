import { expect, it } from "@effect/vitest";
import { AtomRegistry } from "effect/reactivity";
import { makeHqApi, type HqApi } from "../../zerops/hq/client.ts";
import { recorded } from "../__fixtures__/recorded.ts";
import { activityLink } from "../families/hqActivity.ts";
import { settingId, settingLink, settingScope } from "../families/hqTaskSources.ts";
import type { LinkKey } from "../model.ts";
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

const settled = (store: AccountStore, link: LinkKey) =>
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

// witness: packages/client-runtime/src/zerops/hq/client.ts | readGithub(await authorized("/api/org/github")) → readGithub({ apps: await authorized("/api/org/github") })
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
    const usedBy = { application: null, repo: null, githubAppId: 1 };
    expect(fact).toMatchObject({
      value: {
        apps: [
          {
            appId: 1,
            installations: [
              {
                state: "accepted",
                repositories: [
                  { usedBy: null },
                  { usedBy },
                  { usedBy: null },
                  { usedBy },
                  { usedBy },
                ],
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

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (response.status >= 500 || → if (response.status >= 400 ||
it("AD3: HQ's refusal of the organization's activity to a person it does not let read it, as HQ sends it, ends the read as denied: it waits for the person and is never asked again as an outage", async () => {
  const refusal = recorded("GET /api/activity 403", "mate-hq/activity.not-structure-writer");
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: "org", before: null };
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
    read: (signal: AbortSignal): Promise<[]> => {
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
