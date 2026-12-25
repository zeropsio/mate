/**
 * The Mate asks where the code of the repository it started from is kept, on the ask card: the
 * question, the agent's why, and the two ways as its choices — on GitHub, the sheet that mounts it
 * through the organization's GitHub app, or in Mate, GitHub only followed. Both are answers, so
 * there is no Not now. A repository outside GitHub is only kept in Mate. Closing the sheet before
 * HQ mounts it leaves the ask open. Answered, its line says where the code is kept, who picked and
 * when, folded to its question and that line, with a small line saying the project's Code settings change it (Karel 12-20 16:55). Props only: the container reads the engine's record and HQ, and tells the engine the pick.
 */
import { useRouter } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";

import type { AskState } from "../../ask/ask.logic";
import { AskCard, AskFooter } from "../../ask/AskCard";
import { Button, InlineButton } from "../../ui/button";
import { Dialog, DialogPopup } from "../../ui/dialog";
import { githubName } from "@t3tools/client-runtime/zerops/repoState";
import { appBasePath } from "~/basePath";
import { codeTabLocation } from "../../settingsNext/settingsNext.logic";
import { OriginGithubSheet, type OriginGithubProps } from "./OriginGithubSheet";
import { originAskQuestion } from "@t3tools/shared/askWords";
import {
  type OriginAskSaid,
  originAskSubject,
  originKeptWords,
  originNotConnected,
  originMountStep,
  originSheetMark,
} from "./originAsk.logic";
import { takeOriginReturn } from "../github/githubReturn";
import { type OriginTripPick, takeOriginTrip } from "../github/githubTripPress";
import {
  type OriginAppReach,
  type OriginVisibility,
  originAskDetails,
  originMemberWords,
} from "./originVisibility";
import type { OriginAskActivityPayload } from "@t3tools/client-runtime/data";
import { Text } from "~/components/ui/text";

export interface OriginAskCardProps {
  readonly ask: Pick<OriginAskActivityPayload, "url" | "repo" | "reason" | "ref">;
  /** The card's state, from the engine's record and HQ (`originAskState`). */
  readonly state: AskState;
  readonly mateName: string;
  /**
   * Keeping the code on GitHub, as HQ answers it for the Mate's application; `undefined` while
   * HQ has not placed the Mate, and the GitHub way waits.
   */
  readonly github: OriginGithubProps | undefined;
  /** HQ leaves connecting GitHub to an Owner or Admin: a member is offered only keeping in Mate. */
  readonly member?: boolean;
  /** Whether HQ lets the person bring the code into Mate: not one who only reads the project. */
  readonly keeps?: boolean;
  /** Its presses are HQ's: an Owner or Admin answers from a conversation they only read. */
  readonly readerPresses?: boolean;
  /** Tells the engine the pick; `null` once it took it, else why not. */
  readonly onAnswer: (outcome: OriginAskSaid) => Promise<string | null>;
  /** Whether GitHub shows the repository to anyone: a private one is given access on GitHub. */
  readonly visibility?: OriginVisibility | undefined;
  /** Whether the organization's GitHub apps reach the repository now (`originAppReach`). */
  readonly reach?: OriginAppReach | undefined;
  /** The sheet opened or closed: what it reads is asked only while it is open. */
  readonly onSheet?: ((open: boolean) => void) | undefined;
  /** The application whose Code settings change the answer, named under the answered line; `undefined` while HQ has not placed the Mate. */
  readonly settings?: string | undefined;
  /** Whether HQ lets this person change the answer: a member reads who can, never a way to a page that offers them nothing. */
  readonly changeable?: boolean;
  /** What the Mate was not told: why, and the press that tells it again. */
  readonly untold?: { readonly words: string; readonly onAgain: () => void } | undefined;
  /** Why HQ did not bring the code into Mate (`originNotBrought`): the card's answers choose again. */
  readonly notBrought?: string | null | undefined;
}

export function OriginAskCard({
  ask,
  state,
  mateName,
  github,
  member = false,
  keeps = true,
  readerPresses = false,
  onAnswer,
  visibility = "unknown",
  reach = "unknown",
  onSheet,
  settings,
  changeable = true,
  untold,
  notBrought,
}: OriginAskCardProps) {
  // Open on the way back from HQ's trip to GitHub, which left from this card's sheet, with what
  // GitHub answered; the address is cleaned of the return as it is read.
  const [back] = useState(() =>
    state.kind === "done" || state.kind === "replaced"
      ? null
      : takeOriginReturn(originSheetMark(ask.url)),
  );
  // The trip was pressed in this tab: the sheet carries the pick out by itself (D1).
  const [carried] = useState(() =>
    back === null ? null : takeOriginTrip(originSheetMark(ask.url)),
  );
  const [sheet, setSheet] = useState(back !== null);
  // What the sheet is open for: on GitHub, or in Mate for a private repository the app must see first.
  const [pick, setPick] = useState<OriginTripPick>(carried ?? "connected");
  useEffect(() => {
    onSheet?.(sheet);
  }, [onSheet, sheet]);
  const [refusal, setRefusal] = useState<string | null>(null);
  const answer = async (outcome: OriginAskSaid) => {
    setRefusal(null);
    setRefusal(await onAnswer(outcome));
  };
  const repository = githubName(ask.url);
  const waiting = state.kind === "waiting";
  const kept = originKeptWords(state);
  // What each choice means, as far as GitHub and the organization's GitHub app say.
  const details = originAskDetails({
    url: ask.url,
    mateName,
    visibility,
    reach,
  });
  // Reached, and HQ lets the person connect: the sheet's own step, said on the card (D3).
  const step =
    github !== undefined && reach === "reached" && github.mountable === true && waiting
      ? originMountStep({ ...github, ask })
      : null;
  const ready = step?.kind === "ready" ? step : null;
  const [connecting, setConnecting] = useState(false);
  const pressed = github?.press;
  const connectingNow = connecting || pressed?.kind === "working";
  const connect = async (repository: string, appId: number) => {
    if (github === undefined) return;
    setConnecting(true);
    setRefusal(null);
    setRefusal(await github.onMount(repository, appId));
    setConnecting(false);
  };
  const pressWords =
    pressed?.kind === "refused" || pressed?.kind === "unconfirmed" ? pressed.words : null;
  const said = refusal ?? pressWords ?? (waiting ? (notBrought ?? null) : null);
  // A step the card says, which no trip changes.
  const stops =
    step !== null && CARD_STOPS.has(step.kind) && step.words !== null ? step.words : null;
  // A private repository the app can't reach yet HQ can't read: the press first lets the app see
  // it on GitHub, and back here the sheet keeps the code in Mate by itself (D7).
  // A member is never sent to GitHub to give the app access: HQ answers their press.
  const byMember = member && waiting && repository !== null;
  const inMate = {
    label: "Keep the code in Mate",
    onPress: () => {
      if (byMember || details.inMate || github === undefined) void answer("declined");
      else {
        setPick("declined");
        setSheet(true);
      }
    },
    disabled: byMember ? !keeps : !details.inMate && github === undefined,
  };

  // The sheet outlives the card's answer: HQ's mount answers on GitHub, and the sheet goes on to
  // say what GitHub still lets through, so it stands at one place whatever the card draws.
  return (
    <>
      <div data-origin-request={ask.url} data-origin-request-face={state.kind}>
        <AskCard
          askId={ask.url}
          footer={
            kept !== null ? null : (
              <AskFooter
                also={
                  repository === null || byMember ? undefined : (
                    <Button
                      className="@max-md:flex-1"
                      disabled={inMate.disabled}
                      onClick={inMate.onPress}
                      size="md"
                      variant="secondary"
                    >
                      {inMate.label}
                    </Button>
                  )
                }
                main={
                  repository === null || byMember
                    ? inMate
                    : ready !== null
                      ? {
                          label: connectingNow ? "Connecting…" : "Keep the code on GitHub",
                          onPress: () => void connect(ready.repository, ready.appId),
                          disabled: connectingNow,
                        }
                      : {
                          label: "Keep the code on GitHub",
                          onPress: () => {
                            setPick("connected");
                            setSheet(true);
                          },
                          disabled:
                            github === undefined ||
                            step?.kind === "archived" ||
                            step?.kind === "used",
                        }
                }
                readerPresses={readerPresses}
                state={state}
              />
            )
          }
          // What each choice means, one press away while it waits.
          details={
            waiting && visibility !== "hidden" && ready === null && !byMember ? (
              <Text render={<p />} variant="description">
                {details.words}
              </Text>
            ) : undefined
          }
          kind="origin"
          readerPresses={readerPresses}
          state={state.kind}
          // Answered, the card folds to one row: the repository, where its code is kept, who and when.
          title={
            kept === null ? originAskQuestion(ask.url, ask.ref) : originAskSubject(ask.url, ask.ref)
          }
          titleAfter={
            kept === null ? undefined : (
              <span className="font-normal text-muted-foreground" data-origin-kept="">
                {/* A row that wraps keeps its dot at the line's end. */}
                {"\u00a0· "}
                {kept.replaceAll(" · ", "\u00a0· ")}
                {settings === undefined ? null : (
                  <>
                    {"\u00a0· "}
                    {changeable ? (
                      <ChangeInSettings appId={settings} connect={originNotConnected(kept)} />
                    ) : (
                      "An Owner or Admin can change it"
                    )}
                  </>
                )}
              </span>
            )
          }
          where={{ scope: "mate", detail: null }}
          // The why served the ask: answered, it is gone.
          why={
            ask.reason === null || state.kind === "done"
              ? null
              : { who: mateName, words: ask.reason }
          }
        >
          {byMember && !(visibility === "hidden" && said !== null) ? (
            <Text data-origin-member="" render={<p />} variant="description">
              {originMemberWords({
                url: ask.url,
                mateName,
                organization: github?.organization,
                visibility,
                keeps,
              })}
            </Text>
          ) : null}
          {waiting && visibility === "hidden" && ready === null && !byMember ? (
            <Text data-origin-private="" render={<p />} variant="description">
              {details.words}
            </Text>
          ) : null}
          {ready === null ? null : (
            <Text data-origin-ready="" render={<p />} variant="description">
              On GitHub: one press connects {ready.repository}, and {mateName} pushes its branches
              there; merges land on {ready.branch}. In Mate: {mateName} brings {ready.branch} in and
              only reads {ready.repository}.
            </Text>
          )}
          {stops === null ? null : (
            <Text data-origin-stop={step?.kind} render={<p />} variant="description">
              {stops.cause}
              {stops.next === undefined ? "" : ` ${stops.next}`}
            </Text>
          )}
          {untold === undefined ? null : (
            <div className="grid justify-items-start gap-2">
              <Text
                className="flex items-start gap-1.5"
                render={<p />}
                variant="error"
                role="alert"
              >
                <CircleAlertIcon aria-hidden="true" className="mt-1 size-3.5 shrink-0" />
                {untold.words}
              </Text>
              <Button onClick={untold.onAgain} size="sm" variant="secondary">
                {`Tell ${mateName} again`}
              </Button>
            </div>
          )}
          {said === null ? null : <Refusal words={said} />}
        </AskCard>
      </div>
      {github === undefined ? null : (
        <Dialog onOpenChange={setSheet} open={sheet}>
          <DialogPopup className="max-w-lg" data-origin-github-sheet="">
            <OriginGithubSheet
              {...github}
              ask={ask}
              mateName={mateName}
              onClose={() => setSheet(false)}
              returned={back?.github ?? null}
              carry={carried !== null}
              onKeep={() => onAnswer("declined")}
              pick={pick}
            />
          </DialogPopup>
        </Dialog>
      )}
    </>
  );
}

/** Steps the card says itself once the app reaches the repository: no trip changes them here. */
const CARD_STOPS: ReadonlySet<string> = new Set(["archived", "used", "unsealed", "suspended"]);

/** Where an answered card's choice is changed later: the project's Code settings, one small line. */
function ChangeInSettings({
  appId,
  connect,
}: {
  readonly appId: string;
  /** The pick on GitHub HQ holds no mount of: the way on is connecting it there. */
  readonly connect: boolean;
}) {
  // Without a router (a design page) it is a plain address; with one, a plain click is the app's own navigation.
  const router = useRouter({ warn: false });
  const at = codeTabLocation(appId);
  const href = `${appBasePath()}/group/${encodeURIComponent(appId)}/settings?tab=code`;
  return (
    <span data-origin-settings="">
      <InlineButton
        className="inline whitespace-normal"
        render={
          <a
            href={href}
            onClick={(event) => {
              if (
                router === undefined ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              void router.navigate(at);
            }}
          />
        }
      >
        {connect ? "Connect it in Code settings" : "Change in Code settings"}
      </InlineButton>
    </span>
  );
}

function Refusal({ words }: { readonly words: string }) {
  return (
    <Text className="flex items-center gap-1.5" render={<p />} variant="error" role="alert">
      <CircleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />
      {words}
    </Text>
  );
}
