/**
 * The release card from the ask to live, and the lines a conversation hears of other releases.
 * The proposal harness draws these fixtures at `/design-proposal.html?only=production`.
 */
import type { ReleaseEndedEvent } from "@t3tools/client-runtime/zerops";
import { readyNext } from "@t3tools/client-runtime/zerops/__fixtures__/nextRelease";
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type {
  ProcessMate,
  ProcessPerson,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { releaseMeter, type RolloutStep } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import type { ReactNode } from "react";

import { EventLine } from "~/components/chat/ConversationRows";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";
import { PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import {
  releaseOfferProcess,
  releaseOfferView,
  type ReleaseOfferLive,
} from "~/components/zerops/proposal/productionAsk.logic";
import { ReleaseOfferAskCard } from "~/components/zerops/proposal/ProductionAskCards";
import type { ProposalDecision } from "~/zerops/proposalRecord";

const HEAD = "4f".repeat(20);
const MOVED = "9c".repeat(20);
const ASKED_AT = "2026-11-08T14:00:00.000Z";

const OFFER: Extract<ZeropsProposal, { kind: "release.offer" }> = {
  id: "offer",
  kind: "release.offer",
  summary: "Release v0.1.6 to production",
  reason: "The three changes you asked for are merged and the tests pass.",
  projectId: "p-juno",
  projectName: "Tea Shop",
  params: { head: HEAD, suggestion: "v0.1.6" },
};

const LIVE: ReleaseOfferLive = {
  head: HEAD,
  suggestion: "v0.1.6",
  next: readyNext,
  mayRelease: true,
};
const ON_ITS_WAY: ReleaseOfferLive = {
  ...LIVE,
  next: {
    ...readyNext,
    word: "releasing",
    label: "v0.1.6 is going live",
    moving: true,
    inFlight: "v0.1.6",
    may: [{ act: "review_release", not: "release_running" }],
  },
};

const JUNO: ProcessMate = { id: "p-juno", name: "Juno", tint: "sky" };
const DANA: ProcessPerson = { id: "dana", name: "Dana" };
const RHEA: ProcessPerson = { id: "rhea", name: "Rhea" };
const READER: ProcessReader = {
  person: DANA,
  now: Date.parse("2026-11-08T14:36:00.000Z"),
  clock: (iso) => iso.slice(11, 16),
};

const RELEASED = [{ tag: "v0.1.6", taggedAt: "2026-11-08T14:30:00.000Z" }];
const NOTHING_WAITS: ReleaseOfferLive = {
  ...LIVE,
  next: { ...readyNext, word: "nothing", line: "Nothing waits for production.", may: [] },
};
const ended = (
  outcome: "live" | "failed",
  more: Partial<ReleaseEndedEvent> = {},
): ReadonlyArray<ReleaseEndedEvent> => [
  {
    key: `release-ended:v0.1.6:${outcome}`,
    tag: "v0.1.6",
    outcome,
    taggedAt: "2026-11-08T14:30:00.000Z",
    endedAt: "2026-11-08T14:34:00.000Z",
    ...(outcome === "live" ? { liveAt: "2026-11-08T14:34:00.000Z" } : {}),
    cause: undefined,
    stillRuns: outcome === "failed" ? "v0.1.3" : undefined,
    ...more,
  },
];
/** HQ's steps of the release in production, the named one under way or failed. */
const stepsAt = (
  at: "build" | "deploy" | "check",
  state: "now" | "failed" = "now",
): ReadonlyArray<RolloutStep> => {
  const names = ["build", "deploy", "check", "live"] as const;
  const reached = names.indexOf(at);
  return names.map((name, index) => ({
    name,
    state: index < reached ? "done" : index === reached ? state : "next",
    at: null,
  }));
};

const OFFERS: ReadonlyArray<{
  readonly name: string;
  readonly live?: ReleaseOfferLive;
  readonly ended?: ReadonlyArray<ReleaseEndedEvent>;
  readonly releases?: typeof RELEASED;
  readonly newerAsk?: boolean;
  readonly decision?: ProposalDecision;
  readonly steps?: ReadonlyArray<RolloutStep>;
  /** Who pressed Release; Dana, the reader, where unsaid. */
  readonly by?: ProcessPerson;
  /** How many changes it carries; three where unsaid. */
  readonly changes?: number;
  /** HQ has not answered for its releases yet. */
  readonly unread?: boolean;
  /** Read in someone else's conversation. */
  readonly watching?: boolean;
  /** Production has no domain of the person's own. */
  readonly noDomain?: boolean;
}> = [
  { name: "waiting" },
  { name: "moved", live: { ...LIVE, head: MOVED, suggestion: "v0.1.7" }, changes: 4 },
  {
    name: "held",
    live: {
      ...LIVE,
      next: {
        ...readyNext,
        word: "held",
        line: "Production still takes v0.1.5.",
        may: [{ act: "review_release", not: "held" }],
      },
    },
  },
  {
    name: "others",
    live: {
      ...LIVE,
      mayRelease: false,
      next: {
        ...readyNext,
        line: "Only an owner or an admin can release Tea Shop.",
        may: [{ act: "review_release", not: "not_releaser" }],
      },
    },
  },
  { name: "watching", watching: true },
  { name: "reading", unread: true },
  { name: "started", releases: RELEASED, live: ON_ITS_WAY },
  {
    name: "building",
    releases: RELEASED,
    live: ON_ITS_WAY,
    steps: stepsAt("build"),
  },
  {
    name: "checking",
    releases: RELEASED,
    live: ON_ITS_WAY,
    steps: stepsAt("check"),
  },
  { name: "live", releases: RELEASED, ended: ended("live"), live: NOTHING_WAITS },
  {
    name: "live-no-domain",
    releases: RELEASED,
    ended: ended("live"),
    live: NOTHING_WAITS,
    noDomain: true,
  },
  {
    name: "failed",
    releases: RELEASED,
    ended: ended("failed", { cause: "db could not be created" }),
    steps: stepsAt("deploy", "failed"),
  },
  {
    name: "failed-colleague",
    releases: RELEASED,
    ended: ended("failed", { cause: "db could not be created" }),
    steps: stepsAt("deploy", "failed"),
    by: RHEA,
    live: NOTHING_WAITS,
  },
  { name: "failed-unsaid", releases: RELEASED, ended: ended("failed"), live: NOTHING_WAITS },
  {
    name: "went-live",
    releases: RELEASED,
    ended: ended("live", { historical: true }),
    live: NOTHING_WAITS,
  },
  {
    name: "rolled-back",
    releases: RELEASED,
    ended: ended("live", { rollbackOf: "v0.1.3" }),
    live: NOTHING_WAITS,
  },
  { name: "replaced", newerAsk: true },
  { name: "notNow", decision: { state: "declined", at: "2026-11-08T14:05:00.000Z" } },
];

function Offer(fixture: (typeof OFFERS)[number]) {
  const proposal = { ...OFFER, id: `offer-${fixture.name}` };
  const decided = fixture.decision !== undefined;
  const view = releaseOfferView({
    params: proposal.params,
    askedAt: ASKED_AT,
    live: fixture.live ?? LIVE,
    ended: fixture.ended ?? [],
    releases: fixture.releases ?? [],
    releasesRead: fixture.unread !== true,
    newerAsk: fixture.newerAsk ?? false,
    decision: fixture.decision,
    decisionKnown: true,
    by: decided ? "Dana" : null,
    at: decided ? "15:05" : null,
  });
  const watching = fixture.watching === true;
  return (
    <ConversationWatchContext value={watching}>
      <ReleaseOfferAskCard
        changes={view.state.kind === "reading" || view.collapsed ? 0 : (fixture.changes ?? 3)}
        mate={JUNO}
        meter={releaseMeter(fixture.steps)}
        onNotNow={() => undefined}
        onReview={() => undefined}
        process={releaseOfferProcess({
          state: view.state,
          tag: view.suggestion,
          steps: fixture.steps,
          released:
            fixture.releases === undefined
              ? undefined
              : { by: fixture.by ?? DANA, at: RELEASED[0]?.taggedAt ?? "" },
          frontDoor: { host: "tea.example.com", part: "app", open: true },
          git: false,
          watching,
        })}
        proposal={proposal}
        reader={READER}
        site={{ host: "tea.example.com", url: "https://tea.example.com" }}
        ownDomain={
          fixture.noDomain === true ? (
            <PlacePageLink groupId="tea" intent="add-domain" place="p-production" sub="addresses" />
          ) : undefined
        }
        view={view}
      />
    </ConversationWatchContext>
  );
}

const SPEAKER = { name: "Juno", tint: "sky" } as const;

const LINES: ReadonlyArray<ReleaseEndedEvent> = [
  {
    key: "release-ended:v0.1.5:failed",
    tag: "v0.1.5",
    outcome: "failed",
    taggedAt: "2026-11-08T13:10:00.000Z",
    endedAt: "2026-11-08T13:12:00.000Z",
    cause: "db could not be created",
    stillRuns: "v0.1.3",
  },
  {
    key: "release-ended:v0.1.5b:failed",
    tag: "v0.1.5",
    outcome: "failed",
    taggedAt: "2026-11-08T13:10:00.000Z",
    endedAt: "2026-11-08T13:12:00.000Z",
    cause: undefined,
    stillRuns: "v0.1.3",
  },
  {
    key: "release-ended:v0.1.6:live",
    tag: "v0.1.6",
    outcome: "live",
    taggedAt: "2026-11-08T14:30:00.000Z",
    endedAt: "2026-11-08T14:34:00.000Z",
    cause: undefined,
    stillRuns: undefined,
    historical: true,
  },
  {
    key: "release-ended:v0.1.7:live",
    tag: "v0.1.7",
    outcome: "live",
    rollbackOf: "v0.1.3",
    taggedAt: "2026-11-08T14:50:00.000Z",
    endedAt: "2026-11-08T14:54:00.000Z",
    cause: undefined,
    stillRuns: undefined,
  },
];

/** The conversation hearing how a release ended, the Mate's answer under the first line. */
function Conversation() {
  return (
    <div
      className="grid min-w-0 gap-2 rounded-card border border-border px-4 py-3"
      data-harness-state="conversation:release-ended"
    >
      {LINES.map((event, index) => (
        <div className="grid min-w-0 gap-2" key={event.key}>
          <EventLine
            at={event.endedAt}
            event={{ type: "release", event }}
            speaker={SPEAKER}
            timestampFormat="locale"
          />
          {index !== 0 ? null : (
            <p className="text-body text-foreground">
              <span className="font-medium">Juno</span> · Production still runs v0.1.3 and nothing
              of yours is lost. The database is the only thing missing.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3">
      <h2 className="text-caption font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

export function ProductionAsks() {
  return (
    <>
      <Section title="Release: one card from the ask to live">
        {OFFERS.map((fixture) => (
          <div
            className="min-w-0 px-1 py-0.5"
            data-harness-state={`offer:${fixture.name}`}
            key={fixture.name}
          >
            <Offer {...fixture} />
          </div>
        ))}
      </Section>
      <Section title="The conversation hears how a release ended">
        <Conversation />
      </Section>
    </>
  );
}
