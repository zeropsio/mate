/**
 * The Persona page: how a Mate works and talks in every chat. In use, its persona's row with where
 * it came from and its text under it; then the templates to start from, from Zerops and from the
 * organization, each the side panel's row (`PanelRows`). Every persona passes through the editor
 * before the Mate takes it: a template opens there on its text, so it can be changed first, and
 * Write your own, the page's one press at its first group's end, opens it empty.
 *
 * `PersonaPanelBody` draws the page's model (`PersonaPanel.logic.ts`) and reports what the person
 * does; `PersonaPanel` feeds it from the Mate's settings and HQ and writes through the Mate's one
 * persona writer (`useWriteMatePersona`), so what it shows is always what the Mate shows.
 */
import { PersonaGroupHelp } from "./PersonaGroupHelp";
import { InlineFold } from "~/components/ui/opens";
import type { EnvironmentId, MatePersona } from "@t3tools/contracts";
import { MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH } from "@t3tools/contracts";
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import { mateFeedReadsAtom } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  AudioLinesIcon,
  Building2Icon,
  DramaIcon,
  EllipsisIcon,
  PenLineIcon,
  type LucideIcon,
} from "lucide-react";
import {
  createContext,
  use,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  PanelFailure,
  PanelGroup,
  PanelPageBody,
  PanelReading,
  PanelRowEnd,
  PanelRows,
} from "~/components/sidePanel/PanelPageParts";
import { useEnvironment } from "~/state/environments";
import { Failure } from "~/components/ui/failure";
import { PageRow, PageRows, PlainRows } from "~/components/settingsNext/pageRows";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { askConfirm } from "~/confirmDialog";
import { cn } from "~/lib/utils";
import { serverEnvironment } from "~/state/server";
import { useOrgPersonaTemplates } from "~/zerops/usePersonaTemplates";
import { useMateSound } from "~/zerops/voice/useVoicePages";
import { VOICE_SOUNDS } from "~/zerops/voice/voice.logic";
import { VoicePick } from "~/components/voice/voiceFields";

import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Loading } from "../ui/loading";
import { LogoTile } from "../ui/logo-tile";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Row } from "../ui/row";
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
  reading: "The persona",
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
  inUse: "In use",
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
  writeFailed: "Couldn't save the persona:",
  deleteFailed: "Couldn't delete the persona:",
  unanswered: (mate: MateName) => `${mateLeads(mate)} is not answering.`,
  voice: "Voice",
  sounds: "How it sounds",
} as const;

/**
 * Where the page stands: the conversation's side panel, under its head, or Mate Settings' column
 * under the Mate, with a head of its own (as Tools does).
 */
export type PersonaPresentation = "panel" | "page";

/** Drawn as a page under a Mate: its groups are the page's sections, 48 px apart. */
const OnPage = createContext(false);

/** A group of the page: the side panel's, or on a page, one of its sections. */
function Group({
  title,
  help,
  action,
  bare = false,
  children,
  ...data
}: {
  readonly title: ReactNode;
  readonly help: ReactNode;
  readonly action?: ReactNode;
  /** On a page it stands first, under no heading: the persona in use. */
  readonly bare?: boolean;
  readonly children: ReactNode;
} & { readonly [name: `data-${string}`]: string | undefined }) {
  const page = use(OnPage);
  if (page && bare) return children;
  return page ? (
    <Section action={action} help={help} title={title}>
      {children}
    </Section>
  ) : (
    <PanelGroup action={action} help={help} title={title} {...data}>
      {children}
    </PanelGroup>
  );
}

/** A card of rows: the side panel's, or on a page the ruled card every page has. */
function Rows({ children }: { readonly children: ReactNode }) {
  return use(OnPage) ? <PlainRows>{children}</PlainRows> : <PanelRows>{children}</PanelRows>;
}

/** The page's groups: the side panel's scrolling body, or on a page its sections' column. */
function Body({ children }: { readonly children: ReactNode }) {
  return use(OnPage) ? (
    <div className="flex min-w-0 flex-col gap-12">{children}</div>
  ) : (
    <PanelPageBody>{children}</PanelPageBody>
  );
}

export function PersonaPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly mate: MateName;
  /** Choosing and editing it are its operator's (`mateReach`): anyone else reads it. */
  readonly writable: boolean;
  readonly presentation: PersonaPresentation;
  /** On a page, its line with the page's one press. */
  readonly top?: ((press: ReactNode) => ReactNode) | undefined;
}) {
  const { environmentId, mate } = props;
  // On a page its voice stands last, for the person who can call it.
  const sound = useMateSound(environmentId);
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
      onManageTemplates={() => void navigate({ to: "/settings/mates" })}
      onReadOrgAgain={org.retry}
      onReadMateAgain={() => feeds?.retry({ family: "mateServerConfig", environmentId, input: {} })}
      presentation={props.presentation}
      top={props.top}
      voice={
        props.presentation === "page" && sound !== null ? (
          <VoicePick
            choices={VOICE_SOUNDS}
            name={`${mate ?? "This Mate"}’s voice`}
            onPick={sound.pick}
            value={sound.sound}
          />
        ) : undefined
      }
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
      /** The press it opened from, which takes focus back when it closes. */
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
    readonly top?: ((press: ReactNode) => ReactNode) | undefined;
    readonly voice?: ReactNode;
  },
) {
  const { mate, reading, org } = props;
  const onPage = props.presentation === "page";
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
  const writeOwnRef = useRef<HTMLButtonElement>(null);
  // The press to focus once the list is back, so the person lands where they left.
  const returnTo = useRef<string | null>(null);

  // The panel's body scrolls the page; in Settings, the page's column does.
  const toTop = () =>
    rootRef.current
      ?.closest(
        props.presentation === "panel"
          ? "[data-panel-page-body]"
          : '[data-slot="scroll-area-viewport"]',
      )
      ?.scrollTo({ top: 0 });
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
    if (returnTo.current === WRITE_OWN_KEY) writeOwnRef.current?.focus();
    else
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
   * The page's frame; on a page under the Mate, its line with `press` first and its voice last,
   * the groups its sections.
   */
  const frame = (body: ReactNode, mark: string, press: ReactNode = null) => {
    const page = (
      <div className="contents" data-persona-panel={mark}>
        {body}
      </div>
    );
    if (props.presentation === "panel") return page;
    return (
      <OnPage value={true}>
        {props.top?.(press)}
        {page}
        {props.voice === undefined ? null : (
          <Section help={<PersonaGroupHelp group="voice" />} title={PERSONA_PAGE_WORDS.voice}>
            <PageRows>
              <PageRow
                end={props.voice}
                lead={
                  <LogoTile>
                    <AudioLinesIcon aria-hidden="true" />
                  </LogoTile>
                }
                title={PERSONA_PAGE_WORDS.sounds}
              />
            </PageRows>
          </Section>
        )}
      </OnPage>
    );
  };

  if (model.kind === "loading") {
    return props.unanswered
      ? frame(
          <PanelFailure
            cause={PERSONA_PAGE_WORDS.unanswered(mate)}
            onRetry={props.onReadMateAgain}
          />,
          "unanswered",
        )
      : frame(<PanelReading label={PERSONA_PAGE_WORDS.reading} />, "loading");
  }

  if (!props.writable) {
    return frame(
      <Body>
        <ReadPersona mate={mate} persona={persona} summary={model.persona} />
      </Body>,
      "read",
    );
  }

  const motion = moved ? "animate-rise-in motion-reduce:animate-run-fade" : undefined;
  if (view.kind === "editor") {
    return frame(
      <Body>
        <div
          className={cn("flex flex-col gap-3", motion)}
          key={`editor:${String(view.session)}`}
          ref={rootRef}
        >
          <div className="-ms-2">
            <Button onClick={() => close(true)} size="sm" variant="ghost">
              <ArrowLeftIcon aria-hidden="true" />
              {PERSONA_PAGE_WORDS.back}
            </Button>
          </div>
          <Rows>
            <EditorHead mate={mate} model={model} start={view.start} />
            {/* On the row's mark edge, the card's whole width: fields and presses on one inset. */}
            <div className="px-2.5 pt-3 pb-2.5">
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
          </Rows>
        </div>
      </Body>,
      "",
    );
  }

  // Writing one's own is the page's one press, except over the Mate's own text, which Edit opens.
  const writeOwn =
    persona === null || persona.template !== undefined ? (
      <Button
        disabled={pending !== null}
        onClick={() => open({ kind: "blank" }, WRITE_OWN_KEY)}
        ref={writeOwnRef}
        size="sm"
        variant="secondary"
      >
        <PenLineIcon aria-hidden="true" />
        {PERSONA_PAGE_WORDS.writeOwn}
      </Button>
    ) : null;
  return frame(
    <Body>
      <div
        className={cn("flex flex-col", onPage ? "gap-12" : "gap-7", motion)}
        key="list"
        ref={rootRef}
      >
        <Group
          action={onPage ? undefined : writeOwn}
          bare
          data-persona-group="current"
          help={<PersonaGroupHelp group="current" />}
          title={PERSONA_PAGE_WORDS.inUse}
        >
          {model.persona === null || persona === null ? (
            <NoPersona mate={mate} />
          ) : (
            <PersonaCard
              mate={mate}
              onEdit={() => open({ kind: "edit" })}
              onNewer={() => open({ kind: "newer" })}
              onRemove={() => void writing("remove", null)}
              onSaveAsOrg={props.onSaveAsOrg}
              orgName={org.orgName}
              orgSave={props.orgSave}
              pending={pending}
              persona={persona}
              removeFailure={failureAt("remove")}
              summary={model.persona}
            />
          )}
        </Group>
        {model.kept === null ? null : (
          <Group
            data-persona-group="written"
            help={<PersonaGroupHelp group="written" />}
            title={PERSONA_WORDS.writtenFor(mate)}
          >
            <Rows>
              <Row
                aria-disabled={pending !== null || undefined}
                control={<PanelRowEnd does="opens" />}
                controlStays
                data-persona-template={KEPT_KEY}
                lead={<PersonaTile icon={PenLineIcon} />}
                line={model.kept.instructions}
                onClick={() => open({ kind: "kept" }, KEPT_KEY)}
                pressable
                render={<button disabled={pending !== null} type="button" />}
                size="md"
                title={model.kept.name}
              />
            </Rows>
          </Group>
        )}
        {model.groups.map((group) => (
          <Group
            action={
              group.source === "org" && org.mayWrite ? (
                <Button onClick={props.onManageTemplates} size="sm" variant="ghost">
                  {PERSONA_PAGE_WORDS.manage}
                </Button>
              ) : null
            }
            data-persona-group={group.key}
            help={<PersonaGroupHelp group={group.key} />}
            key={group.key}
            title={group.title}
          >
            <TemplateList
              disabled={pending !== null}
              label={group.title}
              mayWrite={org.mayWrite}
              note={group.note}
              onOpen={(row) => open({ kind: "template", row }, row.key)}
              onReadAgain={props.onReadOrgAgain}
              orgName={org.orgName}
              rows={group.rows}
            />
          </Group>
        ))}
      </div>
    </Body>,
    "",
    writeOwn,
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

/** A persona's or a template's mark, on the tile every side-panel row leads with. */
function PersonaTile(props: { readonly icon: LucideIcon }) {
  const Icon = props.icon;
  return (
    <LogoTile>
      <Icon aria-hidden="true" />
    </LogoTile>
  );
}

/** A line under the persona's text, where its name starts; the card's rules part them. */
const STRIP_CLASS =
  "flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 ps-13.5 pe-2.5 text-caption leading-4.5";

/** None in use: the Mate works its own way. */
function NoPersona(props: { readonly mate: MateName }) {
  return (
    <Rows>
      <Row
        data-persona-none
        lead={<PersonaTile icon={DramaIcon} />}
        line={PERSONA_PAGE_WORDS.noneLine(props.mate)}
        size="md"
        title={PERSONA_PAGE_WORDS.none}
      />
    </Rows>
  );
}

/** The persona's row and its text under it, on its name's edge. */
function PersonaHead(props: {
  readonly persona: MatePersona;
  /** Where it came from: "From Zerops", "Written for Nova". */
  readonly origin: string;
  readonly control?: ReactNode;
}) {
  const { persona } = props;
  return (
    <div data-persona-current>
      <Row
        control={props.control}
        lead={<PersonaTile icon={personaIcon(persona.template)} />}
        line={<span data-persona-origin>{props.origin}</span>}
        size="md"
        title={persona.name}
      />
      <div className="ps-13.5 pe-2.5 pb-2.5">
        <FoldedText key={persona.instructions} text={persona.instructions} />
      </div>
    </div>
  );
}

/** The persona the Mate follows, for a person who reads it: its name, source and text, no verb. */
function ReadPersona(props: {
  readonly mate: MateName;
  readonly persona: MatePersona | null;
  readonly summary: PersonaSummary | null;
}) {
  const { mate, persona, summary } = props;
  return (
    <Group
      bare
      data-persona-group="current"
      help={<PersonaGroupHelp group="current" />}
      title={PERSONA_PAGE_WORDS.inUse}
    >
      {summary === null || persona === null ? (
        <NoPersona mate={mate} />
      ) : (
        <Rows>
          <PersonaHead origin={summary.origin} persona={persona} />
        </Rows>
      )}
    </Group>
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
    <>
      <Rows>
        <PersonaHead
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
          origin={summary.origin}
          persona={persona}
        />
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
      </Rows>
      <Text render={<p />} variant="note">
        {PERSONA_PAGE_WORDS.appliesNext(mate)}
      </Text>
    </>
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
        <InlineFold open={whole} onClick={() => setWhole((current) => !current)}>
          {whole ? PERSONA_PAGE_WORDS.showLess : PERSONA_PAGE_WORDS.showAll}
        </InlineFold>
      ) : null}
    </div>
  );
}

/** The press that opens the editor on nothing: written by hand. */
const WRITE_OWN_KEY = "write-own";
/** The press that opens the editor on the Mate's kept written persona. */
const KEPT_KEY = "kept";

/**
 * A group's templates as rows in one card, or what stands in their place: their rows' shape while
 * they load, a row saying there are none, or why they couldn't be read.
 */
function TemplateList(props: {
  readonly rows: readonly PersonaTemplateRow[];
  readonly note: PersonaGroupNote | null;
  /** The group's title, naming what loads for assistive technology. */
  readonly label: string;
  readonly orgName: string | null;
  /** Owners and Admins add the organization's templates; members are told who does. */
  readonly mayWrite: boolean;
  readonly disabled: boolean;
  readonly onOpen: (row: PersonaTemplateRow) => void;
  readonly onReadAgain: () => void;
}) {
  const { note } = props;
  if (note?.kind === "loading")
    return (
      <Card size="rows" variant="flat">
        <Loading count={2} data-persona-group-note="loading" label={props.label} shape="rows" />
      </Card>
    );
  if (note?.kind === "failed")
    return (
      <Failure
        action={
          <Button onClick={props.onReadAgain} size="sm" variant="secondary">
            {PERSONA_PAGE_WORDS.tryAgain}
          </Button>
        }
        cause={note.text}
        data-persona-group-note="failed"
        role="alert"
      />
    );
  if (note?.kind === "empty")
    return (
      <Rows>
        <Row
          data-persona-group-note="empty"
          lead={<PersonaTile icon={Building2Icon} />}
          line={PERSONA_PAGE_WORDS.noOrgTemplatesLine(props.orgName, props.mayWrite)}
          lineWraps
          size="md"
          title={note.text}
        />
      </Rows>
    );
  return (
    <>
      <Rows>
        {props.rows.map((row) => (
          <TemplateRow
            disabled={props.disabled}
            key={row.key}
            onOpen={() => props.onOpen(row)}
            row={row}
          />
        ))}
      </Rows>
      {note?.kind === "stale" ? (
        <Text data-persona-group-note="stale" render={<p />} variant="note">
          {note.text}
        </Text>
      ) : null}
    </>
  );
}

/** A template to start from: pressing it opens the editor on its text; the one in use is checked. */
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
      control={<PanelRowEnd does={inUse ? "chosen" : "opens"} />}
      controlStays
      data-persona-current={row.current ?? undefined}
      data-persona-template={row.key}
      lead={
        <PersonaTile icon={personaIcon({ source: row.source, id: row.template.id, revision: 0 })} />
      }
      line={row.template.description === "" ? null : row.template.description}
      lineWraps
      onClick={props.onOpen}
      pressable
      render={<button disabled={props.disabled} type="button" />}
      size="md"
      title={row.template.name}
    />
  );
}

/**
 * What the editor opened on, as its row: the template, the newer version, the persona, the Mate's
 * kept text or nothing.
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
    <Row
      data-persona-editor-head
      lead={<PersonaTile icon={head.icon} />}
      line={head.line}
      lineWraps
      size="md"
      title={head.title}
    />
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
        <Text data-persona-leaves render={<p />} variant="note">
          {PERSONA_PAGE_WORDS.leaves(props.mate)}
        </Text>
      ) : null}
      {replaces === null ? null : (
        <Text data-persona-replaces render={<p />} variant="note">
          {replaces}
        </Text>
      )}
      <div className="flex items-center gap-2">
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
