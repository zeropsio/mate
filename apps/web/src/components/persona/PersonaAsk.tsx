/**
 * A new Mate asking its person how to work with them: the templates about the person as one line
 * of choices, each a press that saves it at once, with what the one pointed at or lit means said
 * under them. What is lit is what the Mate holds, so another press changes it and nothing has to
 * be confirmed or put away. A new project's first screen draws it under its composer
 * (`PersonaAskHero`); while the Mate sets its project up it is the Mate's first message, in the
 * card a Mate asks everything in (`PersonaAsk`).
 */
import { PREMADE_PERSONA_TEMPLATES } from "@t3tools/shared/personaTemplates";
import { useState } from "react";

import { cn } from "~/lib/utils";
import type { MatePersonaAskView, PersonaAskMoment } from "./useMatePersonaAsk";
import { AskCard, AskFooter } from "../ask/AskCard";
import type { AskState } from "../ask/ask.logic";
import { Button, InlineButton } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { Toggle } from "../ui/toggle";
import { personaIcon } from "./personaIcon";

/** The templates about the person, as the ask offers them: how the Mate talks with them. */
export const PERSONA_CHOICES = PREMADE_PERSONA_TEMPLATES.filter(
  (template) => template.about === "you",
).map((template) => ({
  key: template.id,
  name: template.name,
  description: template.description,
  icon: personaIcon({ source: "premade", id: template.id, revision: template.revision }),
}));

const groupLabel = (mateName: string) => `How ${mateName} works with you`;

/**
 * The choices and the line under them. The line says what the choice under the pointer or the
 * keyboard means, else what the lit one means, else that the Mate works its own way; a press that
 * did not take says why there, with the way to press it again.
 */
function PersonaChoices({
  view,
  centred = false,
}: {
  readonly view: MatePersonaAskView;
  readonly centred?: boolean;
}) {
  const [pointed, setPointed] = useState<string | null>(null);
  const lit = view.saving ?? view.persona?.choice ?? null;
  const told = PERSONA_CHOICES.find((choice) => choice.key === (pointed ?? lit));
  const { failure } = view;
  return (
    <div className={cn("grid min-w-0 gap-2", centred && "justify-items-center text-center")}>
      <div
        aria-label={groupLabel(view.mateName)}
        // Set from a text edge, the first choice's words stand on it, its room hanging outside.
        className={cn("flex min-w-0 flex-wrap gap-1", centred ? "justify-center" : "-ms-1.5")}
        role="group"
      >
        {PERSONA_CHOICES.map((choice) => {
          const Icon = choice.icon;
          return (
            <Toggle
              aria-description={choice.description}
              data-persona-choice={choice.key}
              disabled={view.saving !== null && view.saving !== choice.key}
              key={choice.key}
              onBlur={() => setPointed(null)}
              onFocus={() => setPointed(choice.key)}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setPointed(choice.key);
              }}
              onPointerLeave={() => setPointed(null)}
              onPressedChange={() => view.onPick(choice.key)}
              pressed={lit === choice.key}
              size="sm"
              variant="chip"
            >
              {view.saving === choice.key ? <Spinner size="sm" /> : <Icon aria-hidden="true" />}
              {choice.name}
            </Toggle>
          );
        })}
        <Button onClick={view.onOpenPersonaPage} size="sm" variant="ghost-muted">
          More…
        </Button>
      </div>
      {failure === null || pointed !== null ? (
        <Text className="min-h-5" data-persona-told="" render={<p />} variant="remark">
          {told?.description ?? `Until you pick, ${view.mateName} works its own way.`}
        </Text>
      ) : (
        <Text className="min-h-5" render={<p />} role="alert" variant="remark">
          <span className="text-status-failed-text">{failure.words}</span>
          {" · "}
          <InlineButton onClick={() => view.onPick(failure.choice)}>Try again</InlineButton>
        </Text>
      )}
    </div>
  );
}

/**
 * A new project's ask under its composer, where the headline over it asks what the Mate should
 * do: a second, quieter question from a zero-height seat (its caller's), so neither its coming nor
 * its answer moves the composer.
 */
export function PersonaAskHero(props: MatePersonaAskView) {
  return (
    <section
      aria-label={groupLabel(props.mateName)}
      className="grid justify-items-center gap-2.5 motion-safe:animate-zerops-appear"
      data-ask-kind="persona"
      data-persona-ask="hero"
    >
      <Text render={<p />} variant="heading">
        {props.persona === null
          ? `How should ${props.mateName} work with you?`
          : `${props.mateName} works as ${props.persona.name}`}
      </Text>
      <PersonaChoices centred view={props} />
    </section>
  );
}

const why = (moment: PersonaAskMoment, project: string) =>
  `${moment === "setup" ? `While I set up ${project}` : `Before we start on ${project}`}: how ` +
  "should I talk with you and go about the work?";

/** The ask as a card says it: asking until the Mate holds a persona, then what it works as. */
const askState = (view: MatePersonaAskView): AskState =>
  view.persona === null
    ? { kind: "waiting" }
    : { kind: "done", words: `${view.mateName} works as ${view.persona.name}`, told: null };

/** The Mate's first message while it sets its project up: the ask in the conversation's card. */
export function PersonaAsk(props: MatePersonaAskView) {
  const state = askState(props);
  return (
    <AskCard
      askId="persona"
      density="full"
      footer={
        state.kind === "done" ? (
          <AskFooter
            action={
              <Button onClick={props.onOpenPersonaPage} size="sm" variant="ghost">
                Change
              </Button>
            }
            density="full"
            state={state}
          />
        ) : null
      }
      kind="persona"
      state={state.kind}
      title={`Choose how ${props.mateName} works with you`}
      where={null}
      why={{ who: props.mateName, words: why(props.moment, props.project) }}
    >
      {state.kind === "done" ? null : <PersonaChoices view={props} />}
    </AskCard>
  );
}
