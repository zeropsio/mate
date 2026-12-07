/**
 * A persona picked for someone other than the Mate (a crewmate): a quiet chip naming it, and under
 * it the Persona page's own list in a popover: None, the templates about the work ("What it
 * focuses on"), the organization's, then *Write your own…*, which turns the popover into the
 * Persona page's editor. The one in use carries a check. A template is taken with its reference,
 * as the Mate's own persona keeps it; the templates about working with a person are not offered.
 */
import type { MatePersona } from "@t3tools/contracts";
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import { CheckIcon, ChevronDownIcon, DramaIcon, PenLineIcon, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Row } from "../ui/row";
import { Separator } from "../ui/separator";
import { Text } from "../ui/text";
import {
  PERSONA_WORDS,
  personaFromEditor,
  personaFromTemplate,
  personaTemplateGroups,
  type OrgPersonaTemplatesInput,
  type PersonaDraft,
} from "./PersonaPanel.logic";
import { PersonaEditor, PersonaMark, TemplateRow } from "./PersonaPanel";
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
  const [writing, setWriting] = useState(false);
  const ref = persona?.template;
  const groups = personaTemplateGroups(PREMADE_PERSONA_TEMPLATES, org, ref).filter(
    (group) => group.key !== "you" && group.rows.length > 0,
  );
  // A persona written by hand is reopened on its own text; none opens the editor empty.
  const own = persona !== null && ref === undefined ? persona : null;
  // "Use for <name>" names the one it is written for; a persona written by hand saves.
  const keep = PERSONA_WORDS.useFor(name);
  const pick = (next: MatePersona | null) => {
    setOpen(false);
    onPick(next);
  };

  return (
    <Popover
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setWriting(false);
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
        {writing ? (
          <PersonaEditor
            base={own}
            failure={null}
            initial={own === null ? { name: "", instructions: "" } : own}
            mate={name}
            onCancel={() => setWriting(false)}
            onSave={(draft: PersonaDraft) => {
              const read = personaFromEditor(own, draft);
              if (read.ok) pick(read.persona);
              return read.ok ? {} : read.errors;
            }}
            pending={false}
            saveLabel={own === null ? keep : PERSONA_WORDS.save}
          />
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
                    disabled={false}
                    key={row.key}
                    onOpen={() => pick(personaFromTemplate(row.source, row.template))}
                    picks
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
              onClick={() => setWriting(true)}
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

function Glyph(props: { readonly icon: LucideIcon }) {
  const Icon = props.icon;
  return <Icon aria-hidden="true" />;
}
