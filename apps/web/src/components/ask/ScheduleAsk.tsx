/**
 * A Mate's schedule ask (`schedule-ask` fence) as its card: what runs each time, how often in
 * plain words, and on which project's automated Mates. Create schedule makes it through the
 * Automation section's own write; Edit… opens the Automation section's schedule form filled in
 * with it; Not now tells the Mate, in the conversation. Every state is read from its source: made,
 * from the schedules HQ lists for the project; deleted since, from HQ's record that the ask was
 * answered; Not now, from the person's message; refused, from HQ's answer to this card's press. A project with no automated Mates says so, with the press that
 * adds them; anyone but an Owner or Admin reads who can.
 */
import type { ScheduleAsk } from "@t3tools/shared/agentCards";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { HqScheduleRequest } from "@t3tools/shared/hqIntake";
import { scheduleAskNotNowWords } from "@t3tools/shared/scheduleAsks";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { useNavigate } from "@tanstack/react-router";
import { createContext, type ReactNode, use, useMemo, useState } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import type { ChatMessage } from "~/types";
import { useAddAutomatedMates } from "~/zerops/newMate";
import { scheduleAsksSetAside } from "~/zerops/scheduleAsksSetAside";
import { useAddMateOffer } from "~/zerops/useHqOffers";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { Problem } from "../settings/automationParts";
import { scheduleFormRequest, scheduleLine } from "../settings/taskSourcesSettings.logic";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Fact, Facts } from "../ui/facts";
import { Text } from "../ui/text";
import { useAutomatedMateCount } from "../zerops/projectAutomation/ProjectAutomation";
import { SourceForm, sourceFormTitle } from "../zerops/projectAutomation/TaskSourcesPage";
import { Sheet, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "../ui/sheet";
import { hostTimeZone } from "@t3tools/shared/dateWords";
import { AppSchedulesView, ScheduleDetails } from "../zerops/projectAutomation/sourceForms";
import { AskCard, AskFooter } from "./AskCard";
import type { AskState } from "./ask.logic";
import { type SchedulePress, useScheduleAsk } from "./scheduleAsk.logic";

export type { SchedulePress } from "./scheduleAsk.logic";

const NOBODY_SET_ASIDE: ReadonlySet<string> = new Set();

/** The asks of the conversation the person said Not now to (`scheduleAsksSetAside`). */
export const ScheduleAskContext = createContext<ReadonlySet<string>>(NOBODY_SET_ASIDE);

/** The conversation's Not nows; the set changes only when one does, never on each word written. */
export function useScheduleAsksSetAside(
  messages: ReadonlyArray<ChatMessage> | undefined,
): ReadonlySet<string> {
  const setAside = useMemo(() => scheduleAsksSetAside(messages ?? []), [messages]);
  const identity = [...setAside].toSorted().join("|");
  const [held, hold] = useState({ identity: "", setAside: NOBODY_SET_ASIDE });
  if (identity !== held.identity) hold({ identity, setAside });
  return identity === held.identity ? held.setAside : setAside;
}

/** The card where its fence stands in the answer (`AgentCardFence`). */
export function ScheduleAskFence({
  ask,
  threadRef,
}: {
  readonly ask: ScheduleAsk;
  readonly threadRef: ScopedThreadRef;
}) {
  return (
    // The card sits in an answer's words; it keeps its own rhythm, not the answer's paragraphs.
    <div className="chat-markdown-island my-4 max-w-[34rem]">
      <ScheduleAskCard ask={ask} threadRef={threadRef} />
    </div>
  );
}

function ScheduleAskCard({
  ask,
  threadRef,
}: {
  readonly ask: ScheduleAsk;
  readonly threadRef: ScopedThreadRef;
}) {
  const whoLivesHere = useZeropsMate(threadRef.environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const groupId = mate?.groupId ?? null;
  const { schedule } = viewerOffers(useZeropsSessionOptional());
  // Only an Owner or Admin reads an application's schedules; HQ refuses anyone else.
  const appId = schedule ? groupId : null;
  const automatedMates = useAutomatedMateCount(groupId ?? "");
  const addOffer = useAddMateOffer();
  const addAutomatedMates = useAddAutomatedMates();
  const navigate = useNavigate();
  const setAside = use(ScheduleAskContext).has(ask.key);
  const [editing, setEditing] = useState<HqScheduleRequest | null>(null);
  const [zone] = useState(hostTimeZone);
  const { request, made, press, create, controls, answeredBy } = useScheduleAsk(ask, {
    appId,
    lists: schedule,
    projectId: mate?.projectId,
    threadRef,
    zone,
  });
  if (editing?.card && editing.card !== request.card) setEditing(null);
  // A Mate HQ names a project of but no application yet is unread, not in no project.
  const project =
    mate === undefined
      ? undefined
      : groupId !== null
        ? (mate.project ?? "")
        : mate.project === undefined
          ? null
          : undefined;
  return (
    <>
      <ScheduleAskCardView
        admin={schedule}
        ask={ask}
        automatedMates={automatedMates}
        made={made}
        controls={controls}
        mate={mate?.name}
        onAddAutomatedMates={
          groupId !== null && addOffer(groupId).kind === "allowed"
            ? () => {
                addAutomatedMates(groupId);
              }
            : undefined
        }
        onCreate={create}
        onEdit={() => {
          setEditing(made === "deleted" ? scheduleFormRequest(request) : request);
        }}
        onNotNow={() => {
          // The words lead, so the conversation reads them back; anything typed goes with them.
          const drafts = useComposerDraftStore.getState();
          const typed = drafts.getComposerDraft(threadRef)?.prompt.trim() ?? "";
          const words = scheduleAskNotNowWords(ask);
          drafts.requestSend(threadRef, typed === "" ? words : `${words}\n\n${typed}`);
        }}
        onOpenAutomation={() => {
          if (groupId === null) return;
          void navigate({ to: "/group/$groupId/board", params: { groupId } });
        }}
        press={press}
        project={project}
        request={request}
        setAside={setAside}
      />
      {editing && schedule ? (
        <ScheduleFormSheet
          onClose={() => {
            setEditing(null);
          }}
        >
          <AppSchedulesView
            controls={controls}
            initial={editing}
            answeredBy={editing.card ? answeredBy : undefined}
            onAnswered={() => {
              setEditing(null);
            }}
            name={
              project === null || project === undefined || project === "" ? "This project" : project
            }
          />
        </ScheduleFormSheet>
      ) : null}
    </>
  );
}

/**
 * Edit… on a schedule ask: the Board's schedule form as a sheet over the chat (rule E), the same
 * form its Task sources page draws.
 */
export function ScheduleFormSheet({
  onClose,
  children,
}: {
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const phone = useMediaQuery("max-sm");
  return (
    <Sheet
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      open
    >
      <SheetPopup
        data-zerops-surface="schedule-ask-form"
        grab={phone}
        side={phone ? "bottom" : "right"}
      >
        <SheetHeader>
          <SheetTitle>{sourceFormTitle("schedule")}</SheetTitle>
        </SheetHeader>
        <SheetPanel>
          <SourceForm kind="schedule">{children}</SourceForm>
        </SheetPanel>
      </SheetPopup>
    </Sheet>
  );
}

/**
 * The card as it reads its sources, every read handed in. `project`: the Mate's project by name
 * (`""` where HQ has not named it), `null` for a Mate in none, `undefined` while who lives here is
 * unread. `automatedMates`: how many, `null` unread. `made`: what became of it (`ScheduleAskEnd`).
 */
export function ScheduleAskCardView({
  ask,
  request,
  mate,
  project,
  admin,
  automatedMates,
  made,
  controls,
  press,
  setAside,
  onCreate,
  onEdit,
  onNotNow,
  onOpenAutomation,
  onAddAutomatedMates,
}: {
  readonly ask: ScheduleAsk;
  readonly request: HqScheduleRequest;
  readonly mate: string | undefined;
  readonly project: string | null | undefined;
  /** An Owner or Admin: who may add a schedule. */
  readonly admin: boolean;
  readonly automatedMates: number | null;
  readonly controls: ReturnType<typeof useScheduleAsk>["controls"];
  readonly made: ReturnType<typeof useScheduleAsk>["made"];
  readonly press: SchedulePress;
  readonly setAside: boolean;
  readonly onCreate: () => void;
  readonly onEdit: () => void;
  readonly onNotNow: () => void;
  readonly onOpenAutomation: () => void;
  /** Opens Add automated Mates over the conversation; absent where the person may not add them. */
  readonly onAddAutomatedMates: (() => void) | undefined;
}) {
  const name = mate ?? "This Mate";
  const named = typeof project === "string" && project !== "" ? project : undefined;
  const noMates = automatedMates === 0;
  const state: AskState =
    made === "deleted"
      ? { kind: "notNow", words: "Schedule deleted" }
      : made === "created"
        ? { kind: "done", words: "Schedule created", told: null }
        : made !== null && made !== undefined
          ? { kind: "done", words: null, told: null }
          : setAside
            ? { kind: "notNow", words: "Not now" }
            : project === null
              ? {
                  kind: "failed",
                  words: `${name} is in no project, so no automated Mates can run this.`,
                }
              : !admin
                ? {
                    kind: "othersToAnswer",
                    words: `Only an Owner or Admin can add a schedule to ${named ?? "this project"}.`,
                  }
                : press.kind === "refused"
                  ? { kind: "failed", words: press.words }
                  : press.kind === "working"
                    ? { kind: "working", words: "Creating…", pressed: "main" }
                    : { kind: "waiting" };
  const live =
    state.kind === "waiting" ||
    state.kind === "working" ||
    state.kind === "othersToAnswer" ||
    (state.kind === "failed" && press.kind === "refused");
  const unread = project === undefined || automatedMates === null || made === null;
  const main =
    state.kind !== "waiting" && state.kind !== "working"
      ? null
      : noMates
        ? onAddAutomatedMates === undefined
          ? null
          : { label: "Add automated Mates…", onPress: onAddAutomatedMates }
        : { label: "Create schedule", disabled: unread, onPress: onCreate };

  return (
    <AskCard
      askId={`schedule:${ask.key}`}
      onNotNow={state.kind === "waiting" ? onNotNow : undefined}
      footer={
        <AskFooter
          action={
            made === "created" ? undefined : made === "deleted" ? (
              admin ? (
                <Button onClick={onEdit} size="md" variant="secondary">
                  Set up again…
                </Button>
              ) : undefined
            ) : state.kind === "done" ? (
              <InlineButton onClick={onOpenAutomation}>Open in Automation</InlineButton>
            ) : state.kind === "failed" && press.kind === "refused" ? (
              <Button onClick={onEdit} size="md" variant="secondary">
                Edit…
              </Button>
            ) : undefined
          }
          also={
            noMates || state.kind !== "waiting" ? undefined : (
              <Button
                className="@max-md:flex-1"
                disabled={unread}
                onClick={onEdit}
                size="md"
                variant="secondary"
              >
                Edit…
              </Button>
            )
          }
          main={main}
          state={state}
        />
      }
      kind="schedule"
      state={state.kind}
      // A name the person gave the schedule since is the one they know it by.
      title={made && typeof made === "object" && made.name !== ask.name ? made.name : ask.title}
      where={named === undefined ? null : { scope: "project", detail: named }}
      why={live && ask.why !== undefined ? { who: name, words: ask.why } : null}
    >
      {made && typeof made === "object" ? (
        <>
          <ScheduleDetails schedule={made} controls={controls} />
          {controls.read.action.verb === "schedule-adopt" && <Problem read={controls.read} />}
        </>
      ) : live ? (
        <div className="mt-1 grid min-w-0 gap-4">
          <section className="grid min-w-0 gap-1">
            <Text render={<h3 />} variant="label">
              Each time
            </Text>
            <p className="line-clamp-4 whitespace-pre-line text-body text-foreground">
              {ask.brief}
            </p>
          </section>
          <Card size="sm" variant="inset">
            <Facts>
              <Fact label="Repeats">{scheduleLine(request.rule)}</Fact>
              <Fact label="Runs on">{`${named ?? "The project"}'s automated Mates`}</Fact>
              <Fact label="Named">{ask.name}</Fact>
            </Facts>
          </Card>
          {noMates && state.kind === "waiting" ? (
            <Text data-schedule-ask-no-mates="" render={<p />} variant="note">
              {`${named ?? "The project"} has no automated Mates yet, so nothing would run it.`}
            </Text>
          ) : null}
        </div>
      ) : null}
    </AskCard>
  );
}
