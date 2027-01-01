/**
 * Which parts of an app get a public address at its first release, as *Put live* names them before
 * the press: HQ's reading of each part (`ReleaseServicePlan.public`) under the person's switches.
 * The press sends every part a visitor may reach, so what was read here is what HQ holds.
 */
import type { ServicePublic } from "@t3tools/shared/hqRelease";
import { listWords } from "@t3tools/shared/listWords";

/** The person's switches, by hostname, over where HQ's reading starts each part. */
export type PublicEdits = Readonly<Record<string, boolean>>;

export interface PublicPart {
  readonly hostname: string;
  /** Its setup answers web visitors, does not, or does not say. */
  readonly visitors: "yes" | "no" | "unknown";
  readonly public: boolean;
}

/** HQ's reading under the person's switches; a word a later HQ adds is one the web cannot judge. */
export const publicPartsOf = (
  answered: ReadonlyArray<ServicePublic>,
  edits: PublicEdits,
): ReadonlyArray<PublicPart> =>
  answered.map(({ service, visitors, public: starts }) => ({
    hostname: service,
    visitors: visitors === "yes" || visitors === "no" ? visitors : "unknown",
    public: visitors !== "no" && (edits[service] ?? starts),
  }));

/** Whether no part gets a public address; `undefined` before HQ's reading. */
export const nobodyReaches = (parts: ReadonlyArray<PublicPart> | undefined): boolean | undefined =>
  parts?.every((part) => !part.public);

/** Longer than this the row's words would be cut on a phone. */
const NAMES_FIT = 26;

/** The parts that get an address, in the row's few words. */
export function publicNames(parts: ReadonlyArray<PublicPart>): string {
  const open = parts.filter((part) => part.public);
  const names = [
    ...open.flatMap(({ hostname, visitors }) => (visitors === "yes" ? [hostname] : [])),
    ...open.flatMap(({ hostname, visitors }) => (visitors === "yes" ? [] : [`maybe ${hostname}`])),
  ];
  const [first, ...rest] = names;
  if (first === undefined) return "None";
  const all = listWords(names);
  return all.length <= NAMES_FIT || rest.length === 0
    ? all
    : `${first} and ${String(rest.length)} more`;
}

/**
 * Whether the window has something to name: not for the one part of an app that is plainly its
 * public one (the window's own line says it), nor where no part takes visitors.
 */
export const publicAsks = (answered: ReadonlyArray<ServicePublic>): boolean =>
  answered.some(({ visitors }) => visitors !== "no") &&
  (answered.length > 1 || answered.some((part) => part.visitors !== "yes" || !part.public));

/** The switches as the press sends them; a part that takes no visitors has none. */
export const publicSent = (parts: ReadonlyArray<PublicPart>): PublicEdits =>
  Object.fromEntries(
    parts.flatMap((part) => (part.visitors === "no" ? [] : [[part.hostname, part.public]])),
  );
