/**
 * An empty crewmate conversation (PRD §4.5): a crewmate fresh from its start,
 * or one whose conversation was cleared or started fresh, opens on the
 * crewmate — on the stage of the Mate's own opening (`ZeropsMateEmptyState`):
 * its face a third of the way down at the Mate's size, in its tint and shape,
 * and its name in the Mate's headline, so a switch between the Mate's empty
 * chat and a crewmate's keeps the face where it stood — both held, empty,
 * until the crew is read, never a handle standing in. Under the name, whose
 * it is, led by its Mate's small face — "Fen's lead · plans and reviews the
 * crew's work" — and under that what it is there for: its job's first line
 * whole in the person's words, as its row in the Crew tab begins it
 * (`crewJobLine`). A viewer who may change the crew writes it in place: _Edit_
 * turns the words into the field the Crew tab's job view writes them in, with
 * what a save does and Save and Cancel under it (Enter or ⌘Enter saves, Esc
 * cancels); a crewmate with no job offers _Write its job_ there instead, and
 * says nothing to anyone else. Then one quiet card, the run's tray: _Its
 * work_, what it finished, so a cleared conversation never reads as if it had
 * done nothing — the newest three, each that went in opening its review, and
 * _Show all N_ opening the rest in place — on the engine, whose board holds
 * each crewmate's newest finished work only, reading the rest through
 * `crew.taskPage` as it opens.
 *
 * Nothing here invites a message: the composer does, or says why this viewer
 * cannot. The conversation's seams stand on top, and why a later
 * conversation began with the link to the one before it, where no seam of its
 * own says so (`crewCardOrigin`) — a task card carries that line once the
 * conversation has one. What runs past the composer scrolls above it.
 */
import {
  CREW_JOB_WORDS,
  CREW_PREVIOUS_STINT_LINK,
  CREW_VIEW_WORDS,
  CREW_WHAT_CHANGED,
  CREWMATE_EMPTY_WORDS,
  crewJobLine,
  crewShowAllWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewSeam, CrewTask, EnvironmentId } from "@t3tools/contracts";
import { PenLineIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { agoWords } from "@t3tools/shared/timeWords";
import { mateFaceFor } from "@t3tools/client-runtime/data";
import type { ZeropsMateIdentity } from "../../../zerops/mateIdentities";
import { useOpenReview } from "../../../zerops/review";
import { compactSidebarTimeLabel } from "../../Sidebar.logic";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Failure } from "../../ui/failure";
import { Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { Textarea } from "../../ui/textarea";
import { MateFace } from "../primitives";
import { MATE_EMPTY_FACE_CLASS, MATE_EMPTY_HEADLINE_CLASS } from "../ZeropsMateEmptyState";
import { CrewTextButton, CrewTip } from "./CrewParts";
import {
  crewmateEmptyModel,
  readFinishedWork,
  type CrewmateWorkRow,
} from "./CrewmateEmptyState.logic";
import { CrewSeamLine } from "./CrewSeamLine";
import { CrewSeamActivity, type CrewTimeline } from "./CrewTaskCard";
import { Text } from "~/components/ui/text";

/** How much of its work the card shows before _Show all_, as the Crew tab's _In Fen's code_. */
const WORK_SHOWN = 3;

export function CrewmateEmptyState({
  crew,
  mateFace,
  environmentId,
  seams,
  bottomInset,
}: {
  /** The conversation's crew facts: whose it is, the board, why it began, what the viewer may do. */
  readonly crew: CrewTimeline;
  /** The Mate's face, as the conversation's line draws it; `null` while who lives here is not known. */
  readonly mateFace: Pick<ZeropsMateIdentity, "tint" | "shape" | "connected"> | null;
  readonly environmentId: EnvironmentId;
  readonly seams: ReadonlyArray<{
    readonly id: string;
    readonly seam: CrewSeam;
    readonly words: string;
  }>;
  /** The composer's height over the pane's foot: what scrolls past it stops above it. */
  readonly bottomInset: number;
}) {
  const { profile } = crew.crewmate;
  // Its finished work read past the engine's bounded board, once _Show all_ asks for it.
  const [older, setOlder] = useState<ReadonlyArray<CrewTask> | null>(null);
  const model =
    profile === null ? null : crewmateEmptyModel(profile, crew.tasks, crew.mateName, older);
  const readTaskPage = crew.readTaskPage;
  const readOlder =
    model === null || !model.more || readTaskPage === undefined
      ? null
      : () => {
          void readFinishedWork(readTaskPage, crew.crewmate.handle).then(setOlder);
        };
  // The crew lives in its Mate's container, and sleeps with it.
  const atRest = mateFaceFor(mateFace?.connected ?? true, undefined);
  const origin = crew.origin;
  const previous = origin?.previousThreadId ?? null;
  return (
    <div
      className="flex h-full flex-col items-center overflow-y-auto px-5 sm:px-6"
      data-zerops-surface="crewmate-empty-state"
    >
      {/* The face's place, a third of the way down, as the Mate's own opening puts
          it; the conversation's seams stand at its top. */}
      <div className="flex w-full shrink-0 basis-1/3 flex-col items-center">
        {origin === null && seams.length === 0 ? null : (
          <div className="flex w-full max-w-3xl flex-col gap-2 pt-4">
            {origin === null ? null : (
              <CrewSeamLine
                link={
                  previous === null
                    ? undefined
                    : { label: CREW_PREVIOUS_STINT_LINK, onOpen: () => crew.onOpenThread(previous) }
                }
                text={origin.text}
              />
            )}
            {seams.map((row) => (
              <CrewSeamActivity key={row.id} seam={row.seam} words={row.words} />
            ))}
          </div>
        )}
      </div>
      <div className="flex w-full shrink-0 flex-col items-center" data-crewmate-empty-lead>
        {/* Until the crew is read, its face's box and its name's line are held,
            empty — no handle stands in for the name — and it paints into them:
            a reload paints nothing it takes back. */}
        {profile === null ? (
          <>
            <div aria-hidden="true" className={MATE_EMPTY_FACE_CLASS} />
            <div
              aria-hidden="true"
              className={cn(MATE_EMPTY_HEADLINE_CLASS, "mt-6")}
              data-crewmate-name-held
            >
              {"\u00a0"}
            </div>
          </>
        ) : (
          <>
            <MateFace
              className={MATE_EMPTY_FACE_CLASS}
              size={64}
              state={atRest}
              tint={profile.tint}
            />
            <h1 className={cn(MATE_EMPTY_HEADLINE_CLASS, "mt-6")}>{profile.displayName}</h1>
          </>
        )}
        {model === null ? null : (
          <>
            <Text
              className="mt-1 flex max-w-md items-start gap-2"
              render={<p />}
              variant="description"
              data-crewmate-whose
            >
              {mateFace === null ? null : (
                <MateFace
                  className="shrink-0"
                  shape={mateFace.shape}
                  size={20}
                  state={mateFaceFor(mateFace.connected, undefined)}
                  tint={mateFace.tint}
                />
              )}
              <span>{model.whose}</span>
            </Text>
            {profile === null ? null : (
              <CrewmateJobText
                name={profile.displayName}
                onSave={crew.onSaveJob}
                written={profile.jobFirstLine}
              />
            )}
            {model.work.length === 0 ? null : (
              <Card
                className="mt-10 w-full max-w-md"
                data-crewmate-card
                render={<section />}
                variant="well"
              >
                <div className="flex flex-col px-4 py-3">
                  <CrewmateWork
                    environmentId={environmentId}
                    more={model.more}
                    onShowAll={readOlder}
                    work={model.work}
                  />
                </div>
              </Card>
            )}
          </>
        )}
      </div>
      {/* Past the composer: whatever runs this far scrolls up above it. */}
      <div aria-hidden="true" className="shrink-0" style={{ height: bottomInset }} />
    </div>
  );
}

/** A job's first line is one line: a line break typed or pasted into it reads as a space. */
const oneLine = (text: string): string => text.replace(/\s*[\r\n]+\s*/gu, " ");

/**
 * Its job under its name, and written there in place by a viewer who may change the crew
 * (`onSave`): the words as the person reads them, and in the field the job's first line as the
 * crewmate is told it, as the Crew tab's job view holds it. A save's words stand until the crew's
 * feed says the job it saved, so the page never paints the old job back over it.
 */
function CrewmateJobText({
  name,
  written,
  onSave,
}: {
  readonly name: string;
  /** The job's first line as its file says it. */
  readonly written: string;
  readonly onSave: ((line: string) => Promise<string | null>) | null;
}) {
  // The field's words while it is open; `null` while the job reads as words.
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // The line saved over `over`, the line the crew's feed said then: it stands until the feed moves.
  const [saved, setSaved] = useState<{ readonly line: string; readonly over: string } | null>(null);
  const line = saved !== null && saved.over === written ? saved.line : written;
  const shown = crewJobLine(line, name);

  const open = () => {
    setFailure(null);
    setDraft(line);
  };
  const cancel = () => {
    if (pending) return;
    setFailure(null);
    setDraft(null);
  };
  const save = async () => {
    if (draft === null || onSave === null || pending) return;
    const next = draft.trim();
    if (next === line) {
      setDraft(null);
      return;
    }
    setPending(true);
    setFailure(null);
    const refused = await onSave(next);
    setPending(false);
    if (refused !== null) {
      setFailure(refused === "" ? null : refused);
      return;
    }
    setSaved({ line: next, over: written });
    setDraft(null);
  };

  if (draft !== null && onSave !== null)
    return (
      <form
        className="mt-5 flex w-full max-w-md flex-col gap-3"
        data-crewmate-job-editing
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            // Esc leaves the field and nothing else the page would close on it.
            event.preventDefault();
            event.stopPropagation();
            cancel();
          }
        }}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Textarea
          aria-label={CREWMATE_EMPTY_WORDS.jobField}
          autoFocus
          disabled={pending}
          onChange={(event) => setDraft(oneLine(event.target.value))}
          onFocus={(event) => {
            const end = event.currentTarget.value.length;
            event.currentTarget.setSelectionRange(end, end);
          }}
          onKeyDown={(event) => {
            // One line: Enter saves it, with ⌘ or Ctrl or without.
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void save();
          }}
          placeholder={CREWMATE_EMPTY_WORDS.jobPlaceholder}
          value={draft}
        />
        <Text variant="remark">{CREW_JOB_WORDS.saveLine}</Text>
        {failure === null ? null : <Failure cause={failure} role="alert" size="line" />}
        <div className="flex items-center gap-1.5">
          <Button disabled={pending} size="sm" type="submit">
            {pending ? <Spinner size="xs" /> : null}
            {CREW_VIEW_WORDS.save}
          </Button>
          <Button disabled={pending} onClick={cancel} size="sm" type="button" variant="ghost">
            {CREW_VIEW_WORDS.cancel}
          </Button>
        </div>
      </form>
    );

  if (shown === "")
    return onSave === null ? null : (
      <div className="mt-5" data-crewmate-job-empty>
        <Button onClick={open} size="sm" variant="secondary">
          <PenLineIcon aria-hidden="true" />
          {CREWMATE_EMPTY_WORDS.writeJob}
        </Button>
      </div>
    );

  return (
    <div className="mt-5 flex w-full max-w-md flex-col items-center" data-crewmate-job>
      <p className="text-center text-body leading-5.5 text-foreground [text-wrap-style:pretty]">
        {shown}
      </p>
      {onSave === null ? null : (
        <div className="mt-2">
          <Button
            aria-label={CREWMATE_EMPTY_WORDS.editJob}
            onClick={open}
            size="xs"
            variant="ghost-muted"
          >
            <PenLineIcon aria-hidden="true" />
            {CREWMATE_EMPTY_WORDS.edit}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * _Its work_: what it finished, newest first — the newest three and _Show all
 * N_; a piece that went in opens its review, as the Crew tab's does.
 */
function CrewmateWork({
  work,
  more,
  onShowAll,
  environmentId,
}: {
  readonly work: ReadonlyArray<CrewmateWorkRow>;
  /** More of it is past the engine's board: how much is not known until it is read. */
  readonly more: boolean;
  /** Reads what is past the board as _Show all_ opens the rest; `null` where nothing is. */
  readonly onShowAll: (() => void) | null;
  readonly environmentId: EnvironmentId;
}) {
  const [all, setAll] = useState(false);
  const openReview = useOpenReview();
  const shown = all ? work : work.slice(0, WORK_SHOWN);
  return (
    <div className="flex flex-col" data-crewmate-work>
      <h2 className="font-medium text-line text-muted-foreground">{CREWMATE_EMPTY_WORDS.work}</h2>
      {/* Each line's words on the heading's edge, a pressed line's hover past it. */}
      <ul className="-mx-1.5 mt-1 flex flex-col">
        {shown.map((row) => {
          const when =
            row.at === null
              ? ""
              : compactSidebarTimeLabel(agoWords(row.at, Date.now(), { style: "compact" }) ?? "");
          // Its title, what became of it under it — whole, wrapping before it is ever cut —
          // and when, on its first line's right.
          return (
            <li key={row.taskId}>
              {row.wentIn ? (
                <CrewTip tip={CREW_WHAT_CHANGED}>
                  <Row
                    data-crewmate-work-task={row.taskId}
                    line={row.outcome}
                    lineWraps
                    meta={when}
                    pressable
                    render={
                      <button
                        onClick={(event) =>
                          openReview(
                            { kind: "crew-task", environmentId, taskId: row.taskId },
                            { from: event.currentTarget },
                          )
                        }
                        type="button"
                      />
                    }
                    size="xs"
                    title={row.title}
                  />
                </CrewTip>
              ) : (
                <Row line={row.outcome} lineWraps meta={when} size="xs" title={row.title} />
              )}
            </li>
          );
        })}
      </ul>
      {all || (work.length <= WORK_SHOWN && !more) ? null : (
        <div className="flex h-7 items-center text-line">
          <CrewTextButton
            label={crewShowAllWord(more ? null : work.length)}
            onPress={() => {
              setAll(true);
              onShowAll?.();
            }}
          />
        </div>
      )}
    </div>
  );
}
