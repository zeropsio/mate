// @effect-diagnostics nodeBuiltinImport:off -- reads hq/refusals.ts, whose tables ZV-REFUSALS-SENT holds to the recording.
import * as NodeFS from "node:fs";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { recordedValue } from "../data/__fixtures__/recorded.ts";
import { problemPresentation, problemSaid } from "./hq/problems.ts";
import { knownRefusalWords } from "./hq/refusals.ts";
import unworded from "./refusalWords.unworded.json" with { type: "json" };

const Refusals = Schema.Struct({
  refusals: Schema.Record(Schema.String, Schema.Array(Schema.String)),
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | mate_not_found: "There is no such Mate.", → mate_missing: "There is no such Mate.",
it("ZV-REFUSALS-WORDED: Every code and reason the pinned HQ refuses with (mate-hq's recorded refusals) has words, a reason that echoes its code as the code alone, save the pairs refusalWords.unworded.json still holds, and that list holds no pair that has words or that HQ no longer sends; breaks: a reason HQ added reaches a person as a bare code", () => {
  const pinned = Schema.decodeUnknownSync(Refusals)(recordedValue("refusals", "mate-hq/refusals"));
  const unsaid: Record<string, Array<string>> = {};
  for (const [code, reasons] of Object.entries(pinned.refusals)) {
    // A reason that echoes its code says the code alone, as knownRefusalWords words it: listed as "".
    const none = [
      ...new Set(
        reasons
          .filter(
            (reason) =>
              knownRefusalWords({ code, reason: reason === "" ? undefined : reason }) === undefined,
          )
          .map((reason) => (reason === code ? "" : reason)),
      ),
    ];
    if (none.length > 0) unsaid[code] = none;
  }
  const listed: Record<string, Array<string>> = {};
  for (const row of unworded) (listed[row.code] ??= []).push(row.reason);
  expect(unsaid).toEqual(listed);
});

/**
 * The tables of words hq/refusals.ts keys by what HQ refuses with. PERMISSION_WORDS is not among
 * them: its keys are the verb rule's reasons (`zeropsPermissions`), which Mate decides for itself too;
 * nor is HAND_OVER_WORDS, whose reasons the hand-over dialog decides too (`mateHandOver.logic`).
 */
const HQ_KEYED = [
  "MERGE_WORDS",
  "ZEROPS_REFUSAL_WORDS",
  "RELEASE_WORDS",
  "STRUCTURE_WORDS",
  "AUTOMATION_WORDS",
  "GIT_ENVIRONMENT_WORDS",
  "GIT_REQUEST_WORDS",
  "BIRTH_WORDS",
] as const;

/**
 * The codes HQ sends in `reasonCode` beside a release `409` whose `reason` is its sentence (mate-hq
 * spec/conventions.md). The recording holds refusals' codes and reasons, not this field.
 */
const REASON_CODES = [
  "release_review_blocked",
  "release_plan_changed",
  "release_setup_missing",
  "release_creation_review_required",
  "release_settings_review_required",
  "release_settings_unknown",
  "release_rollback_service_missing",
];

/** A table's keys as the formatted source spells them: its entries at the first indent, to its closing line. */
function tableKeys(source: string, name: string): ReadonlyArray<string> {
  const start = source.search(new RegExp(`^const ${name}\\b`, "mu"));
  if (start === -1) throw new Error(`hq/refusals.ts has no ${name}`);
  const table = source.slice(start);
  const body = table.slice(0, table.search(/^(?:\}|\]\))/mu));
  return [
    ...body.matchAll(/^ {2}"?([a-z][a-z0-9_-]*)"?:/gmu),
    ...body.matchAll(/^ {2}\[\n? *"([a-z][a-z0-9_]*)",/gmu),
  ].map((match) => match[1] ?? "");
}

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | face_length: "A face has at most 64 characters.", → face_size: "A face has at most 64 characters.",
it("ZV-REFUSALS-SENT: Every reason hq/refusals.ts has words for, save the verb rule's, is a code or reason the pinned HQ refuses with (mate-hq's recorded refusals) or a code it sends beside a sentence; breaks: words stay for a refusal HQ no longer sends, and a reader keeps them as if it could happen", () => {
  const pinned = Schema.decodeUnknownSync(Refusals)(recordedValue("refusals", "mate-hq/refusals"));
  const sent = new Set([
    ...Object.entries(pinned.refusals).flatMap(([code, reasons]) => [code, ...reasons]),
    ...REASON_CODES,
  ]);
  const source = NodeFS.readFileSync(new URL("hq/refusals.ts", import.meta.url), "utf8");
  const unsent: Record<string, ReadonlyArray<string>> = {};
  for (const name of HQ_KEYED) {
    const keys = tableKeys(source, name);
    expect(keys.length, name).toBeGreaterThan(0);
    const none = keys.filter((key) => !sent.has(key));
    if (none.length > 0) unsent[name] = none;
  }
  expect(unsent).toEqual({});
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | creating ${it} in Production → creating it in Production
it("ZV-CREATION-UNRESOLVED: A deploy HQ will not run again because its release could not create services reads, in the web's words, the release's tag and those services HQ names in fields, as HQ once said them in a sentence; breaks: Run again says only that HQ refused it (release_creation_unresolved)", () => {
  const said = (tag?: string, services?: ReadonlyArray<string>) =>
    knownRefusalWords({ code: "release_creation_unresolved", reason: undefined, tag, services });
  const after =
    "in Production did not succeed. Review a new release: it creates what Production lacks before it deploys.";
  expect(said("v0.1.5", ["db"])).toBe(`v0.1.5 needs db, and creating it ${after}`);
  expect(said("", ["db", "cache", "queue"])).toBe(
    `This release needs db, cache and queue, and creating them ${after}`,
  );
  expect(said()).toBe(`This release needs a service, and creating it ${after}`);
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts |   const asksMate = MATE_ACTORS.has(next.actor); →   const asksMate = false;
it("ZV-FINDING-ASKS-MATE: A review finding whose next actor is the change's author or the application's Mate reads in person words with no instruction, its fix the Mate's to ask for, HQ's sentence and instruction folded in its details; one the person acts on says what they do in person words; breaks: a refusal shows 'Next, for the change's author: Include this runtime's main commit…' and offers nothing to press", () => {
  const finding = (code: string, actor: string, action: string) => ({
    code,
    what: `${code} as HQ says it`,
    where: { appId: "a-1", service: "mailpit", file: "import.yaml" },
    rule: { source: "hq" as const, code },
    next: { actor, action },
  });
  const unpinned = problemSaid(
    finding("release_code_unpinned", "author", "Include this runtime's main commit."),
  );
  expect([unpinned.asksMate, unpinned.next, unpinned.what]).toEqual([
    true,
    undefined,
    "Production's setup files build mailpit from code this release doesn't carry, so mailpit can't be created.",
  ]);
  expect(unpinned.details.slice(0, 2)).toEqual([
    { label: "Finding", value: "release_code_unpinned as HQ says it" },
    { label: "Next", value: "the change's author: Include this runtime's main commit." },
  ]);
  const twice = problemSaid(finding("release_identity_ambiguous", "person", "Inspect Production."));
  expect([twice.asksMate, twice.next]).toEqual([
    false,
    "Remove the extra one in Production, then review the release again.",
  ]);
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts | `Production's setup still lists ${s}, but the code's zerops.yaml has no setup for it.` → `A service this release lists has no matching setup.`
it("ZV-SETUP-MISSING: A release whose Production setup lists a service the code's zerops.yaml has no setup for names that service, its fix the Mate's to ask for; breaks: the review says 'its finding names which' and the person opens the details to learn it is press", () => {
  const said = problemSaid({
    code: "release_setup_missing",
    what: "app's zerops.yaml at 30e836c has no setup press",
    where: { appId: "a-1", service: "press", tier: "production", repo: "app" },
    rule: { source: "hq" as const, code: "release_setup_missing" },
    next: {
      actor: "application-mate",
      action: "Add the setup to the repository's zerops.yaml on main.",
    },
  });
  expect([said.asksMate, said.next, said.what]).toEqual([
    true,
    undefined,
    "Production's setup still lists press, but the code's zerops.yaml has no setup for it.",
  ]);
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts |     .map(([each, changes]) => `This release couldn't change ${settingsSetSaid(each, changes)}.`) →     .map(([each]) => `This release couldn't change ${each}'s settings.`)
it("ZV-SETTINGS-UNWRITTEN: A settings write HQ could not make reads as one sentence per service naming each setting and the value the release carries, and that the next release tries again or the person sets it on the service now; breaks: a person whose next release never comes cannot tell what to set, or reads that the settings were changed", () => {
  const finding = (settings: ReadonlyArray<{ service: string; field: string; to: unknown }>) =>
    problemSaid({
      code: "service_settings_unverified",
      what: "HQ's sentence.",
      where: { appId: "a-1", service: "cache" },
      rule: { source: "hq" as const, code: "service_settings_unverified" },
      next: { actor: "person", action: "HQ's step." },
      evidence: { settings },
    });
  const one = finding([
    { service: "cache", field: "profileOverrides.maxmemory-policy", to: "noeviction" },
  ]);
  const many = finding([
    { service: "cache", field: "profileOverrides.maxmemory-policy", to: "noeviction" },
    { service: "api", field: "maxContainers", to: 3 },
  ]);
  expect([one.what, one.next, many.what, many.next]).toEqual([
    "This release couldn't change cache's eviction policy to noeviction.",
    "The next release tries again; to have it now, set it on the service in the Platform.",
    "This release couldn't change cache's eviction policy to noeviction. This release couldn't change api's maximum containers to 3.",
    "The next release tries again; to have them now, set them on cache and api in the Platform.",
  ]);
});

// witness: packages/client-runtime/src/zerops/hq/problems.ts |     problem.next.actor === "administrator" →     problem.next.actor === "nobody"
it("ZV-SETTINGS-ACCESS: A settings write HQ could not make because it could not use its access to Production says an administrator restores that access first, and its details never show the settings as data; breaks: the person is told to wait for a release that fails the same way, or reads raw JSON", () => {
  const settings = [
    { service: "cache", field: "profileOverrides.maxmemory-policy", to: "noeviction" },
  ];
  const said = problemSaid({
    code: "service_settings_unverified",
    what: "HQ's sentence.",
    where: { appId: "a-1" },
    rule: { source: "hq" as const, code: "service_settings_unverified" },
    next: { actor: "administrator", action: "HQ's step." },
    evidence: { settings },
  });
  expect(said.next).toBe(
    "An administrator has to restore Mate's access to Production first. The next release tries again; to have it now, set it on the service in the Platform.",
  );
  expect(
    problemPresentation({
      code: "service_settings_unverified",
      what: "HQ's sentence.",
      where: { appId: "a-1" },
      rule: { source: "hq" as const, code: "service_settings_unverified" },
      next: { actor: "administrator", action: "HQ's step." },
      evidence: { settings },
    }).evidence,
  ).toBe("");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | if (refusal.gitRelease) → if (!refusal.gitRelease)
it("ZV-RELEASE-RUNNING: Only a Git release waits for a push and a running Production release names its tag when known", () => {
  const running = { code: "conflict", reason: "release_running" };
  expect(knownRefusalWords({ ...running, tag: "v1.2.3" })).toContain("v1.2.3");
  expect(knownRefusalWords(running)).toContain("A release is on its way");
  expect(knownRefusalWords({ ...running, gitRelease: true })).toContain("pushed");
});
