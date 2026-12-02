/**
 * A Mate's crew ask (`crew-ask` fence) as its card, and the card as the crew: who is on it, each
 * crewmate's face, name and part — a reviewer marked, a builder among several places told to be
 * placed in the setup, an agent this Mate isn't signed in to a warning with a press to sign in —
 * the defaults Start goes with on one quiet line, and *Start the crew* with Edit (the Crew tab's
 * setup, filled in) beside it. Pressed, the same card says each crewmate's copy coming, one that
 * failed with Try again (`crewCardState`); once the crew's first run this card started stands, the
 * card is that run's (`CrewRunCardView`), as a crew run ask's is. Another crew, or one HQ alone
 * names, says only that the Mate has a crew. Its height is settled from its first frame: until the
 * Mate's own crew reads, HQ's last word on it decides.
 */
import { crewMetered } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { crewPlanOf } from "~/zerops/crew/useCrewMeter";
import { crewJobLine, crewRoleTag } from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  Crewmate,
  ProviderDriverKind,
  ScopedThreadRef,
  ServerProvider,
  ZeropsAgentId,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { renderCrewHome, type CrewPlaces } from "@t3tools/shared/crewHome";
import { resolveZeropsProviderAvailability } from "@t3tools/client-runtime/data";
import { type CrewAskSeat, crewFromAsk } from "@t3tools/shared/crewTemplates";
import { createContext, type ReactNode, use, useMemo, useState } from "react";

import { useServerConfigs } from "~/state/entities";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { usePanelDraws } from "../chat/conversationWatch";
import { openCrewTab, openCrewView } from "~/zerops/crew/crewTab";
import { useCrew, useMateCrew } from "~/zerops/crew/useCrew";
import { useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useCrewPools } from "~/zerops/crew/useCrewPools";
import { useMateOpenDrafts } from "~/zerops/useMateOpenDrafts";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { PROVIDER_ICON_BY_PROVIDER } from "../chat/providerIconUtils";
import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Failure } from "../ui/failure";
import { List } from "../ui/list";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives";
import { crewDevHosts } from "../zerops/crew/CrewEditors.logic";
import { AskCard, AskFooter } from "./AskCard";
import {
  type CrewAsk,
  type CrewAskAvailability,
  type CrewAskRunsOn,
  type CrewAskStanding,
  type CrewDraftLine,
  crewAskMissing,
  crewAskMissingWords,
  crewAskPlace,
  crewAskPlaceWords,
  crewAskRunsOn,
  crewAskRunsOnWords,
  crewAskSeats,
  crewAskStanding,
  crewDraftLine,
  parseCrewAsk,
} from "./crewAsk.logic";
import {
  CREW_CARD_WORDS,
  type CrewCardRow,
  crewCardDefaults,
  crewCardRow,
  crewCardStart,
  crewCardState,
  crewPressFailedWords,
} from "./crewCard.logic";
import { CrewRunCardView, useCrewRunCard } from "./CrewRunCard";
import { crewStartRefused } from "./crewRunCard.logic";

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
    <div className="chat-markdown-island my-4">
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
  const config = useServerConfigs().get(environmentId);
  const providers = config?.providers ?? NO_PROVIDERS;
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
  // The crew's run this card started: the card is that run's once it stands.
  const {
    card: run,
    dialog,
    ...runActions
  } = useCrewRunCard({
    threadRef,
    ask: ask.key,
    proposal: null,
    draftClosed: false,
    start: {
      key: ask.key,
      from: { conversationId: threadRef.threadId },
      ...(ask.draft === undefined ? {} : { draft: ask.draft }),
      before: async () => true,
      after: null,
    },
  });
  const commands = useCrewCommand(environmentId, mate?.tint);
  // Why the last Start was refused: kept until Start is pressed again, never on a timer.
  const [refused, setRefused] = useState<string | null>(null);
  const openCrew = () => openCrewTab(threadRef, { setUp: false });
  const seatsOf = () => crewAskSeats(ask, providers, availability, places);
  const mateName = mate?.name ?? "this Mate";

  const ours = standing?.from === "mate" && standing.status === "applied" && standing.ours;
  const working = new Set(
    crew.view?.crewmates.filter((row) => row.working).map((row) => row.crewmate.handle),
  );
  const started: CrewAskStarted | null =
    !ours || snapshot === null
      ? null
      : {
          crewmates: snapshot.crewmates,
          rows: new Map(
            snapshot.crewmates.map((row) => [
              row.handle,
              crewCardRow(row, {
                working: working.has(row.handle),
                tasks: snapshot.board.tasks,
                mateName,
              }),
            ]),
          ),
        };

  const start = async () => {
    if (places === null) return;
    const plan = crewCardStart({
      ask,
      seats: seatsOf(),
      places,
      mateTint: mate?.tint,
      conversationId: threadRef.threadId,
      capabilities: config?.environment.capabilities ?? {},
    });
    if (plan.kind !== "ready") return;
    setRefused(null);
    const files = renderCrewHome(plan.definition);
    const startedNow =
      (await commands.writeFiles({ files })) && (await commands.send(plan.apply)) !== null;
    if (startedNow) return;
    setRefused(crewPressFailedWords(commands.lastFailure()));
  };

  if (run !== null)
    return (
      <>
        <CrewRunCardView {...runActions} card={run} title={ask.title} />
        {dialog}
      </>
    );
  return (
    // The proposal keeps its own width; the run's card, its lanes side by side, the answer's.
    <div className="max-w-[34rem]">
      <CrewAskCardView
        ask={ask}
        availability={availability}
        draft={draft}
        mate={mate}
        onOpenCrew={opensCrew ? openCrew : undefined}
        onSignIn={signIn}
        onEdit={(seats) =>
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
        onStart={() => void start()}
        onRetry={(handle) => void commands.send({ _tag: "rebuildCopy", handle }, `retry:${handle}`)}
        places={places}
        pressing={commands.isPending("filesPut") || commands.isPending("apply")}
        providers={providers}
        // A press refused, or a start its Draft refused after it answered: said in place.
        refused={refused ?? crewStartRefused(snapshot, ask.key)}
        standing={standing}
        started={started}
      />
    </div>
  );
}

/** The crew this card started, as the Mate's crew reads it now. */
export interface CrewAskStarted {
  readonly crewmates: ReadonlyArray<Pick<Crewmate, "handle" | "displayName" | "tint" | "kind">>;
  /** Each crewmate's row, by handle (`crewCardRow`). */
  readonly rows: ReadonlyMap<string, CrewCardRow>;
}

/**
 * The crew card as it reads the Mate, its sign-ins and its crew (`CrewAskStanding`): the crew it
 * proposes with *Start the crew* and Edit beside it; once pressed, the same card says each
 * crewmate's copy coming, then the crew set up, in its rows.
 */
export function CrewAskCardView({
  ask,
  mate,
  providers,
  availability,
  places,
  draft,
  standing,
  started,
  pressing,
  refused,
  onStart,
  onEdit,
  onRetry,
  onOpenCrew,
  onSignIn,
}: {
  readonly ask: CrewAsk;
  /** The Draft its first run works in, or that it builds on main; `null` for neither. */
  readonly draft: CrewDraftLine | null;
  readonly mate: { readonly name: string; readonly tint: MateTintId } | undefined;
  readonly providers: ReadonlyArray<ServerProvider>;
  /** Which of them may run, by their sign-in; `undefined` where nothing gates them. */
  readonly availability: CrewAskAvailability;
  readonly standing: CrewAskStanding;
  /** Where its builders can work; `null` while unread. */
  readonly places: CrewPlaces | null;
  /** The crew this card started; `null` before Start, or for a crew it did not start. */
  readonly started: CrewAskStarted | null;
  /** Start is under way: the crew home written, the press sent. */
  readonly pressing: boolean;
  /** Why the last Start was refused, in the crew's words; `null` when it was not. */
  readonly refused: string | null;
  readonly onStart: () => void;
  /** Opens the setup filled in with the crew, each crewmate on what it runs on here. */
  readonly onEdit: (seats: ReadonlyArray<CrewAskSeat>) => void;
  /** Asks again for a crewmate's copy that could not be made. */
  readonly onRetry: (handle: string) => void;
  /** The Crew tab; absent where it cannot open here. */
  readonly onOpenCrew: (() => void) | undefined;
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
  // What its run costs: money only where the logins it starts on are metered, else their plan.
  const logins = rows.flatMap(({ runsOn }) =>
    runsOn.login === null ? [] : [{ id: runsOn.login.id }],
  );
  const meter = crewMetered(
    logins.map((login) => login.id),
    providers,
  );
  // One press per agent this viewer can sign this Mate in to here; the rows follow the sign-in.
  const signIns =
    onSignIn === null
      ? []
      : missing.flatMap(({ agent }) =>
          agent.agentId === undefined ? [] : [{ agentId: agent.agentId, name: agent.name }],
        );

  const readying = [...(started?.rows.values() ?? [])].some((row) => row.readying);
  const state = crewCardState({
    standing,
    mateName: mate?.name,
    pressing,
    readying,
  });
  const live = state.kind === "waiting" || (state.kind === "working" && state.pressed !== null);
  const hasLead = ask.crew.some((crewmate) => crewmate.kind === "lead");
  // Start waits for the Mate's own crew and its places, a Draft still open, and a place for each
  // builder among several (`crewCardStart`), which Edit chooses.
  const choose = rows.some(({ place }) => place?.kind === "choose" || place?.kind === "none");
  const startable =
    standing?.from === "mate" && places !== null && draft?.closed !== true && !choose;
  const seats = () => crewAskSeats(ask, providers, availability, places);

  return (
    <AskCard
      askId={`crew:${ask.key}`}
      density="full"
      footer={
        <AskFooter
          action={
            started !== null && onOpenCrew !== undefined ? (
              <InlineButton onClick={onOpenCrew}>{CREW_CARD_WORDS.open}</InlineButton>
            ) : undefined
          }
          also={
            <>
              {signIns.map((agent) => (
                <Button
                  key={agent.agentId}
                  onClick={() => onSignIn?.(agent.agentId)}
                  size="sm"
                  variant="secondary"
                >
                  {`Sign in to ${agent.name}…`}
                </Button>
              ))}
              <Button
                // The setup opens on the Mate's own crew and its places read, so a builder's named
                // place is never guessed.
                disabled={standing?.from !== "mate" || places === null}
                onClick={() => onEdit(seats())}
                size="sm"
                variant="secondary"
              >
                {CREW_CARD_WORDS.edit}
              </Button>
            </>
          }
          density="full"
          main={
            live ? { label: CREW_CARD_WORDS.start, disabled: !startable, onPress: onStart } : null
          }
          state={state}
        />
      }
      kind="crew"
      label="New crew"
      line={live || started !== null ? draft?.words : undefined}
      note={
        live
          ? choose
            ? CREW_CARD_WORDS.chooseWhere
            : crewCardDefaults(hasLead, meter, crewPlanOf(logins, providers))
          : undefined
      }
      state={state.kind}
      title={ask.title}
      where={null}
      why={live && ask.why !== undefined ? { who: name, words: ask.why } : null}
    >
      {state.kind === "replaced" || (state.kind === "failed" && started === null) ? null : (
        <Card variant="inset">
          <List render={<ul />}>
            {(started?.crewmates ?? []).length > 0
              ? started!.crewmates.map((crewmate) => {
                  const row = started!.rows.get(crewmate.handle);
                  return (
                    <li data-crew-ask-crewmate={crewmate.kind} data-md-li="" key={crewmate.handle}>
                      <Row
                        lead={
                          <MateFace
                            size={24}
                            state={row?.tone === "working" ? "working" : "idle"}
                            tint={crewmate.tint}
                          />
                        }
                        line={
                          row === undefined ? null : row.tone === "failed" ? (
                            <Text variant="error">{row.words}</Text>
                          ) : (
                            row.words
                          )
                        }
                        lineWraps
                        meta={
                          row?.retry === true ? (
                            <InlineButton onClick={() => onRetry(crewmate.handle)}>
                              {CREW_CARD_WORDS.retry}
                            </InlineButton>
                          ) : undefined
                        }
                        title={<CrewmateTitle kind={crewmate.kind} name={crewmate.displayName} />}
                      />
                    </li>
                  );
                })
              : rows.map(({ crewmate, runsOn, place }, index) => {
                  const sentence = crewJobLine(crewmate.part, crewmate.name);
                  const where = place === null ? null : crewAskPlaceWords(place);
                  return (
                    // A crew ask draws these inside an answer's words (`chat-markdown-island`), as
                    // a picture ask's steps (`AskSteps`).
                    <li data-crew-ask-crewmate={crewmate.kind} data-md-li="" key={index}>
                      <Row
                        lead={<MateFace size={24} state="idle" tint={tints[index] ?? "slate"} />}
                        line={
                          place?.kind === "choose" || place?.kind === "none" ? (
                            <>
                              <span className="block">{sentence}</span>
                              <span className="block">{where}</span>
                            </>
                          ) : (
                            sentence
                          )
                        }
                        lineWraps
                        meta={<RunsOn runsOn={runsOn} />}
                        title={<CrewmateTitle kind={crewmate.kind} name={crewmate.name} />}
                      />
                    </li>
                  );
                })}
          </List>
        </Card>
      )}
      {/* What Start waits on stays in sight: an agent this Mate isn't signed in to. */}
      {live
        ? missing.map((agent) => (
            <Text data-crew-ask-missing="" key={agent.agent.driver} render={<p />} variant="note">
              {crewAskMissingWords(agent, name)}
            </Text>
          ))
        : null}
      {refused === null ? null : (
        <Failure cause={refused} role="alert" size="line" data-crew-ask-refused="" />
      )}
    </AskCard>
  );
}

/**
 * "Vera · Reviews": a crewmate's name and, for a reviewer or a lead not called Lead, what it
 * does; a builder is the crew's usual seat and its part says what it builds.
 */
function CrewmateTitle({ name, kind }: { readonly name: string; readonly kind: Crewmate["kind"] }) {
  const tag = kind === "writer" ? null : crewRoleTag(kind, name, "");
  return (
    <>
      {name}
      {tag === null ? null : (
        <span className="font-normal text-muted-foreground">{` · ${tag}`}</span>
      )}
    </>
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
