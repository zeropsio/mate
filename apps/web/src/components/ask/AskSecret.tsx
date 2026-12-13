/**
 * The two places a hidden value meets an ask, and the only ones it lives in: the field the person
 * types it into, on its way from the card to where it is stored, and a value revealed on the
 * person's own screen for a moment. Neither keeps a copy: the field holds what is typed until the
 * write takes it, and the revealed value goes when it hides.
 */
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useEffect, useEffectEvent, useId, useState } from "react";

import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { KEEP_HIDDEN } from "./ask.logic";
import { Text } from "~/components/ui/text";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { secretSecondsLeft } from "./askSecret.logic";
import { CopyLine } from "~/components/ui/copy-line";

/** No browser or password manager offers to save or fill what is typed here, shown or masked. */
const NOT_A_PASSWORD = {
  autoComplete: "off",
  spellCheck: false,
  "data-1p-ignore": "",
  "data-bwignore": "",
  "data-form-type": "other",
  "data-lpignore": "true",
} as const;

interface AskSecretFieldProps {
  /** What the value is, in people's words: the field's name, inside it until a value is typed. */
  readonly label: string;
  readonly value: string;
  readonly onValue: (value: string) => void;
  /** Enter presses the main action. */
  readonly onEnter: () => void;
  readonly disabled: boolean;
  /** "Keep hidden", where the person chooses how it is stored; absent where it is always hidden. */
  readonly keepHidden?:
    | {
        readonly value: boolean;
        readonly onChange: (keepHidden: boolean) => void;
        /** Kept hidden already where it is stored: not the person's to make plain here. */
        readonly already: boolean;
      }
    | undefined;
  /** Where it goes, under the field ("Sent as Authorization"). */
  readonly hint?: string | undefined;
  /** Fills the field with a new random value, for a secret nobody has yet (a signing secret). */
  readonly onGenerate?: (() => void) | undefined;
}

/**
 * A masked field for a value only the person has, with its eye to check what was typed and
 * "Keep hidden" for how it is stored. The field is masked until the person shows it.
 */
export function AskSecretField(props: AskSecretFieldProps) {
  const hiddenId = useId();
  const [shown, setShown] = useState(false);
  const field = (
    <div className="flex min-w-48 flex-1 items-center gap-1">
      <Input
        {...NOT_A_PASSWORD}
        aria-label={props.label}
        disabled={props.disabled}
        onChange={(event) => props.onValue(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          props.onEnter();
        }}
        placeholder={props.label}
        size="sm"
        type={shown ? "text" : "password"}
        value={props.value}
      />
      <Button
        aria-label={shown ? "Hide" : "Show"}
        aria-pressed={shown}
        disabled={props.disabled}
        onClick={() => setShown((current) => !current)}
        size="icon-sm"
        variant="ghost"
      >
        {shown ? <EyeOffIcon /> : <EyeIcon />}
      </Button>
      {props.onGenerate === undefined ? null : (
        <Button disabled={props.disabled} onClick={props.onGenerate} size="sm" variant="secondary">
          Generate
        </Button>
      )}
    </div>
  );
  const { keepHidden: hidden } = props;
  const keepHidden =
    hidden === undefined ? null : (
      <Text className="flex shrink-0 items-center gap-2" variant="note">
        <Checkbox
          aria-labelledby={hiddenId}
          checked={hidden.already || hidden.value}
          disabled={hidden.already || props.disabled}
          onCheckedChange={(checked) => hidden.onChange(checked === true)}
        />
        <span id={hiddenId}>{KEEP_HIDDEN}</span>
      </Text>
    );
  const hint = props.hint === undefined ? null : <Text variant="note">{props.hint}</Text>;
  return (
    // The field keeps a width to type in; Keep hidden goes under it where both do not fit. The
    // card's title already says what the value is: the field names it inside itself.
    <div className="grid min-w-0 gap-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        {field}
        {keepHidden}
      </div>
      {hint}
    </div>
  );
}

/** How long a revealed value stays on screen. */
const REVEAL_SECONDS = 30;

/**
 * A value revealed on the person's screen: its words, Copy, and how long until it hides — after
 * `seconds`, or at once when the person leaves the tab or the window. `onHide` says it went.
 */
export function AskRevealed({
  value,
  onHide,
  seconds = REVEAL_SECONDS,
}: {
  readonly value: string;
  readonly onHide: () => void;
  readonly seconds?: number;
}) {
  // The shared second clock counts it down from the instant the value was shown.
  const nowMs = useSecondsNowMs(true);
  const [shownAt] = useState(nowMs);
  const left = secretSecondsLeft(seconds, shownAt, nowMs);
  const hide = useEffectEvent(onHide);
  useEffect(() => {
    if (left <= 0) hide();
  }, [left]);
  useEffect(() => {
    const leave = () => {
      if (document.visibilityState === "hidden" || !document.hasFocus()) hide();
    };
    window.addEventListener("blur", leave);
    document.addEventListener("visibilitychange", leave);
    return () => {
      window.removeEventListener("blur", leave);
      document.removeEventListener("visibilitychange", leave);
    };
  }, []);
  return (
    <div className="grid min-w-0 gap-1.5" data-ask-revealed>
      <CopyLine label="the value" value={value} wrap />
      <Text render={<p />} variant="note" aria-live="off">
        Hides in {left} s or when you leave
      </Text>
    </div>
  );
}
