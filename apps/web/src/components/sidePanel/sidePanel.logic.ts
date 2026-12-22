/**
 * The side panel beside a conversation, as one answer: which places it holds, which set-up pages
 * it visits, and which version of the app heads it (its subject). Everything under the head is about
 * that one version. Pure.
 */
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import {
  addressAtUrl,
  addressCopy,
  framedPlace,
} from "@t3tools/client-runtime/zerops/addressFirst";
import type { BarStop, MateBarRow } from "@t3tools/client-runtime/zerops/mateBar";

/**
 * The places a Mate's panel always holds, in this order, never closed, added or folded: its app
 * running, what changed, its files, its database, its computer's shell. A Chief has no app of its
 * own: its places are its organization's overview and its shell.
 */
export const MATE_PLACES = ["app", "changes", "files", "data", "terminal"] as const;
const CHIEF_PLACES = ["overview", "terminal"] as const;
export type PanelPlace = (typeof MATE_PLACES)[number] | (typeof CHIEF_PLACES)[number];

/** The places of a conversation's panel: a Chief's, or a Mate's. */
export const sidePanelPlaces = (chief: boolean): ReadonlyArray<PanelPlace> =>
  chief ? CHIEF_PLACES : MATE_PLACES;

/** A place's word in the panel's strip. */
export const PANEL_PLACE_WORDS = {
  app: "App",
  changes: "Changes",
  files: "Files",
  data: "Data",
  terminal: "Terminal",
  overview: "Overview",
} as const satisfies Record<PanelPlace, string>;

/**
 * The set-up pages a panel visits: each opens over the places with its title and a way back to
 * the place and version the person came from. The Mate's menu opens the first seven; Subagents and
 * a crew's crewmate open from the chat.
 */
export const PANEL_VISITS = [
  "vault",
  "tools",
  "persona",
  "crew",
  "services",
  "mac",
  "express",
  "subagents",
] as const;
export type PanelVisit = (typeof PANEL_VISITS)[number];

/** A visit's title, its head's one line. Adobe's product is named in full (its brand guide). */
export const VISIT_WORDS = {
  vault: "Vault",
  tools: "Tools",
  persona: "Persona",
  crew: "Crew",
  services: "Services",
  mac: "Mac",
  express: "Adobe Express",
  subagents: "Subagents",
} as const satisfies Record<PanelVisit, string>;

/** What a Chief's panel visits: its tools and its subagents; it has no app, crew or vault. */
const CHIEF_VISITS: ReadonlySet<PanelVisit> = new Set(["tools", "subagents"]);

/** Whether a conversation's panel visits the page: a Chief's only its own two. */
export const panelVisits = (visit: PanelVisit, chief: boolean): boolean =>
  !chief || CHIEF_VISITS.has(visit);

/**
 * A letter outside a field moves between the places while the panel holds the focus: the letters
 * that opened today's pages open the places they became (Browser's B the App, Code's G and its D
 * the Changes, F the Files, T the Terminal; Overview's O a Chief's overview).
 */
const PLACE_LETTERS: Readonly<Record<string, PanelPlace>> = {
  b: "app",
  g: "changes",
  d: "changes",
  f: "files",
  t: "terminal",
  o: "overview",
};

/** The place a letter opens in this panel, if it holds it. */
export function placeOfLetter(key: string, places: ReadonlyArray<PanelPlace>): PanelPlace | null {
  const place = PLACE_LETTERS[key.toLowerCase()];
  return place !== undefined && places.includes(place) ? place : null;
}

/** The place one step along the strip (arrows), wrapping at its ends. */
export function placeBeside(
  places: ReadonlyArray<PanelPlace>,
  place: PanelPlace,
  step: 1 | -1,
): PanelPlace {
  const at = Math.max(0, places.indexOf(place));
  return places[(at + step + places.length) % places.length]!;
}

/**
 * The version a person chose to head the panel: one of the Mate's Drafts by its change's number,
 * its merged app, its project's Stage, or (`site`) whatever version the App's address serves, as a
 * link in the chat opened it.
 */
export type ChosenSubject =
  | { readonly kind: "draft"; readonly number: number }
  | { readonly kind: "main" }
  | { readonly kind: "stage" }
  | { readonly kind: "site" };

/**
 * The version heading the panel. A Draft carries what the Mate's work list says of it (its title,
 * its stop, whether it waits on the reader); `elsewhere` is an address of no version of this
 * Mate's (a crewmate's copy, a colleague's Draft), named by its own tab.
 */
export type PanelSubject =
  | {
      readonly kind: "draft";
      readonly number: number;
      /** Unknown while the work list is read. */
      readonly title: string | undefined;
      readonly stop: BarStop;
      readonly waits: boolean;
    }
  | { readonly kind: "main" }
  | { readonly kind: "stage" }
  | { readonly kind: "elsewhere"; readonly address: AppAddress };

/** What the version menu lists: every version that heads the panel, then Production's door. */
export interface PanelVersions {
  /** The Mate's open Drafts, newest first, then its merged app, then the project's Stage. */
  readonly subjects: ReadonlyArray<PanelSubject>;
  /**
   * Production's address, the menu's last row: it opens in a browser tab, never beside the chat
   * (`framedPlace`); none while nothing is live.
   */
  readonly production: AppAddress | undefined;
}

type OwnDraft = Pick<MateBarRow, "number" | "title" | "stop" | "waits">;

/**
 * Every version of the Mate's app the panel can be about: its open Drafts (Drafts and Pull
 * requests, as its work list holds them), its merged app, the project's Stage where it answers.
 */
export function panelVersions(
  drafts: ReadonlyArray<OwnDraft> | null,
  addresses: ReadonlyArray<AppAddress>,
): PanelVersions {
  const open = (drafts ?? [])
    .flatMap((row): PanelSubject[] =>
      row.number === undefined
        ? []
        : [
            {
              kind: "draft",
              number: row.number,
              title: row.title,
              stop: row.stop,
              waits: row.waits,
            },
          ],
    )
    .toSorted((a, b) => (b.kind === "draft" ? b.number : 0) - (a.kind === "draft" ? a.number : 0));
  const listed = addresses.filter((address) => address.listed);
  const stage = listed.some((address) => address.place === "stage");
  const production =
    listed.find((address) => address.place === "production" && address.frontDoor === true) ??
    listed.find((address) => address.place === "production");
  return {
    subjects: [...open, { kind: "main" }, ...(stage ? [{ kind: "stage" } as const] : [])],
    production,
  };
}

/**
 * The version a panel with nothing chosen is about: the Draft that waits on the reader, else the
 * newest open Draft, else the merged app. `null` while the Mate's work is still read, so a panel
 * never opens on one version and jumps to another.
 */
function defaultSubject(versions: PanelVersions, draftsRead: boolean): PanelSubject | null {
  if (!draftsRead) return null;
  const drafts = versions.subjects.filter((subject) => subject.kind === "draft");
  return drafts.find((subject) => subject.waits) ?? drafts[0] ?? { kind: "main" as const };
}

/** Whether an address is a version of the subject: what the App shows of it. */
function servesSubject(address: AppAddress, subject: PanelSubject, mate: string): boolean {
  switch (subject.kind) {
    case "draft":
      return (
        (address.kind === "draft" || address.kind === "preview") &&
        address.change?.number === subject.number
      );
    case "main":
      return address.place === "main" && address.mate?.projectId === mate;
    case "stage":
      return address.place === "stage";
    case "elsewhere":
      return address.host === subject.address.host;
  }
}

/**
 * The version an address the App shows belongs to: a Draft's copy or its Preview is that Draft's
 * (where the copy it was opened on is gone, the Draft it follows), the Mate's own main preview its
 * merged app, a Stage's address its Stage; any other is shown as itself.
 */
function subjectOfSite(
  site: { readonly url: string; readonly copy?: { readonly number: number } | undefined },
  addresses: ReadonlyArray<AppAddress>,
  versions: PanelVersions,
  mate: string,
): PanelSubject | null {
  const address = addressAtUrl(addresses, site.url);
  const number =
    site.copy?.number ?? (address === undefined ? undefined : addressCopy(address)?.number);
  if (number !== undefined) return draftSubject(versions, number);
  if (address === undefined) return null;
  if (address.place === "main" && address.mate?.projectId === mate) return { kind: "main" };
  if (address.place === "stage") return { kind: "stage" };
  return { kind: "elsewhere", address };
}

/** One of the Mate's open Drafts by number; an unlisted one by its number alone. */
function draftSubject(versions: PanelVersions, number: number): PanelSubject {
  return (
    versions.subjects.find((subject) => subject.kind === "draft" && subject.number === number) ?? {
      kind: "draft",
      number,
      title: undefined,
      stop: 1,
      waits: false,
    }
  );
}

/**
 * The one answer to which version heads the panel: the person's choice while it still names a
 * version of the Mate (a Draft still open; before the work list is read, the Draft as chosen), else
 * the default (`defaultSubject`). `null` while it cannot be told yet.
 */
export function panelSubject(input: {
  readonly chosen: ChosenSubject | undefined;
  readonly site: { readonly url: string; readonly copy?: { readonly number: number } } | undefined;
  readonly versions: PanelVersions;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly draftsRead: boolean;
  readonly mate: string;
}): PanelSubject | null {
  const { chosen, versions, draftsRead } = input;
  const fallback = defaultSubject(versions, draftsRead);
  if (chosen === undefined) return fallback;
  switch (chosen.kind) {
    case "site":
      return input.site === undefined
        ? fallback
        : (subjectOfSite(input.site, input.addresses, versions, input.mate) ?? fallback);
    case "draft": {
      const listed = versions.subjects.some(
        (subject) => subject.kind === "draft" && subject.number === chosen.number,
      );
      return listed || !draftsRead ? draftSubject(versions, chosen.number) : fallback;
    }
    case "main":
      return { kind: "main" };
    case "stage":
      return versions.subjects.some((subject) => subject.kind === "stage")
        ? { kind: "stage" }
        : fallback;
  }
}

/** Two subjects are the same version. */
export function sameSubject(a: PanelSubject, b: PanelSubject): boolean {
  if (a.kind === "draft" || b.kind === "draft")
    return a.kind === "draft" && b.kind === "draft" && a.number === b.number;
  if (a.kind === "elsewhere" || b.kind === "elsewhere")
    return a.kind === "elsewhere" && b.kind === "elsewhere" && a.address.host === b.address.host;
  return a.kind === b.kind;
}

/** What the person chose, as the panel keeps it for the conversation. */
export function chosenOf(subject: PanelSubject): ChosenSubject {
  switch (subject.kind) {
    case "draft":
      return { kind: "draft", number: subject.number };
    case "elsewhere":
      return { kind: "site" };
    default:
      return { kind: subject.kind };
  }
}

/**
 * What the App shows of the subject: the page the person opened while it is one of the subject's
 * addresses (or the subject is that address's version), else the subject's own front door, else its
 * first address, else one that answers nothing now (the App says why); none where it has none.
 */
export function subjectSite(input: {
  readonly subject: PanelSubject;
  readonly site: { readonly url: string; readonly copy?: { readonly number: number } } | undefined;
  readonly chosen: ChosenSubject | undefined;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly mate: string;
}): { readonly url: string } | undefined {
  const { subject, site, addresses, mate } = input;
  if (site !== undefined) {
    if (input.chosen?.kind === "site") return { url: site.url };
    const at = addressAtUrl(addresses, site.url);
    if (at !== undefined && servesSubject(at, subject, mate)) return { url: site.url };
  }
  const own = addresses.filter(
    (address) => framedPlace(address.place) && servesSubject(address, subject, mate),
  );
  const listed = own.filter((address) => address.listed);
  // Listed first, its front door first; else an address of it that answers nothing now (its Mate
  // stopped), so the App says why rather than that nothing of it exists.
  const first = listed.find((address) => address.frontDoor === true) ?? listed[0] ?? own[0];
  return first === undefined ? undefined : { url: first.url };
}
