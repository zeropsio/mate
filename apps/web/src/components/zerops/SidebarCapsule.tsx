/**
 * The capsule at the menu's head: the person's Chief and, beside it, the person themselves in the
 * organization the menu shows. Its first half opens the Chief's conversation, the second opens what
 * both have behind them (`AccountPanel`), which draws the same capsule again in the same place. With
 * no Chief the whole of it is that one press, under Mate's own mark. The closed menu stands it up.
 */
import { CHIEF_NAME } from "@t3tools/client-runtime/zerops/chief";
import type { MateMarkState } from "@t3tools/shared/brand";
import { ChevronDownIcon } from "lucide-react";
import { useEffect, useState, type PointerEvent, type ReactNode, type Ref } from "react";

import { afterPaint } from "~/lib/afterPaint";
import { cn } from "~/lib/utils";

import { MateMark } from "../MateMark";
import { Button } from "../ui/button";
import { PLACE_RAISED } from "../ui/place-switch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { ChiefSetupRowState } from "./chief/chiefTop.logic";
import { MateDot } from "./MateDot";
import { OrganizationMark } from "./OrganizationMark";
import { PersonAvatar, WorkRing } from "./primitives";
import { RailTip } from "./SidebarRailTip";

/** The person's Chief as the capsule draws it (`ChiefReading`). */
export interface CapsuleChief {
  /** "Nina's Chief Mate". */
  readonly name: string;
  /** The state its mark wears, as its Mate's face would; at rest, its own idle and blinks. */
  readonly face?: MateMarkState | undefined;
  readonly works: boolean;
  /** Its one dot: it waits on the person or its setup stopped, else a result of it not seen. */
  readonly dot: "attention" | "unread" | null;
  /** Its setup, until it is up; while the person has none, its offer. */
  readonly setup: ChiefSetupRowState | null;
  /** What it says while it comes up, as its Mate's row would. */
  readonly line?: ReactNode;
  /** Its conversation, or the Chief page, is the page open now. */
  readonly current: boolean;
  readonly onOpen: () => void;
}

export interface CapsulePerson {
  readonly name: string;
  readonly picture: string | null;
  /** The organization the menu shows; none until one is known. */
  readonly organization: string | null;
  readonly organizationPicture: string | null;
  /** Where else something needs them, in words (`neededElsewhereWords`); none without a dot. */
  readonly neededElsewhere?: string | null;
}

/** Its half's name until there is one. */
const OFFER = "Set up Chief";
const SETUP_WORDS: Readonly<Record<ChiefSetupRowState, string>> = {
  offer: "It leads all your Mates",
  running: "Being set up",
  stopped: "Setting up stopped",
};

const GROUND = "bg-capsule ring-1 ring-capsule-edge";
/** One of its presses: lit under the pointer, on the capsule's own curve. */
const HALF =
  "flex h-8 min-w-0 items-center rounded-full transition-colors duration-150 ease-out-strong motion-reduce:transition-none";
const HALF_LIT = "group-data-lit/half:bg-capsule-hover";

type CapsuleHalf = "chief" | "person";

/**
 * The half under the pointer, one answer for the capsule in the menu and the one its panel draws
 * over it: as the panel opens or goes, the half that takes the other's place is lit as that was.
 * Each half's press takes `of(half)`.
 */
export function useCapsuleLit() {
  const [lit, setLit] = useState<CapsuleHalf | null>(null);
  // A panel that goes from under the pointer tells nobody the pointer left it.
  useEffect(() => {
    if (lit === null) return;
    const over = (event: Event) => {
      if (event.target instanceof Element && event.target.closest("[data-capsule-half]") === null)
        setLit(null);
    };
    document.addEventListener("pointerover", over);
    return () => document.removeEventListener("pointerover", over);
  }, [lit]);
  const of = (half: CapsuleHalf) => ({
    "data-capsule-half": half,
    "data-lit": lit === half ? "" : undefined,
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== "touch") setLit(half);
    },
    onPointerLeave: () => setLit((was) => (was === half ? null : was)),
  });
  return { of };
}

export type CapsuleLit = ReturnType<typeof useCapsuleLit>;

/** The Chief's mark, in the ring of its work, with its one dot. */
function ChiefFace({ chief }: { readonly chief: CapsuleChief }) {
  return (
    <span className="relative grid size-7 flex-none place-items-center">
      {/* A step nearer than around a face: the capsule's edge and the word stand close. */}
      <span className="absolute inset-0.5">
        <WorkRing around="mark" on={chief.works || chief.setup === "running"} size={24} />
      </span>
      <MateMark
        awake
        className="h-6 w-5"
        playful
        {...(chief.face === undefined ? {} : { state: chief.face })}
      />
      {chief.dot === null || (chief.dot === "unread" && chief.current) ? null : (
        <MateDot className="end-0 top-0" ground="capsule" place="corner" tone={chief.dot} />
      )}
    </span>
  );
}

/** The person, wearing the organization they are in. */
function PersonFace({
  person,
  upright = false,
}: {
  readonly person: CapsulePerson;
  readonly upright?: boolean;
}) {
  return (
    <span className="relative grid flex-none">
      <PersonAvatar name={person.name} picture={person.picture} size={32} />
      {person.organization === null ? null : (
        // Its centre on the photo's edge, cut out of the ground its half wears.
        <span
          className={cn(
            "absolute grid rounded-full ring-2 ring-capsule transition-shadow duration-150 ease-out-strong",
            upright
              ? "-end-0.75 -bottom-0.75"
              : "-end-1.5 bottom-0 group-data-lit/half:ring-capsule-hover",
          )}
        >
          <OrganizationMark
            name={person.organization}
            picture={person.organizationPicture}
            size="badge"
          />
        </span>
      )}
      {typeof person.neededElsewhere === "string" ? (
        <MateDot className="end-0 top-0" ground="capsule" place="corner" tone="attention" />
      ) : null}
    </span>
  );
}

function ChiefHalf({
  chief,
  lit,
  upright = false,
}: {
  readonly chief: CapsuleChief;
  readonly lit: CapsuleLit;
  readonly upright?: boolean;
}) {
  const said = chief.setup === null ? undefined : SETUP_WORDS[chief.setup];
  const offered = chief.setup === "offer";
  const name = offered ? OFFER : chief.name;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-current={chief.current ? "page" : undefined}
            aria-label={said === undefined || offered ? name : `${name}, ${said}`}
            className="group/half min-w-0"
            data-zerops-surface="sidebar-chief-row"
            onClick={(event) => {
              // Lit in the press's own frame; its conversation is drawn once that is painted.
              const press = event.currentTarget;
              press.dataset["pressed"] = "";
              setTimeout(() => {
                delete press.dataset["pressed"];
              }, 600);
              afterPaint(chief.onOpen);
            }}
            shape="round"
            variant="bare"
            {...lit.of("chief")}
          />
        }
      >
        <span
          className={cn(
            HALF,
            upright ? "w-8 justify-center" : "gap-1.5 ps-0.5 pe-3",
            chief.current
              ? PLACE_RAISED
              : cn(
                  HALF_LIT,
                  "group-data-pressed/half:bg-popover group-data-pressed/half:shadow-sm",
                ),
          )}
        >
          <ChiefFace chief={chief} />
          {upright ? null : (
            <span className="flex min-w-0 text-body font-medium text-sidebar-foreground pointer-coarse:text-emphasis">
              {/* A narrow menu keeps the name alone, and so does its copy in the panel, no wider
                  than the capsule it stands over. */}
              {offered ? (
                <span className="min-w-0 overflow-hidden whitespace-pre @max-[25rem]/sidebar-header:hidden">
                  {"Set up "}
                </span>
              ) : null}
              <span className="flex-none">{CHIEF_NAME}</span>
            </span>
          )}
        </span>
      </TooltipTrigger>
      <TooltipPopup side={upright ? "right" : "bottom"}>
        <RailTip line={said ?? chief.line} name={name} />
      </TooltipPopup>
    </Tooltip>
  );
}

/** What the person's half draws inside its press. */
export function CapsulePersonFace({
  person,
  alone,
  upright = false,
  open = false,
}: {
  readonly person: CapsulePerson;
  /** No Chief beside it: Mate's own mark leads it. */
  readonly alone: boolean;
  readonly upright?: boolean;
  /** In the panel: its chevron turns as the panel opens, and back as it goes. */
  readonly open?: boolean;
}) {
  const mark = <MateMark awake className="h-6 w-5" playful />;
  if (upright)
    return (
      <span className="grid justify-items-center gap-1.5">
        {alone ? <span className="grid size-8 place-items-center">{mark}</span> : null}
        <PersonFace person={person} upright />
      </span>
    );
  return (
    <span className={cn(HALF, HALF_LIT, "gap-2.5 pe-1", alone && "gap-2 ps-1.5")}>
      {alone ? mark : null}
      <PersonFace person={person} />
      <ChevronDownIcon
        aria-hidden="true"
        className={cn(
          "size-4 text-sidebar-muted-foreground",
          // A narrow phone's head, and the menu beside a tablet's page, have room for the photo alone,
          // which is the press. By the window: the panel's capsule stands outside the head.
          "pointer-coarse:max-[24.0625rem]:hidden pointer-coarse:md:hidden",
          open &&
            "rotate-180 transition-[rotate] duration-260 ease-out-strong in-data-ending-style:rotate-0 in-data-starting-style:rotate-0 motion-reduce:transition-none",
        )}
      />
    </span>
  );
}

export function SidebarCapsule({
  chief,
  lit,
  press,
  upright = false,
  ref,
}: {
  readonly ref?: Ref<HTMLSpanElement>;
  readonly chief: CapsuleChief | null;
  readonly lit: CapsuleLit;
  /** The person's half: the press that opens the panel, or in the panel the one that shuts it. */
  readonly press: ReactNode;
  readonly upright?: boolean;
}) {
  return (
    <span
      className={cn(
        "group/capsule inline-flex max-w-(--anchor-width) flex-none items-center rounded-full",
        GROUND,
        upright ? "w-11 flex-col gap-1.5 p-1.5" : "h-10 p-1",
      )}
      data-zerops-surface="sidebar-capsule"
      ref={ref}
    >
      {chief === null ? null : (
        <>
          <ChiefHalf chief={chief} lit={lit} upright={upright} />
          {upright ? null : (
            // As far from the word as from the photo, over the end of the Chief's half: gone while a
            // half wears its ground.
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none -ms-1 me-2.5 h-4 w-px flex-none bg-sidebar-foreground/14 transition-opacity duration-150 ease-out-strong group-has-[:is([data-lit],[data-pressed])]/capsule:opacity-0",
                chief.current && "opacity-0",
              )}
            />
          )}
        </>
      )}
      {press}
    </span>
  );
}
