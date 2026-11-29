/**
 * A project's places on its row: the environment tag that speaks only when a place is not calm,
 * and the addresses its globe opens — production's, each stage's, then every Mate's, each address
 * once.
 *
 * Sites is addresses: the places a person opens to follow along. Shared environments keep their
 * own sections. Under each Mate, one row per service by its real hostname, as production's and a
 * stage's are (the owner, 2026-10-29): each part's ordinary dev service then its stage; then the Mate's
 * other addresses. A Draft's workspace is live only while its lease is held. A
 * service with nothing to open is its hostname, muted, its tooltip saying why. A dev on several
 * addresses is a row per address. A pool's per-slot routes are never a workspace's address, and no
 * work, status or lease shows outside a muted row's tooltip.
 *
 * The tag says one thing, the highest of: production down; an environment that did not come up;
 * the newest release failed while the old one serves; a release going out or production
 * deploying; a stage or production coming up; what this tab watched land, for `LANDING_MS`. A
 * stage deploying never shows at rest: it is the stage's own business until it fails.
 *
 * Pure: no clock of its own, no platform globals.
 */
import { hqOperationOf } from "@t3tools/client-runtime/data";
import {
  changeStandingLine,
  comingLine,
  isPlatformSubdomain,
  placeAddresses,
  type ChangeStandingLine,
  type ZeropsPublicRoute,
} from "@t3tools/client-runtime/zerops";
import { draftLook } from "@t3tools/client-runtime/zerops/draftLook";
import {
  mateParts,
  type MatePart,
  type MatePartLease,
} from "@t3tools/client-runtime/zerops/mateParts";
import type { PoolPair } from "@t3tools/client-runtime/zerops/servicePairs";
import { classicCopyRead, type mateCopiesRead } from "@t3tools/client-runtime/zerops/serviceMap";
import {
  yourAppHas,
  type YourAppHas,
  type YourAppRead,
} from "@t3tools/client-runtime/zerops/yourAppHas";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import type { ZeropsLease } from "@t3tools/contracts";
import { repoUrl, type RepoListEntry } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";

import {
  chipFace,
  placeTitle,
  type ChipDot,
  type ChipMenuModel,
  type ChipMenuStop,
  type ProductionChip,
} from "./SidebarProductionChip.logic";
import type { HeadingLanding, HeadingLineInput } from "./SidebarHeadingLine.logic";
import { routeMenuEntries } from "./ZeropsPublicRoutes.logic";

/** The tag's ink: red while production is down, amber for trouble, busy while moving, ok once landed. */
export type SitesTone = "red" | "amber" | "busy" | "ok";

export interface SitesStatus {
  readonly tone: SitesTone;
  /** The tag's word. */
  readonly word: string;
  /** The whole state in a sentence: its tooltip and its accessible name. */
  readonly sentence: string;
  readonly dot: ChipDot;
  /** The section of the addresses it speaks of (`SitesSection.key`). */
  readonly section: string;
}

const PRODUCTION = "production";
/** A stage's section, by its name in any case: the heading line speaks of it by its title. */
const stageKey = (name: string) => `stage:${name.toLocaleLowerCase("en")}`;
const mateKey = (projectId: string) => `mate:${projectId}`;

const DOT: Record<SitesTone, ChipDot> = {
  red: "failed",
  amber: "attention",
  busy: "spinner",
  ok: "ok",
};

const status = (tone: SitesTone, word: string, sentence: string, section: string): SitesStatus => ({
  tone,
  word,
  sentence,
  section,
  dot: DOT[tone],
});

/** "fact · rest", the heading line's way of saying a fact and what follows it. */
const sentenceOf = (fact: string, rest: string | undefined) =>
  rest === undefined || rest.length === 0 ? fact : `${fact} · ${rest}`;

/** "Stage", or the stage's own name where the project has several. */
const stageWord = (stages: HeadingLineInput["stages"], name: string) =>
  stages.length > 1 ? placeTitle(name) : "Stage";

/** The setups an application's operation runs that the tag says while they run. */
const SETUP_KINDS = ["environment", "deploy_key"] as const;
export type ApplicationSetup = (typeof SETUP_KINDS)[number];

/**
 * The setup HQ's navigation shows running on the application, to every device: a stage or a
 * production being added (`environment`) or a deploy key set up or renewed (`deploy_key`), open
 * or waiting on its maker. *Put it live* says itself after the project's name.
 */
export function applicationSetupOf(
  operation: HqOperation | undefined,
): ApplicationSetup | undefined {
  return SETUP_KINDS.find((kind) => {
    const standing = hqOperationOf(operation, kind).kind;
    return standing === "going" || standing === "waiting";
  });
}

const SETUP_WORDS: Readonly<Record<ApplicationSetup, string>> = {
  environment: "An environment is being set up",
  deploy_key: "Its deploy key is being set up",
};

/**
 * The environment tag, or nothing while every place is calm — or while this tab's Put it live run
 * stands after the project's name (`ProjectReviewMarks`) and production is only busy: the run says
 * that once, so the row never spins twice for one production.
 */
export function projectSitesStatus(input: {
  readonly prodChip: ProductionChip | undefined;
  readonly stageChip: ProductionChip | undefined;
  readonly line: HeadingLineInput | undefined;
  readonly landing: HeadingLanding | undefined;
  /** HQ's Put it live of the project is under way (`usePutLiveStanding`). */
  readonly runUnderWay?: boolean | undefined;
  /** The setup HQ runs on the application (`applicationSetupOf`). */
  readonly setup?: ApplicationSetup | undefined;
}): SitesStatus | undefined {
  const status = sitesStatus(input);
  return input.runUnderWay === true && status?.tone === "busy" && status.section === PRODUCTION
    ? undefined
    : status;
}

function sitesStatus(input: {
  readonly prodChip: ProductionChip | undefined;
  readonly stageChip: ProductionChip | undefined;
  readonly line: HeadingLineInput | undefined;
  /** What this tab watched land, while it stands (`useHeadingLine`). */
  readonly landing: HeadingLanding | undefined;
  readonly setup?: ApplicationSetup | undefined;
}): SitesStatus | undefined {
  const { prodChip, stageChip, landing } = input;
  const git = prodChip?.git ?? stageChip?.git;

  const production = input.line?.production;
  const stages = input.line?.stages ?? [];
  if (prodChip?.state === "down") {
    return status("red", "Down", chipFace(prodChip).words, PRODUCTION);
  }
  if (production?.coming?.kind === "failed") {
    const fact = sentenceOf("Production didn’t come up", production.coming.reason);
    return status("amber", "Didn’t come up", fact, PRODUCTION);
  }
  for (const stage of stages) {
    if (stage.coming?.kind !== "failed") continue;
    const fact = `${stageWord(stages, stage.name)} didn’t come up`;
    return status(
      "amber",
      "Didn’t come up",
      sentenceOf(fact, stage.coming.reason),
      stageKey(stage.name),
    );
  }

  if (prodChip?.git === undefined && prodChip?.state === "failed") {
    const words =
      prodChip.version === undefined
        ? "Release failed"
        : `Release failed · still runs ${prodChip.version}`;
    return status("amber", "Release failed", words, PRODUCTION);
  }
  if (git !== undefined)
    return git.blocked || git.standing === "partly" || git.standing === "refused"
      ? status(
          "amber",
          "Push needs attention",
          git.line,
          prodChip?.git !== undefined ? PRODUCTION : stageKey("Stage"),
        )
      : git.standing === "pushing"
        ? status(
            "busy",
            "Pushing",
            git.line,
            prodChip?.git !== undefined ? PRODUCTION : stageKey("Stage"),
          )
        : undefined;
  if (prodChip?.state === "releasing") {
    const word =
      prodChip.next === undefined
        ? "Deploying"
        : prodChip.rollsBackTo === undefined
          ? "Releasing"
          : "Rolling back";
    return status("busy", word, chipFace(prodChip).words, PRODUCTION);
  }
  if (production?.building === true) {
    return status("busy", "Deploying", "Production is deploying", PRODUCTION);
  }
  if (production?.coming?.kind === "coming") {
    const line = comingLine("Production", production.coming);
    return status("busy", "Coming up", sentenceOf(line.fact, line.rest), PRODUCTION);
  }
  for (const stage of stages) {
    if (stage.coming?.kind !== "coming") continue;
    const line = comingLine(stageWord(stages, stage.name), stage.coming);
    return status("busy", "Coming up", sentenceOf(line.fact, line.rest), stageKey(stage.name));
  }
  if (input.setup !== undefined)
    return status("busy", "Setting up", SETUP_WORDS[input.setup], stageKey("Stage"));
  // No line to read: the stages' chip still says one is being set up.
  if (input.line === undefined && stageChip?.state === "creating") {
    return status("busy", "Coming up", chipFace(stageChip).words, stageKey("Stage"));
  }
  if (landing?.kind === "live") {
    return status(
      "ok",
      `${landing.version} live`,
      `${landing.version} is live · just now`,
      PRODUCTION,
    );
  }
  if (landing?.kind === "up") {
    return status(
      "ok",
      `${landing.name} is up`,
      `${landing.name} is up · just now`,
      stageKey(landing.name),
    );
  }
  return undefined;
}

/** One address in the popover: its service (and port where it has a second), where. */
export interface SitesLink {
  readonly key: string;
  readonly service: string;
  readonly port: number | undefined;
  readonly host: string;
  readonly url: string;
}

/** A lease zcp holds on one of a Mate's dev pools, as its newest envelope names it (`leases[]`). */
export type SitesLease = MatePartLease & Pick<ZeropsLease, "repo" | "copyState">;

/**
 * One of a Mate's services as its section lists it, by its real hostname — a dev pool's workspace
 * by its alias — with its address, or with why it has none.
 */
export interface SitesService {
  readonly key: string;
  /** The service's hostname; a workspace's alias. */
  readonly service: string;
  readonly url: string | undefined;
  readonly host: string | undefined;
  /** Its other ports' hosts, which its tooltip lists after its own. */
  readonly more: ReadonlyArray<string>;
  /** Only where it has no address, in plain words: its tooltip. */
  readonly why: string | undefined;
  /**
   * A part's stage: Your app, which a row names by the app, never by its container (the chat
   * script's Sites).
   */
  readonly yourApp?: true | undefined;
  /** A stage that is Your app: the change it has (`yourAppHas`); none where that is not known. */
  readonly has?: YourAppHas | undefined;
  readonly draft?: ChangeStandingLine | undefined;
}

/** A Mate's addresses: its parts' services, then its other addresses. */
interface SitesMateAddresses {
  readonly services: ReadonlyArray<SitesService>;
  readonly links: ReadonlyArray<SitesLink>;
}

/** A Mate of the project, as its addresses are read. */
export interface SitesMateFacts {
  /** Its own Zerops project. */
  readonly projectId: string;
  readonly name: string;
  /** Its owner's first name, where it is a colleague's. */
  readonly owner: string | undefined;
  /** Its project's public routes; `undefined` while unread. */
  readonly routes: ReadonlyArray<ZeropsPublicRoute> | undefined;
  /** Its project's developer services by hostname, which name a pair's halves; `undefined` unread. */
  readonly hostnames: ReadonlyArray<string> | undefined;
  /** The control plane's hostname (the zcp service), never listed: it serves Mate itself. */
  readonly controlPlane: string | undefined;
  /** Its project's dev pools by hostname, as the services listing names them; `undefined` unread. */
  readonly pools: ReadonlyArray<string> | undefined;
  /**
   * zcp's leases as a conversation of the Mate last read them — zcp keeps one set for the whole
   * Mate; `undefined` while none is read, never none.
   */
  readonly leases: ReadonlyArray<SitesLease> | undefined;
  /** The pairs its envelope keys by a dev pool; none unread. */
  readonly poolPairs: ReadonlyArray<PoolPair> | undefined;
  /** The services its envelope marks as a repository's stand-in (`standInsOf`); none unread. */
  readonly standIns?: ReadonlyArray<string> | undefined;
  readonly yourApp?: YourAppRead | undefined;
  readonly copies?: ReturnType<typeof mateCopiesRead>["copies"] | undefined;
  readonly repositories?: ReadonlyArray<RepoListEntry> | undefined;
  readonly hqAddress?: string | undefined;
  readonly appId?: string | undefined;
}

/**
 * Whether a Sites list reads a Mate's lifecycle: only a dev pool's workspaces come from its leases,
 * so any other Mate (or one whose listing is not read yet) holds no lifecycle feed open.
 */
export const readsLeases = (mate: Pick<SitesMateFacts, "pools">): boolean =>
  (mate.pools ?? []).length > 0;

/**
 * A Mate's addresses: its parts' services (`mateParts`), each Draft or ordinary dev then its
 * stage, then every other public service. Never the control plane.
 * `undefined` while its routes are unread — never none before the answer. Sites is addresses only
 * (the owner, 2026-10-27).
 */
export function mateLinks(mate: SitesMateFacts): SitesMateAddresses | undefined {
  if (mate.routes === undefined) return undefined;
  const { parts, others } = mateParts({
    services: (mate.hostnames ?? []).map((hostname) => ({ hostname })),
    routes: mate.routes,
    controlPlane: mate.controlPlane,
    pools: mate.pools,
    poolPairs: mate.poolPairs,
    standIns: mate.standIns,
    leases: mate.leases,
  });
  const devWithAddress = new Set(
    parts.flatMap((part) =>
      part.dev.flatMap((entry) => (entry.url === undefined ? [] : [entry.service])),
    ),
  );
  const drafts = new Map<string, ChangeStandingLine>();
  const history = mate.yourApp?.history;
  const leases = mate.leases?.filter((lease) => devWithAddress.has(lease.alias));
  for (const change of mate.yourApp?.changes ?? []) {
    if (change.mateProjectId !== mate.projectId || change.repo === RECIPE_REPO) continue;
    const draft = changeStandingLine(change);
    if (!draft?.draft || draft.button === undefined) continue;
    const detail = history?.find((row) => row.repo === change.repo && row.number === change.number);
    const repository = mate.repositories?.find((repo) => repo.name === change.repo);
    const appId = mate.appId ?? detail?.appId;
    const copy = draftLook({
      disposition: "open",
      mateGone: change.mateGone === true,
      branch: detail?.branch ?? `mate/${mate.projectId}/${String(change.number)}`,
      repositoryUrl:
        mate.hqAddress === undefined || appId === undefined
          ? undefined
          : repoUrl(mate.hqAddress, appId, change.repo),
      repositoryRemote: repository?.remote?.url ?? repository?.follows,
      leases,
      classic: { hostname: change.repo, ...classicCopyRead(change.repo, mate.copies) },
    });
    if (copy.kind === "openable") {
      drafts.set(copy.copy.kind === "lease" ? copy.copy.alias : copy.copy.hostname, draft);
    }
  }
  const services = new Map<string, SitesService>();
  for (const part of parts) {
    const stage = part.preview;
    const has =
      stage === undefined || mate.yourApp === undefined
        ? undefined
        : yourAppHas({ ...mate.yourApp, mateProjectId: mate.projectId, part: stage.service });
    for (const entry of [
      ...(part.dev.length === 0 && !part.pooled ? [devPlaceholder(mate, part)] : part.dev),
      ...(stage === undefined ? [] : [stage]),
    ]) {
      const draft =
        entry === stage || entry.url === undefined ? undefined : drafts.get(entry.service);
      if (part.pooled && entry !== stage && draft === undefined) continue;
      if (!services.has(entry.key))
        services.set(entry.key, {
          key: entry.key,
          service: entry.service,
          url: entry.url,
          host: entry.host,
          more: entry.more,
          why: entry.why,
          ...(entry === stage ? { yourApp: true as const } : {}),
          ...(entry === stage && has !== undefined ? { has } : {}),
          ...(draft === undefined ? {} : { draft }),
        });
    }
  }
  return { services: [...services.values()], links: ownDomainsFirst(others) };
}

/**
 * A part's dev with nothing to open: a pool's (or a holder's) workspace exists only while the Mate
 * works on it, so it has an address only then; a dev service's has no public address.
 */
function devPlaceholder(mate: SitesMateFacts, part: MatePart): SitesService {
  return {
    key: `dev:${part.devService}`,
    service: part.devService,
    url: undefined,
    host: undefined,
    more: [],
    why: part.pooled ? `Only while ${mate.name} works on it.` : "No web address.",
  };
}

/**
 * A list's addresses with the domains of the project's own before the platform's subdomains, each
 * kind in the order given: people reach a place at the domain its owner gave it, so that is what
 * a Sites list leads with — in a place, a Mate and the whole project alike.
 */
function ownDomainsFirst<Link extends { readonly host: string }>(
  links: ReadonlyArray<Link>,
): ReadonlyArray<Link> {
  return [
    ...links.filter((link) => !isPlatformSubdomain(link.host)),
    ...links.filter((link) => isPlatformSubdomain(link.host)),
  ];
}

const placeLinks = (routes: ReadonlyArray<ZeropsPublicRoute>): ReadonlyArray<SitesLink> =>
  ownDomainsFirst(
    routeMenuEntries(routes).map(({ key, service, port, host, url }) => ({
      key,
      service,
      port,
      host,
      url,
    })),
  );

/** One section of the popover: a place with its state, or a Mate. */
export type SitesSection =
  | {
      readonly kind: "place";
      readonly key: string;
      readonly title: string;
      readonly place: "production" | "stage";
      /**
       * Nothing is deployed there: one quiet row, its title and its state word — no address, no
       * domain or address offer, nothing to manage yet.
       */
      readonly quiet: boolean;
      /** Its row in the place's menu; `undefined` while the place is not read. */
      readonly stop: ChipMenuStop | undefined;
      /** `undefined` while unread. */
      readonly links: ReadonlyArray<SitesLink> | undefined;
    }
  | {
      readonly kind: "mate";
      readonly key: string;
      readonly title: string;
      readonly projectId: string;
      readonly owner: string | undefined;
      /** Its other addresses; `undefined` while unread. */
      readonly links: ReadonlyArray<SitesLink> | undefined;
      /** Its parts' services, each part's dev then its stage. */
      readonly services: ReadonlyArray<SitesService>;
    };

/**
 * The sections of a list that says only where the project answers (its own page's Sites): a Mate's
 * service with nothing to open is left out, and so is a Mate left with no address. Why a service
 * has none is said where the Mate itself is named. A Mate not read yet keeps its reading section.
 */
export function answeringSections(
  sections: ReadonlyArray<SitesSection>,
): ReadonlyArray<SitesSection> {
  return sections.flatMap((section): ReadonlyArray<SitesSection> => {
    if (section.kind !== "mate") return [section];
    const services = section.services.filter((service) => service.url !== undefined);
    return services.length === 0 && section.links?.length === 0 ? [] : [{ ...section, services }];
  });
}

/**
 * The popover's sections, in order: production, each stage (and each being created), then each
 * Mate in the order given. Every address appears once, where it first appears. A Mate with no
 * address and no part's service shows no section; one not read yet shows a reading one, as does a place
 * the project has but has not read.
 */
export function projectSitesSections(input: {
  readonly production: ChipMenuModel | undefined;
  /** The project has a production its chip has not read yet. */
  readonly productionUnread: boolean;
  readonly stages: ChipMenuModel | undefined;
  /** Stages the project has, by name, whose chip has not read them yet. */
  readonly unreadStages: ReadonlyArray<string>;
  /** A place's routes: its public access as read, else what its listing holds (`stop.routes`). */
  readonly placeRoutes: (stop: ChipMenuStop) => ReadonlyArray<ZeropsPublicRoute>;
  readonly mates: ReadonlyArray<SitesMateFacts>;
}): ReadonlyArray<SitesSection> {
  const seen = new Set<string>();
  const once = (links: ReadonlyArray<SitesLink>) =>
    links.filter((link) => {
      if (seen.has(link.url)) return false;
      seen.add(link.url);
      return true;
    });
  const place = (stop: ChipMenuStop, kind: "production" | "stage"): SitesSection => {
    const quiet = stop.git === undefined && stop.empty === true;
    return {
      kind: "place",
      key: kind === "production" ? PRODUCTION : stageKey(stop.name),
      title: kind === "production" ? "Production" : placeTitle(stop.name),
      place: kind,
      quiet,
      stop,
      links: stop.git === undefined && !quiet ? once(placeLinks(input.placeRoutes(stop))) : [],
    };
  };
  const unread = (name: string, kind: "production" | "stage"): SitesSection => ({
    kind: "place",
    key: kind === "production" ? PRODUCTION : stageKey(name),
    title: kind === "production" ? "Production" : placeTitle(name),
    place: kind,
    quiet: false,
    stop: undefined,
    links: undefined,
  });
  const places: Array<SitesSection> = [
    ...(input.production?.stops.map((stop) => place(stop, "production")) ??
      (input.productionUnread ? [unread("production", "production")] : [])),
    ...(input.stages?.stops.map((stop) => place(stop, "stage")) ??
      input.unreadStages.map((name) => unread(name, "stage"))),
  ];
  const mates = input.mates.flatMap((mate): ReadonlyArray<SitesSection> => {
    const addresses = mateLinks(mate);
    // Its parts, then its other addresses; while those are unread, it reads.
    const kept = addresses === undefined ? undefined : once(addresses.links);
    const services = addresses?.services ?? [];
    if (kept !== undefined && kept.length === 0 && services.length === 0) return [];
    return [
      {
        kind: "mate",
        key: mateKey(mate.projectId),
        title: mate.name,
        projectId: mate.projectId,
        owner: mate.owner,
        links: kept,
        services,
      },
    ];
  });
  return [...places, ...mates];
}

/** How many addresses the sections list: every address, and each Mate's service that has one. */
export function sitesLinkCount(sections: ReadonlyArray<SitesSection>): number {
  return sections.reduce(
    (count, section) =>
      count +
      (section.links?.length ?? 0) +
      (section.kind === "mate"
        ? section.services.filter((row) => row.url !== undefined).length
        : 0),
    0,
  );
}

/**
 * Whether the project has no address anywhere in the sections already read.
 */
export function sitesHoldNothing(sections: ReadonlyArray<SitesSection>): boolean {
  return sitesLinkCount(sections) === 0;
}

/**
 * The sections a filter leaves: the addresses and a Mate's services whose hostname, host, section
 * or owner holds every word of it; a section left with nothing hides. An empty filter keeps
 * everything.
 */
export function filterSites(
  sections: ReadonlyArray<SitesSection>,
  query: string,
): ReadonlyArray<SitesSection> {
  const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  if (words.length === 0) return sections;
  return sections.flatMap((section): ReadonlyArray<SitesSection> => {
    const whose = [section.title, section.kind === "mate" ? section.owner : undefined];
    const holds = (parts: ReadonlyArray<string | undefined>) => {
      const said = [...whose, ...parts]
        .filter((part) => part !== undefined)
        .join(" ")
        .toLocaleLowerCase();
      return words.every((word) => said.includes(word));
    };
    const links = (section.links ?? []).filter((link) => holds([link.service, link.host]));
    if (section.kind === "place") return links.length === 0 ? [] : [{ ...section, links }];
    const services = section.services.filter((row) => holds([row.service, row.host]));
    return links.length === 0 && services.length === 0 ? [] : [{ ...section, links, services }];
  });
}

/**
 * Production's address, which a ⌘-click on the globe opens straight away — only where it is the
 * only one (`placeAddresses`: a second port of a service is the same page). With several parts'
 * addresses none stands for production: the click offers each to open (MODEL §6).
 */
export function productionUrl(production: ChipMenuModel | undefined): string | undefined {
  const addresses = placeAddresses(production?.stops.flatMap((stop) => stop.routes) ?? []);
  return addresses.length === 1 ? addresses[0]?.url : undefined;
}
