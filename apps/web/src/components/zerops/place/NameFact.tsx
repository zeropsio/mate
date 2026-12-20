/**
 * A new place's name in its facts, as the kit draws a field that is part of the text around it
 * (`Input size="inline"`, kit § Input, Inline): the name in the fact's own type and height, as wide
 * as its words, with the hairline ring that says it can be typed in, and never a form box (Karel
 * 12-20 14:05, "ale aby bylo jasný, že ty lidi to můžou zeditovat", and 15:00, "Podívej se, co je
 * v kitu"). A problem with the name marks the field and says why under it.
 */
import { useId } from "react";

import { Input } from "../../ui/input";
import { Text } from "../../ui/text";

export function NameFact({
  value,
  onChange,
  problem,
  disabled,
  label,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Why the name cannot be sent (taken, empty), once the press was pressed. */
  readonly problem?: string | undefined;
  readonly disabled?: boolean | undefined;
  /** What the field is, for a reader that hears it. */
  readonly label: string;
}) {
  const id = useId();
  const field = (
    <Input
      aria-describedby={problem === undefined ? undefined : `${id}-problem`}
      aria-invalid={problem === undefined ? undefined : true}
      aria-label={label}
      autoComplete="off"
      disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.value)}
      onKeyDown={(event) => {
        // Enter keeps the name, never sends the dialog around it.
        if (event.key === "Enter") event.preventDefault();
      }}
      size="inline"
      spellCheck={false}
      value={value}
    />
  );
  if (problem === undefined) return field;
  return (
    <span className="grid justify-items-start gap-1">
      {field}
      <Text id={`${id}-problem`} render={<span />} variant="error">
        {problem}
      </Text>
    </span>
  );
}
