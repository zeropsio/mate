import { MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH } from "@t3tools/contracts";
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import { ChevronDownIcon, EllipsisIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { askConfirm } from "~/confirmDialog";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Failure } from "../ui/failure";
import { Input } from "../ui/input";
import { Loading } from "../ui/loading";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { PageHeader } from "../ui/page-header";
import { Radio, RadioGroup } from "../ui/radio-group";
import { Row } from "../ui/row";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "../ui/sheet";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { Textarea } from "../ui/textarea";
import {
  mateIn,
  mateLeads,
  matePossessive,
  NO_PERSONA,
  personaFromEditor,
  personaSheet,
  WRITTEN_PERSONA_KEY,
  type PersonaDraft,
  type PersonaDraftErrors,
  type PersonaRow,
  type PersonaSheetInput,
} from "./PersonaPanel.logic";
import { usePersonaSheetProps, type ConnectedPersonaSheetProps } from "./usePersonaSheetProps";
import type { PersonaWrite, WrittenPersonaWrite } from "./useWriteMatePersona";

export type TemplateSaveNotice =
  | { readonly kind: "pending" | "saved"; readonly message: string }
  | { readonly kind: "failed"; readonly message: string; readonly onCheck?: () => void };

export interface PersonaSheetViewProps extends Omit<PersonaSheetInput, "premade"> {
  readonly offline: boolean;
  readonly startExpanded?: string | null;
  /** The group the sheet opens scrolled to: the composer's "All …" row opens the organization's. */
  readonly startGroup?: "org" | undefined;
  /**
   * Where it stands: a sheet over the conversation (rule E), or a page in Settings' column under
   * its Mate (rule A), which its trail leaves.
   */
  readonly presentation?: "sheet" | "page" | undefined;
  readonly onClose: () => void;
  readonly onRetryMate: () => void;
  readonly onRetryOrg: () => void;
  readonly onSaveAsTemplate: (persona: NonNullable<PersonaRow["persona"]>) => void;
  readonly templateNotice: TemplateSaveNotice | null;
  readonly onClearTemplateNotice: () => void;
  /** Puts a persona in use; resolves with why it did not, or `null`. */
  readonly write: PersonaWrite;
  /** Keeps or deletes the Mate's written persona; resolves with why it did not, or `null`. */
  readonly writeWritten: WrittenPersonaWrite;
}

const emptyDraft = { name: "", instructions: "" };

export type PersonaEditorState = {
  readonly kind: "write" | "edit";
  readonly initial: PersonaDraft;
  readonly draft: PersonaDraft;
  readonly errors: PersonaDraftErrors;
};

type Press =
  | { readonly kind: "pending"; readonly key: string | null }
  | { readonly kind: "failed"; readonly message: string }
  | null;

/** One Mate's persona: a sheet from the composer and the palette, a page in Mate settings. */
export function ConnectedPersonaSheet({
  presentation,
  ...target
}: ConnectedPersonaSheetProps & Pick<PersonaSheetViewProps, "presentation">) {
  return <PersonaSheetView {...usePersonaSheetProps(target)} presentation={presentation} />;
}

export function PersonaSheetView(props: PersonaSheetViewProps) {
  const {
    mate,
    writable,
    offline,
    startExpanded,
    startGroup,
    onClose,
    reading,
    write,
    writeWritten,
    onRetryMate,
    onRetryOrg,
    onSaveAsTemplate,
    onClearTemplateNotice,
    templateNotice,
  } = props;
  const page = props.presentation === "page";
  const model = personaSheet({ ...props, premade: PREMADE_PERSONA_TEMPLATES });
  const phone = useMediaQuery("max-sm");
  const formId = useId();
  const [expanded, setExpanded] = useState(startExpanded ?? null);
  const [editor, setEditor] = useState<PersonaEditorState | null>(null);
  const [press, setPress] = useState<Press>(null);
  const busy = press?.kind === "pending";
  const canWrite = writable && !offline && reading !== null;
  const canAct = canWrite && !busy;
  const failure = press?.kind === "failed" ? press.message : null;
  const who = mateIn(mate);
  const listRef = useRef<HTMLDivElement>(null);
  const orgShown = model.groups.some((group) => group.key === "org");
  useEffect(() => {
    if (startGroup === "org" && orgShown)
      listRef.current?.querySelector('[data-persona-group="org"]')?.scrollIntoView();
  }, [startGroup, orgShown]);

  const clearNotice = () => {
    if (!busy) setPress(null);
    if (templateNotice?.kind !== "pending") onClearTemplateNotice();
  };

  const disclose = (key: string) => {
    clearNotice();
    setExpanded((open) => (open === key ? null : key));
  };

  const start = (kind: PersonaEditorState["kind"], initial = emptyDraft) => {
    clearNotice();
    setEditor({ kind, initial, draft: initial, errors: {} });
  };

  const returnToList = async () => {
    if (busy || editor === null) return;
    if (
      editor.draft !== editor.initial &&
      (editor.draft.name !== editor.initial.name ||
        editor.draft.instructions !== editor.initial.instructions) &&
      !(await askConfirm({ title: "Discard changes?", confirm: "Discard", tone: "destructive" }))
    )
      return;
    setEditor(null);
    clearNotice();
  };

  const writing = async (
    label: string,
    send: () => Promise<string | null>,
    key: string | null = null,
  ) => {
    clearNotice();
    setPress({ kind: "pending", key });
    const reason = await send();
    setPress(reason === null ? null : { kind: "failed", message: `${label}: ${reason}` });
    return reason === null;
  };

  const choose = async (key: string) => {
    if (!canAct || reading === null || key === model.activeKey) return;
    const row = [model.none, model.own, ...model.groups.flatMap((group) => group.rows)].find(
      (candidate) => candidate?.key === key,
    );
    if (row === undefined || row === null) return;
    // The composer's rule: a switch asks first only when no template and no written persona keeps
    // the text in use.
    if (
      model.losesTextOnSwitch &&
      reading.persona !== null &&
      !(await askConfirm({
        title: "Switch persona?",
        description: `Switching drops “${reading.persona.name}”. Its text is not kept.`,
        confirm: "Switch",
        tone: "destructive",
      }))
    )
      return;
    await writing(`Couldn’t switch to ${row.name}`, () => write(row.persona), key);
  };

  const ownActive = model.activeKey === WRITTEN_PERSONA_KEY;
  const save = async () => {
    if (!canAct || editor === null) return;
    const parsed = personaFromEditor(editor.draft);
    if (!parsed.ok) {
      setEditor({ ...editor, errors: parsed.errors });
      return;
    }
    // Writing puts the text in use; editing the written persona leaves the choice as it is.
    const use = editor.kind === "write" || ownActive;
    if (
      await writing("Couldn’t save the persona", () =>
        use ? write(parsed.persona) : writeWritten(parsed.persona),
      )
    ) {
      setExpanded(WRITTEN_PERSONA_KEY);
      setEditor(null);
    }
  };

  const remove = async (row: PersonaRow) => {
    clearNotice();
    if (
      !(await askConfirm({
        title: `Delete “${row.name}”?`,
        confirm: "Delete",
        tone: "destructive",
      }))
    )
      return;
    await writing("Couldn’t delete the persona", () => writeWritten(null));
  };

  const saveAsTemplate = async (row: PersonaRow) => {
    clearNotice();
    if (
      row.persona !== null &&
      (await askConfirm({
        title: `${model.saveAsTemplate}?`,
        confirm: model.saveAsTemplate,
        tone: "primary",
      }))
    )
      onSaveAsTemplate(row.persona);
  };

  const keep = async (row: PersonaRow) => {
    if (row.persona === null) return;
    clearNotice();
    const { name, instructions } = row.persona;
    if (
      reading?.written !== null &&
      reading?.written !== undefined &&
      !(await askConfirm({
        title: `Replace “${reading.written.name}” with “${name}”?`,
        confirm: "Replace",
        tone: "destructive",
      }))
    )
      return;
    if (await writing("Couldn’t keep the persona", () => write({ name, instructions })))
      setExpanded(WRITTEN_PERSONA_KEY);
  };

  const notAnswering = `${mateLeads(mate)} is not answering.`;
  const notice = failure ?? (offline && reading !== null ? notAnswering : null);
  const footer =
    notice !== null ? (
      <Failure cause={notice} role="status" size="line" />
    ) : templateNotice?.kind === "failed" ? (
      <Failure
        action={
          templateNotice.onCheck && (
            <InlineButton onClick={templateNotice.onCheck}>Check again</InlineButton>
          )
        }
        cause={templateNotice.message}
        role="status"
        size="line"
      />
    ) : templateNotice !== null ? (
      <Text role="status" variant="description">
        {templateNotice.message}
      </Text>
    ) : null;

  const row = (item: PersonaRow) => {
    const { newer, persona } = item;
    return (
      <PersonaSheetRow
        changed={newer === undefined ? undefined : `Changed since ${who} took it`}
        item={item}
        key={item.key}
        onToggle={() => disclose(item.key)}
        open={expanded === item.key}
        pending={press?.kind === "pending" && press.key === item.key}
      >
        {writable && persona !== null && (
          <div className="flex flex-wrap items-center gap-2">
            {item.key === WRITTEN_PERSONA_KEY ? (
              <>
                <Button
                  disabled={!canAct}
                  onClick={() => start("edit", persona)}
                  size="sm"
                  variant="secondary"
                >
                  Edit…
                </Button>
                {model.canSaveAsTemplate ? (
                  <Menu>
                    <MenuTrigger
                      render={
                        <Button
                          aria-label={`More actions for ${item.name}`}
                          disabled={!canAct}
                          size="icon-sm"
                          variant="ghost"
                        />
                      }
                    >
                      <EllipsisIcon aria-hidden="true" />
                    </MenuTrigger>
                    <MenuPopup align="start">
                      <MenuItem
                        disabled={templateNotice?.kind === "pending"}
                        onClick={() => void saveAsTemplate(item)}
                      >
                        {model.saveAsTemplate}…
                      </MenuItem>
                      <MenuItem onClick={() => void remove(item)} variant="destructive">
                        Delete…
                      </MenuItem>
                    </MenuPopup>
                  </Menu>
                ) : (
                  <Button
                    disabled={!canAct}
                    onClick={() => void remove(item)}
                    size="sm"
                    variant="ghost"
                  >
                    Delete…
                  </Button>
                )}
              </>
            ) : item.missing ? (
              <Button
                disabled={!canAct}
                onClick={() => void keep(item)}
                size="sm"
                variant="secondary"
              >
                Keep it as {matePossessive(mate)} own
              </Button>
            ) : (
              <>
                {newer !== undefined && (
                  <Button
                    disabled={!canAct}
                    onClick={() => void writing("Couldn’t take the new text", () => write(newer))}
                    size="sm"
                    variant="secondary"
                  >
                    Take the new text
                  </Button>
                )}
                <Button
                  disabled={!canAct}
                  onClick={() => start("write", newer ?? persona)}
                  size="sm"
                  variant="ghost"
                >
                  Write my own from this…
                </Button>
              </>
            )}
          </div>
        )}
      </PersonaSheetRow>
    );
  };

  const title =
    editor === null ? model.title : editor.kind === "write" ? "Write a persona" : "Edit persona";
  const description =
    editor === null
      ? model.description
      : editor.kind === "edit" && ownActive
        ? `${mateLeads(mate)} follows it from its next message.`
        : undefined;
  const panel =
    editor !== null ? (
      <PersonaEditorFields
        editor={editor}
        formId={formId}
        onEdit={setEditor}
        onSubmit={() => void save()}
      />
    ) : reading === null && offline ? (
      <Failure
        action={<InlineButton onClick={onRetryMate}>Try again</InlineButton>}
        cause={notAnswering}
        size="line"
      />
    ) : (
      <RadioGroup
        aria-label="Persona in use"
        disabled={!canAct}
        layout="list"
        onValueChange={(key) => {
          if (typeof key === "string") void choose(key);
        }}
        value={
          press?.kind === "pending" && press.key !== null ? press.key : (model.activeKey ?? "")
        }
      >
        <div
          className={cn("flex flex-col gap-4", footer !== null && !page && "mb-16")}
          ref={listRef}
        >
          <Card size="rows">{row(model.none)}</Card>
          {(model.own !== null || writable) && (
            <PersonaGroup group="written" title={`Written for ${who}`}>
              {model.own === null ? (
                <Row
                  control={
                    <Button
                      disabled={!canAct}
                      onClick={() => start("write")}
                      size="sm"
                      variant="ghost"
                    >
                      Write…
                    </Button>
                  }
                  controlStays
                  line={`A persona only ${who} follows`}
                  size="sm"
                  title="Nothing written yet"
                />
              ) : (
                row(model.own)
              )}
            </PersonaGroup>
          )}
          {model.groups.map((group) => (
            <PersonaGroup group={group.key} key={group.key} title={group.title}>
              {reading === null && group.key !== "org" ? (
                <Loading
                  count={group.rows.length}
                  label={`Reading ${group.title.toLowerCase()} personas`}
                />
              ) : (
                group.rows.map(row)
              )}
              {group.note === "loading" && (
                <Loading count={2} label="Reading organization templates" />
              )}
              {group.note === "failed" && (
                <div className="px-3 py-2.5">
                  <Failure
                    action={<InlineButton onClick={onRetryOrg}>Try again</InlineButton>}
                    cause={model.orgUnread}
                    size="line"
                  />
                </div>
              )}
            </PersonaGroup>
          ))}
        </div>
      </RadioGroup>
    );
  const editorFoot =
    editor === null ? null : (
      <>
        {editor.kind === "write" && model.own !== null && (
          <Text variant="description">Saving replaces “{model.own.name}”.</Text>
        )}
        {footer}
        <div className="flex justify-end gap-2">
          <Button disabled={busy} onClick={() => void returnToList()} size="sm" variant="ghost">
            Cancel
          </Button>
          <Button disabled={!canAct} form={formId} size="sm" type="submit">
            {busy && <Spinner size="xs" />}
            {editor.kind === "write" ? "Save and use" : "Save"}
          </Button>
        </div>
      </>
    );

  if (page)
    return (
      <div className="grid min-w-0 gap-3" data-persona-sheet="">
        <PageHeader line={description} size="panel" title={title} />
        {panel}
        {editorFoot !== null ? (
          <div className="grid min-w-0 gap-2">{editorFoot}</div>
        ) : footer === null ? null : (
          <div className="flex min-w-0 items-center gap-2" data-persona-foot="">
            {footer}
          </div>
        )}
      </div>
    );

  return (
    <Sheet
      open
      onOpenChange={(open, details) => {
        if (open) return;
        if (editor !== null || busy) {
          details.cancel();
          void returnToList();
        } else onClose();
      }}
    >
      <SheetPopup
        className={phone ? "h-[calc(100dvh-3rem)] max-h-[calc(100dvh-3rem)]" : "max-w-[30rem]"}
        data-composer-drawer-layer="true"
        data-persona-sheet=""
        grab={phone}
        side={phone ? "bottom" : "right"}
      >
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {description === undefined ? null : <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        <SheetPanel>{panel}</SheetPanel>
        {editorFoot !== null ? (
          <SheetFooter className="sm:flex-col">{editorFoot}</SheetFooter>
        ) : footer === null ? null : (
          <SheetFooter
            className="absolute inset-x-0 bottom-0 sm:justify-start"
            data-persona-foot=""
          >
            {footer}
          </SheetFooter>
        )}
      </SheetPopup>
    </Sheet>
  );
}

function PersonaGroup({
  group,
  title,
  children,
}: {
  readonly group: string;
  readonly title: string;
  readonly children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1.5" data-persona-group={group}>
      <Text render={<h3 />} className="px-1" id={id} variant="label">
        {title}
      </Text>
      <Card size="rows">{children}</Card>
    </section>
  );
}

function PersonaSheetRow({
  changed,
  item,
  onToggle,
  open,
  pending,
  children,
}: {
  readonly changed: string | undefined;
  readonly item: PersonaRow;
  readonly onToggle: () => void;
  readonly open: boolean;
  readonly pending: boolean;
  readonly children: React.ReactNode;
}) {
  const id = useId();
  const hasText = item.persona !== null;
  return (
    <div data-persona-row={item.key}>
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-start">
        <Radio
          aria-label={item.name || NO_PERSONA}
          className="mt-3.5 justify-self-center after:absolute after:start-1/2 after:top-1/2 after:size-11 after:-translate-1/2 data-disabled:after:pointer-events-none"
          value={item.key}
        />
        <Row
          aria-controls={hasText && open ? id : undefined}
          aria-expanded={hasText ? open : undefined}
          className={cn(
            open &&
              "[&_[data-slot=row-body]>span:first-child]:h-auto [&_[data-slot=row-title]]:whitespace-normal",
          )}
          line={open ? undefined : (changed ?? item.description)}
          meta={
            hasText &&
            (pending ? (
              <Spinner size="xs" />
            ) : (
              <ChevronDownIcon aria-hidden="true" className={cn("size-4", open && "rotate-180")} />
            ))
          }
          onClick={hasText ? onToggle : undefined}
          pressable={hasText}
          render={hasText ? <Button variant="bare" /> : undefined}
          size="sm"
          strong
          title={item.name}
        />
      </div>
      {open && item.persona !== null && (
        <div className="flex flex-col gap-3 pe-3 pb-3 ps-14" id={id}>
          <Text
            render={<p />}
            className="whitespace-pre-wrap wrap-anywhere text-foreground"
            variant="description"
          >
            {item.persona.instructions}
          </Text>
          {(changed ?? (item.missing ? item.description : null)) && (
            <Text variant="remark">{changed ?? item.description}</Text>
          )}
          {children}
        </div>
      )}
    </div>
  );
}

export function PersonaEditorFields({
  editor,
  formId,
  onEdit,
  onSubmit,
}: {
  readonly editor: PersonaEditorState;
  readonly formId: string;
  readonly onEdit: (editor: PersonaEditorState) => void;
  readonly onSubmit: () => void;
}) {
  const count = editor.draft.instructions.trim().length;
  return (
    <form
      className="flex flex-col gap-3"
      data-persona-editor=""
      id={formId}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label className="flex flex-col gap-1">
        <Text variant="heading">Name</Text>
        <Input
          autoComplete="off"
          aria-invalid={editor.errors.name !== undefined}
          nativeInput
          onChange={(event) =>
            onEdit({
              ...editor,
              draft: { ...editor.draft, name: event.target.value },
              errors: { instructions: editor.errors.instructions },
            })
          }
          size="sm"
          value={editor.draft.name}
        />
        {editor.errors.name && (
          <Text role="alert" variant="error">
            {editor.errors.name}
          </Text>
        )}
      </label>
      <label className="flex flex-col gap-1">
        <span className="flex justify-between gap-2">
          <Text variant="heading">Instructions</Text>
          <Text variant={count > MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH ? "error" : "meta"}>
            {count.toLocaleString("en-US")} /{" "}
            {MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH.toLocaleString("en-US")}
          </Text>
        </span>
        <Textarea
          aria-invalid={editor.errors.instructions !== undefined}
          onChange={(event) =>
            onEdit({
              ...editor,
              draft: { ...editor.draft, instructions: event.target.value },
              errors: { name: editor.errors.name },
            })
          }
          rows={10}
          size="sm"
          value={editor.draft.instructions}
        />
        {editor.errors.instructions && (
          <Text role="alert" variant="error">
            {editor.errors.instructions}
          </Text>
        )}
      </label>
    </form>
  );
}
