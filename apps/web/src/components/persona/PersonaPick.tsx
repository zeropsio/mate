/**
 * A persona picked for someone other than the Mate (a crewmate): a quiet chip naming it, and under
 * it the Persona sheet's templates in a popover: None, the templates about the work ("What it
 * focuses on"), the organization's, then *Write your own…*, which turns the popover into the
 * Persona sheet's editor fields. The one in use carries a check. A template is taken with its reference,
 * as the Mate's own persona keeps it; the templates about working with a person are not offered.
 */
import type { MatePersona } from "@t3tools/contracts";
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import { CheckIcon, ChevronDownIcon, DramaIcon, PenLineIcon, type LucideIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Row } from "../ui/row";
import { Separator } from "../ui/separator";
import { Text } from "../ui/text";
import { cn } from "~/lib/utils";
import {
  mateIn,
  personaFromEditor,
  personaFromTemplate,
  personaTemplateGroups,
  type OrgPersonaTemplatesInput,
  type PersonaTemplateRow,
} from "./PersonaPanel.logic";
import { PersonaEditorFields, type PersonaEditorState } from "./PersonaSheetView";
import { personaIcon } from "./personaIcon";

export interface PersonaPickWords {
  /** The chip's accessible name: "Persona". */
  readonly label: string;
  /** The chip while there is none: "No persona". */
  readonly none: string;
  /** The first row and its line: "None", "It works its own way." */
  readonly noneRow: string;
  readonly noneLine: string;
  readonly writeOwn: string;
}

export function PersonaPick({
  name,
  persona,
  org,
  words,
  disabled = false,
  onPick,
}: {
  /** Whose persona it is, as the editor's words name them. */
  readonly name: string;
  readonly persona: MatePersona | null;
  /** The organization's templates (`useOrgPersonaTemplates`). */
  readonly org: OrgPersonaTemplatesInput;
  readonly words: PersonaPickWords;
  readonly disabled?: boolean;
  readonly onPick: (persona: MatePersona | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [editor, setEditor] = useState<PersonaEditorState | null>(null);
  const formId = useId();
  const ref = persona?.template;
  const groups = personaTemplateGroups(PREMADE_PERSONA_TEMPLATES, org).filter(
    (group) => group.key !== "you" && group.rows.length > 0,
  );
  // A persona written by hand is reopened on its own text; none opens the editor empty.
  const own = persona !== null && ref === undefined ? persona : null;
  const pick = (next: MatePersona | null) => {
    setOpen(false);
    setEditor(null);
    onPick(next);
  };
  const write = () =>
    setEditor({
      kind: own === null ? "write" : "edit",
      initial: own ?? { name: "", instructions: "" },
      draft: own ?? { name: "", instructions: "" },
      errors: {},
    });
  const save = () => {
    if (editor === null) return;
    const read = personaFromEditor(editor.draft);
    if (read.ok) pick(read.persona);
    else setEditor({ ...editor, errors: read.errors });
  };

  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setEditor(null);
      }}
      open={open}
    >
      <PopoverTrigger
        render={
          <Button
            aria-label={`${words.label}: ${persona?.name ?? words.none}`}
            className="min-w-0 shrink"
            disabled={disabled}
            size="sm"
            variant="ghost-muted"
          />
        }
      >
        <Glyph icon={persona === null ? DramaIcon : personaIcon(ref)} />
        <span className="min-w-0 truncate">{persona?.name ?? words.none}</span>
        <ChevronDownIcon aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPopup align="start" padding="compact" width="lg">
        {editor !== null ? (
          <div className="flex flex-col gap-3">
            <PersonaEditorFields
              editor={editor}
              formId={formId}
              onEdit={setEditor}
              onSubmit={save}
            />
            <div className="flex justify-end gap-2">
              <Button onClick={() => setEditor(null)} size="sm" variant="ghost">
                Cancel
              </Button>
              <Button form={formId} size="sm" type="submit">
                {own === null ? `Use for ${mateIn(name)}` : "Save"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2" data-persona-pick>
            <Row
              aria-current={persona === null ? "true" : undefined}
              lead={<PersonaMark icon={DramaIcon} quiet />}
              line={words.noneLine}
              meta={persona === null ? <CheckIcon aria-hidden="true" /> : null}
              onClick={() => pick(null)}
              pressable
              render={<button type="button" />}
              size="sm"
              title={words.noneRow}
            />
            {groups.map((group) => (
              <section className="flex flex-col" data-persona-group={group.key} key={group.key}>
                <Text className="px-3 pb-1" render={<h3 />} variant="label">
                  {group.title}
                </Text>
                {group.rows.map((row) => (
                  <TemplateRow
                    inUse={ref?.source === row.source && ref.id === row.template.id}
                    key={row.key}
                    onPick={() => pick(personaFromTemplate(row.source, row.template))}
                    row={row}
                  />
                ))}
              </section>
            ))}
            <Separator />
            <Row
              aria-current={own === null ? undefined : "true"}
              lead={<PersonaMark icon={PenLineIcon} />}
              meta={own === null ? null : <CheckIcon aria-hidden="true" />}
              onClick={write}
              pressable
              render={<button type="button" />}
              size="sm"
              title={words.writeOwn}
            />
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}

/** A template to take: the one in use carries a check at its end. */
function TemplateRow(props: {
  readonly row: PersonaTemplateRow;
  readonly inUse: boolean;
  readonly onPick: () => void;
}) {
  const { row } = props;
  return (
    <Row
      aria-current={props.inUse ? "true" : undefined}
      data-persona-template={row.key}
      lead={
        <PersonaMark icon={personaIcon({ source: row.source, id: row.template.id, revision: 0 })} />
      }
      line={row.template.description === "" ? null : row.template.description}
      lineWraps
      meta={props.inUse ? <CheckIcon aria-hidden="true" /> : null}
      onClick={props.onPick}
      pressable
      render={<button type="button" />}
      size="sm"
      title={row.template.name}
    />
  );
}

/** A persona's or a template's mark: the lead of its row, quiet where nothing is chosen. */
function PersonaMark(props: { readonly icon: LucideIcon; readonly quiet?: boolean }) {
  const Icon = props.icon;
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-4.5", props.quiet ? "text-muted-foreground" : "text-foreground")}
    />
  );
}

function Glyph(props: { readonly icon: LucideIcon }) {
  const Icon = props.icon;
  return <Icon aria-hidden="true" />;
}
