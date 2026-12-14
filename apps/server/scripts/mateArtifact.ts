#!/usr/bin/env node

/**
 * The self-contained Mate artifact the release loader installs (design sections 8 and 21, C8, C11, C12):
 * `mate-<version>-linux-amd64.tgz` holds `package/` as the release tarball extracts, with its
 * dependency closure in `package/node_modules`, so installing is extraction and a rename, never npm.
 *
 * - `check --dir <dir>`: the extracted artifact at `<dir>/package` has the layout the loader starts:
 *   `package.json` with its version and loader contract, an executable `bin/mate`, the bundle, and
 *   every declared dependency under `node_modules`, and no source map in `dist` (the Mate runs node
 *   without --enable-source-maps, so a map is only download: 29.5 MB raw of a 21 MB package).
 * - `schema`: the schema generation this release's migrations bring the database to, the manifest's
 *   `--schema` (main chain id x 1000 + engine chain id, the readiness `schema` too).
 */
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { Command, Flag } from "effect/cli";

import { MATE_LOADER_CONTRACT } from "./releaseManifest.ts";

/** The extracted artifact is not one the loader can start; its problems were printed. */
export class ArtifactRefused extends Data.TaggedError("ArtifactRefused")<{ readonly dir: string }> {
  override get message() {
    return `the artifact in ${this.dir} cannot be started by the loader`;
  }
}

/** What the check reads of an extracted artifact's `package/`. */
export interface ArtifactListing {
  /** `package/package.json`, parsed; undefined when it is missing or not JSON. */
  readonly packageJson: unknown;
  /** Paths under `package/` that exist. */
  readonly present: ReadonlySet<string>;
  /** Paths under `package/` that are executable files. */
  readonly executable: ReadonlySet<string>;
  /** Source maps under `package/dist`: nothing enables them at run time, so they are only download. */
  readonly sourceMaps?: ReadonlyArray<string>;
}

const PackageFields = Schema.Struct({
  version: Schema.String,
  mate: Schema.Struct({ contract: Schema.Number }),
  dependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
const decodePackage = Schema.decodeUnknownOption(PackageFields);
const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/** Everything the loader would refuse or trip on in this artifact; empty when it can start it. */
export function artifactProblems(listing: ArtifactListing): ReadonlyArray<string> {
  const fields = decodePackage(listing.packageJson);
  if (fields._tag === "None")
    return ["package/package.json lacks its version or its mate.contract"];
  const pkg = fields.value;
  const problems: Array<string> = [];
  if (pkg.mate.contract !== MATE_LOADER_CONTRACT)
    problems.push(
      `package/package.json declares contract ${pkg.mate.contract}, not ${MATE_LOADER_CONTRACT}`,
    );
  if (!listing.executable.has("bin/mate"))
    problems.push("package/bin/mate is not an executable file");
  if (!listing.present.has("dist/bin.mjs")) problems.push("package/dist/bin.mjs is missing");
  for (const name of Object.keys(pkg.dependencies ?? {}))
    if (!listing.present.has(`node_modules/${name}/package.json`))
      problems.push(`dependency ${name} is not inside package/node_modules`);
  for (const map of listing.sourceMaps ?? [])
    problems.push(`package/${map} is a source map, which no Mate reads at run time`);
  return problems;
}

const readListing = Effect.fn("readListing")(function* (dir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = path.join(dir, "package");
  const packageJson = yield* fs.readFileString(path.join(root, "package.json")).pipe(
    Effect.flatMap(decodeJson),
    Effect.orElseSucceed(() => undefined),
  );
  const deps = decodePackage(packageJson);
  const wanted = [
    "bin/mate",
    "dist/bin.mjs",
    ...Object.keys(deps._tag === "Some" ? (deps.value.dependencies ?? {}) : {}).map(
      (name) => `node_modules/${name}/package.json`,
    ),
  ];
  const present = new Set<string>();
  const executable = new Set<string>();
  for (const relative of wanted) {
    const info = yield* fs.stat(path.join(root, relative)).pipe(Effect.option);
    if (info._tag === "None" || info.value.type !== "File") continue;
    present.add(relative);
    if ((info.value.mode & 0o111) !== 0) executable.add(relative);
  }
  const dist = yield* fs
    .readDirectory(path.join(root, "dist"), { recursive: true })
    .pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []));
  const sourceMaps = dist
    .filter((name) => name.endsWith(".map"))
    .map((name) => `dist/${name}`)
    .sort();
  return { packageJson, present, executable, sourceMaps } satisfies ArtifactListing;
});

const checkCommand = Command.make(
  "check",
  { dir: Flag.String("dir").pipe(Flag.withDescription("Where the artifact was extracted.")) },
  ({ dir }) =>
    Effect.gen(function* () {
      const problems = artifactProblems(yield* readListing(dir));
      if (problems.length > 0) {
        for (const problem of problems) yield* Console.error(`[mate-artifact] ${problem}`);
        return yield* new ArtifactRefused({ dir });
      }
      yield* Console.log(`[mate-artifact] ${dir}/package is a self-contained loader artifact`);
    }),
).pipe(Command.withDescription("Check an extracted self-contained artifact's layout."));

const schemaCommand = Command.make("schema", {}, () =>
  Effect.gen(function* () {
    const { MATE_SCHEMA_GENERATION } = yield* Effect.promise(
      () => import("../src/zerops/mateUpdateDrainLive.ts"),
    );
    yield* Console.log(String(MATE_SCHEMA_GENERATION));
  }),
).pipe(Command.withDescription("Print the schema generation, the manifest's --schema."));

const mateArtifactCommand = Command.make("mate-artifact").pipe(
  Command.withDescription("The self-contained Mate artifact the release loader installs."),
  Command.withSubcommands([checkCommand, schemaCommand]),
);

if (import.meta.main) {
  Command.run(mateArtifactCommand, { version: "0.0.0" }).pipe(
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain,
  );
}
