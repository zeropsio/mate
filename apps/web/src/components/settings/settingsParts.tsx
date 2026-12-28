/**
 * What the pages behind the capsule share besides their rows: a choice with every value in sight,
 * a page's own views and what narrows them, and the search a page keeps in its bar.
 */
import { SearchIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Tab, TabCount, TabLabel, TabPress, TabRow } from "../ui/tab-strip";
import { Toggle, ToggleGroup } from "../ui/toggle-group";

export interface SettingsOption<T extends string> {
  readonly value: T;
  readonly label: ReactNode;
}

/**
 * One value of a few, all of them in sight: up to five short ones. More, or longer than two words
 * each, is a `Select`.
 */
export function SettingsChoice<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: {
  /** What is chosen, as a screen reader hears it. */
  readonly label: string;
  readonly options: ReadonlyArray<SettingsOption<T>>;
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly disabled?: boolean | undefined;
}) {
  return (
    // On a phone three or more fill their card, and one wider than it scrolls inside it.
    <div className="scrollbar-none max-w-full min-w-0 overflow-x-auto max-sm:flex-auto">
      <ToggleGroup
        aria-label={label}
        className="max-sm:has-[>:nth-child(3)]:min-w-full"
        disabled={disabled}
        onValueChange={(next) => {
          const picked = options.find((option) => option.value === next[0]);
          // Pressing the chosen one again keeps it: one is always chosen.
          if (picked !== undefined) onChange(picked.value);
        }}
        value={[value]}
      >
        {options.map((option) => (
          <Toggle className="max-sm:flex-auto" key={option.value} value={option.value}>
            {option.label}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}

/** The radio's mark on a card's first line: the card's own outline says the pick too. */
export function RadioMark({ on }: { readonly on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-full border transition-colors duration-150 ease-out-strong",
        on ? "border-primary bg-primary" : "border-input bg-field",
      )}
    >
      {on ? (
        <span className="flex text-primary-foreground">
          <Dot size="sm" tone="current" />
        </span>
      ) : null}
    </span>
  );
}

export interface SettingsView<T extends string> extends SettingsOption<T> {
  /** How many it holds; nothing at 0. */
  readonly count?: number | undefined;
}

/**
 * A page's first line: its own views, the one shown raised, and at the end what narrows them. The
 * same line on every page that has them.
 */
export function SettingsViews<T extends string>({
  label,
  views,
  value,
  onChange,
  children,
}: {
  readonly label: string;
  readonly views: ReadonlyArray<SettingsView<T>>;
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly children?: ReactNode;
}) {
  return (
    <div className="-mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="scrollbar-none max-w-full overflow-x-auto p-px">
        <TabRow aria-label={label} role="group">
          {views.map((view) => (
            <Tab active={view.value === value} key={view.value} tabId={view.value}>
              <TabPress onClick={() => onChange(view.value)}>
                <TabLabel>{view.label}</TabLabel>
                {view.count === undefined || view.count === 0 ? null : (
                  <TabCount>{view.count}</TabCount>
                )}
              </TabPress>
            </Tab>
          ))}
        </TabRow>
      </div>
      {children === undefined ? null : (
        <span className="flex min-w-0 flex-wrap items-center gap-2">{children}</span>
      )}
    </div>
  );
}

/**
 * The search a page keeps in its bar (`SettingsBarEnd`): a quiet press that becomes the field it
 * stands for, and goes back once it is empty and left.
 */
export function SettingsFind({
  label,
  value,
  onChange,
}: {
  /** What it finds: "Find a person". */
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const shown = open || value !== "";
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  if (!shown)
    return (
      <Button aria-label={label} onClick={() => setOpen(true)} size="bar-sm" variant="ghost">
        <SearchIcon />
        <span className="max-sm:hidden">Find</span>
      </Button>
    );
  return (
    <span className="grid w-52 max-sm:w-36">
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          aria-label={label}
          onBlur={() => setOpen(false)}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            // Its own Escape: the page's leaves for the conversation.
            event.preventDefault();
            onChange("");
            setOpen(false);
          }}
          placeholder={label}
          ref={input}
          size="sm"
          value={value}
        />
      </InputGroup>
    </span>
  );
}
