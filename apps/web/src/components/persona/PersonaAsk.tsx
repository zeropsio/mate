/** The Mate's first-pass question, while its settings hold no persona. */
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import { UserRoundIcon } from "lucide-react";
import { useId } from "react";

import { cn } from "~/lib/utils";
import { PERSONA_OWN_WAY, type MatePersonaView } from "./useMatePersonaAsk";
import { LineMark } from "../chat/LineMark";
import { TEXT_EDGE } from "../chat/runTray";
import { InlineButton } from "../ui/button";
import {
  Menu,
  MenuItem,
  MenuItemText,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";

/** The templates about the person, as the sentence offers them: how the Mate talks with them. */
export const PERSONA_CHOICES = PREMADE_PERSONA_TEMPLATES.filter(
  (template) => template.about === "you",
).map((template) => ({
  key: template.id,
  name: template.name,
  description: template.description,
}));

const OWN_WAY_WORDS = "its own way";
const OWN_WAY_MEANS = "No persona: it works the way its agent does.";

/** How each way ends the sentence; a way with no words of its own ends it by its name. */
const ENDS: Readonly<Record<string, string>> = {
  guide: "as your guide",
  explainer: "as your explainer",
  "creative-partner": "as your creative partner",
  teacher: "as your teacher",
  direct: "the direct way",
};

/** The sentence's last words for what the Mate holds, or for the way just pressed. */
export function personaWayWords(view: MatePersonaView): string {
  const key = view.saving ?? PERSONA_OWN_WAY;
  if (key === PERSONA_OWN_WAY) return OWN_WAY_WORDS;
  return ENDS[key] ?? `as ${PERSONA_CHOICES.find((choice) => choice.key === key)?.name ?? key}`;
}

/**
 * The sentence. `who` begins it: the Mate's name on a line of its own. A press that did not take
 * says why under the sentence, with the way to press it again.
 */
export function PersonaSentence({
  view,
  who,
}: {
  readonly view: MatePersonaView;
  readonly who: string;
}) {
  return (
    <div className="grid min-w-0 gap-1" data-persona-sentence="">
      <Text render={<p />} variant="voice">
        {who} works with you <PersonaWay view={view} />.
      </Text>
      <PersonaFailure view={view} />
    </div>
  );
}

/**
 * The sentence's last words as the choice: the underlined words open the ways the Mate can work,
 * and a press shows as saving beside them until the Mate holds it. A Mate's empty conversation
 * ends its headline with them ("What should Ada do on Shop, its own way?").
 */
export function PersonaWay({
  view,
  align = "start",
}: {
  readonly view: MatePersonaView;
  readonly align?: "start" | "center";
}) {
  const id = useId();
  return (
    <>
      <Menu>
        <MenuTrigger
          render={
            <InlineButton
              aria-label={`How ${view.mateName} works with you: ${personaWayWords(view)}`}
              tone="picker"
            />
          }
        >
          {personaWayWords(view)}
        </MenuTrigger>
        <MenuPopup align={align}>
          <MenuRadioGroup
            onValueChange={(value) => {
              if (typeof value === "string") view.onPick(value);
            }}
            value={view.saving ?? PERSONA_OWN_WAY}
          >
            <MenuRadioItem
              aria-describedby={`${id}-own`}
              closeOnClick
              data-persona-way={PERSONA_OWN_WAY}
              value={PERSONA_OWN_WAY}
            >
              <MenuItemText
                description={OWN_WAY_MEANS}
                descriptionId={`${id}-own`}
                label="Its own way"
              />
            </MenuRadioItem>
            {PERSONA_CHOICES.map((choice) => (
              <MenuRadioItem
                aria-describedby={`${id}-${choice.key}`}
                closeOnClick
                data-persona-way={choice.key}
                key={choice.key}
                value={choice.key}
              >
                <MenuItemText
                  description={choice.description}
                  descriptionId={`${id}-${choice.key}`}
                  label={choice.name}
                />
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuItem onClick={view.onOpenPersonaSheet}>Write your own…</MenuItem>
        </MenuPopup>
      </Menu>
      {view.saving === null ? null : (
        <>
          {" "}
          <Spinner aria-label="Saving" className="inline-block align-[-0.125em]" size="xs" />
        </>
      )}
    </>
  );
}

/** Why the last press did not take, with the way to press it again; nothing while none failed. */
export function PersonaFailure({ view }: { readonly view: MatePersonaView }) {
  const { failure } = view;
  return failure === null ? null : (
    <Text render={<p />} role="alert" variant="error">
      {failure.words}
      {" · "}
      <InlineButton onClick={() => view.onPick(failure.choice)}>Try again</InlineButton>
    </Text>
  );
}

/**
 * The sentence as the Mate's first message while it sets its project up: a line on the text edge
 * under its setup's ask, by the Mate's name, until a persona is chosen.
 */
export function PersonaAsk(props: MatePersonaView) {
  return (
    <div
      className={cn(TEXT_EDGE, "flex min-w-0 items-start gap-2 text-muted-foreground")}
      data-ask-kind="persona"
      data-persona-ask="setup"
    >
      <LineMark>
        <UserRoundIcon aria-hidden="true" />
      </LineMark>
      <PersonaSentence view={props} who={props.mateName} />
    </div>
  );
}
