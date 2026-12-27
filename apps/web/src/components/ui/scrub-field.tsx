"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import {
  arrowStep,
  heldByScrub,
  restLength,
  stepped,
  typedEdit,
  type FieldRules,
  type HeldSteps,
} from "./scrub-field.logic";

/** Pixels show bare, as design tools write them: `16`, `1.5rem`, `50%`; a bare number typed is px. */
const shownLength = (value: string | null): string => value?.replace(/(\d)px$/u, "$1") ?? "";

/** How far the pointer goes for one step of a scrub. */
const PIXELS_PER_STEP = 2;
/** How far a press on a label-less field moves before it scrubs rather than types. */
const SCRUB_SLOP = 3;

export interface ScrubFieldProps {
  /** As CSS writes it: `16px`, `1.5rem`, `auto`. null when the selected things differ: it says Mixed. */
  readonly value: string | null;
  /** What the value is, for its tooltip and a screen reader: "Width". */
  readonly name: string;
  /** A letter or an icon before the value, dragged sideways to scrub; null for none. */
  readonly label: ReactNode;
  /** The unit a bare number takes; `""` for none. */
  readonly unit?: string;
  readonly keywords?: ReadonlyArray<string>;
  readonly min?: number;
  readonly max?: number;
  /** One arrow press, one step of a scrub; ⇧ makes it ten. */
  readonly step?: number;
  /** Where an arrow or a scrub starts when the value is a keyword or Mixed: the measured number. */
  readonly from?: number;
  readonly disabled?: boolean;
  /** A value while the label is dragged; null when the drag ends, after `onCommit` when it set one. */
  readonly onPreview?: (value: string | null) => void;
  /** A value set; `held` when an arrow key held down set it, again after its first press. */
  readonly onCommit: (value: string, held: boolean) => void;
  /** A small press at the field's end (a variable to pick), shown while the pointer or the caret is in the field. */
  readonly end?: ReactNode;
  /** What always stands at the field's end, after the value: how a size is kept (Fill, Hug). */
  readonly after?: ReactNode;
  /** The value is where it rests (0°, 100 %, Normal): it reads in quiet ink, a set one in full ink. */
  readonly quiet?: boolean;
  /** It stands inside another field's bar (a colour's opacity): no ground and no edge of its own. */
  readonly bare?: boolean;
}

/**
 * A number in a dense property panel (a design's inspector), 28 px tall (44 under a finger) and as wide as its share
 * of the row, on the dense field's ground, with no edge until the pointer or the caret is in it.
 * A value at its rest (`quiet`) is in quiet ink, so what a person set stands out among its rows.
 * At rest it reads rounded to one decimal, degrees as `°`; the caret brings the exact value. It takes a sum (`100/3`), keeps a
 * unit as typed (`1.5rem`) and gives a bare number the field's own. Enter sets it and leaves the
 * field, as leaving it does; Escape puts it back and leaves; ↑ ↓ step it (⇧ ten steps); dragging the label sideways scrubs it, showing
 * each value through `onPreview` and setting the last one on release.
 */
export function ScrubField({
  value,
  name,
  label,
  unit = "px",
  keywords,
  min,
  max,
  step = 1,
  from = 0,
  disabled = false,
  onPreview,
  onCommit,
  end,
  after,
  quiet = false,
  bare = false,
}: ScrubFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  // While the label is pulled the field reads the value pulled to, as the page shows it.
  const [pulled, setPulled] = useState<string | null>(null);
  // At rest a figure is rounded for reading; with the caret in it, it is the exact value.
  const [focused, setFocused] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (focused) field.current?.select();
  }, [focused]);
  // After an arrow's step the new number stands picked, as on arriving: what is typed next
  // replaces it, never joins it ("371" then "300", never "371300").
  const stepping = useRef(false);
  // Edits set while the value shown is not drawn again: each goes on from the last.
  const held = useRef<HeldSteps | null>(null);
  useLayoutEffect(() => {
    // The value stepped to is shown: Mixed has none to pick.
    if (!stepping.current || value === null) return;
    stepping.current = false;
    if (document.activeElement === field.current) field.current?.select();
  }, [value]);
  // Escape leaves without the typed value: the blur that follows sets nothing.
  const dropped = useRef(false);
  // A pull counts from the value it began at: `value` may follow the preview meanwhile.
  const scrub = useRef<{
    x: number;
    from: string | null;
    last: string | null;
    moved: boolean;
  } | null>(null);
  const rules: FieldRules = {
    unit,
    ...(keywords === undefined ? {} : { keywords }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
  };

  // What was typed could not be read: it stands as typed, ringed, until it is put right.
  const [refused, setRefused] = useState(false);
  /** Sets what was typed; what cannot be read stays and says false. */
  const commit = (text: string): boolean => {
    const typed = typedEdit({ value, held: held.current }, text, rules);
    if (typed === null) {
      setRefused(true);
      return false;
    }
    setDraft(null);
    setRefused(false);
    held.current = typed.held;
    if (typed.edit !== null) onCommit(typed.edit, false);
    return true;
  };

  // Escape while the label is held gives the value back: nothing is set, no step is made.
  const escape = useRef<((event: KeyboardEvent) => void) | null>(null);
  useEffect(
    () => () => {
      if (escape.current) window.removeEventListener("keydown", escape.current, true);
    },
    [],
  );
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    const pointer = event.pointerId;
    target.setPointerCapture(pointer);
    scrub.current = { x: event.clientX, from: value, last: null, moved: false };
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== "Escape") return;
      key.preventDefault();
      key.stopPropagation();
      endScrub(false);
      if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
    };
    escape.current = onKey;
    window.addEventListener("keydown", onKey, true);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const held = scrub.current;
    if (held === null) return;
    // A field with no label scrubs once the pointer moves sideways; a press without a move types.
    if (!held.moved && Math.abs(event.clientX - held.x) < SCRUB_SLOP) return;
    held.moved = true;
    const steps =
      Math.trunc((event.clientX - held.x) / PIXELS_PER_STEP) * (event.shiftKey ? 10 : 1);
    const next = steps === 0 ? null : stepped(held.from, steps, step, rules, from);
    if (next === held.last) return;
    held.last = next;
    setPulled(next);
    onPreview?.(next);
  };
  const endScrub = (set: boolean) => {
    const pull = scrub.current;
    if (pull === null) return;
    scrub.current = null;
    setPulled(null);
    if (escape.current) window.removeEventListener("keydown", escape.current, true);
    escape.current = null;
    if (!pull.moved && label === null) {
      field.current?.focus();
      return;
    }
    if (set && pull.last !== null && pull.last !== pull.from) {
      held.current = heldByScrub(value, pull.from, pull.last);
      onCommit(pull.last, false);
    }
    if (pull.last !== null) onPreview?.(null);
  };

  return (
    <span
      className={cn(
        // Under a finger it is a finger's height: a row of 28 px fields cannot be pressed one by one.
        "group/scrub relative flex h-7 w-full min-w-0 items-center rounded-control text-caption tabular-nums outline-none pointer-coarse:h-11",
        !bare &&
          "bg-dense-field transition-shadow duration-150 hover:inset-ring hover:inset-ring-border focus-within:inset-ring focus-within:inset-ring-ring has-aria-invalid:inset-ring has-aria-invalid:inset-ring-destructive/64",
        quiet ? "text-muted-foreground focus-within:text-foreground" : "text-foreground",
        disabled && "pointer-events-none opacity-64",
      )}
      data-slot="scrub-field"
    >
      {label === null ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                aria-hidden="true"
                className="flex h-full w-6 shrink-0 cursor-ew-resize touch-none select-none items-center justify-center text-muted-foreground [&_svg]:size-3.5"
                data-slot="scrub-field-label"
                onLostPointerCapture={() => endScrub(true)}
                onPointerCancel={() => endScrub(false)}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => endScrub(true)}
              />
            }
          >
            {label}
          </TooltipTrigger>
          <TooltipPopup>{name}</TooltipPopup>
        </Tooltip>
      )}
      <input
        aria-invalid={refused || undefined}
        aria-label={name}
        className={cn(
          // Under a finger its words are 16 px: a phone zooms the whole page into a smaller field.
          "h-full w-full min-w-0 flex-1 bg-transparent pe-1.5 outline-none placeholder:text-muted-foreground pointer-coarse:text-[length:max(1em,16px)]",
          label === null && !bare && "ps-2",
          bare && "text-end",
        )}
        disabled={disabled}
        // A number that is never below zero and has no word to type is asked for by the number
        // keys (a phone's has no minus).
        {...(keywords === undefined && min !== undefined && min >= 0
          ? { inputMode: "decimal" as const }
          : {})}
        // Without a label of its own, the field itself is dragged sideways to change its value.
        {...(label === null && !focused
          ? {
              onLostPointerCapture: () => endScrub(true),
              onPointerCancel: () => endScrub(false),
              onPointerDown,
              onPointerMove,
              onPointerUp: () => endScrub(true),
            }
          : {})}
        onBlur={() => {
          setFocused(false);
          if (dropped.current) {
            dropped.current = false;
            setDraft(null);
          } else if (draft !== null) commit(draft);
          held.current = null;
        }}
        onChange={(event) => {
          setDraft(event.target.value);
          setRefused(false);
        }}
        onFocus={() => {
          held.current = null;
          setFocused(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            // Leaving sets what was typed, once: Enter only asks whether it can be read.
            if (draft === null || typedEdit({ value, held: held.current }, draft, rules) !== null)
              event.currentTarget.blur();
            else {
              setRefused(true);
              event.currentTarget.select();
            }
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            dropped.current = true;
            setRefused(false);
            event.currentTarget.blur();
          } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const press = arrowStep(
              { value, draft, held: held.current, step, from },
              (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1),
              rules,
            );
            setDraft(null);
            held.current = press.held;
            if (press.edit !== null) {
              stepping.current = true;
              onCommit(press.edit, event.repeat);
            }
          }
        }}
        placeholder={value === null ? "Mixed" : undefined}
        ref={field}
        spellCheck={false}
        value={
          draft ??
          (pulled !== null
            ? restLength(pulled)
            : focused || value === null
              ? shownLength(value)
              : restLength(value))
        }
      />
      {end == null ? null : (
        // After the value, which starts at the field's other end: showing it moves nothing.
        // Under a finger its 20 px press keeps a target of its own: 12 px to either side.
        <span className="me-1 hidden shrink-0 items-center group-focus-within/scrub:flex group-hover/scrub:flex has-data-popup-open:flex pointer-coarse:mx-3 pointer-coarse:flex">
          {end}
        </span>
      )}
      {after == null ? null : (
        <span className="flex shrink-0 items-center pointer-coarse:mx-2.5">{after}</span>
      )}
    </span>
  );
}
