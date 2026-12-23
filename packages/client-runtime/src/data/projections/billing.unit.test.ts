import { expect, it } from "vite-plus/test";

import { ORG } from "../__fixtures__/account.ts";
import { balanceMoved, clientStatusFamily, clientStatusScope } from "../families/clientStatus.ts";
import { balanceScope } from "../families/organizationBalance.ts";
import { organizationMonthSpendFamily } from "../families/organizationMonthSpend.ts";
import { organizationAddonSpendFamily } from "../families/organizationAddonSpend.ts";
import { organizationCreditFamily } from "../families/organizationCredit.ts";
import { projectSpendFamily } from "../families/projectSpend.ts";
import { projectsScope } from "../families/project.ts";
import { projectStatusFamily, projectStatusScope } from "../families/projectStatus.ts";
import { emptyAccount, linkKeys, type LinkKey, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import {
  billingTone,
  lastsShort,
  organizationBilling,
  projectsCredit,
  projectStop,
  refillDue,
  stopSentence,
  stopWords,
} from "./billing.ts";

const calm = { total: 500, soonestHours: null };

// witness: packages/client-runtime/src/data/projections/billing.ts | if (input.total !== null && input.total <= 0) return "out"; → if (input.total !== null && input.total < 0) return "out";
it("PJ1: An organization with no credit left, at zero or below, is out of credit; breaks: an empty balance reads quiet in the menu", () => {
  expect(billingTone({ ...calm, total: -0.5 })).toBe("out");
  expect(billingTone({ ...calm, total: 0 })).toBe("out");
  expect(billingTone(calm)).toBe("quiet");
});

// witness: packages/client-runtime/src/data/projections/billing.ts | if (input.soonestHours !== null && input.soonestHours <= STOP_IMMINENT_HOURS) return "out"; → if (input.soonestHours !== null && input.soonestHours <= 1) return "out";
it("PJ2: An organization with a project Zerops stops within eight hours is out of credit, and within three days is low", () => {
  expect(billingTone({ ...calm, soonestHours: 6 })).toBe("out");
  expect(billingTone({ ...calm, soonestHours: 40 })).toBe("low");
  expect(billingTone({ ...calm, soonestHours: 200 })).toBe("quiet");
});

// witness: packages/client-runtime/src/data/projections/billing.ts | return !input.refills && input.daysLeft !== null && input.daysLeft < LOW_DAYS; → return input.daysLeft !== null && input.daysLeft < LOW_DAYS;
it("PJ3: A balance that lasts under three days runs short, unless an automatic top-up refills it", () => {
  expect(lastsShort({ daysLeft: 2, refills: false })).toBe(true);
  expect(lastsShort({ daysLeft: 2, refills: true })).toBe(false);
  expect(lastsShort({ daysLeft: 30, refills: false })).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/billing.ts | if (hoursLeft <= 2) return "in under 2 hours"; → if (hoursLeft <= 1) return "in under 2 hours";
it("PJ4: A project's stop is said in the Zerops GUI's own thresholds, then in hours and days", () => {
  expect(stopWords(1.5)).toBe("in under 2 hours");
  expect(stopWords(7)).toBe("in under 8 hours");
  expect(stopWords(13.2)).toBe("in about 14 hours");
  expect(stopWords(30)).toBe("in about a day");
  expect(stopWords(60)).toBe("in about 3 days");
});

/** Client-status frames as Zerops sends them: an old promo credit listed beside the current one. */
const statusRow = (id: string, promoCredit: number, clientId = ORG) =>
  clientStatusFamily.zeropsQuery!.decode({
    _version: 1,
    id,
    clientId,
    credit: -0.32,
    promoCredit,
    autoTopUp: null,
    status: "ACTIVE",
  })!;
const asRow = (decoded: ReturnType<typeof statusRow>): Row =>
  ({
    family: "clientStatus",
    id: decoded.id,
    value: decoded.value,
    revision: { kind: "zerops", version: decoded.version },
  }) as Row;

// witness: packages/client-runtime/src/data/families/clientStatus.ts | said: JSON.stringify([credit, promoCredit, autoTopUp, status]), → said: "",
it("PJ-BALANCEMOVED: A client-status row says the balance moved when it is its organization's and says something new, whatever its _version; breaks: a charge or a top-up leaves the balance shown as it was until a reload", () => {
  const current = statusRow("current", 56.71);
  expect(balanceMoved(ORG, asRow(current))).toBe(true);
  expect(balanceMoved(ORG, asRow(statusRow("other", 56.71, "another-org")))).toBe(false);
  // A charge pushes the same row with what it now says, its _version still 1.
  expect(statusRow("current", 55.9).value).not.toEqual(current.value);
  expect(statusRow("current", 56.71).value).toEqual(current.value);
});

const at = (key: LinkKey | ScopeKey, event: object, now = 0): AccountInput =>
  ({ kind: "stream", key, now, event }) as AccountInput;
const baselined = (
  scope: ScopeKey,
  via: "zerops-read" | "zerops-realtime",
  rows: ReadonlyArray<Row>,
): ReadonlyArray<AccountInput> => [
  at(scope, { kind: "demand", demanded: true }),
  at(scope, { kind: "attempt" }),
  at(scope, { kind: "handshake" }),
  { kind: "baseline-begin", scope, generation: 1 },
  {
    kind: "baseline-commit",
    scope,
    generation: 1,
    via,
    members: rows.map((row) => row.id),
    rows,
  } as AccountInput,
  at(scope, { kind: "baseline-committed" }),
];
/** Billing answering 403: Zerops shows this viewer no finances, whatever its search lists. */
const refusedBalance: ReadonlyArray<AccountInput> = [
  at(balanceScope(ORG), { kind: "demand", demanded: true }),
  at(balanceScope(ORG), { kind: "attempt" }),
  at(balanceScope(ORG), {
    kind: "fault",
    jitter: 0,
    fault: { outcome: "authoritative-denial", message: "403" },
  }),
];
/** Billing answering 500 on its first read, past the grace a first attempt is given. */
const failedBalance: ReadonlyArray<AccountInput> = [
  at(balanceScope(ORG), { kind: "demand", demanded: true }),
  at(balanceScope(ORG), { kind: "attempt" }),
  at(balanceScope(ORG), {
    kind: "fault",
    jitter: 0,
    fault: { outcome: "transient", message: "500" },
  }),
  at(balanceScope(ORG), { kind: "grace-over", since: 0 }, 6_000),
];
/** Billing's answer of 56.39, and both client-status rows listed: the stale 315.15 and the current. */
const billingWith = (signal: "live" | "lost" | "never" | "refused" | "failed") => {
  const link = linkKeys.zerops(ORG);
  const inputs: AccountInput[] = [
    at(link, { kind: "demand", demanded: true }),
    at(link, { kind: "handshake" }),
    at(link, { kind: "baseline-committed" }),
    ...(signal === "refused"
      ? refusedBalance
      : signal === "failed"
        ? failedBalance
        : baselined(balanceScope(ORG), "zerops-read", [
            {
              family: "organizationBalance",
              id: ORG,
              value: { credit: -0.32, promoCredit: 56.71, autoTopUp: null, status: "ACTIVE" },
              revision: { kind: "zerops", version: null },
            } as Row,
          ])),
  ];
  if (signal !== "never")
    inputs.push(
      ...baselined(clientStatusScope(ORG), "zerops-realtime", [
        asRow(statusRow("stale", 315.15)),
        asRow(statusRow("current", 56.71)),
      ]),
    );
  if (signal === "lost")
    inputs.push(
      at(
        clientStatusScope(ORG),
        { kind: "fault", jitter: 0, fault: { outcome: "transient", message: "closed" } },
        1_000,
      ),
      at(clientStatusScope(ORG), { kind: "grace-over", since: 1_000 }, 6_000),
    );
  const state = inputs.reduce(
    (current, input) => reduceAccount(current, input).state,
    emptyAccount,
  );
  return organizationBilling.derive(readsOfState(state), ORG);
};

// witness: packages/client-runtime/src/data/projections/billing.ts | return signal.live && signal.complete && liveOrHeld(read.stream(balanceScope(orgId))); → return liveOrHeld(read.stream(balanceScope(orgId)));
it("PJ-BALANCELIVE: The balance is billing's answer, live only while Zerops' word of its change is registered, and says when it is not; breaks: a stale client-status row is shown as the balance, or a balance no change can reach is shown as current", () => {
  const live = billingWith("live");
  expect(live.total).toBeCloseTo(56.39);
  expect(live.live).toBe(true);
  expect([billingWith("never").live, billingWith("never").total]).toEqual([false, live.total]);
  const lost = billingWith("lost");
  expect([lost.live, lost.total]).toEqual([false, live.total]);
});

// witness: packages/client-runtime/src/data/projections/billing.ts | read.phase(scope) === "refused" → false
it("PJ-BALANCEREFUSED: A balance billing refuses is said as refused, though Zerops' search lists the organization's status; breaks: a member without finance access sees a balance, or a loading figure with no end", () => {
  const refused = billingWith("refused");
  expect([refused.kind, refused.balance, refused.total]).toEqual(["refused", null, null]);
});

// witness: packages/client-runtime/src/data/projections/billing.ts | : streamTrouble(read.stream(scope)) === null → : true
it("PJ-BALANCEFAILED: A balance billing fails to give past the stream's grace is said as failed, never as a figure still loading; breaks: a failed read shows a skeleton with no end and no way to try again", () => {
  const failed = billingWith("failed");
  expect([failed.kind, failed.balance, failed.total]).toEqual(["failed", null, null]);
  expect(billingWith("refused").kind).toBe("refused");
});

// witness: packages/client-runtime/src/data/families/projectSpend.ts | refreshOn: ({ orgId }, row) => balanceMoved(orgId, row), → refreshOn: () => false,
it("PJ-SPENDONDEBIT: Zerops' word that an organization's balance moved reads its spend again, by day and by month; breaks: the spending stands up to an hour behind the balance a debit just moved", () => {
  const previous = readsOfState(emptyAccount);
  const owner = { orgId: ORG, ownerId: ORG };
  for (const family of [
    projectSpendFamily,
    organizationMonthSpendFamily,
    organizationAddonSpendFamily,
  ]) {
    const refresh = family.sampled!.refreshOn!;
    expect(refresh(owner, asRow(statusRow("current", 55.9)), previous)).toBe(true);
    expect(refresh(owner, asRow(statusRow("other", 9, "another-org")), previous)).toBe(false);
  }
});

// witness: packages/client-runtime/src/data/families/organizationCredit.ts | freshMs: VERIFIED_FRESH_MS, → freshMs: 0,
it("PJ-CREDITCADENCE: Whether an organization is verified is asked again once an hour old and at once when its balance moves, never every 30 seconds; breaks: an open Billing page or create dialog asks Zerops for the organization's record twice a minute", () => {
  const refresh = organizationCreditFamily.sampled!.refreshOn!;
  expect({
    freshMs: organizationCreditFamily.sampled!.freshMs,
    toppedUp: refresh(
      { orgId: ORG, ownerId: ORG },
      asRow(statusRow("current", 55.9)),
      readsOfState(emptyAccount),
    ),
  }).toEqual({ freshMs: 3_600_000, toppedUp: true });
});

/** A project Zerops lists, and the status rows it serves: that project's, and one of a project gone. */
const stopsWith = () => {
  const link = linkKeys.zerops(ORG);
  const projectRow = (id: string) =>
    ({
      family: "project",
      id,
      value: { id, name: id },
      revision: { kind: "zerops", version: null },
    }) as Row;
  const statusOf = (id: string, projectId: string, lifetimeScore: number) => {
    const decoded = projectStatusFamily.zeropsQuery!.decode({
      _version: 1,
      id,
      projectId,
      lifetimeScore,
    })!;
    return {
      family: "projectStatus",
      id: decoded.id,
      value: decoded.value,
      revision: { kind: "zerops", version: decoded.version },
    } as Row;
  };
  const inputs: AccountInput[] = [
    at(link, { kind: "demand", demanded: true }),
    at(link, { kind: "handshake" }),
    at(link, { kind: "baseline-committed" }),
    ...baselined(projectsScope(ORG), "zerops-read", [projectRow("listed")]),
    ...baselined(projectStatusScope(ORG), "zerops-realtime", [
      statusOf("row-listed", "listed", 40),
      statusOf("row-gone", "gone", 1),
    ]),
  ];
  return readsOfState(
    inputs.reduce((current, input) => reduceAccount(current, input).state, emptyAccount),
  );
};

// witness: packages/client-runtime/src/data/families/projectStatus.ts | if (status.kind === "known" && listed(read, status.value.projectId)) → if (status.kind === "known")
it("PJ-STOPLISTED: A project's stop is said only for a project Zerops still lists; breaks: a project deleted long ago is said to stop soon for lack of credit", () => {
  const read = stopsWith();
  const billing = organizationBilling.derive(read, ORG);
  const listed = { kind: "credit", projectId: "listed", hoursLeft: 40 };
  expect([billing.soonest, billing.tone]).toMatchObject([listed, "low"]);
  expect(projectsCredit.derive(read, { orgId: ORG, projectIds: ["gone"] }).stop).toBeNull();
  expect(projectsCredit.derive(read, { orgId: ORG, projectIds: ["listed", "gone"] })).toMatchObject(
    {
      stop: listed,
      tone: "low",
    },
  );
});

const running = {
  projectId: "p",
  hoursLeft: 5,
  remainingCredit: null,
  creditLimit: null,
  total: 100,
  stopped: false,
};

const limited = { ...running, remainingCredit: 3, creditLimit: 20 };

// witness: packages/client-runtime/src/data/projections/billing.ts | const byLimit = left !== null && left !== 0 && total !== null && total > left; → const byLimit = false;
it("PJ-STOPLIMIT: A running project's stop is read by the Zerops GUI's rule: its daily cost limit where that binds first, else its credit, each only while near; breaks: a project near its daily limit is told to top up", () => {
  expect(projectStop(running)).toMatchObject({ kind: "credit", projectId: "p", hoursLeft: 5 });
  expect(projectStop(limited)).toMatchObject({
    kind: "limit",
    projectId: "p",
    hoursLeft: 5,
    limit: 20,
  });
  expect(projectStop({ ...limited, total: 2 })?.kind).toBe("credit");
  expect(projectStop({ ...limited, hoursLeft: 20 })).toBeNull();
  expect(projectStop({ ...running, hoursLeft: 100 })).toBeNull();
});

// witness: packages/client-runtime/src/data/projections/billing.ts | if (input.stopped || (hoursLeft !== null && hoursLeft <= 0)) { → if (input.stopped) {
it("PJ-STOPPED: A project is stopped at zero hours or by its own status, for its limit or its credit, never one stopped by hand; breaks: a stopped project is said to stop in under 2 hours", () => {
  expect(projectStop({ ...running, hoursLeft: 0 })).toMatchObject({
    kind: "stopped",
    projectId: "p",
    why: "credit",
    limit: null,
  });
  expect(projectStop({ ...limited, hoursLeft: -1, remainingCredit: 0 })).toMatchObject({
    kind: "stopped",
    projectId: "p",
    why: "limit",
    limit: 20,
  });
  expect(projectStop({ ...running, hoursLeft: null, stopped: true })).toBeNull();
  expect(projectStop({ ...running, hoursLeft: null, stopped: true, total: 0 })?.kind).toBe(
    "stopped",
  );
});

// witness: packages/client-runtime/src/data/projections/billing.ts | const within = stop.hoursLeft <= 2 ? "2 hours" : "8 hours"; → const within = "8 hours";
it("PJ-STOPWORDS: A stop says its own way out: a top-up for credit, a higher limit in Zerops for a daily cost limit; breaks: a project at its limit is told it lacks credit", () => {
  expect(stopSentence({ kind: "credit", projectId: "p", hoursLeft: 30 })).toBe(
    "stops in about a day: not enough credit.",
  );
  expect(stopSentence({ kind: "limit", projectId: "p", hoursLeft: 1, limit: 20 })).toBe(
    "may reach its daily cost limit of $20.00 within 2 hours. Raise the limit in Zerops.",
  );
  expect(stopSentence({ kind: "stopped", projectId: "p", why: "credit", limit: null })).toBe(
    "was stopped: not enough credit.",
  );
});

// witness: packages/client-runtime/src/data/projections/billing.ts | return refill !== null && (total <= 0 || total < refill.threshold); → return refill !== null && total <= 0;
it("PJ-REFILLDUE: An automatic top-up whose threshold the balance is below has not come, and is said; breaks: the page recites the top-up's terms while the balance sits under them", () => {
  const refill = { threshold: 10 };
  expect([
    refillDue(4, refill),
    refillDue(0, refill),
    refillDue(12, refill),
    refillDue(0, null),
  ]).toEqual([true, true, false, false]);
});
