import type { MatePersona } from "@t3tools/contracts";
import { ChevronDownIcon, ChevronRightIcon, DramaIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useOrgPersonaTemplates } from "~/zerops/usePersonaTemplates";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { RadioGroup, RadioRow } from "../ui/radio-group";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "../ui/sheet";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import {
  NO_PERSONA,
  samePersona,
  type OrgPersonaTemplatesInput,
  type WrittenPersona,
} from "./PersonaPanel.logic";
import { personaChoices, personaScope } from "./PersonaPicker.logic";

interface PersonaPickerProps {
  readonly mate: string;
  readonly automated: boolean;
  readonly persona: MatePersona | null | undefined;
  readonly written: WrittenPersona;
  readonly available: boolean;
  readonly pending?: { readonly persona: MatePersona | null } | undefined;
  readonly onPick: (persona: MatePersona | null) => void;
  readonly onOpenSheet: (group?: "org") => void;
}

/** Demand HQ's templates only while the person is choosing a persona. */
export function ConnectedPersonaPicker(props: PersonaPickerProps) {
  const [open, setOpen] = useState(false);
  const org = useOrgPersonaTemplates(open);
  return <PersonaPicker {...props} open={open} onOpenChange={setOpen} org={org} />;
}

export function PersonaPicker({
  mate,
  automated,
  persona,
  written,
  available,
  pending,
  open,
  onOpenChange,
  org,
  onPick,
  onOpenSheet,
}: PersonaPickerProps & {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly org: OrgPersonaTemplatesInput;
}) {
  const phone = useMediaQuery("max-sm");
  const [confirmation, setConfirmation] = useState<{
    readonly before: MatePersona;
    readonly next: MatePersona | null;
  } | null>(null);
  const currentConfirmation =
    confirmation !== null && persona != null && samePersona(confirmation.before, persona)
      ? confirmation
      : null;
  const choiceList =
    open && persona !== undefined ? personaChoices(mate, persona, written, org) : null;
  const canPick = available && pending === undefined && persona !== undefined;
  const label =
    persona === undefined ? "Persona" : (pending?.persona?.name ?? persona?.name ?? NO_PERSONA);
  const trigger = (
    <Button
      aria-label={persona === undefined ? "Reading persona" : `Persona: ${label}`}
      // A toolbar as narrow as a phone's composer (under 28rem) keeps the persona mark and drops
      // the name: the name beside the model and the presses did not fit in one row there.
      className="min-w-[calc(6ch+3.75rem)] max-w-full shrink @max-md:min-w-fit"
      data-composer-persona=""
      disabled={!canPick}
      size="sm"
      variant={persona != null && pending === undefined ? "ghost" : "ghost-muted"}
    >
      <DramaIcon aria-hidden="true" />
      <span className="min-w-0 truncate @max-md:hidden">{label}</span>
      {pending !== undefined || persona === undefined ? (
        <Spinner aria-label={pending === undefined ? "Reading" : "Switching"} size="xs" />
      ) : (
        <ChevronDownIcon aria-hidden="true" />
      )}
    </Button>
  );

  const pick = (choice: NonNullable<typeof choiceList>["active"]) => {
    onOpenChange(false);
    if (!canPick || choiceList === null || choice.id === choiceList.active.id) return;
    if (persona != null && choiceList.requiresConfirmation) {
      setConfirmation({ before: persona, next: choice.persona });
      return;
    }
    onPick(choice.persona);
  };
  const read = (group?: "org") => {
    onOpenChange(false);
    onOpenSheet(group);
  };
  const description = personaScope(mate, automated);
  const rows = choiceList?.groups.map((group) => (
    <div key={group.id} data-persona-picker-group={group.id}>
      {group.title && (
        <Text className="block px-2 pt-2 pb-1" render={<div />} variant="label">
          {group.title}
        </Text>
      )}
      {group.choices.map((choice) => {
        const title = choice.persona?.name ?? NO_PERSONA;
        return phone ? (
          <RadioRow
            data-persona-choice={choice.id}
            disabled={!canPick}
            key={choice.id}
            line={choice.detail}
            title={title}
            value={choice.id}
          />
        ) : (
          <MenuRadioItem
            data-persona-choice={choice.id}
            disabled={!canPick}
            key={choice.id}
            closeOnClick
            value={choice.id}
            variant="check"
          >
            <span className="block truncate">{title}</span>
            {choice.detail === undefined ? null : <Text variant="note">{choice.detail}</Text>}
          </MenuRadioItem>
        );
      })}
      {group.note?.kind === "loading" ? (
        <div className="grid gap-3 px-2 py-2" aria-label="Reading organization templates">
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ) : group.note?.kind === "failed" || group.note?.kind === "stale" ? (
        <Text className="block px-2 pb-1" variant="note">
          {group.note.text}
        </Text>
      ) : null}
      {group.total !== undefined && (
        <PersonaSheetDoor phone={phone} onOpen={() => read("org")}>
          All {group.total}
        </PersonaSheetDoor>
      )}
    </div>
  ));
  const pickId = (id: unknown) => {
    const choice = choiceList?.groups
      .flatMap((group) => group.choices)
      .find((row) => row.id === id);
    if (choice !== undefined) pick(choice);
  };

  return (
    <>
      {phone ? (
        <Sheet open={open} onOpenChange={onOpenChange}>
          <SheetTrigger render={trigger} />
          <SheetPopup
            data-composer-drawer-layer="true"
            data-persona-picker=""
            grab
            showCloseButton={false}
            side="bottom"
          >
            <SheetHeader>
              <SheetTitle>Persona</SheetTitle>
              <SheetDescription>{description}</SheetDescription>
            </SheetHeader>
            <SheetPanel>
              <RadioGroup
                aria-label="Persona"
                layout="list"
                value={choiceList?.active.id ?? ""}
                onValueChange={pickId}
              >
                {rows}
              </RadioGroup>
            </SheetPanel>
            <SheetFooter variant="bare">
              <PersonaSheetDoor phone onOpen={() => read()}>
                Read and write personas
              </PersonaSheetDoor>
            </SheetFooter>
          </SheetPopup>
        </Sheet>
      ) : (
        <Menu open={open} onOpenChange={onOpenChange}>
          <MenuTrigger render={trigger} />
          <MenuPopup align="start" data-persona-picker="" side="top" width="md">
            <div className="grid gap-0.5 px-2 py-1.5">
              <Text variant="heading">Persona</Text>
              <Text variant="note">{description}</Text>
            </div>
            <MenuSeparator />
            <MenuRadioGroup
              aria-label="Persona"
              value={choiceList?.active.id ?? ""}
              onValueChange={pickId}
            >
              {rows}
            </MenuRadioGroup>
            <MenuSeparator />
            <PersonaSheetDoor phone={false} onOpen={() => read()}>
              Read and write personas
            </PersonaSheetDoor>
          </MenuPopup>
        </Menu>
      )}
      <AlertDialog
        open={currentConfirmation !== null}
        onOpenChange={(shown) => !shown && setConfirmation(null)}
      >
        <AlertDialogPopup data-composer-drawer-layer="true">
          <AlertDialogHeader>
            <AlertDialogTitle>Switch persona?</AlertDialogTitle>
            <AlertDialogDescription>
              Switching drops “{currentConfirmation?.before.name}”. Its text will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="secondary" />}>Cancel</AlertDialogClose>
            <AlertDialogClose
              disabled={!canPick}
              onClick={() => {
                if (currentConfirmation !== null) onPick(currentConfirmation.next);
              }}
              render={<Button variant="destructive" />}
            >
              Switch
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}

function PersonaSheetDoor({
  children,
  onOpen,
  phone,
}: {
  readonly children: ReactNode;
  readonly onOpen: () => void;
  readonly phone: boolean;
}) {
  const words = (
    <>
      {children}
      <ChevronRightIcon aria-hidden="true" />
    </>
  );
  return phone ? (
    <Button className="w-full justify-between" onClick={onOpen} variant="ghost">
      {words}
    </Button>
  ) : (
    <MenuItem className="justify-between" onClick={onOpen}>
      {words}
    </MenuItem>
  );
}
