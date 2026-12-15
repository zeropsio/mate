import { expect, it } from "vite-plus/test";

import { liveProjects, ORG } from "../__fixtures__/account.ts";
import { organizationBalanceFamily } from "../families/organizationBalance.ts";
import { creditScope } from "../families/organizationCredit.ts";
import { emptyAccount, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { creditForecast } from "./creditForecast.ts";

const decode = organizationBalanceFamily.sampled!.decode;

// witness: packages/client-runtime/src/data/families/organizationBalance.ts | const amount = typeof value === "number" ? value : Number(value); → const amount = typeof value === "number" ? value : Number.NaN;
it("PJ7: An organization's automatic top-up is read from the decimal amounts Zerops sends", () => {
  const answer = {
    credit: 10,
    promoCredit: 0,
    autoTopUp: { threshold: "50", amount: "100.5", calendarMonthlyLimit: "300" },
    clientInfo: { id: ORG, status: "ACTIVE" },
  };
  expect(decode(answer)).toEqual({
    credit: 10,
    promoCredit: 0,
    autoTopUp: { threshold: 50, amount: 100.5, monthlyLimit: 300 },
    status: "ACTIVE",
  });
});

const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((current, input) => reduceAccount(current, input).state, state);
const event = (key: ScopeKey, streamEvent: object): AccountInput =>
  ({ kind: "stream", key, now: 0, event: streamEvent }) as AccountInput;
/** One read of the organization's own scope, demanded and answering `row`. */
const read = (scope: ScopeKey, row: Pick<Row, "family" | "value">): ReadonlyArray<AccountInput> => [
  event(scope, { kind: "demand", demanded: true }),
  event(scope, { kind: "attempt" }),
  event(scope, { kind: "handshake" }),
  { kind: "baseline-begin", scope, generation: 1 },
  {
    kind: "baseline-commit",
    scope,
    generation: 1,
    via: "zerops-read",
    members: [ORG],
    rows: [{ ...row, id: ORG, revision: { kind: "zerops", version: null } } as Row],
  },
  event(scope, { kind: "baseline-committed" }),
];
const limitOf = (verified: boolean, projects: ReadonlyArray<string>) =>
  creditForecast.derive(
    readsOfState(
      apply(emptyAccount, [
        ...liveProjects(
          ORG,
          projects.map((id) => ({ id })),
        ),
        ...read(creditScope(ORG), { family: "organizationCredit", value: { verified } }),
      ]),
    ),
    { orgId: ORG, openedAt: 0 },
  );

// witness: packages/client-runtime/src/data/projections/creditForecast.ts | ? { projects: projects.ids.length, limit: UNVERIFIED_PROJECT_LIMIT } → ? { projects: Math.max(projects.ids.length, 1), limit: UNVERIFIED_PROJECT_LIMIT }
it("PJ27: An organization no top-up verified is told its project count before every Create, its first included, whatever its promo credit; a verified organization, and one already past the limit, is told nothing", () => {
  expect(limitOf(false, [])).toEqual({ projects: 0, limit: 2 });
  expect(limitOf(false, ["hq"])).toEqual({ projects: 1, limit: 2 });
  expect(limitOf(false, ["hq", "prod"])).toEqual({ projects: 2, limit: 2 });
  expect(limitOf(true, ["hq", "prod"])).toBeNull();
  expect(limitOf(false, ["hq", "prod", "mate"])).toBeNull();
});
