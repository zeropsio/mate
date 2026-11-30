/**
 * One field, one verb. Used to rename an agent and to rename a group; the
 * caller says what is being renamed and what a good name is.
 */
import { Text } from "~/components/ui/text";
import { Failure } from "~/components/ui/failure";
import { useId, useState, type ReactNode } from "react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

export function ZeropsRenameForm({
  title,
  description,
  label,
  initialValue,
  submitLabel,
  validate,
  holds,
  pending = false,
  error: refusal = null,
  children,
  onCancel,
  onSubmit,
}: {
  readonly title: string;
  readonly description?: string;
  readonly label: string;
  readonly initialValue: string;
  readonly submitLabel: string;
  /** Why the value will not do, said once it was pressed. */
  readonly validate: (value: string) => string | undefined;
  /** Why the value will not do, said as it is typed: the press waits for another. */
  readonly holds?: (value: string) => ReactNode | undefined;
  /** The press is in flight: the form waits for its answer and takes no second press. */
  readonly pending?: boolean;
  /** Why the last press was refused, said in the dialog that made it. */
  readonly error?: string | null;
  /** What the caller says under the field: how the write it started stands. */
  readonly children?: ReactNode;
  readonly onCancel: () => void;
  readonly onSubmit: (value: string) => void;
}) {
  const id = useId();
  const [value, setValue] = useState(initialValue);
  const [submitted, setSubmitted] = useState(false);
  const sent = value.replace(/\s+/g, " ").trim();
  const held = pending ? undefined : holds?.(sent);
  const error = validate(value);
  const said = held ?? (submitted ? error : undefined);

  return (
    <form
      className="flex min-h-0 flex-col"
      data-zerops-surface="rename-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || held !== undefined) return;
        setSubmitted(true);
        if (error !== undefined) return;
        onSubmit(sent);
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description === undefined ? null : <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      <DialogPanel>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-value`}>{label}</Label>
          <Input
            aria-invalid={said !== undefined ? true : undefined}
            autoFocus
            id={`${id}-value`}
            onChange={(event) => {
              setValue(event.target.value);
            }}
            value={value}
          />
          {said !== undefined ? (
            <Text render={<p />} role="alert" variant="error">
              {said}
            </Text>
          ) : null}
        </div>
        {children}
      </DialogPanel>
      <DialogFooter>
        <Failure cause={refusal} className="me-auto min-h-5 self-center" role="alert" size="line" />
        <Button onClick={onCancel} type="button" variant="ghost">
          Cancel
        </Button>
        <Button
          aria-busy={pending || undefined}
          disabled={pending || held !== undefined}
          type="submit"
        >
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ZeropsRenameDialog({
  open,
  onOpenChange,
  ...form
}: Parameters<typeof ZeropsRenameForm>[0] & {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogPopup className="max-w-md">
        <ZeropsRenameForm {...form} />
      </DialogPopup>
    </Dialog>
  );
}
