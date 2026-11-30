/**
 * A Mate's crew ask (`crew-ask` fence) as its card, read as the setup it opens reads: the goal,
 * then who's on it, each crewmate with its part, a builder with where it works (`crewAskPlace`),
 * and, at the row's end, the agent's mark and the model it runs on among this Mate's sign-ins. An agent the Mate isn't signed in to is a warning on
 * its row, a line saying what its crewmates start on instead and a press to sign in, after which
 * the rows follow. The main press opens the Crew tab's setup filled in with the crew, to change
 * and start there. Once a crew stands it opens the crew instead, and says it is set up only when
 * the crew came from this card's press (`crewAskState`). Its height is settled from its first
 * frame: until the Mate's own crew reads, HQ's last word on it decides.
 */
import {
  CREW_SETUP_WORDS,
  crewJobLine,
  crewRoleTag,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  ProviderDriverKind,
  ScopedThreadRef,
  ServerProvider,
  ZeropsAgentId,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import type { CrewPlaces } from "@t3tools/shared/crewHome";
import { resolveZeropsProviderAvailability } from "@t3tools/client-runtime/data";
import { type CrewAskSeat, crewFromAsk } from "@t3tools/shared/crewTemplates";
import { createContext, type ReactNode, use, useMemo } from "react";

import { useServerConfigs } from "~/state/entities";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { usePanelDraws } from "../chat/conversationWatch";
import { openCrewTab, openCrewView } from "~/zerops/crew/crewTab";
import { useCrew, useMateCrew } from "~/zerops/crew/useCrew";
import { useCrewPools } from "~/zerops/crew/useCrewPools";
import { useMateOpenDrafts } from "~/zerops/useMateOpenDrafts";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { PROVIDER_ICON_BY_PROVIDER } from "../chat/providerIconUtils";
import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { List } from "../ui/list";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives";
import { crewDevHosts } from "../zerops/crew/CrewEditors.logic";
import { AskCard, AskFooter } from "./AskCard";
import { CrewRunLine } from "./CrewRunLine";
import { crewRunLineState } from "./crewRunLine.logic";
import {
  type CrewAsk,
  type CrewAskAvailability,
  type CrewAskRunsOn,
  type CrewAskStanding,
  type CrewDraftLine,
  crewAskGoalLead,
  crewAskMissing,
  crewAskMissingWords,
  crewAskPlace,
  crewAskPlaceWords,
  crewAskRunsOn,
  crewAskRunsOnWords,
  crewAskSeats,
  crewAskStanding,
  crewAskState,
  crewDraftLine,
  parseCrewAsk,
} from "./crewAsk.logic";

const NO_PROVIDERS: ReadonlyArray<ServerProvider> = [];

/** The conversation's sign-in dialog, opened on an agent; `null` where the conversation has none. */
export const CrewAskSignInContext = createContext<((agentId: ZeropsAgentId) => void) | null>(null);

/** A fence's card once its words are whole; words that set up no crew stay the code they are. */
export function CrewAskFence({
  code,
  isStreaming,
  threadRef,
  children,
}: {
  readonly code: string;
  readonly isStreaming: boolean;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly children: ReactNode;
}) {
  const ask = useMemo(() => (isStreaming ? null : parseCrewAsk(code)), [code, isStreaming]);
  // Half-written JSON is nothing to read: the card appears once the Mate finished it.
  if (isStreaming) return null;
  if (ask === null || threadRef === undefined) return children;
  return (
    // The card sits in an answer's words; it keeps its own rhythm, not the answer's paragraphs.
    <div className="chat-markdown-island my-4 max-w-[34rem]">
      <CrewAskCard ask={ask} threadRef={threadRef} />
    </div>
  );
}

function CrewAskCard({
  ask,
  threadRef,
}: {
  readonly ask: CrewAsk;
  readonly threadRef: ScopedThreadRef;
}) {
  const { environmentId } = threadRef;
  const whoLivesHere = useZeropsMate(environmentId);
  const providers = useServerConfigs().get(environmentId)?.providers ?? NO_PROVIDERS;
  const agentAuth = useZeropsAgentAuth(environmentId);
  // Which logins may run, as the model picker reads them: an installed agent signed out may not.
  const availability = useMemo(
    () =>
      resolveZeropsProviderAvailability({
        entries: providers.map((provider) => ({
          instanceId: provider.instanceId,
          driverKind: provider.driver,
        })),
        agentAuth,
      }),
    [agentAuth, providers],
  );
  const crew = useCrew(environmentId);
  // Until the Mate's own crew reads, the crew HQ holds of it, at rest.
  const projectId = useMateOfEnvironment(environmentId)?.projectId ?? null;
  const held = useMateCrew(crew.status === null ? projectId : null).status;
  const standing = crewAskStanding(
    { status: crew.status, ask: crew.snapshot?.crew?.ask },
    held,
    ask.key,
  );
  // Where its builders can work: the dev services its crew reads, and the project's dev pools.
  const pools = useCrewPools(environmentId);
  const snapshot = crew.snapshot;
  const places = useMemo(
    (): CrewPlaces | null =>
      snapshot === null || pools === undefined
        ? null
        : { devHosts: crewDevHosts(snapshot).map((host) => host.host), pools },
    [pools, snapshot],
  );
  const signIn = use(CrewAskSignInContext);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const opensCrew = usePanelDraws({ kind: "crew" });
  const draft = crewDraftLine(ask.draft, useMateOpenDrafts(mate));
  const openCrew = () => openCrewTab(threadRef, { setUp: false });
  if (snapshot?.run?.ask === ask.key) {
    const working = new Set(
      crew.view?.crewmates.filter((row) => row.working).map((row) => row.crewmate.handle),
    );
    const line = crewRunLineState({
      key: ask.key,
      run: snapshot.run,
      crew: snapshot,
      working,
      mateName: mate?.name ?? "this Mate",
    });
    if (line !== null) {
      return (
        <CrewRunLine
          faces={snapshot.crewmates.map((row) => ({ ...row, working: working.has(row.handle) }))}
          onOpen={opensCrew ? openCrew : undefined}
          state={line}
          title={ask.title}
        />
      );
    }
  }
  return (
    <CrewAskCardView
      ask={ask}
      availability={availability}
      draft={draft}
      mate={mate}
      onOpenCrew={openCrew}
      onSignIn={signIn}
      onSetUp={(seats) =>
        openCrewView(threadRef, {
          kind: "setup",
          proposed: {
            key: ask.key,
            from: { conversationId: threadRef.threadId },
            goal: ask.goal,
            seats,
            ...(ask.draft === undefined ? {} : { draft: ask.draft }),
          },
        })
      }
      places={places}
      providers={providers}
      standing={standing}
    />
  );
}

/**
 * The card as it reads the Mate, its sign-ins and its crew (`CrewAskStanding`): the crew to set up
 * while none stands, else that one does.
 */
export function CrewAskCardView({
  ask,
  mate,
  providers,
  availability,
  places,
  draft,
  standing,
  onSetUp,
  onOpenCrew,
  onSignIn,
}: {
  readonly ask: CrewAsk;
  /** The Draft its first run works in; `null` for work of its own. */
  readonly draft: CrewDraftLine | null;
  readonly mate: { readonly name: string; readonly tint: MateTintId } | undefined;
  readonly providers: ReadonlyArray<ServerProvider>;
  /** Which of them may run, by their sign-in; `undefined` where nothing gates them. */
  readonly availability: CrewAskAvailability;
  readonly standing: CrewAskStanding;
  /** Where its builders can work; `null` while unread. */
  readonly places: CrewPlaces | null;
  /** Opens the setup filled in with the crew, each crewmate on what it runs on here. */
  readonly onSetUp: (seats: ReadonlyArray<CrewAskSeat>) => void;
  readonly onOpenCrew: () => void;
  /** Opens the sign-in to an agent; `null` where none can be opened here. */
  readonly onSignIn: ((agentId: ZeropsAgentId) => void) | null;
}) {
  const name = mate?.name ?? "this Mate";
  // The crew as the setup would draw it: each crewmate's tint, stepping past the Mate's own.
  const tints = useMemo(
    () =>
      crewFromAsk({
        seats: ask.crew,
        crew: "crew",
        devHosts: [],
        ...(mate === undefined ? {} : { mateTint: mate.tint }),
      }).members.map((member) => member.tint),
    [ask, mate],
  );

  const rows = useMemo(
    () =>
      ask.crew.map((crewmate) => ({
        crewmate,
        runsOn: crewAskRunsOn(crewmate, providers, availability),
        place: crewAskPlace(crewmate, places),
      })),
    [ask, availability, places, providers],
  );
  const missing = crewAskMissing(rows);
  // One press per agent this viewer can sign this Mate in to here; the rows follow the sign-in.
  const signIns =
    onSignIn === null
      ? []
      : missing.flatMap(({ agent }) =>
          agent.agentId === undefined ? [] : [{ agentId: agent.agentId, name: agent.name }],
        );

  const state = crewAskState(standing, mate?.name);
  const live = state.kind === "waiting";

  return (
    <AskCard
      askId={`crew:${ask.key}`}
      density="full"
      footer={
        <AskFooter
          action={
            standing?.status === "applied" ? (
              <InlineButton onClick={onOpenCrew}>Open crew</InlineButton>
            ) : undefined
          }
          also={
            signIns.length === 0
              ? undefined
              : signIns.map((agent) => (
                  <Button
                    key={agent.agentId}
                    onClick={() => onSignIn?.(agent.agentId)}
                    size="sm"
                    variant="secondary"
                  >
                    {`Sign in to ${agent.name}…`}
                  </Button>
                ))
          }
          density="full"
          main={
            live
              ? {
                  label: "Set up crew…",
                  // The setup opens on the Mate's own crew, never on HQ's word for it, and on
                  // its places read, so a builder's named place is never guessed.
                  disabled: standing?.from !== "mate" || places === null || draft?.closed === true,
                  onPress: () => onSetUp(crewAskSeats(ask, providers, availability, places)),
                }
              : null
          }
          state={state}
        />
      }
      details={
        live ? (
          // Two sections, as the setup's: the goal, then who's on it.
          <div className="grid min-w-0 gap-4">
            <section className="grid min-w-0 gap-1">
              <Text render={<h3 />} variant="label">
                {CREW_SETUP_WORDS.goal}
              </Text>
              <p className="line-clamp-3 whitespace-pre-line text-body text-foreground">
                {crewAskGoalLead(ask.goal)}
              </p>
            </section>
            <section className="grid min-w-0 gap-1.5">
              <Text render={<h3 />} variant="label">
                {CREW_SETUP_WORDS.whosOnIt}
              </Text>
              <Card variant="inset">
                <List render={<ul />}>
                  {rows.map(({ crewmate, runsOn, place }, index) => {
                    const sentence = crewJobLine(crewmate.part, crewmate.name);
                    const tag = crewRoleTag(crewmate.kind, crewmate.name, sentence);
                    return (
                      // A crew ask draws these inside an answer's words (`chat-markdown-island`), as
                      // a picture ask's steps (`AskSteps`).
                      <li data-crew-ask-crewmate={crewmate.kind} data-md-li="" key={index}>
                        <Row
                          lead={<MateFace size={24} state="idle" tint={tints[index] ?? "slate"} />}
                          line={
                            place === null ? (
                              sentence
                            ) : (
                              <>
                                <span className="block">{sentence}</span>
                                {/* Its room is kept while the places read: the card never grows. */}
                                <span aria-hidden={place.kind === "unread"} className="block">
                                  {crewAskPlaceWords(place) ?? "\u00a0"}
                                </span>
                              </>
                            )
                          }
                          lineWraps
                          meta={<RunsOn runsOn={runsOn} />}
                          title={
                            <>
                              {crewmate.name}
                              {tag === null ? null : (
                                <span className="font-normal text-muted-foreground">{` · ${tag}`}</span>
                              )}
                            </>
                          }
                        />
                      </li>
                    );
                  })}
                </List>
              </Card>
            </section>
          </div>
        ) : undefined
      }
      note={live && signIns.length === 0 ? "You can change anyone before it starts." : undefined}
      kind="crew"
      label="New crew"
      line={live ? draft?.words : undefined}
      state={state.kind}
      title={ask.title}
      where={null}
      why={live && ask.why !== undefined ? { who: name, words: ask.why } : null}
    >
      {/* What Set up waits on stays in sight: an agent this Mate isn't signed in to. */}
      {live
        ? missing.map((agent) => (
            <Text data-crew-ask-missing="" key={agent.agent.driver} render={<p />} variant="note">
              {crewAskMissingWords(agent, name)}
            </Text>
          ))
        : null}
    </AskCard>
  );
}

/**
 * What a crewmate runs on, at its row's end: the agent's mark and the model and effort it sets
 * there, or, for an agent this Mate isn't signed in to, that agent's mark in a warning.
 */
function RunsOn({ runsOn }: { readonly runsOn: CrewAskRunsOn }) {
  if (runsOn.missing !== null) {
    const Mark = PROVIDER_ICON_BY_PROVIDER[runsOn.missing.driver as ProviderDriverKind];
    return (
      <Badge tone="warning">
        {Mark === undefined ? null : <Mark />}
        {runsOn.missing.agentId === undefined ? "Not available" : "Not signed in"}
      </Badge>
    );
  }
  const words = crewAskRunsOnWords(runsOn);
  if (words === null) return null;
  const driver = runsOn.login?.driver;
  const Mark =
    driver === undefined ? undefined : PROVIDER_ICON_BY_PROVIDER[driver as ProviderDriverKind];
  return (
    <span className="flex items-center gap-1.5">
      {Mark === undefined ? null : <Mark aria-hidden="true" className="size-3.5" />}
      {words}
    </span>
  );
}
