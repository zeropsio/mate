/**
 * What a person does on their Mac for an app macOS withholds its permissions from. The panel tells it
 * to them, and the Mate's agents and zcp ask them for it, so one sentence serves all.
 */
import { listWords } from "./listWords.ts";

/** Since macOS 27.3 the person adds an app here by hand, and chooses the apps it may use. */
export const ADDED_BY_HAND = "System & App Protection Override";

/** What a Mac's lists call the connector: its app, or `node` where macOS could not start the app. */
export const listedName = (listedAs: string | undefined): string =>
  listedAs ?? "node (the Zerops Mate Connector)";

/** What the person does in System Settings, for the lists in `missing` that miss the app `name`. */
export function allowWords(name: string, missing: ReadonlyArray<string>): string {
  const named = (lists: ReadonlyArray<string>) => listWords(lists.map((list) => `"${list}"`));
  const turnedOn = missing.filter((list) => list !== ADDED_BY_HAND);
  if (turnedOn.length === missing.length) return `turn on ${name} under ${named(missing)}.`;
  const added = `press + under ${named([ADDED_BY_HAND])}, choose ${name} and add the apps it may use.`;
  return turnedOn.length === 0 ? added : `${added} Then turn it on under ${named(turnedOn)}.`;
}

/** The same for an agent to ask them. The app is in no list before macOS was asked to let it. */
export const askToAllow = (name: string, missing: ReadonlyArray<string>): string =>
  `press "Check again" in Your computers, then in System Settings > Privacy & Security ${allowWords(name, missing)}`;
