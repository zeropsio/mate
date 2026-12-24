/**
 * Reads ahead the few conversations the person most likely opens next
 * (`conversationsAhead.logic.ts`), and the one whose row they rest on, so a press finds the words
 * in memory. It draws nothing.
 */
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  appDeliveriesDemand,
  followTakenRights,
  hqMateAddressAtom,
  mateAttentionAtom,
  mateDetailDemand,
  mateDetailOwner,
  mateEngineHostAtom,
  projectServicesDemand,
  shownHqNavigationAtom,
  shownHqPersonFactsAtom,
  shownMateVisibilityAtom,
} from "@t3tools/client-runtime/data";
import type { AccountEnvironments } from "@t3tools/client-runtime/data/accountRuntime";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import * as Option from "effect/Option";
import { AsyncResult, Atom, type AtomRegistry } from "effect/reactivity";
import { useContext, useEffect, useMemo, useState } from "react";

import { tellAheadStart } from "./aheadStart";
import { useWarmTimelineAsk } from "./warmTimeline";
import { environmentThreadHeldAtom, environmentThreadStateAtom } from "../state/threads";
import { hqMainChatsAtom } from "../state/zerops";
import { useOpenMate } from "../threadRoutes";
import { useAccountDataOptional, type AccountData } from "./accountData";
import { useAccountEnvironments } from "./accountEnvironments";
import { useTabShown } from "./browserSignals";
import {
  likelyConversations,
  makeConversationsAhead,
  type AheadConversation,
  type AheadRead,
} from "./conversationsAhead.logic";
import { useMatesOpened } from "./matesOpened";
import { useNowMs } from "./useNowMs";

/** How long the page is left alone after its own words stand. */
const QUIET_AFTER_MS = 1_000;
/** The longest one read holds the Mate's connection. */
const READ_DEADLINE_MS = 10_000;
/** What the closed cards of the runs just read still ask for, once the conversation is live. */
const READ_REST_MS = 1_000;

/** The Mates whose conversation the person may open now, asking nothing of any Mate. */
const openableMates = Atom.family((opened: string) => {
  const lately = opened.split(",");
  return Atom.make((get): ReadonlyArray<AheadConversation> => {
    const facts = get(shownHqPersonFactsAtom);
    return Object.entries(get(hqMainChatsAtom)).flatMap(([projectId, { chat }]) => {
      const mine = facts[projectId]?.mine === true;
      if (chat === undefined || (!mine && !lately.includes(projectId))) return [];
      if (!mayRead(get, projectId)) return [];
      const { attention, unseen } = get(mateAttentionAtom(projectId));
      return [
        {
          key: scopedThreadKey(chat),
          projectId,
          mine,
          waits: (attention?.waiting ?? 0) > 0 || (unseen ?? 0) > 0,
          said: JSON.stringify([attention?.results[0] ?? null, attention?.questions[0] ?? null]),
        },
      ];
    });
  }).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:conversations-ahead"));
});

/** Up and open to the person by HQ's word: a Mate asleep is never read ahead, so never woken. */
const mayRead = (get: <A>(atom: Atom.Atom<A>) => A, projectId: string): boolean =>
  get(shownMateVisibilityAtom(projectId)) === "open" && get(hqMateAddressAtom(projectId)) !== null;

/**
 * What the results of the Mate's runs draw from besides its words — its application's detail at HQ,
 * its own services — so none of it holds the words back at the press.
 */
function readBeside(
  registry: AtomRegistry.AtomRegistry,
  readDetail: AccountData["readDetail"],
  key: string,
): Promise<unknown> {
  const mate = projectOfChat(registry, key);
  const app = registry
    .get(shownHqNavigationAtom)
    .structure?.apps.find(({ projects }) => projects.some(({ projectId }) => projectId === mate));
  if (mate === undefined || app === undefined) return Promise.resolve();
  return Promise.all([
    readDetail({ family: "hqAppDetail", ownerId: app.id }),
    readDetail(appDeliveriesDemand(app.id)),
    readDetail(mateDetailDemand(mateDetailOwner(mate, app.id))),
    readDetail(projectServicesDemand(mate)),
  ]);
}

const projectOfChat = (registry: AtomRegistry.AtomRegistry, key: string): string | undefined =>
  Object.entries(registry.get(hqMainChatsAtom)).find(
    ([, { chat }]) => chat !== undefined && scopedThreadKey(chat) === key,
  )?.[0];

function readConversation(
  registry: AtomRegistry.AtomRegistry,
  environments: AccountEnvironments,
  key: string,
): AheadRead {
  const ref = parseScopedThreadKey(key);
  if (ref === null) return { done: Promise.resolve(false), stop: () => undefined };
  let stop = () => undefined as void;
  const done = new Promise<boolean>((resolve) => {
    const letGo = environments.holdAhead(ref.environmentId);
    let rest: number | undefined;
    const end = (brought: boolean) => {
      window.clearTimeout(deadline);
      window.clearTimeout(rest);
      unsubscribe();
      letGo();
      resolve(brought);
    };
    const deadline = window.setTimeout(() => end(false), READ_DEADLINE_MS);
    const unsubscribe = registry.subscribe(
      environmentThreadStateAtom(ref.environmentId, ref.threadId),
      (result) => {
        const live = Option.match(AsyncResult.value(result), {
          onNone: () => false,
          onSome: ({ status }) => status === "live",
        });
        if (live) rest ??= window.setTimeout(() => end(true), READ_REST_MS);
      },
      { immediate: true },
    );
    stop = () => end(false);
  });
  return { done, stop: () => stop() };
}

/** Not offline, and not where the person asked their device to save data. */
const mayFetchAhead = (): boolean =>
  navigator.onLine !== false &&
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData !== true;

/** Whether the page has stood quiet and seen, its own conversation's words in it. */
function useQuiet(openKey: string | null, standing: boolean): boolean {
  const shown = useTabShown();
  const [quietAt, setQuietAt] = useState<string | null>(null);
  const place = openKey ?? "";
  useEffect(() => {
    if (!shown || !standing) return;
    let idle: number | undefined;
    const timer = window.setTimeout(() => {
      const then = () => setQuietAt(place);
      if (typeof window.requestIdleCallback === "function")
        idle = window.requestIdleCallback(then, { timeout: 2_000 });
      else then();
    }, QUIET_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      setQuietAt(null);
    };
  }, [place, shown, standing]);
  return shown && standing && quietAt === place;
}

const HELD = Atom.make(true);

export function ConversationsAhead() {
  const registry = useContext(RegistryContext);
  const environments = useAccountEnvironments();
  const readDetail = useAccountDataOptional()?.readDetail;
  const { threadRef, draftId, resolving } = useOpenMate();
  const openKey = threadRef === null || draftId !== null ? null : scopedThreadKey(threadRef);
  const openHeld = useAtomValue(
    openKey === null || threadRef === null
      ? HELD
      : environmentThreadHeldAtom(threadRef.environmentId, threadRef.threadId),
  );
  const menuRead = useAtomValue(shownHqNavigationAtom).read === "read";
  const opened = useMatesOpened();
  const mates = useAtomValue(openableMates(opened.join(",")));
  const asked = useWarmTimelineAsk();
  const quiet = useQuiet(openKey, menuRead && !resolving && openHeld);

  const minute = useNowMs(quiet);

  const ahead = useMemo(
    () =>
      environments === null
        ? null
        : makeConversationsAhead({
            now: () => performance.now(),
            held: (key) => {
              const ref = parseScopedThreadKey(key);
              return (
                ref !== null &&
                registry.get(environmentThreadHeldAtom(ref.environmentId, ref.threadId))
              );
            },
            read: (key) => {
              if (readDetail !== undefined) void readBeside(registry, readDetail, key);
              return readConversation(registry, environments, key);
            },
            started: (start) => tellAheadStart(registry, start),
          }),
    [environments, readDetail, registry],
  );
  useEffect(() => () => ahead?.close(), [ahead]);
  useEffect(() => {
    if (ahead === null) return;
    const onScreen = mates.find(({ key }) => key === openKey);
    if (onScreen !== undefined) ahead.onScreen(onScreen.key, onScreen.said);
    const likely = likelyConversations(
      mates.filter(({ key }) => key !== openKey),
      opened,
    );
    const fetches = mayFetchAhead();
    ahead.see(likely, quiet && fetches);
    // Where nothing is fetched ahead, the first quiet moment names no read.
    if (quiet && !fetches) ahead.see([], true);
    // Each minute what waited on time is looked at again.
  }, [ahead, mates, minute, openKey, opened, quiet]);
  useEffect(() => {
    if (ahead === null || asked === null || asked === openKey) return;
    const rested = projectOfChat(registry, asked);
    if (rested !== undefined && mayRead(registry.get.bind(registry), rested)) ahead.intend(asked);
    // The rest is one moment: opening another conversation asks nothing again.
  }, [ahead, asked, registry]);
  useEffect(
    () =>
      followTakenRights(registry, (environmentId) => {
        registry
          .get(mateEngineHostAtom)
          ?.conversations.denied(environmentId, "You no longer have access to this Mate.");
      }),
    [registry],
  );
  return null;
}
