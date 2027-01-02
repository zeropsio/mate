/**
 * Adding a Mate to a group, as a short form.
 *
 * A Mate is somebody: its dialog asks who — a name, a colour, a shape — and
 * decides the rest (`ZeropsNewMateForm`), its project named in full after its application. Asked
 * for automated Mates, the same dialog stands on them (`AddAutomatedMatesForm`), at the key they
 * run on first where there is none. A
 * Stage is added from its one sheet (`StageSheet`); production is put live from its own row
 * (`PutLiveSheet`). Neither is added here.
 */
import type { EnvironmentRecipeChoice } from "@t3tools/client-runtime/zerops";
import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { useRef, useState, type ComponentProps, type ReactNode } from "react";

import { Dialog, DialogHeader, DialogPopup, DialogTitle } from "../ui/dialog";
import { useDialogSwap } from "./useDialogSwap";
import { newMateDoorTitle, type CreationRecipe } from "./ZeropsEnvironmentCreationDialog.logic";
import type {
  NewMateDoorAction,
  NewMateDoorClosed,
} from "@t3tools/client-runtime/zerops/newMateDoor";
import { ZeropsNewMateForm } from "./ZeropsNewMateForm";
import type { CreationReadsTrouble } from "~/zerops/creationReads";
import type { EnvironmentCreationChoice } from "~/zerops/useEnvironmentCreation";

interface ZeropsEnvironmentCreationFormProps {
  readonly groupName: string;
  /** The name the form starts with: the Mate's own. */
  readonly defaultName: string;
  /** The name an Add started over was asked with (`ZeropsNewMateForm`). */
  readonly askedName?: string | undefined;
  /** Another name free on the account, for a Mate's die (`ZeropsNewMateForm`). */
  readonly proposeAnotherName?: ((current: string) => string) | undefined;
  /** The account's Mates' names, and whether the listing read them all (`takenBotNames`). */
  readonly takenBotNames: TakenBotNames;
  /** Why what a press waits on is not coming (`ZeropsNewMateForm`). */
  readonly unanswered?: CreationReadsTrouble | undefined;
  /** The tier read from the group repo's `main`, when one is merged. */
  readonly tier: Extract<EnvironmentRecipeChoice, { kind: "tier" }> | undefined;
  /**
   * Where the project's recipe stands (`creationRecipe`): being read, or what HQ answered — a
   * recipe, none on `main`, or a read that failed. Only "none" says there is no recipe.
   */
  readonly recipe: CreationRecipe;
  /** The tint the account gives a new Mate of this name (`newMateTint`). */
  readonly defaultTintFor: (name: string) => MateTintId;
  /** The shape a name was asked with before (an Add started over); its tint's where none. */
  readonly defaultShapeFor?: ((name: string) => MateShapeId | undefined) | undefined;
  /** Why the project takes no Mate now, in the Mate's form's place (`newMateDoor`). */
  readonly closed?: NewMateDoorClosed | undefined;
  /** The one thing to do while the project takes no Mate, pressed. */
  readonly onDoorAction?: ((action: NewMateDoorAction) => void) | undefined;
  readonly onCancel: () => void;
  readonly onCreate: (choice: EnvironmentCreationChoice) => void;
  readonly people: ComponentProps<typeof ZeropsNewMateForm>["people"];
  /** The line on Zerops' project limit (`CreditForecastLine`): while it stands, Create waits. */
  readonly forecast?: ReactNode;
}

/** The form on its own, so it can be rendered and read without a portal. */
export function ZeropsEnvironmentCreationForm(props: ZeropsEnvironmentCreationFormProps) {
  return <CreationForm {...props} />;
}

function CreationForm(props: ZeropsEnvironmentCreationFormProps) {
  const { groupName, defaultName, takenBotNames, tier, recipe } = props;
  const { defaultTintFor, defaultShapeFor, closed, onDoorAction, onCancel, onCreate } = props;
  return (
    <ZeropsNewMateForm
      askedBotName={props.askedName}
      closed={closed}
      defaultBotName={defaultName}
      defaultShapeFor={defaultShapeFor}
      defaultTintFor={defaultTintFor}
      groupName={groupName}
      onCancel={onCancel}
      onDoorAction={onDoorAction}
      onCreate={({ name, recipe, face, accessChanges, persona }) => {
        onCreate({
          name,
          withAgent: true,
          recipe,
          face,
          ...(accessChanges === undefined ? {} : { accessChanges }),
          ...(persona === undefined ? {} : { persona }),
        });
      }}
      people={props.people}
      forecast={props.forecast}
      proposeAnotherName={props.proposeAnotherName}
      takenBotNames={takenBotNames}
      unanswered={props.unanswered}
      tier={tier}
      tierLoading={recipe === "reading"}
    />
  );
}

export function ZeropsEnvironmentCreationDialog({
  open,
  onOpenChange,
  landsElsewhere = false,
  automated,
  ...form
}: ZeropsEnvironmentCreationFormProps & {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Automated Mates in the form's place, under their own title, or the key they want first. */
  readonly automated?:
    | { readonly title: string; readonly at: "key" | "mates"; readonly form: ReactNode }
    | undefined;
  /**
   * Add closes it onto another page, which takes the focus (Add a Mate, onto the new Mate's):
   * never back to what opened it, where a second Enter would open it again over that page. Any
   * other caller keeps the person where they were, the focus back where it came from.
   */
  readonly landsElsewhere?: boolean;
}) {
  const added = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // A project that takes no Mate takes no automated one either: the door says why.
  const turned = form.closed === undefined ? automated : undefined;
  const pane = turned?.at ?? "mate";
  // The key saved, its step fades out as it last stood.
  const [last, setLast] = useState<{ readonly key?: ReactNode; readonly mates?: ReactNode }>({});
  if (turned !== undefined && last[turned.at] !== turned.form)
    setLast({ ...last, [turned.at]: turned.form });
  const { roomProps, paneProps } = useDialogSwap(pane);
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogPopup
        // The add-Mate form is a narrow one: 400 px wide, its header the small dialog's.
        className="max-w-100"
        // Its title, never the face: nothing lights a ring the person did not ask for.
        initialFocus={heading}
        size="sm"
        // Refused, the footer's Close is its one way out: never a second one in its corner.
        showCloseButton={form.closed === undefined}
        finalFocus={() => !added.current}
      >
        <DialogHeader>
          {/* Refused, it leads with why: never a title promising a form it then takes back. */}
          <DialogTitle lead ref={heading} tabIndex={-1}>
            {turned?.title ?? newMateDoorTitle(form.groupName, form.closed)}
          </DialogTitle>
        </DialogHeader>
        <div className="relative flex min-h-0 flex-col" {...roomProps}>
          <div {...paneProps("mate")}>
            {turned !== undefined ? null : (
              <ZeropsEnvironmentCreationForm
                {...form}
                onCreate={(choice) => {
                  if (landsElsewhere) added.current = true;
                  form.onCreate(choice);
                }}
              />
            )}
          </div>
          <div {...paneProps("key")}>{last.key}</div>
          <div {...paneProps("mates")}>{last.mates}</div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
