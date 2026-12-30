/**
 * Where the connector a person runs on their computer comes from, for its first setup
 * (`apps/web/public/computer.sh` and `computer.ps1`, held to it by a test) and for every update:
 * `/latest/download/latest.json` names the live version, and `/download/vX.Y.Z/<file>` has its files.
 * get.zerops.io fills it from this repository's `connector-vX.Y.Z` pre-releases
 * (`scripts/release-connector.ts`).
 */
export const CONNECTOR_RELEASES = "https://get.zerops.io/mate-connector/releases";
export const PRODUCTION_HQ_ORIGIN = "https://mate-hq.zerops.io";
/** The same files on this very computer, below the dev server's own address. */
export const CONNECTOR_RELEASES_HERE = "/computer/releases";

/** What `latest.json` says: the version and the digest of its program, which names the rest itself. */
export interface ConnectorLatest {
  readonly version: string;
  readonly program: string;
}

/** What the build that publishes a program writes into it: its version and the digest of its tunnel for each kind of computer. */
export interface ConnectorRelease {
  readonly version: string;
  readonly tunnels: Readonly<Record<string, string>>;
}

const VERSION = /^\d+\.\d+\.\d+$/u;

/** What stood there, if it is that: a page served in its place is not. */
export const readConnectorLatest = (value: unknown): ConnectorLatest | undefined => {
  const { version, program } = (value ?? {}) as Record<string, unknown>;
  return typeof version === "string" &&
    VERSION.test(version) &&
    typeof program === "string" &&
    /^[0-9a-f]{64}$/u.test(program)
    ? { version, program }
    : undefined;
};

/** Whether `one` comes before `other`, both `X.Y.Z`. */
export const olderVersion = (one: string, other: string): boolean => {
  const [a, b] = [one, other].map((version) => version.split(".").map(Number));
  for (const index of [0, 1, 2]) {
    const by = (a?.[index] ?? 0) - (b?.[index] ?? 0);
    if (by !== 0) return by < 0;
  }
  return false;
};
