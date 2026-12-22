/**
 * The Persona page: how a Mate works and talks in every chat. Its persona, where it came from and
 * its text, then the templates to start from, from Zerops and from the organization. Every
 * persona passes through the editor before the Mate takes it: a template opens there on its text,
 * so it can be changed first, and writing one's own opens it empty.
 *
 * `PersonaPanelBody` draws the page's model (`PersonaPanel.logic.ts`) and reports what the person
 * does; `PersonaPanel` feeds it from the Mate's settings and HQ and writes through the Mate's one
 * persona writer (`useWriteMatePersona`), so what it shows is always what the Mate shows.
 */
import type { EnvironmentId, MatePersona } from "@t3tools/contracts";
import { MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH } from "@t3tools/contracts";
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import { mateFeedReadsAtom } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  Building2Icon,
  DramaIcon,
  EllipsisIcon,
  PenLineIcon,
  type LucideIcon,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { RightPanelPageEdge } from "~/components/RightPanelPage";
import { useEnvironment } from "~/state/environments";
import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";
import { askConfirm } from "~/confirmDialog";
import { cn } from "~/lib/utils";
import { serverEnvironment } from "~/state/server";
import { useOrgPersonaTemplates } from "~/zerops/usePersonaTemplates";

import { Badge } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Row } from "../ui/row";
import { ScrollArea } from "../ui/scroll-area";
import { SectionHeader } from "../ui/section";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import {
  PERSONA_WORDS,
  mateIn,
  mateLeads,
  personaEditorOpening,
  personaFromOpening,
  personaInstructionsCount,
  personaLeavesTemplate,
  personaPage,
  savingReplacesKept,
  type MateName,
  type PersonaDraft,
  type PersonaDraftErrors,
  type PersonaEditorOpening,
  type PersonaEditorStart,
  type PersonaGroupNote,
  type PersonaPageInput,
  type PersonaPageModel,
  type PersonaSummary,
  type PersonaTemplateRow,
} from "./PersonaPanel.logic";
import { personaIcon } from "./personaIcon";
import { usePersonaTemplateSave, type TemplateSaveNotice } from "./usePersonaTemplateSave";
import {
  useWriteMatePersona,
  useWriteWrittenPersona,
  type PersonaWrite,
  type WrittenPersonaWrite,
} from "./useWriteMatePersona";

const PERSONA_PAGE_WORDS = {
  none: "No persona",
  noneLine: (mate: MateName) => `${mateLeads(mate)} works its own way.`,
  edit: "Edit",
  more: (name: string) => `More for ${name}`,
  remove: "Remove",
  removePersona: "Remove persona",
  removeAsk: (name: string, mate: MateName) =>
    `Remove ${name}? ${mateLeads(mate)} goes back to its own way.`,
  keep: "Keep",
  showAll: "Show all",
  showLess: "Show less",
  appliesNext: (mate: MateName) => `${mateLeads(mate)}'s chats follow it from their next message.`,
  newer: (name: string) => `${name} has a newer version.`,
  seeNewer: "See it",
  newerLine: "The template's newer version. Change it if you like before you use it.",
  inUseMark: "In use",
  writeOwn: "Write your own",
  back: "Back",
  manage: "Manage templates",
  noOrgTemplatesLine: (org: string | null, mayWrite: boolean) => {
    const whose = org ?? "your organization";
    // The name stays mid-sentence: "Acme s.r.o." ends in its own full stop.
    return mayWrite
      ? `Every Mate in ${whose} can start from the templates you add.`
      : `Owners and Admins of ${whose} add templates for every Mate.`;
  },
  name: "Name",
  instructions: "Instructions",
  namePlaceholder: "e.g. Terse",
  instructionsPlaceholder: (mate: MateName) =>
    `How ${mateIn(mate)} works with you and what it focuses on, in your words.`,
  leaves: (mate: MateName) =>
    `Changed, so it becomes ${mateIn(mate)}'s own: the template's newer versions won't be offered.`,
  cancel: "Cancel",
  saveAsOrg: (org: string | null) =>
    org === null ? "Save as your organization's template" : `Save as ${org}'s template`,
  replacesKept: (name: string, mate: MateName) =>
    `Saving it replaces “${name}”, the text ${mateIn(mate)} keeps.`,
  delete: "Delete…",
  deleteAsk: (name: string) => `Delete “${name}”?`,
  deleteConfirm: "Delete",
  checkAgain: "Check again",
  savingAsOrg: (org: string | null) =>
    org === null ? "Saving to your organization's templates…" : `Saving to ${org}'s templates…`,
  savedAsOrg: (org: string | null) =>
    org === null ? "Saved to your organization's templates." : `Saved to ${org}'s templates.`,
  tryAgain: "Try again",
  readAgain: "Try again",
  writeFailed: "Couldn't save the persona:",
  deleteFailed: "Couldn't delete the persona:",
  unanswered: (mate: MateName) => `${mateLeads(mate)} is not answering.`,
} as const;

/**
 * Where the page stands: the conversation's side panel, under its head, or Mate Settings' column
 * under the Mate, with a head of its own (as Tools does).
 */
export type PersonaPresentation = "panel" | "page";

export function PersonaPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly mate: MateName;
  /** Choosing and editing it are its operator's (`mateReach`): anyone else reads it. */
  readonly writable: boolean;
  readonly presentation: PersonaPresentation;
}) {
  const { environmentId, mate } = props;
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const feeds = useAtomValue(mateFeedReadsAtom);
  const connection = useEnvironment(environmentId)?.connection.phase;
  const org = useOrgPersonaTemplates();
  const templates = usePersonaTemplateSave();
  const navigate = useNavigate();
  const writePersona = useWriteMatePersona(environmentId, mate);
  const writeWrittenPersona = useWriteWrittenPersona(environmentId, mate);
  // A write of the Mate's persona ends what Save as a template said about the one before.
  const settled = () => {
    if (templates.notice?.kind !== "pending") templates.clear();
  };
  const write: PersonaWrite = async (next) => {
    settled();
    const failure = await writePersona(next);
    return failure === null ? null : `${PERSONA_PAGE_WORDS.writeFailed} ${failure}`;
  };
  const writeWritten: WrittenPersonaWrite = async (next) => {
    settled();
    const failure = await writeWrittenPersona(next);
    return failure === null ? null : `${PERSONA_PAGE_WORDS.deleteFailed} ${failure}`;
  };
  return (
    <PersonaPanelBody
      mate={mate}
      onManageTemplates={() => void navigate({ to: "/settings/personas" })}
      onReadOrgAgain={org.retry}
      onReadMateAgain={() => feeds?.retry({ family: "mateServerConfig", environmentId, input: {} })}
      presentation={props.presentation}
      unanswered={connection === "offline" || connection === "error"}
      onSaveAsOrg={templates.save}
      org={org}
      orgSave={templates.notice}
      reading={
        settings === null ? null : { persona: settings.persona, written: settings.writtenPersona }
      }
      writable={props.writable}
      write={write}
      writeWritten={writeWritten}
    />
  );
}

/** Which press a write came from: its pending mark and its failure stand at that press. */
type PersonaAction = "remove" | "save" | "delete";

interface PersonaFailure {
  readonly action: PersonaAction;
  readonly message: string;
  readonly retry: () => void;
}

/** The list of templates, or the editor open on one of them, on the persona or on nothing. */
type PersonaView =
  | { readonly kind: "list" }
  | {
      readonly kind: "editor";
      readonly start: PersonaEditorStart;
      /** What it opened on, held as it stood then: a change from elsewhere never swaps it. */
      readonly opening: PersonaEditorOpening;
      /** Each opening drafts afresh. */
      readonly session: number;
      /** The template tile it opened from, which takes focus back when it closes. */
      readonly from: string | null;
    };

export function PersonaPanelBody(
  props: Omit<PersonaPageInput, "premade"> & {
    readonly write: PersonaWrite;
    /** Keeps or deletes the Mate's written persona. */
    readonly writeWritten: WrittenPersonaWrite;
    /** Where Save as the organization's template stands; `null` before one. */
    readonly orgSave: TemplateSaveNotice | null;
    readonly onSaveAsOrg: (persona: PersonaDraft) => void;
    readonly onReadOrgAgain: () => void;
    /** Owners' and Admins' way to the organization's templates in Settings. */
    readonly onManageTemplates: () => void;
    /** The Mate is not answering: until its settings are read, the page says so. */
    readonly unanswered: boolean;
    readonly onReadMateAgain: () => void;
    readonly writable: boolean;
    readonly presentation: PersonaPresentation;
  },
) {
  const { mate, reading, org } = props;
  const persona = reading?.persona ?? null;
  const model = useMemo(
    () => personaPage({ mate, reading, premade: PREMADE_PERSONA_TEMPLATES, org }),
    [mate, reading, org],
  );
  const [pending, setPending] = useState<PersonaAction | null>(null);
  const [failure, setFailure] = useState<PersonaFailure | null>(null);
  const [view, setView] = useState<PersonaView>({ kind: "list" });
  const sessions = useRef(0);
  // Only a switch the person made moves: the page's first paint stands still.
  const [moved, setMoved] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // The tile to focus once the list is back, so the person lands where they left.
  const returnTo = useRef<string | null>(null);

  const toTop = () =>
    rootRef.current?.closest('[data-slot="scroll-area-viewport"]')?.scrollTo({ top: 0 });
  const show = (next: PersonaView) => {
    setFailure(null);
    setMoved(true);
    setView(next);
    if (next.kind === "editor") toTop();
  };
  const open = (start: PersonaEditorStart, from: string | null = null) => {
    if (model.kind !== "ready") return;
    const opening = personaEditorOpening(start, { mate, persona, page: model });
    if (opening === null) return;
    sessions.current += 1;
    show({ kind: "editor", start, opening, session: sessions.current, from });
  };
  const close = (focus: boolean) => {
    returnTo.current = focus && view.kind === "editor" ? view.from : null;
    show({ kind: "list" });
    if (!focus) toTop();
  };
  useLayoutEffect(() => {
    if (view.kind !== "list" || returnTo.current === null) return;
    rootRef.current
      ?.querySelector<HTMLElement>(`[data-persona-template="${CSS.escape(returnTo.current)}"]`)
      ?.focus();
    returnTo.current = null;
  }, [view]);

  const run = async (action: PersonaAction, attempt: () => Promise<string | null>) => {
    setPending(action);
    setFailure(null);
    const message = await attempt();
    setPending(null);
    if (message === null) {
      if (action === "save") close(false);
      return;
    }
    setFailure({ action, message, retry: () => void run(action, attempt) });
  };
  const writing = (action: PersonaAction, next: MatePersona | null) =>
    run(action, () => props.write(next));
  const deleteKept = async (kept: PersonaDraft) => {
    if (
      await askConfirm({
        title: PERSONA_PAGE_WORDS.deleteAsk(kept.name),
        confirm: PERSONA_PAGE_WORDS.deleteConfirm,
        tone: "destructive",
      })
    )
      await run("delete", async () => {
        const failure = await props.writeWritten(null);
        if (failure === null) close(false);
        return failure;
      });
  };
  const failureAt = (action: PersonaAction) =>
    failure?.action === action ? (
      <FailureLine message={failure.message} onRetry={failure.retry} />
    ) : null;

  /**
   * The page's frame: the panel scrolls it under the panel's head; in Settings the sub-page's
   * trail heads it (`MateSettingsPage`).
   */
  const frame = (content: ReactNode, mark = "", edge: ReactNode = null) =>
    props.presentation === "page" ? (
      <div className="flex min-w-0 flex-col" data-persona-panel={mark} ref={rootRef}>
        {edge}
        {content}
      </div>
    ) : (
      <ScrollArea className="h-full">
        {/* Starts where the page's head does, however wide the panel is. */}
        <div
          className="flex w-full max-w-3xl flex-col px-5 pt-5 pb-8"
          data-persona-panel={mark}
          ref={rootRef}
        >
          {edge === null ? null : <RightPanelPageEdge>{edge}</RightPanelPageEdge>}
          {content}
        </div>
      </ScrollArea>
    );

  if (model.kind === "loading") {
    return props.unanswered
      ? frame(
          <Failure
            action={
              <InlineButton onClick={props.onReadMateAgain}>
                {PERSONA_PAGE_WORDS.tryAgain}
              </InlineButton>
            }
            cause={PERSONA_PAGE_WORDS.unanswered(mate)}
            size="line"
          />,
          "unanswered",
        )
      : frame(
          null,
          "loading",
          <span className="flex size-4 items-center justify-center">
            <Spinner size="sm" tone="muted" />
          </span>,
        );
  }

  if (!props.writable) {
    return frame(<ReadPersona mate={mate} persona={persona} summary={model.persona} />, "read");
  }

  const motion = moved ? "animate-rise-in motion-reduce:animate-run-fade" : undefined;
  return frame(
    <>
      {view.kind === "editor" ? (
        <div className={cn("flex flex-col gap-4", motion)} key={`editor:${String(view.session)}`}>
          <div className="-ms-2">
            <Button onClick={() => close(true)} size="sm" variant="ghost">
              <ArrowLeftIcon aria-hidden="true" />
              {PERSONA_PAGE_WORDS.back}
            </Button>
          </div>
          <EditorHead mate={mate} model={model} start={view.start} />
          <PersonaEditor
            base={view.opening.base}
            failure={failureAt("save") ?? failureAt("delete")}
            initial={view.opening.draft}
            mate={mate}
            onCancel={() => close(true)}
            onDelete={
              view.start.kind === "kept" && model.kept !== null
                ? () => {
                    if (model.kept !== null) void deleteKept(model.kept);
                  }
                : undefined
            }
            onSave={(draft) => {
              const read = personaFromOpening(view.opening.base, draft);
              if (read.ok) void writing("save", read.persona);
              return read.ok ? {} : read.errors;
            }}
            pending={pending === "save" || pending === "delete"}
            replaces={(draft) =>
              model.kept !== null &&
              savingReplacesKept(view.start, view.opening.base, draft, model.kept)
                ? PERSONA_PAGE_WORDS.replacesKept(model.kept.name, mate)
                : null
            }
            saveLabel={view.opening.save}
          />
        </div>
      ) : (
        <div className={cn("flex flex-col gap-8", motion)} key="list">
          <CurrentPersona
            mate={mate}
            model={model}
            onEdit={() => open({ kind: "edit" })}
            onNewer={() => open({ kind: "newer" })}
            onRemove={() => void writing("remove", null)}
            onSaveAsOrg={props.onSaveAsOrg}
            onWriteOwn={() => open({ kind: "blank" }, WRITE_OWN_KEY)}
            orgName={org.orgName}
            orgSave={props.orgSave}
            pending={pending}
            persona={persona}
            removeFailure={failureAt("remove")}
          />
          {model.kept === null ? null : (
            <section className="flex flex-col gap-2" data-persona-group="written">
              <SectionHeader level={3} title={PERSONA_WORDS.writtenFor(mate)} />
              <Card variant="flat">
                <Row
                  aria-disabled={pending !== null || undefined}
                  data-persona-template={KEPT_KEY}
                  lead={<PersonaMark icon={PenLineIcon} />}
                  line={model.kept.instructions}
                  onClick={() => open({ kind: "kept" }, KEPT_KEY)}
                  pressable
                  render={<button disabled={pending !== null} type="button" />}
                  size="sm"
                  title={model.kept.name}
                />
              </Card>
            </section>
          )}
          {model.groups.map((group) => (
            <section className="flex flex-col gap-2" data-persona-group={group.key} key={group.key}>
              <SectionHeader
                action={
                  group.source === "org" && org.mayWrite ? (
                    <Button onClick={props.onManageTemplates} size="sm" variant="ghost">
                      {PERSONA_PAGE_WORDS.manage}
                    </Button>
                  ) : null
                }
                level={3}
                title={group.title}
              />
              <TemplateList
                disabled={pending !== null}
                mayWrite={org.mayWrite}
                note={group.note}
                onOpen={(row) => open({ kind: "template", row }, row.key)}
                onReadAgain={props.onReadOrgAgain}
                orgName={org.orgName}
                rows={group.rows}
              />
              {group.note?.kind === "stale" ? (
                <p
                  className="text-caption leading-4.5 text-muted-foreground"
                  data-persona-group-note="stale"
                >
                  {group.note.text}
                </p>
              ) : null}
            </section>
          ))}
        </div>
      )}
    </>,
  );
}

function FailureLine(props: { readonly message: string; readonly onRetry: () => void }) {
  return (
    <Failure
      action={<InlineButton onClick={props.onRetry}>{PERSONA_PAGE_WORDS.tryAgain}</InlineButton>}
      cause={props.message}
      role="alert"
      size="line"
    />
  );
}

/** A persona's or a template's mark: the lead of its row, quiet where nothing is chosen. */
function PersonaMark(props: { readonly icon: LucideIcon; readonly quiet?: boolean | undefined }) {
  const Icon = props.icon;
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-4.5", props.quiet ? "text-muted-foreground" : "text-foreground")}
    />
  );
}

/** A line under the persona's text, past a hairline, where the words start. */
const STRIP_CLASS =
  "flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-t border-rule py-2 ps-11 pe-3 text-caption leading-4.5";

function CurrentPersona(props: {
  readonly mate: MateName;
  readonly model: Extract<PersonaPageModel, { kind: "ready" }>;
  readonly persona: MatePersona | null;
  readonly pending: PersonaAction | null;
  readonly orgName: string | null;
  readonly orgSave: TemplateSaveNotice | null;
  readonly removeFailure: ReactNode;
  readonly onEdit: () => void;
  readonly onNewer: () => void;
  readonly onRemove: () => void;
  readonly onSaveAsOrg: (persona: PersonaDraft) => void;
  readonly onWriteOwn: () => void;
}) {
  const { mate, persona, pending } = props;
  const summary = props.model.persona;
  if (summary === null || persona === null)
    return (
      <Card data-persona-none variant="flat">
        <Row
          control={
            <Button
              data-persona-template={WRITE_OWN_KEY}
              disabled={pending !== null}
              onClick={props.onWriteOwn}
              size="sm"
              variant="secondary"
            >
              <PenLineIcon aria-hidden="true" />
              {PERSONA_PAGE_WORDS.writeOwn}
            </Button>
          }
          lead={<PersonaMark icon={DramaIcon} quiet />}
          line={PERSONA_PAGE_WORDS.noneLine(mate)}
          size="sm"
          title={PERSONA_PAGE_WORDS.none}
        />
      </Card>
    );
  return <PersonaCard {...props} persona={persona} summary={summary} />;
}

/** The persona the Mate follows, for a person who reads it: its name, source and text, no verb. */
function ReadPersona(props: {
  readonly mate: MateName;
  readonly persona: MatePersona | null;
  readonly summary: PersonaSummary | null;
}) {
  const { mate, persona, summary } = props;
  return (
    <Card data-persona-current variant="flat">
      {summary === null || persona === null ? (
        <Row
          lead={<PersonaMark icon={DramaIcon} quiet />}
          line={PERSONA_PAGE_WORDS.noneLine(mate)}
          size="sm"
          title={PERSONA_PAGE_WORDS.none}
        />
      ) : (
        <>
          <Row
            lead={<PersonaMark icon={personaIcon(persona.template)} />}
            line={<span data-persona-origin>{summary.origin}</span>}
            size="sm"
            title={summary.name}
          />
          <div className="ps-11 pe-3 pb-3">
            <FoldedText key={summary.instructions} text={summary.instructions} />
          </div>
        </>
      )}
    </Card>
  );
}

/** The persona the Mate follows: its name and source, its text, and what can be done with it. */
function PersonaCard(props: {
  readonly mate: MateName;
  readonly persona: MatePersona;
  readonly summary: PersonaSummary;
  readonly pending: PersonaAction | null;
  readonly orgName: string | null;
  readonly orgSave: TemplateSaveNotice | null;
  readonly removeFailure: ReactNode;
  readonly onEdit: () => void;
  readonly onNewer: () => void;
  readonly onRemove: () => void;
  readonly onSaveAsOrg: (persona: PersonaDraft) => void;
}) {
  const { mate, persona, summary, pending, orgSave } = props;
  // Removing is its own decision: the menu asks, the strip under the text removes.
  const [armed, setArmed] = useState(false);
  const busy = pending !== null;
  return (
    <div className="flex flex-col gap-2">
      <Card data-persona-current variant="flat">
        <Row
          control={
            <span className="flex items-center gap-1" data-persona-actions>
              <Button disabled={busy} onClick={props.onEdit} size="sm" variant="secondary">
                {PERSONA_PAGE_WORDS.edit}
              </Button>
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      aria-label={PERSONA_PAGE_WORDS.more(summary.name)}
                      disabled={busy}
                      size="icon-sm"
                      variant="ghost"
                    />
                  }
                >
                  <EllipsisIcon aria-hidden="true" />
                </MenuTrigger>
                <MenuPopup align="end">
                  {summary.saveAsOrg ? (
                    <MenuItem
                      disabled={orgSave?.kind === "pending" || orgSave?.kind === "saved"}
                      onClick={() => props.onSaveAsOrg(persona)}
                    >
                      {PERSONA_PAGE_WORDS.saveAsOrg(props.orgName)}
                    </MenuItem>
                  ) : null}
                  <MenuItem onClick={() => setArmed(true)} variant="destructive">
                    {PERSONA_PAGE_WORDS.removePersona}
                  </MenuItem>
                </MenuPopup>
              </Menu>
            </span>
          }
          lead={<PersonaMark icon={personaIcon(persona.template)} />}
          line={<span data-persona-origin>{summary.origin}</span>}
          size="sm"
          title={summary.name}
        />
        <div className="ps-11 pe-3 pb-3">
          <FoldedText key={summary.instructions} text={summary.instructions} />
        </div>
        {summary.newer === null ? null : (
          <div className={STRIP_CLASS} data-persona-newer>
            <span className="min-w-0 flex-1">
              {PERSONA_PAGE_WORDS.newer(summary.newer.template.name)}
            </span>
            <Button disabled={busy} onClick={props.onNewer} size="sm" variant="secondary">
              {PERSONA_PAGE_WORDS.seeNewer}
            </Button>
          </div>
        )}
        {armed ? (
          <div className={STRIP_CLASS} data-persona-remove>
            <span className="min-w-0 flex-1">
              {PERSONA_PAGE_WORDS.removeAsk(summary.name, mate)}
            </span>
            <span className="flex items-center gap-1">
              <Button disabled={busy} onClick={props.onRemove} size="sm" variant="destructive">
                {pending === "remove" ? <Spinner size="xs" /> : null}
                {PERSONA_PAGE_WORDS.remove}
              </Button>
              <Button disabled={busy} onClick={() => setArmed(false)} size="sm" variant="ghost">
                {PERSONA_PAGE_WORDS.keep}
              </Button>
            </span>
          </div>
        ) : null}
        {props.removeFailure === null ? null : (
          <div className={STRIP_CLASS}>{props.removeFailure}</div>
        )}
        {orgSave === null ? null : (
          <div className={STRIP_CLASS} data-persona-org-save={orgSave.kind}>
            {orgSave.kind === "pending" ? (
              <span className="flex items-center gap-2 text-muted-foreground" role="status">
                <Spinner size="xs" tone="muted" />
                {PERSONA_PAGE_WORDS.savingAsOrg(props.orgName)}
              </span>
            ) : orgSave.kind === "saved" ? (
              <span className="text-muted-foreground" role="status">
                {PERSONA_PAGE_WORDS.savedAsOrg(props.orgName)}
              </span>
            ) : (
              // Unconfirmed, it may have been saved: HQ is asked again, never sent it twice.
              <Failure
                action={
                  orgSave.kind === "failed" && orgSave.onCheck !== undefined ? (
                    <InlineButton onClick={orgSave.onCheck}>
                      {PERSONA_PAGE_WORDS.checkAgain}
                    </InlineButton>
                  ) : (
                    <InlineButton onClick={() => props.onSaveAsOrg(persona)}>
                      {PERSONA_PAGE_WORDS.tryAgain}
                    </InlineButton>
                  )
                }
                cause={orgSave.message}
                role="alert"
                size="line"
              />
            )}
          </div>
        )}
      </Card>
      <p className="text-caption leading-4.5 text-muted-foreground">
        {PERSONA_PAGE_WORDS.appliesNext(mate)}
      </p>
    </div>
  );
}

/** The persona's text, folded past a few lines; Show all opens the rest in place. */
function FoldedText(props: { readonly text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [whole, setWhole] = useState(false);
  const [folds, setFolds] = useState(false);
  // Measured while folded, again as the panel's width changes the lines it takes.
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null || whole) return;
    const measure = () => setFolds(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [whole]);
  return (
    <div className="flex flex-col items-start gap-0.5 text-caption">
      <p
        className={cn(
          "whitespace-pre-wrap break-words text-line leading-5 text-muted-foreground",
          !whole && "line-clamp-4",
        )}
        data-persona-instructions
        ref={ref}
      >
        {props.text}
      </p>
      {folds ? (
        <InlineButton onClick={() => setWhole((current) => !current)} tone="muted">
          {whole ? PERSONA_PAGE_WORDS.showLess : PERSONA_PAGE_WORDS.showAll}
        </InlineButton>
      ) : null}
    </div>
  );
}

/** The press that opens the editor on nothing: written by hand. */
const WRITE_OWN_KEY = "write-own";
/** The press that opens the editor on the Mate's kept written persona. */
const KEPT_KEY = "kept";

/**
 * A group's templates as rows in one card, or what stands in their place: a placeholder row while
 * they load, a row saying there are none, or why they couldn't be read.
 */
function TemplateList(props: {
  readonly rows: readonly PersonaTemplateRow[];
  readonly note: PersonaGroupNote | null;
  readonly orgName: string | null;
  /** Owners and Admins add the organization's templates; members are told who does. */
  readonly mayWrite: boolean;
  readonly disabled: boolean;
  readonly onOpen: (row: PersonaTemplateRow) => void;
  readonly onReadAgain: () => void;
}) {
  const { note } = props;
  return (
    <Card variant="flat">
      {note?.kind === "loading" ? (
        <div
          aria-busy="true"
          className="flex min-h-14 gap-3 px-3 py-2.5"
          data-persona-group-note="loading"
        >
          <Skeleton className="size-5" />
          <span className="flex flex-1 flex-col gap-1.5 py-0.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </span>
        </div>
      ) : note?.kind === "empty" ? (
        <Row
          data-persona-group-note="empty"
          lead={<PersonaMark icon={Building2Icon} quiet />}
          line={PERSONA_PAGE_WORDS.noOrgTemplatesLine(props.orgName, props.mayWrite)}
          lineWraps
          size="sm"
          title={note.text}
        />
      ) : note?.kind === "failed" ? (
        <div className="flex gap-3 px-3 py-3" data-persona-group-note={note.kind}>
          <span className="flex size-5 shrink-0 items-center justify-center">
            <PersonaMark icon={Building2Icon} quiet />
          </span>
          <Failure
            action={
              <InlineButton onClick={props.onReadAgain}>
                {PERSONA_PAGE_WORDS.readAgain}
              </InlineButton>
            }
            cause={note.text}
            className="min-w-0"
            role="alert"
            size="line"
          />
        </div>
      ) : (
        <ul className="flex flex-col">
          {props.rows.map((row) => (
            <li key={row.key}>
              <TemplateRow disabled={props.disabled} onOpen={() => props.onOpen(row)} row={row} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** A template to start from: pressing it opens the editor on its text. */
function TemplateRow(props: {
  readonly row: PersonaTemplateRow;
  readonly disabled: boolean;
  readonly onOpen: () => void;
}) {
  const { row } = props;
  const inUse = row.current !== null;
  return (
    <Row
      aria-current={inUse ? "true" : undefined}
      aria-disabled={props.disabled || undefined}
      badges={inUse ? <Badge>{PERSONA_PAGE_WORDS.inUseMark}</Badge> : null}
      data-persona-current={row.current ?? undefined}
      data-persona-template={row.key}
      lead={
        <PersonaMark icon={personaIcon({ source: row.source, id: row.template.id, revision: 0 })} />
      }
      line={row.template.description === "" ? null : row.template.description}
      lineWraps
      onClick={props.onOpen}
      pressable
      render={<button disabled={props.disabled} type="button" />}
      size="sm"
      title={row.template.name}
    />
  );
}

/**
 * What the editor opened on: the template, the newer version, the persona, the Mate's kept text or
 * nothing.
 */
function EditorHead(props: {
  readonly mate: MateName;
  readonly model: Extract<PersonaPageModel, { kind: "ready" }>;
  readonly start: PersonaEditorStart;
}) {
  const { mate, model, start } = props;
  const summary = model.persona;
  const head: { icon: LucideIcon; title: string; line: string } =
    start.kind === "template"
      ? {
          icon: personaIcon({ source: start.row.source, id: start.row.template.id, revision: 0 }),
          title: start.row.template.name,
          line:
            start.row.template.description === ""
              ? (model.groups.find((group) => group.source === start.row.source)?.title ?? "")
              : start.row.template.description,
        }
      : start.kind === "newer" && summary?.newer
        ? {
            icon: personaIcon({
              source: summary.newer.source,
              id: summary.newer.template.id,
              revision: 0,
            }),
            title: summary.newer.template.name,
            line: PERSONA_PAGE_WORDS.newerLine,
          }
        : start.kind === "edit" && summary !== null
          ? { icon: PenLineIcon, title: summary.name, line: summary.origin }
          : start.kind === "kept" && model.kept !== null
            ? { icon: PenLineIcon, title: model.kept.name, line: PERSONA_WORDS.writtenFor(mate) }
            : {
                icon: PenLineIcon,
                title: PERSONA_PAGE_WORDS.writeOwn,
                line: PERSONA_WORDS.writtenFor(mate),
              };
  return (
    <div className="flex min-w-0 items-start gap-3" data-persona-editor-head>
      <span className="flex size-5 shrink-0 items-center justify-center">
        <PersonaMark icon={head.icon} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate font-medium text-body leading-5">{head.title}</span>
        <span className="text-caption leading-4.5 text-muted-foreground">{head.line}</span>
      </span>
    </div>
  );
}

export function PersonaEditor(props: {
  readonly initial: PersonaDraft;
  /** What an unchanged save writes: its template is left once the text changes. */
  readonly base: MatePersona | null;
  readonly mate: MateName;
  readonly saveLabel: string;
  readonly pending: boolean;
  readonly failure: ReactNode;
  /** What saving the draft replaces, said under it; `null` where it replaces nothing kept. */
  readonly replaces: (draft: PersonaDraft) => string | null;
  readonly onSave: (draft: PersonaDraft) => PersonaDraftErrors;
  readonly onCancel: () => void;
  /** Deletes the text it opened on: only the Mate's kept written persona offers it. */
  readonly onDelete?: (() => void) | undefined;
}) {
  const [draft, setDraft] = useState<PersonaDraft>(props.initial);
  const [errors, setErrors] = useState<PersonaDraftErrors>({});
  const count = personaInstructionsCount(draft.instructions);
  const over = count > MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH;
  const replaces = props.replaces(draft);
  return (
    <form
      className="flex flex-col gap-3"
      data-persona-editor
      onKeyDown={(event) => {
        if (event.key === "Escape" && !props.pending) props.onCancel();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        setErrors(props.onSave(draft));
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="font-medium text-caption">{PERSONA_PAGE_WORDS.name}</span>
        <Input
          autoComplete="off"
          autoFocus={props.initial.name === ""}
          nativeInput
          onChange={(event) => {
            setDraft((current) => ({ ...current, name: event.target.value }));
            setErrors(({ name: _name, ...rest }) => rest);
          }}
          placeholder={PERSONA_PAGE_WORDS.namePlaceholder}
          size="sm"
          value={draft.name}
        />
        {errors.name === undefined ? null : (
          <Text variant="error" role="alert">
            {errors.name}
          </Text>
        )}
      </label>
      <label className="flex flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2 text-caption">
          <span className="font-medium">{PERSONA_PAGE_WORDS.instructions}</span>
          <span
            className={cn(
              "tabular-nums",
              over ? "text-status-failed-text" : "text-muted-foreground",
            )}
            data-persona-count
          >
            {count.toLocaleString("en-US")} /{" "}
            {MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH.toLocaleString("en-US")}
          </span>
        </span>
        <Textarea
          onChange={(event) => {
            setDraft((current) => ({ ...current, instructions: event.target.value }));
            setErrors(({ instructions: _instructions, ...rest }) => rest);
          }}
          placeholder={PERSONA_PAGE_WORDS.instructionsPlaceholder(props.mate)}
          rows={10}
          size="sm"
          value={draft.instructions}
        />
        {errors.instructions === undefined ? null : (
          <Text variant="error" role="alert">
            {errors.instructions}
          </Text>
        )}
      </label>
      {personaLeavesTemplate(props.base, draft) ? (
        <p className="text-caption leading-4.5 text-muted-foreground" data-persona-leaves>
          {PERSONA_PAGE_WORDS.leaves(props.mate)}
        </p>
      ) : null}
      {replaces === null ? null : (
        <p className="text-caption leading-4.5 text-muted-foreground" data-persona-replaces>
          {replaces}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button disabled={props.pending} size="sm" type="submit">
          {props.pending ? <Spinner size="xs" /> : null}
          {props.saveLabel}
        </Button>
        <Button
          disabled={props.pending}
          onClick={props.onCancel}
          size="sm"
          type="button"
          variant="ghost"
        >
          {PERSONA_PAGE_WORDS.cancel}
        </Button>
        {props.onDelete === undefined ? null : (
          <span className="ms-auto">
            <Button
              disabled={props.pending}
              onClick={props.onDelete}
              size="sm"
              type="button"
              variant="ghost"
            >
              {PERSONA_PAGE_WORDS.delete}
            </Button>
          </span>
        )}
      </div>
      {props.failure}
    </form>
  );
}
