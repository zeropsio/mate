import { HqOpenRun } from "@t3tools/shared/hqChanges";
import { AtomRegistry } from "effect/reactivity";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { recorded, recordedValue } from "../__fixtures__/recorded.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { hqMateReportScope } from "../families/hqMateReport.ts";
import { hqStructureFamily, matePartsFamily } from "../families/hqNavigation.ts";
import { makeAccountStore } from "../store.ts";
import { hqMateLinkRefusal, hqMateRefusal } from "./hqMates.ts";

const key = (projectId: string) => ({ orgId: "org", projectId });

// witness: packages/client-runtime/src/data/projections/hqMates.ts | return zeropsPeople(read, orgId).get(userId)?.name ?? "another person"; → return zeropsPeople(read, orgId).get(orgId)?.name ?? "another person";
it("PJ11: A Chief refusal that gives its owner's Zerops user id names that person from the organization's member list, and somebody the list does not hold as another person", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  seedHqNavigation(store, "org", { mates: {}, people: { "u-odile": { name: "Odile" } } });
  const refuse = (projectId: string, reason: string) =>
    store.dispatch({
      kind: "stream",
      key: hqMateReportScope("org", projectId),
      now: 100,
      event: {
        kind: "fault",
        jitter: 0,
        fault: { outcome: "definitive-refusal", code: "chief_owner_required", message: reason },
      },
    });
  refuse("odile-chief", "u-odile");
  refuse("stranger-chief", "u-stranger");
  expect(registry.get(store.data.project(hqMateRefusal, key("odile-chief")))).toEqual({
    kind: "refused-role",
    chiefOwnerName: "Odile",
  });
  expect(registry.get(store.data.project(hqMateRefusal, key("stranger-chief")))).toEqual({
    kind: "refused-role",
    chiefOwnerName: "another person",
  });
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/hqMates.ts | stream.phase === "refused" && stream.fault?.code === "chief_owner_required" → stream.phase === "refused"
it("PJ41: A generic refusal or a transient error from HQ does not claim who owns a Chief", () => {
  const faults = [
    { outcome: "definitive-refusal", code: "forbidden" },
    { outcome: "definitive-refusal", code: undefined },
    { outcome: "transient", code: "chief_owner_required" },
  ] as const;
  for (const fault of faults) {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    store.dispatch({
      kind: "stream",
      key: hqMateReportScope("org", "hidden-chief"),
      now: 100,
      event: {
        kind: "fault",
        jitter: 0,
        fault: {
          outcome: fault.outcome,
          ...(fault.code === undefined ? {} : { code: fault.code }),
          message: "Odile",
        },
      },
    });
    expect(registry.get(store.data.project(hqMateRefusal, key("hidden-chief")))).toBeNull();
    registry.dispose();
  }
});

/**
 * The births HQ's recorded navigation shows on its application, read as the web reads them. The
 * recording is older than `structure:<appId>` and holds them on `app:<appId>`, the same fields.
 */
const recordedBirths = () =>
  recorded("scope-values", "mate-hq/navigation.birth.link-refused")
    .values.filter((v) => v.key.startsWith("app:"))
    .flatMap(
      (v) => hqStructureFamily.hq!.decode(v.value, v.key.slice("app:".length))?.births ?? [],
    );

// witness: packages/client-runtime/src/data/projections/hqMates.ts | if (birth.projectId === projectId) births.push(birth); → births.push(birth);
it("PJ154: A new Mate's refused link is what HQ put on its own project's open birth, and nothing where its birth carries none or only another project's does; breaks: a refused Mate's page waits as coming forever, or a Mate that is coming reads another Mate's refusal", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const refused = recordedBirths().find((birth) => birth.linkRefusal !== undefined)!;
  const quiet = { ...refused, id: "quiet", projectId: "quiet" };
  delete (quiet as { linkRefusal?: unknown }).linkRefusal;
  seedHqNavigation(store, "org", {
    structure: {
      apps: [{ id: "app", name: "Shop", projects: [], births: [refused, quiet] }],
      ungrouped: [],
    },
  });
  const refusalOf = (projectId: string) =>
    registry.get(store.data.project(hqMateLinkRefusal, key(projectId)));
  expect([refused.projectId!, "quiet", "other"].map(refusalOf)).toEqual([
    { code: "key_refused", at: "v14" },
    null,
    null,
  ]);
  registry.dispose();
});

// witness: packages/shared/src/hqChanges.ts | pages: Schema.optionalKey(ServicePages), → pagesRead: Schema.optionalKey(ServicePages),
it("PJ-RUNPAGES: The runs HQ recorded of a Mate reach the web whole, each with its service, listeners, pages and the commit they were read at, and a change's open names the runs it stands on by their identity; breaks: the pages a Draft's copy declares never reach the card that opens them", () => {
  const name = "mate-hq/navigation.mate-runs";
  const schema = "WebSocket /api/structure/ws navigation scope-values";
  const raw = recordedValue(schema, name) as {
    values: ReadonlyArray<{ key: string; value: Record<string, unknown> }>;
  };
  const values = recorded(schema, name).values;
  const mate = values.find((v) => v.key.startsWith("mate:"))!;
  const rawMate = raw.values.find((v) => v.key === mate.key)!.value;
  const runs = matePartsFamily.hq!.decode(mate.value, mate.key.slice("mate:".length))?.runs;
  expect(runs).toStrictEqual(rawMate["runs"]);
  expect(runs?.runs.find((run) => run.slot === "dev")?.pages?.state).toBe("described");
  // The recording's public form words open's slot and state as placeholders, which no reader
  // decodes, so open.runs is read by its own schema.
  const rawApp = raw.values.find((v) => v.key.startsWith("app:"))!.value as {
    changes: ReadonlyArray<{ open?: { runs?: unknown } | null }>;
  };
  const openRuns = rawApp.changes.flatMap((change) =>
    change.open?.runs === undefined ? [] : [change.open.runs],
  );
  expect(openRuns.length).toBeGreaterThan(0);
  for (const runs of openRuns)
    expect(Schema.decodeUnknownSync(Schema.Array(HqOpenRun))(runs)).toStrictEqual(runs);
});
