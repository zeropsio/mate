import type { RefObject } from "react";

import { Input } from "../ui/input";

/**
 * A Mate's name as the big line under its face (the New project page's Mate step, the add-Mate
 * dialog), editable where it stands: a press puts the caret in it and typing changes it, with no
 * field drawn around it — the caret is the only sign. *Shuffle* rolls it too.
 */
export function MateNameText({
  value,
  onValueChange,
  describedBy,
  invalid = false,
  readOnly = false,
  placeholder,
  inputRef,
}: {
  readonly value: string;
  readonly onValueChange: (typed: string) => void;
  /** The quiet line saying what is wrong with it, or what Add waits on. */
  readonly describedBy?: string | undefined;
  readonly invalid?: boolean;
  readonly readOnly?: boolean;
  /** What stands in its place once its person cleared it. */
  readonly placeholder?: string | undefined;
  readonly inputRef?: RefObject<HTMLInputElement | null> | undefined;
}) {
  return (
    <Input
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-label="Mate's name"
      autoComplete="off"
      maxLength={40}
      onChange={(event) => {
        onValueChange(event.target.value);
      }}
      placeholder={placeholder}
      readOnly={readOnly}
      ref={inputRef}
      size="inline"
      spellCheck={false}
      unstyled
      value={value}
    />
  );
}
