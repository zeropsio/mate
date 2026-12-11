/**
 * CrewRuntime — Show on dev (ARCHITECTURE §5 *Show on dev*, CONCEPT §3.3):
 * one claim per dev service lets a crewmate's copy run on the service's own
 * dev server and URL, in place of the tree.
 *
 * A short claim turn in the holder's thread runs one command ({@link showOnDevCommand}): the
 * dev service's supervisor `zcp-devsup` (spec-mate §2.8a.2) stops the declared
 * dev server and runs the copy in its place as the runtime entry
 * `show-<crew>-<handle>`, same port and command. A release turn removes the entry and
 * starts the declared server again ({@link backToTreeCommand}). Whether a turn
 * did it is never taken from the engine's own record: what dev serves is read
 * from the working directory of the supervisor's entry live on the dev port
 * (`servedFrom`).
 *
 * The dev server is the one `.zcp/dev-servers.json` declares on the dev
 * setup's main port (`zerops.yaml`).
 *
 * @module CrewRuntime
 */
import type { CrewServed } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { readDeclaredPorts } from "./crewPorts.ts";
import { CrewGitError, CrewShell, script, type CrewShellError } from "./CrewShell.ts";
import { laneName, seatOfLane, type CrewSeat } from "./crewLanes.ts";
import { showEntryName, type DevServerShape } from "./crewShowOnDev.ts";
import { CrewStore, type CrewStoreError } from "./CrewStore.ts";

/** What dev serves now, and the dev server a claim would stand in for (`null`: none declared). */
export interface DevServerReading {
  readonly served: CrewServed;
  readonly devServer: DevServerShape | null;
  /**
   * Each of the crew's crewmates whose copy has a Show-on-dev entry, by handle: why that entry
   * is not running, in plain words, or `null` while it runs or starts.
   */
  readonly shows: Readonly<Record<string, string | null>>;
}

const SERVED_TIMEOUT = Duration.seconds(10);

const isWithin = (path: string, root: string): boolean =>
  path === root || path.startsWith(`${root}/`);

/**
 * What a dev service's dev server serves, from the working directory of the
 * supervisor's entry live on the dev port: the tree, a crewmate's copy under
 * `.crew/<crew>-<handle>` (one of `seats`, this crew's), or — for no live entry, a copy of
 * another crew or of no crewmate, or anywhere else — unknown.
 */
export const servedFrom = (
  cwd: string | undefined,
  remoteRoot: string,
  seats: ReadonlyArray<CrewSeat>,
): CrewServed => {
  if (cwd === undefined || !isWithin(cwd, remoteRoot)) {
    return { by: "unknown" };
  }
  const lanes = `${remoteRoot}/.crew`;
  if (!isWithin(cwd, lanes)) return { by: "tree" };
  const copy = cwd.slice(lanes.length + 1).split("/")[0];
  const seat = seats.find((each) => laneName(each) === copy);
  return seat === undefined ? { by: "unknown" } : { by: "crewmate", handle: seat.handle };
};

/** Why a Show-on-dev entry is not running, as its crewmate and the person read it. */
const showFailure = (
  entry: { readonly status: string; readonly exit?: ShowExit | null | undefined },
  port: number | null,
): string | null => {
  if (LIVE.has(entry.status)) return null;
  const exit = entry.exit;
  if (entry.status !== "crashed" || exit == null) return "it stopped before dev served it";
  switch (exit.signal) {
    case "port_busy":
      return port === null ? "its port is busy" : `port ${port} is busy`;
    case "start_failed":
      return "it failed to start; its log on the dev service says why";
    case "":
      return `it exited with code ${exit.code}`;
    default:
      return `it was stopped by ${exit.signal}`;
  }
};

const SECTION = "@@t3-crew:";

/**
 * Prints the tree's real path, then `zerops.yaml`, the dev-server declaration and the supervisor's
 * `status`, each behind its section line; a part the service lacks is left out.
 */
const DEV_SERVER_SCRIPT =
  `printf 'root\\t%s\\n' "$(pwd -P)"\n` +
  `for f in zerops.yaml zerops.yml; do [ -f "$f" ] && { echo '${SECTION}yaml'; cat "$f"; echo; break; }; done\n` +
  `[ -f .zcp/dev-servers.json ] && { echo '${SECTION}declaration'; cat .zcp/dev-servers.json; echo; }\n` +
  `command -v zcp-devsup >/dev/null 2>&1 && { echo '${SECTION}status'; zcp-devsup ctl --json status; echo; }\n` +
  `exit 0\n`;

/** The declaration's servers (spec-mate §2.8a.1); only what Show on dev reads. */
const Declaration = Schema.Struct({
  servers: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      port: Schema.optional(Schema.Number),
      command: Schema.String,
      cwd: Schema.optional(Schema.String),
      service: Schema.optional(Schema.String),
    }),
  ),
});
const decodeDeclaration = Schema.decodeUnknownOption(Schema.fromJsonString(Declaration));

/** The supervisor's `status` answer (spec-mate §2.8a.2); a declared entry carries no cwd or port. */
const SupervisorStatus = Schema.Struct({
  servers: Schema.Record(
    Schema.String,
    Schema.Struct({
      status: Schema.String,
      cwd: Schema.optional(Schema.String),
      port: Schema.optional(Schema.Number),
      exit: Schema.optional(
        Schema.NullOr(Schema.Struct({ code: Schema.Number, signal: Schema.String })),
      ),
    }),
  ),
});
type ShowExit = { readonly code: number; readonly signal: string };
const decodeStatus = Schema.decodeUnknownOption(Schema.fromJsonString(SupervisorStatus));

const sectionsOf = (stdout: string): Readonly<Record<string, string>> => {
  const sections: Record<string, Array<string>> = {};
  let current: Array<string> | undefined;
  for (const line of stdout.split("\n")) {
    if (line.startsWith(SECTION)) sections[line.slice(SECTION.length)] = current = [];
    else if (line.startsWith("root\t") && current === undefined) sections.root = [line.slice(5)];
    else current?.push(line);
  }
  return Object.fromEntries(
    Object.entries(sections).map(([name, lines]) => [name, lines.join("\n")]),
  );
};

/** A repository-relative `cwd` under `root`, with `.` and repeated slashes folded. */
const under = (root: string, cwd: string): string =>
  [root, ...cwd.split("/").filter((segment) => segment !== "" && segment !== ".")].join("/");

const LIVE = new Set(["running", "starting"]);

/**
 * What dev serves and its declared server, from one reading of the service: the declared server
 * on the dev setup's main port, and the working directory of whichever entry is live on it.
 */
export const devServerReading = (
  stdout: string,
  host: string,
  seats: ReadonlyArray<CrewSeat>,
): DevServerReading => {
  const sections = sectionsOf(stdout);
  const root = sections.root ?? "";
  const main =
    sections.yaml === undefined ? null : (readDeclaredPorts(sections.yaml, host)?.main ?? null);
  const declared = Option.match(decodeDeclaration(sections.declaration ?? ""), {
    onNone: () => [],
    onSome: (declaration) =>
      declaration.servers.filter(
        (server) => server.service === undefined || server.service === host,
      ),
  });
  const own = main === null ? undefined : declared.find((server) => server.port === main);
  const status = Option.getOrUndefined(decodeStatus(sections.status ?? ""));
  const live = Object.entries(status?.servers ?? {}).flatMap(([name, entry]) => {
    const declaration = declared.find((server) => server.name === name);
    const port = entry.port ?? declaration?.port;
    return LIVE.has(entry.status) && port === main && main !== null
      ? [entry.cwd ?? declaration?.cwd ?? "."]
      : [];
  });
  const shows: Record<string, string | null> = {};
  for (const seat of seats) {
    const entry = status?.servers[showEntryName(seat)];
    if (entry !== undefined) shows[seat.handle] = showFailure(entry, main);
  }
  return {
    served: servedFrom(live[0] === undefined ? undefined : under(root, live[0]), root, seats),
    devServer:
      own?.port === undefined
        ? null
        : { name: own.name, port: own.port, command: own.command, cwd: own.cwd ?? "." },
    shows,
  };
};

export interface CrewRuntimeService {
  /**
   * What the host's dev server serves now, and the declared dev server a claim stands in for, as
   * `crew` reads it: a copy of another crew's is no crewmate of its.
   */
  readonly devServer: (
    host: string,
    crew: string,
  ) => Effect.Effect<DevServerReading, CrewShellError | CrewGitError | CrewStoreError>;
}

export class CrewRuntime extends Context.Service<CrewRuntime, CrewRuntimeService>()(
  "t3/zerops/crew/CrewRuntime",
) {}

export const make = Effect.gen(function* () {
  const shell = yield* CrewShell;
  const store = yield* CrewStore;

  const devServer: CrewRuntimeService["devServer"] = (host, crew) =>
    Effect.gen(function* () {
      const result = yield* shell.run(host, script(DEV_SERVER_SCRIPT), {
        timeout: SERVED_TIMEOUT,
      });
      if (result.code !== 0) {
        return yield* new CrewGitError({
          host,
          operation: "devServer",
          detail: result.stderr.trim() || `exit ${result.code}`,
        });
      }
      const lanes = yield* store.lanesOnHost(host);
      return devServerReading(
        result.stdout,
        host,
        lanes.filter((lane) => lane.crew === crew).map(seatOfLane),
      );
    });

  return CrewRuntime.of({ devServer });
});

export const layer = Layer.effect(CrewRuntime, make);
