"use client";

import { useCommitOnBlur } from "~/hooks/useCommitOnBlur";
import { Input, type InputProps } from "./input";

type DraftInputProps = Omit<InputProps, "value" | "onChange" | "defaultValue"> & {
  readonly value: string;
  readonly onCommit: (next: string) => void;
  /** Enter commits the value also unchanged: it was refused, and may be sent again. */
  readonly enterRepeats?: boolean;
};

/**
 * Text `<Input>` that buffers keystrokes locally and invokes `onCommit`
 * only when the user finishes editing (blur or Enter). Prevents each
 * keystroke from triggering a settings-wide re-render or a server RPC
 * round-trip, which otherwise makes fields backed by a server-hydrated
 * value feel laggy.
 */
export function DraftInput({ value, onCommit, enterRepeats, ...rest }: DraftInputProps) {
  const bag = useCommitOnBlur(value, onCommit, enterRepeats);
  return <Input {...rest} {...bag} />;
}
