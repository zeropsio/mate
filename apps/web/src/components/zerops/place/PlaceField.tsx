/**
 * A field of a confirm that adds a place (its name, its branch, its address, its repository): its
 * `Label` over the control, full width, and under it one line's room always held for its hint or
 * its error, so a word said under it never moves what stands below.
 */
import type { ReactNode } from "react";

import { Label } from "../../ui/label";
import { Text } from "../../ui/text";

export function PlaceField({
  id,
  label,
  optional = false,
  hint,
  error,
  children,
}: {
  /** The control's id, which the label names and the line describes (`${id}-line`). */
  readonly id: string;
  readonly label: string;
  /** Said muted after the label. */
  readonly optional?: boolean;
  /** What the field leads to, under it, muted. */
  readonly hint?: ReactNode;
  /** What is wrong with it, under it in the failed ink; said instead of the hint. */
  readonly error?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-1.5" data-place-field="">
      <Label htmlFor={id}>
        {label}
        {optional ? <span className="font-normal text-muted-foreground">optional</span> : null}
      </Label>
      {children}
      <Text
        className="min-h-4.5 leading-4.5"
        id={`${id}-line`}
        render={<div />}
        variant={error === undefined || error === null ? "note" : "error"}
      >
        {error ?? hint}
      </Text>
    </div>
  );
}
