import type { ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import { useId, useState } from "react";

import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Section } from "~/components/ui/section";
import { Sheet, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { Text } from "~/components/ui/text";
import { MateFacePicker } from "../MateFacePicker";

export function MateIdentitySheet({
  name,
  rename,
  face,
  pending,
  onClose,
}: {
  readonly name: string;
  readonly rename?: {
    readonly validate: (name: string) => string | undefined;
    readonly change: (name: string) => void;
    readonly error: string | null;
    readonly hold?: string | undefined;
  };
  readonly face?: {
    readonly value: ZeropsMateFace;
    readonly change?: (face: ZeropsMateFace) => void;
    readonly error: string | null;
  };
  readonly pending: boolean;
  readonly onClose: () => void;
}) {
  const nameId = useId();
  const [value, setValue] = useState(name);
  const [invalid, setInvalid] = useState<string>();
  const typed = value.replace(/\s+/g, " ").trim();
  const changeFace = face?.change;

  return (
    <Sheet
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
    >
      <SheetPopup className="max-w-lg max-sm:w-full" data-zerops-surface="mate-identity">
        <SheetHeader>
          <SheetTitle>Name and face</SheetTitle>
        </SheetHeader>
        <SheetPanel>
          {rename === undefined ? (
            <section className="grid gap-1">
              <Text variant="heading">Mate’s name</Text>
              <Text variant="description">{name}</Text>
            </section>
          ) : (
            <form
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (pending || rename.hold !== undefined || name === typed) return;
                const error = rename.validate(typed);
                setInvalid(error);
                if (error === undefined) rename.change(typed);
              }}
            >
              <Label htmlFor={nameId}>Mate’s name</Label>
              <div className="flex items-center gap-2">
                <Input
                  aria-invalid={invalid === undefined ? undefined : true}
                  aria-describedby={invalid === undefined ? undefined : `${nameId}-error`}
                  className="min-w-0 flex-1"
                  disabled={pending || rename.hold !== undefined}
                  id={nameId}
                  onChange={(event) => {
                    setValue(event.target.value);
                    setInvalid(undefined);
                  }}
                  value={value}
                />
                <Button
                  disabled={pending || rename.hold !== undefined || typed === name}
                  size="sm"
                  type="submit"
                  variant="secondary"
                >
                  Rename
                </Button>
              </div>
              {rename.hold === undefined ? null : <Text variant="note">{rename.hold}</Text>}
              <Failure
                cause={invalid ?? rename.error}
                id={`${nameId}-error`}
                role="alert"
                size="line"
              />
            </form>
          )}
          {face === undefined ? null : (
            <Section title="Face">
              {changeFace === undefined ? (
                <Text variant="note">Waiting for HQ to confirm access to change the face.</Text>
              ) : (
                <fieldset className="min-w-0" disabled={pending}>
                  <MateFacePicker
                    face={face.value}
                    onPickShape={(shape) => changeFace({ ...face.value, shape })}
                    onPickTint={(tint) => changeFace({ ...face.value, tint })}
                  />
                </fieldset>
              )}
              <Failure cause={face.error} role="alert" size="line" />
            </Section>
          )}
        </SheetPanel>
      </SheetPopup>
    </Sheet>
  );
}
