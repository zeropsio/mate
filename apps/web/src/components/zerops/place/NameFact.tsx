/**
 * A new place's name in its facts (Karel 12-20 14:05: "aby tam nebyl ten input defaultně vypsaný
 * ... ale aby bylo jasný, že ty lidi to můžou zeditovat"): the proposed name as a token press
 * (`InlineButton tone="token"`) with its pencil, so it reads as a value that can change; pressed, it becomes the field in its own line
 * (`Input size="inline"`), and Enter, Escape or leaving it sets it back to words. A problem with
 * the name keeps the field open with its reason under it, so the press is never dead.
 */
import { PencilIcon } from "lucide-react";
import { useId, useState } from "react";

import { InlineButton } from "../../ui/button";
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
  const [editing, setEditing] = useState(false);
  const open = editing || problem !== undefined;
  if (!open) {
    return (
      <InlineButton
        aria-label={`${label}: ${value}. Change it`}
        className="group max-w-full"
        disabled={disabled}
        onClick={() => setEditing(true)}
        tone="token"
      >
        {value}{" "}
        <PencilIcon
          aria-hidden="true"
          className="text-muted-foreground transition-colors group-hover:text-foreground"
        />
      </InlineButton>
    );
  }
  return (
    <span className="grid gap-1">
      <Input
        aria-describedby={problem === undefined ? undefined : `${id}-problem`}
        aria-invalid={problem === undefined ? undefined : true}
        aria-label={label}
        autoComplete="off"
        autoFocus
        className="max-w-full"
        disabled={disabled}
        onBlur={() => setEditing(false)}
        onChange={(event) => onChange(event.currentTarget.value)}
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === "Escape") {
            // Escape ends the edit, never the dialog around it.
            event.preventDefault();
            event.stopPropagation();
            setEditing(false);
          }
        }}
        size="inline"
        spellCheck={false}
        value={value}
      />
      {problem === undefined ? null : (
        <Text id={`${id}-problem`} render={<span />} variant="error">
          {problem}
        </Text>
      )}
    </span>
  );
}
