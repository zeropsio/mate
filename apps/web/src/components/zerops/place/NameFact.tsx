/**
 * A new place's name in its facts: the kit's own field (`Input size="sm"`, its border, radius and
 * padding as every other field has), filling the value column as the other facts do, so it reads
 * as something to type in (Karel 12-20 14:05 "aby bylo jasný, že ty lidi to můžou zeditovat";
 * 15:57 the inline field "má úplně jiný charakter než všechny ostatní inputy"). A problem with the
 * name marks the field and says why under it.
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
      size="sm"
      spellCheck={false}
      value={value}
    />
  );
  if (problem === undefined) return field;
  return (
    <span className="grid gap-1">
      {field}
      <Text id={`${id}-problem`} render={<span />} variant="error">
        {problem}
      </Text>
    </span>
  );
}
