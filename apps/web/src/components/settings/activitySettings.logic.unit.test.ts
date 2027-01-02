import { HqActivityEntry } from "@t3tools/shared/hqActivity";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import {
  activityFace,
  activityFeed,
  activityReferenceLabel,
  activityWho,
  type ActivityNames,
} from "./activitySettings.logic";
import { activitySearch } from "./activitySearch";

const names: ActivityNames = {
  person: (id) => ({ nina: "Nina", ben: "Ben" })[id],
  mate: (id) => ({ "mate-lark": "Lark" })[id],
  picture: () => null,
  mateLook: () => undefined,
  project: (id) => (id === "production" ? "Production" : undefined),
  application: (id) => ({ "app-shop": "Shop" })[id],
  listedByHq: null,
};

function said(entry: Partial<HqActivityEntry> & Pick<HqActivityEntry, "action">) {
  const page = {
    entries: [
      {
        id: "1",
        at: "2026-12-26T13:14:00Z",
        outcome: "ok",
        actor: { kind: "person", userId: "nina" },
        appId: null,
        repo: null,
        number: null,
        subjectId: null,
        subjectLabel: null,
        sha: null,
        endedAt: null,
        ...entry,
      } satisfies HqActivityEntry,
    ],
    next: null,
  };
  const item = activityFeed([{ before: null, read: { state: "known", stale: false, page } }], names)
    .days[0]!.items[0]!;
  if (item.kind !== "one") throw new Error("one act read as many");
  const { who, what, subject, outcome } = item.line;
  return [`${who} ${what}`, subject && activityReferenceLabel(subject), outcome];
}

// witness: apps/web/src/components/settings/activitySettings.logic.ts | what: act?.what ?? activityWhat(entry, names), → what: activityWhat(entry, names),
it("TI-ACTIVITY-ACTS: What people do with Mates, projects and each other reads as a sentence with the Mate, the project or the person it was done to, a deleted Mate by the name it had, and an act with no end yet says so; breaks: the organization's record reads mate handed over and names nobody", () => {
  const lark = { subjectId: "mate-lark", subjectLabel: "Lark" };
  const stop = { action: "mate_stopped", ...lark };
  expect(said(stop)).toEqual(["Nina stopped Lark", null, null]);
  expect(said({ ...stop, actor: { kind: "token" } })[0]).toBe("An access token stopped Lark");
  expect(said({ ...stop, outcome: "unknown" })[2]).toBe("No result yet");
  expect(said({ action: "mate_handed_over", ...lark, aboutUserId: "ben" })[0]).toBe(
    "Nina handed Lark over to Ben",
  );
  expect(said({ action: "mate_claimed", ...lark })[0]).toBe("Nina became Lark's owner");
  expect(said({ action: "mate_deleted", subjectId: "mate-gone", subjectLabel: "Pip" })[0]).toBe(
    "Nina deleted Pip",
  );
  expect(said({ action: "access_changed", aboutUserId: "ben", subjectLabel: "Shop" })).toEqual([
    "Nina changed Ben's access",
    "Shop",
    null,
  ]);
  expect(said({ action: "person_invited" })[0]).toBe("Nina invited a person");
  expect(said({ action: "proposal_approved", subjectLabel: "service.stop" })[0]).toBe(
    "Nina approved stopping a service",
  );
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | names.peopleStatus === "loading" → names.peopleStatus === "ready"
it("TI-ACTIVITY-NAME: Activity keeps a known name during a refresh and shows a placeholder while a name loads; breaks: a member briefly appears as A person", () => {
  const actor = { kind: "person", userId: "member" } as const;
  for (const [peopleStatus, name, expected] of [
    ["loading", undefined, "…"],
    ["loading", "Member", "Member"],
    ["ready", "Member", "Member"],
    ["ready", undefined, "A person"],
    ["failed", undefined, "A person"],
    ["failed", "Member", "Member"],
  ] as const) {
    const lookup = { ...names, peopleStatus, person: () => name };
    expect(activityWho(actor, lookup)).toBe(expected);
    expect(activityFace(actor, lookup)).toMatchObject({ name: expected });
  }
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | now ? `into ${now}` : → now ? now :
it("TI-ACTIVITY-CHANGED: A rename, a move and a switched default branch say what it was and what it is from HQ's two names, and an entry without them shows its label as it stands; breaks: a name is read out of a cut label, or a project that is no Mate reads as one", () => {
  const lark = { subjectId: "mate-lark", subjectLabel: "Lark" };
  expect(said({ action: "mate_renamed", ...lark, was: "Lena", now: "Lark" }).slice(0, 2)).toEqual([
    "Nina renamed a Mate",
    "Lena → Lark",
  ]);
  const shop = { action: "application_renamed", subjectLabel: "Shop" };
  expect(said({ ...shop, was: "Store", now: "Shop" })[1]).toBe("Store → Shop");
  expect(said(shop)[1]).toBe("Shop");
  const api = { action: "project_moved", subjectId: "p-api", subjectLabel: "Api" };
  expect(said({ ...api, was: "Shop", now: "Tea" }).slice(0, 2)).toEqual([
    "Nina moved Api",
    "Shop → Tea",
  ]);
  expect(said({ ...api, was: null, now: "Tea" })[1]).toBe("into Tea");
  expect(said({ ...api, was: "Shop", now: null })[1]).toBe("out of Shop");
  expect(said(api)[1]).toBeNull();
  const github = {
    action: "main_branch_switched",
    actor: { kind: "github" },
    repo: "shop",
  } as const;
  expect(said({ ...github, was: "main", now: "trunk" })[1]).toBe("shop: main → trunk");
  expect(said({ ...github, subjectLabel: "main → trunk" })[1]).toBe("shop: main → trunk");
  const rewound = { ...github, action: "main_rewound" } as const;
  expect(said({ ...rewound, was: "1a2b3c4", now: "5d6e7f8" })[1]).toBe("shop: 1a2b3c4 → 5d6e7f8");
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | : `to read ${listWords(reads)}` → : `read ${listWords(reads)}`
it("TI-ACTIVITY-SESSION: An operator's session says how long it was and what it was for, never that it was read, and nothing where HQ knows neither; a refused key says whose it is; breaks: Activity says an operator read conversations he only announced", () => {
  const session = {
    action: "diagnostic_session",
    actor: { kind: "operator" },
    subjectId: "mate-lark",
  } as const;
  expect(
    said({ ...session, subjectLabel: "conversations", endedAt: "2026-12-26T13:19:00Z" })[1],
  ).toBe("5 min, to read conversations");
  expect(said({ ...session, endedAt: "2026-12-26T13:19:00Z" })[1]).toBe("5 min");
  expect(said(session)[1]).toBeNull();
  const key = { action: "project_key_revoked", actor: { kind: "core" } } as const;
  expect(said({ ...key, subjectId: "mate-lark" }).slice(0, 2)).toEqual([
    "Automatic A project's key stopped working",
    "Lark",
  ]);
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | return entry.unknownWho ? "Somebody" : → return entry.unknownWho ? "Automatic" :
it("TI-ACTIVITY-VISIT: Who came into a Mate's computer reads with the way and the length HQ was told, an end it was not told as at least so long, and a visit nobody is named for says so; breaks: an owner reads that something automatic was in his Mate, or that somebody left who may still be in", () => {
  const visit = {
    action: "mate_entered",
    actor: { kind: "core" },
    unknownWho: true,
    subjectId: "mate-lark",
    way: "ssh",
  } as const;
  const ended = { ...visit, endedAt: "2026-12-26T13:18:00Z" };
  expect(said(ended)).toEqual([
    "Somebody came into Lark's computer",
    "Over SSH for 4 min. We don't know who.",
    null,
  ]);
  const lines = [
    { ...visit, seenAt: "2026-12-26T14:20:00Z" },
    { ...visit, seenAt: "2026-12-26T13:14:00Z" },
    { ...ended, way: "zerops" },
    { ...ended, way: "code" },
    { ...ended, way: "pigeon" },
  ].map((entry) => said(entry)[1]);
  expect(lines).toEqual([
    "Over SSH for at least 1 h 6 min. We don't know who.",
    "Over SSH. We don't know who.",
    "From Zerops for 4 min. We don't know who.",
    "In VS Code for 4 min. We don't know who.",
    "By a way we can't name for 4 min. We don't know who.",
  ]);
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | return [tries, "It did not get in."] → return [tries]
it("TI-ACTIVITY-NOT-IN: A service that tried to get in reads as one that did not, a time nobody watched as its own line, and a change made at Zerops with whose name it carries; breaks: a knock reads as a visit, or a time nobody watched as a quiet one", () => {
  const lark = { actor: { kind: "core" }, subjectId: "mate-lark" } as const;
  const knock = { ...lark, action: "mate_knocked" } as const;
  expect(
    said({ ...knock, fromService: "other", times: 214, seenAt: "2026-12-26T13:32:00Z" }).slice(
      0,
      2,
    ),
  ).toEqual([
    "The service other tried to get into Lark's computer",
    "214 times in 18 min. It did not get in.",
  ]);
  expect(said({ ...knock, fromService: null, times: 1 }).slice(0, 2)).toEqual([
    "Something in Lark's project tried to get into Lark's computer",
    "It did not get in.",
  ]);
  const unwatched = { ...lark, action: "mate_unwatched", endedAt: "2026-12-26T13:18:00Z" };
  expect(said({ ...unwatched, now: "entries" })).toEqual([
    "Automatic Nobody watched who came into Lark's computer",
    "For 4 min",
    null,
  ]);
  expect(said({ ...unwatched, now: "changes", endedAt: "2027-01-01T13:14:00Z" })).toEqual([
    "Automatic Changes made to Lark at Zerops weren't seen",
    "For 6 days",
    null,
  ]);
  const changed = { action: "mate_variables_changed", subjectId: "mate-lark" };
  expect(said({ ...changed, now: "mate" })).toEqual([
    "Nina changed Lark's variables at Zerops",
    null,
    null,
  ]);
  expect(said({ ...changed, now: "project", actor: { kind: "token" } })[0]).toBe(
    "An access token changed the variables of Lark's project at Zerops",
  );
  expect(said({ ...lark, action: "mate_deployed", unknownWho: true }).slice(0, 2)).toEqual([
    "Somebody deployed to Lark's computer at Zerops",
    "We don't know who.",
  ]);
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | return entry.why ? { kind: "named", name: entry.why } : null; → return null;
it("TI-ACTIVITY-WHY: An operator's command, session and entry say the sentence they gave for it, and those with different sentences are never one entry; breaks: an owner reads that we were in his Mate and not why", () => {
  const operator = { actor: { kind: "operator" }, subjectId: "mate-lark" } as const;
  const why = "Its update stands since the morning";
  const endedAt = "2026-12-26T13:19:00Z";
  expect(said({ ...operator, action: "mate_command_run", subjectLabel: "restart", why })).toEqual([
    "A Zerops operator restarted Lark",
    why,
    null,
  ]);
  const session = { ...operator, action: "diagnostic_session", endedAt, why };
  expect(said({ ...session, subjectLabel: "journal" })[1]).toBe(
    `5 min, to read the service log: ${why}`,
  );
  expect(said({ ...operator, action: "operator_entry", endedAt, why }).slice(0, 2)).toEqual([
    "A Zerops operator came into Lark's computer",
    `5 min: ${why}`,
  ]);
  const entries = ["one", "two"].map((reason, index) => ({
    id: reason,
    at: "2026-12-26T13:14:00Z",
    action: "mate_command_run",
    outcome: "ok" as const,
    actor: operator.actor,
    appId: null,
    repo: null,
    number: null,
    subjectId: `mate-${index}`,
    subjectLabel: "restart",
    sha: null,
    endedAt: null,
    why: reason,
  }));
  const read = { state: "known", stale: false, page: { entries, next: null } } as const;
  expect(
    activityFeed([{ before: null, read }], names).days[0]!.items.map(({ kind }) => kind),
  ).toEqual(["one", "one"]);
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | needs_review: "Waits for a review", → needs_review: null,
it("TI-ACTIVITY-SAID: Every act HQ records of a person has a sentence of its own, and every end but a done one its words; breaks: the record reads a stored code, or a release that waits for a review reads as done", () => {
  const acts: Readonly<Record<string, string>> = {
    mate_created: "added Lark",
    mate_renamed: "renamed a Mate",
    mate_stopped: "stopped Lark",
    mate_started: "started Lark",
    mate_restarted: "restarted Lark",
    mate_container_deleted: "deleted Lark's computer",
    mate_handed_over: "handed Lark over to Ben",
    mate_claimed: "became Lark's owner",
    mate_deleted: "deleted Lark",
    application_created: "created the project Lark",
    application_renamed: "renamed a project",
    application_parts_deleted: "deleted parts of the project Lark",
    application_deleted: "deleted the project Lark",
    project_moved: "moved Lark",
    environment_created: "added Lark",
    environment_removed: "removed Lark",
    put_live: "put Lark live",
    deploy_key_set: "set the deploy key of Lark",
    services_restarted: "restarted the services of Lark",
    repository_connected: "connected a repository",
    repository_followed: "followed a repository",
    change_sent: "sent a change to Lark on GitHub",
    person_invited: "invited Ben",
    person_removed: "removed Ben",
    access_changed: "changed Ben's access",
    proposal_approved: "approved a proposal",
    released: "released Lark",
    deploy_repeated: "ran the deploy of a service again in Lark",
    service_added: "added a service to Lark",
    stage_updated: "updated Lark",
    merge_limited: "chose who may merge in the project Lark",
    merge_limit_lifted: "removed the limit on who may merge in the project Lark",
    ai_key_set: "saved an AI provider's key",
    ai_key_removed: "removed an AI provider's key",
    voice_key_set: "set the organization's voice key",
    voice_key_removed: "removed the organization's voice key",
    github_connected: "connected a GitHub App",
    github_suspended: "suspended a GitHub App",
    github_resumed: "resumed a GitHub App",
    github_removed: "removed a GitHub App",
    slack_connected: "connected Slack",
    slack_disconnected: "disconnected Slack",
    slack_channel_set: "chose a Slack channel",
    slack_channel_removed: "removed a Slack channel",
    discord_connected: "connected Discord",
    discord_disconnected: "disconnected Discord",
    discord_channel_set: "chose a Discord channel",
    discord_channel_removed: "removed a Discord channel",
    task_minutes_set: "changed how long one task may run",
    task_cost_set: "changed what one task may cost",
    monthly_budget_set: "changed the automated Mates' monthly budget",
    automated_model_set: "changed the automated Mates' model",
    issue_intake_set: "chose which GitHub issues become tasks",
    issue_intake_removed: "stopped GitHub issues from becoming tasks",
    schedule_added: "added a schedule",
    schedule_adopted: "took over a schedule",
    schedule_removed: "removed a schedule",
    webhook_added: "added a webhook",
    webhook_removed: "removed a webhook",
    mate_asks_set: "chose who can ask Lark",
    chief_set: "made Lark their Chief",
    after_accept_set: "changed After Accept for Lark",
    after_merge_set: "changed After Merge for Lark",
    stage_rule_set: "changed when Lark updates",
    stage_source_set: "changed the branch Lark builds from",
    branch_deletion_on: "let Drop also delete the GitHub branch in the project Lark",
    branch_deletion_off: "made Drop keep the GitHub branch in the project Lark",
    outside_production_set: "said the project Lark runs in production outside Zerops",
    outside_production_removed: "took back that the project Lark runs in production outside Zerops",
    repository_unfollowed: "stopped following a repository",
    repository_deleted: "deleted a repository",
    access_token_deleted: "deleted Ben's access token",
    vault_changed: "changed values in the Vault",
    automatic_updates_on: "turned automatic updates on",
    automatic_updates_off: "turned automatic updates off",
    main_rewound: "moved the default branch back to an earlier commit",
  };
  for (const [action, words] of Object.entries(acts))
    expect(
      said({ action, subjectId: "mate-lark", subjectLabel: "Lark", aboutUserId: "ben" })[0],
    ).toBe(`Nina ${words}`);
  const put = { action: "put_live", subjectLabel: "Shop" };
  const ends = ["ok", "failed", "refused", "unknown", "cancelled", "needs_review"] as const;
  expect(ends.map((outcome) => said({ ...put, outcome })[2])).toEqual([
    null,
    "Failed",
    "Refused",
    "No result yet",
    "Cancelled",
    "Waits for a review",
  ]);
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | what: entry.now → what: entry.was
it("TI-ACTIVITY-SENT: A release, a return, a repeated deploy, a chat channel and an access say in which project, what was sent and as what it was given; breaks: a return to an older version reads as a new release", () => {
  const shop = { appId: "app-shop" };
  const release = { action: "released", ...shop, subjectLabel: "v1.4" };
  expect(said(release)).toEqual(["Nina released v1.4", "Shop", null]);
  expect(said({ ...release, now: "v1.2" })[0]).toBe("Nina rolled back to v1.2 as v1.4");
  expect(said({ ...release, appId: "app-gone" })[1]).toBeNull();
  const again = { action: "deploy_repeated", ...shop, subjectLabel: "Production" };
  expect(said({ ...again, now: "api" })[0]).toBe("Nina ran the deploy of api again in Production");
  expect(said({ ...again, repo: "acme/shop" })[0]).toBe(
    "Nina ran the deploy of acme/shop again in Production",
  );
  const channel = { action: "slack_channel_set", ...shop, subjectLabel: "#feedback" };
  expect(said(channel)[1]).toBe("Shop: #feedback");
  expect(said({ ...channel, was: "none", now: "all" })[1]).toBe(
    "Shop: #feedback · Hold every task for approval",
  );
  expect(said({ action: "ai_key_set", subjectLabel: "nebius" })[1]).toBe("Nebius Token Factory");
  const access = { action: "access_changed", aboutUserId: "ben" };
  expect(said({ ...access, subjectLabel: "Shop", now: "READ_ONLY" })[1]).toBe("Shop: Read only");
  expect(said({ ...access, now: "ADMIN" })[1]).toBe("Admin");
  expect(said({ ...access, now: "developer" })[1]).toBe("Developer");
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | was ? words(was) : none → was ? words(was) : ""
it("TI-ACTIVITY-SETTING: A changed setting says what it was and what it is in the words of its own page, also where it held nothing, and a rule at which level it was changed; breaks: an Owner reads that a limit was changed and not from what to what", () => {
  expect(said({ action: "task_cost_set", was: null, now: "5" })[1]).toBe("No limit → $5");
  expect(said({ action: "task_minutes_set", was: "60", now: "90" })[1]).toBe("60 min → 90 min");
  const merge = { action: "after_merge_set", was: "every-push", now: null };
  expect(said(merge)).toEqual([
    "Nina changed After Merge for the organization",
    "Every merge → Not set here",
    null,
  ]);
  expect(said({ ...merge, appId: "app-shop", subjectLabel: "Shop" })[0]).toBe(
    "Nina changed After Merge for the project Shop",
  );
  expect(said({ action: "stage_rule_set", was: null, now: "manual" })[1]).toBe(
    "As the project → Only by hand",
  );
  const hook = { action: "webhook_added", appId: "app-shop", subjectLabel: "Alerts", now: "all" };
  expect(said(hook)[1]).toBe("Shop: Alerts · Hold every task for approval");
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | if (pages.some(({ read }) => read.state === "withheld")) → if (pages[0]?.read.state === "withheld")
it("TI-ACTIVITY-ROLE-GONE: Once HQ refuses one page to a person, none of the pages read before it is shown; breaks: a person who is no admin any more goes on reading the organization's record", () => {
  const known = { state: "known", stale: false, page: { entries: [], next: "older" } } as const;
  expect(
    activityFeed(
      [
        { before: null, read: known },
        { before: "older", read: { state: "withheld" } },
      ],
      names,
    ),
  ).toEqual({ days: [], stale: false, tail: { kind: "withheld" } });
});

// witness: packages/shared/src/hqActivity.ts | was: Schema.optionalKey(Schema.NullOr(Schema.String)), → was: Schema.NullOr(Schema.String),
it("TI-ACTIVITY-OLDER-HQ: An entry of an HQ that sends no person about and no pair of names reads, and so does one of an access token; breaks: Activity stays empty while the web is ahead of HQ", () => {
  const entry = {
    id: "1",
    at: "2026-12-26T13:14:00Z",
    action: "mate_stopped",
    outcome: "ok",
    actor: { kind: "token" },
    appId: null,
    repo: null,
    number: null,
    subjectId: null,
    subjectLabel: null,
    sha: null,
    endedAt: null,
  };
  expect(() => Schema.decodeUnknownSync(HqActivityEntry)(entry)).not.toThrow();
});

// witness: apps/web/src/components/settings/activitySearch.ts | return { show: raw.show === "everything" ? raw.show : undefined }; → return raw.show === "everything" ? { show: raw.show } : {};
it("TI-ACTIVITY-ADDRESS: Activity's address opens Everything only by its own word, and any other value opens People, also laid over the raw query as the router does; breaks: a mistyped link opens on Something went wrong", () => {
  const read = (raw: Record<string, unknown>) => ({ ...raw, ...activitySearch(raw) }).show;
  expect([read({}), read({ show: "everything" }), read({ show: "nonsense" })]).toEqual([
    undefined,
    "everything",
    undefined,
  ]);
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | entry.was ?? "a domain" → entry.now ?? "a domain"
it("TI-ACTIVITY-ADDRESSES: Activity names the person, address and place", () => {
  const place = { subjectId: "production" };
  const service = { ...place, subjectLabel: "app" };
  const pair = "shop.example, www.shop.example";
  expect([
    said({ ...service, action: "address_opened" })[0],
    said({ ...service, action: "address_closed" })[0],
    said({ ...place, action: "domain_added", now: pair })[0],
    said({ ...place, action: "domain_removed", was: "shop.example" })[0],
    said({ ...place, action: "proposal_approved", subjectLabel: "domain.add", now: pair })[0],
  ]).toEqual([
    "Nina opened app's Zerops address in Production",
    "Nina closed app's Zerops address in Production",
    "Nina added shop.example, www.shop.example in Production",
    "Nina removed shop.example from Production",
    "Nina approved adding shop.example, www.shop.example in Production",
  ]);
  expect(said({ action: "proposal_approved", subjectLabel: "domain.add" })[0]).toBe(
    "Nina approved a new domain",
  );
});
