/**
 * The vault's rows: one value as a one-line row that opens in place, and a service Zerops runs as
 * read-only rows. Drawn from props only; the panel (`VaultPanel.tsx`) holds which row is open and
 * what is in flight.
 */
import { Alert } from "~/components/ui/alert";
import { Failure } from "~/components/ui/failure";
import type {
  VaultImpact,
  VaultRevealed,
  VaultScope,
  VaultScopeRef,
  VaultValue,
  VaultView,
  VaultWrite,
} from "@t3tools/client-runtime/data";
import { vaultRemoval } from "@t3tools/client-runtime/data";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  ChevronDownIcon,
  CheckIcon,
  CopyIcon,
  DicesIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  RotateCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { SLOW_AFTER_MS, STILL_WAITING } from "@t3tools/client-runtime/data";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useHeldFor } from "~/zerops/useHeldFor";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Collapsible, CollapsibleTrigger } from "../../ui/collapsible";
import { Input } from "../../ui/input";
import { MiddleTruncate } from "../../ui/middle-truncate";
import { Spinner } from "../../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import {
  generateVaultValue,
  referenceFor,
  removeGuardWords,
  type VaultWordPart,
} from "./vault.logic";
import {
  looksSecret,
  revealRefusalWords,
  SUDO_REFUSAL,
  showOf,
  usedByWords,
  type VaultShow,
} from "./vaultGroups.logic";
import { VaultStepUp } from "./VaultStepUp";
import { Text } from "~/components/ui/text";
import { Separator } from "~/components/ui/separator";

/** What one row is doing now, as the panel knows it. */
export type VaultRowActivity =
  | { readonly kind: "idle" }
  | { readonly kind: "busy" }
  | { readonly kind: "settled"; readonly line: string | null; readonly check: boolean }
  | { readonly kind: "refused"; readonly reason: string };

/** Each part with where it starts in the sentence: its key. */
function placeWords(parts: ReadonlyArray<VaultWordPart>) {
  let offset = 0;
  return parts.map((part) => {
    const at = offset;
    offset += part.text.length;
    return { part, at };
  });
}

function VaultWords({ parts }: { readonly parts: ReadonlyArray<VaultWordPart> }) {
  const placed = placeWords(parts);
  return (
    <>
      {placed.map(({ part, at: index }) =>
        part.kind === "strong" ? (
          <b className="font-medium" key={index}>
            {part.text}
          </b>
        ) : part.kind === "code" ? (
          <code className="font-mono font-medium" key={index}>
            {part.text}
          </code>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

function Tip({ tip, children }: { readonly tip: string; readonly children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      <TooltipPopup>{tip}</TooltipPopup>
    </Tooltip>
  );
}

function CopyReference({ text, label }: { readonly text: string; readonly label?: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  return (
    <Tip
      tip={
        isCopied ? "Copied" : label === undefined ? `Copy ${text}` : "Copy it into a deploy config"
      }
    >
      <Button
        aria-label={`Copy ${text}`}
        data-vault-copy={text}
        onClick={(event) => {
          event.stopPropagation();
          copyToClipboard(text, undefined);
        }}
        size={label === undefined ? "icon-sm" : "sm"}
        variant="ghost"
      >
        {label === undefined ? null : <span className="font-mono font-normal">{label}</span>}
        {isCopied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </Tip>
  );
}

interface VaultRowProps {
  readonly view: VaultView;
  readonly scope: VaultScope;
  readonly value: VaultValue;
  readonly summary?: ReactNode;
  /** The value's name in words; its key stands beside it. */
  readonly label: string;
  readonly open: boolean;
  readonly flash: boolean;
  readonly activity: VaultRowActivity;
  readonly actor: "mate" | "environment";
  readonly mateName: string | null;
  readonly nowMs: number;
  readonly restarting: ReadonlySet<string>;
  readonly impactOf: (write: VaultWrite) => VaultImpact;
  readonly onToggle: () => void;
  readonly onWrite: (write: VaultWrite) => void;
  readonly onRestart: (serviceId: string, hostname: string) => void;
  /** Decrypts a secret for the person who asks; absent where nothing can. */
  readonly onReveal?: ((scope: VaultScopeRef, id: string) => Promise<VaultRevealed>) | undefined;
}

/**
 * A row of the vault's lists (in the kit's Card, parted by hairlines): the card's ground, lit
 * under the pointer and while open, flashed when it is found.
 */
export const VAULT_ROW_CLASS =
  "relative transition-colors duration-150 ease-out-strong hover:bg-item-hover data-open:bg-item-hover data-flash:motion-safe:animate-vault-flash motion-reduce:transition-none";

/**
 * A row's body opens by its grid row, so what is under it travels with it; its words fade in
 * after. Both carry the row's `data-open`, so a row open never opens the rows inside it.
 */
export const VAULT_ROW_BODY_CLASS =
  "grid grid-rows-[0fr] transition-[grid-template-rows] duration-260 ease-out-strong data-open:grid-rows-[1fr] motion-reduce:transition-none";
export const VAULT_ROW_WORDS_CLASS =
  "min-h-0 overflow-hidden opacity-0 transition-opacity duration-150 ease-out-strong data-open:opacity-100 data-open:delay-60 data-open:duration-200 motion-reduce:transition-none";

/** The chevron a row and a folded service wear: it turns as its trigger (`group/trigger`) opens. */
export const VAULT_CHEVRON_CLASS =
  "size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-data-panel-open/trigger:rotate-180 motion-reduce:transition-none";

/**
 * One value on one line: its name in words and its key at the left, the value at the right, a
 * mark when an app still runs the old one; open, its verbs.
 */
export function VaultRow(props: VaultRowProps) {
  const { value, open, activity } = props;
  const stale = value.readers.some((reader) => reader.state === "restart");
  return (
    <Collapsible
      render={<div className={VAULT_ROW_CLASS} />}
      data-flash={props.flash ? "" : undefined}
      data-open={open ? "" : undefined}
      data-vault-row={value.key}
      onOpenChange={props.onToggle}
      open={open}
    >
      <CollapsibleTrigger
        // On a phone a value's name stands over its key: side by side, both were cut mid-word.
        className="group/trigger flex h-11 w-full cursor-pointer items-center gap-3 px-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:h-auto max-sm:min-h-11 max-sm:py-2"
      >
        <span className="flex min-w-0 shrink items-center gap-2 max-sm:flex-col max-sm:items-start max-sm:gap-0.5">
          <span className="truncate text-line text-foreground max-sm:max-w-full">
            {props.label}
          </span>
          <code className="min-w-0 truncate font-mono text-2xs text-muted-foreground max-sm:max-w-full max-sm:text-caption">
            {value.key}
          </code>
        </span>
        {/* Open, the value is said in its body instead: its place on the line stays. */}
        <span className="ml-auto flex min-w-0 max-w-[62%] items-center justify-end gap-1.5 text-line text-muted-foreground group-data-panel-open/trigger:invisible">
          {activity.kind === "busy" ? <Spinner size="sm" tone="muted" /> : null}
          {stale && activity.kind !== "busy" ? (
            <RotateCwIcon
              aria-label="An app still runs the old value"
              className="size-3 shrink-0 text-warning-foreground"
              data-vault-stale=""
              role="img"
            />
          ) : null}
          {activity.kind === "settled" && activity.check ? (
            <span
              aria-label="Saved"
              className="grid size-[18px] motion-safe:animate-vault-settled shrink-0 place-items-center rounded-full bg-status-ok-surface text-status-ok-text"
              role="img"
            >
              <CheckIcon aria-hidden="true" className="size-3" />
            </span>
          ) : null}
          {activity.kind === "refused" ? (
            <span
              className="flex min-w-0 items-center gap-1.25 text-status-failed-text"
              role="alert"
            >
              <TriangleAlertIcon aria-hidden="true" className="size-3 shrink-0" />
              <span className="truncate">{activity.reason}</span>
            </span>
          ) : (
            (props.summary ?? <VaultShown show={showOf(value)} />)
          )}
        </span>
        {/* Every value opens in place: the same mark the folded services wear says so. */}
        <ChevronDownIcon aria-hidden="true" className={VAULT_CHEVRON_CLASS} />
      </CollapsibleTrigger>
      {activity.kind === "settled" && activity.line !== null && !open ? (
        <Text className="px-3.5 pb-2.5 -mt-1" render={<p />} variant="note" data-vault-impact>
          {activity.line}
        </Text>
      ) : null}
      <div className={VAULT_ROW_BODY_CLASS} data-open={open ? "" : undefined} inert={!open}>
        <div className={VAULT_ROW_WORDS_CLASS} data-open={open ? "" : undefined}>
          {open ? <RowBody {...props} /> : null}
        </div>
      </div>
    </Collapsible>
  );
}

/** A hidden value's dots: small and spaced, on the value's line. */
function VaultDots() {
  return (
    <span className="inline-flex gap-0.5 align-[1px] text-4xs leading-none">
      {DOT_KEYS.map((key) => (
        <span key={key}>●</span>
      ))}
    </span>
  );
}

const DOT_KEYS = [0, 1, 2, 3, 4, 5, 6, 7];

/** Each part of a value with where it starts in the value: its key. */
function placeParts(parts: Extract<VaultShow, { kind: "text" }>["parts"]) {
  let offset = 0;
  return parts.map((part) => {
    const at = offset;
    offset += part.text.length + (part.ref ? 3 : 0);
    return { part, at };
  });
}

/** A closed row's value: the text, its references as quiet chips, dots for what stays hidden. */
function VaultShown({ show }: { readonly show: VaultShow }) {
  switch (show.kind) {
    case "unset":
      return <span className="text-muted-foreground/70">Not set</span>;
    case "secret":
      return (
        <span className="flex items-center gap-1.5">
          <VaultDots />
          <LockIcon aria-hidden="true" className="size-3 shrink-0 opacity-70" />
        </span>
      );
    case "masked":
      return <VaultDots />;
    case "text":
      if (show.parts.every((part) => !part.ref)) {
        return <MiddleTruncate tail={12} value={show.parts.map((part) => part.text).join("")} />;
      }
      return (
        <span className="min-w-0 truncate">
          {placeParts(show.parts).map(({ part, at }) =>
            part.ref ? (
              // A `${name}` inside a value: a quiet chip in the line.
              <Text chip className="mx-px inline-block align-[1px]" key={at} variant="code">
                {part.text}
              </Text>
            ) : (
              <span key={at}>{part.text}</span>
            ),
          )}
        </span>
      );
  }
}

function RowBody(props: VaultRowProps) {
  const { value, scope } = props;
  const masked = !value.sensitive && looksSecret(value.key);
  const [draft, setDraft] = useState(value.sensitive ? "" : (value.value ?? ""));
  const [reveal, setReveal] = useState(false);
  /** A secret as Zerops decrypted it for this person, held only while the row is open. */
  const [revealed, setRevealed] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [revealRefusal, setRevealRefusal] = useState<string | null>(null);
  const slow = useHeldFor(revealing, SLOW_AFTER_MS);
  /** The refusal asked for sudo mode: the person can confirm in Zerops, then it shows. */
  const [stepUp, setStepUp] = useState(false);
  const show = async () => {
    if (props.onReveal === undefined) return;
    setRevealing(true);
    const answer = await props.onReveal(scope.ref, value.id);
    setRevealing(false);
    if (answer.ok) {
      setRevealed(answer.value);
      // What the person typed stays: the saved value fills only an empty field.
      setDraft((current) => (current === "" ? answer.value : current));
      setReveal(true);
      setRevealRefusal(null);
      setStepUp(false);
    } else {
      setRevealRefusal(revealRefusalWords(answer.code));
      setStepUp(answer.code === SUDO_REFUSAL);
    }
  };
  // The eye shows what the field holds; only an empty field is filled with the saved secret.
  const shown = reveal && draft !== "";
  const toggleShown = () => {
    if (!value.sensitive || draft !== "") return setReveal(!shown);
    if (revealed === null) return void show();
    setDraft(revealed);
    setReveal(true);
  };
  const [guard, setGuard] = useState(false);
  const [locking, setLocking] = useState(false);
  const busy = props.activity.kind === "busy";
  // The Mate's own vault: only the Mate gets the value, and no deploy config names it.
  const mates = scope.kind === "mate";
  const reference = mates ? null : referenceFor(scope, value.key);
  const changed = value.sensitive
    ? draft !== "" && draft !== revealed
    : draft !== (value.value ?? "");
  const restarts = value.readers.filter((reader) => reader.state === "restart");
  // How each reader starts after a removal: its confirm says so; none left on `${KEY}` restarts.
  const removal = guard ? vaultRemoval(props.view, scope.ref, value.id) : null;
  const breaks = removal?.literal ?? [];
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  // A value not set yet whose name says secret is saved hidden.
  const unset = !value.sensitive && (value.value ?? "") === "";
  const save = () => {
    if (!changed || busy) return;
    props.onWrite({
      kind: "update",
      id: value.id,
      key: value.key,
      value: draft,
      sensitive: value.sensitive || (unset && looksSecret(value.key)),
    });
  };
  const remove = () => {
    if (value.readers.length > 0 && !guard) return setGuard(true);
    props.onWrite({ kind: "remove", id: value.id, key: value.key });
  };

  return (
    <div className="grid gap-2.5 px-3.5 pt-0.5 pb-3" data-vault-body={value.key}>
      <div className="flex items-center gap-1.5">
        <Input
          aria-label={props.label}
          autoComplete="off"
          className="flex-1"
          font={value.sensitive || masked ? "mono" : "default"}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") save();
            if (event.key === "Escape") props.onToggle();
          }}
          placeholder={
            value.sensitive ? "Hidden · paste a new value to replace it" : "Paste it here"
          }
          spellCheck={false}
          type={(value.sensitive || masked) && !reveal ? "password" : "text"}
          value={draft}
        />
        {masked || (value.sensitive && props.onReveal !== undefined) ? (
          <Tip tip={shown ? "Hide" : "Show"}>
            <Button
              aria-label={shown ? "Hide" : "Show"}
              disabled={revealing}
              onClick={toggleShown}
              size="icon-sm"
              variant="ghost"
            >
              {revealing ? <Spinner size="xs" /> : shown ? <EyeOffIcon /> : <EyeIcon />}
            </Button>
          </Tip>
        ) : null}
        {(!value.sensitive && (value.value ?? "") !== "") || revealed !== null ? (
          <Tip tip={isCopied ? "Copied" : "Copy"}>
            <Button
              aria-label="Copy"
              disabled={draft === ""}
              onClick={() => copyToClipboard(draft, undefined)}
              size="icon-sm"
              variant="ghost"
            >
              {isCopied ? <CheckIcon /> : <CopyIcon />}
            </Button>
          </Tip>
        ) : null}
        {value.sensitive ? (
          <Tip tip="Make up a new random value">
            <Button
              aria-label="Make up a value"
              onClick={() => setDraft(generateVaultValue())}
              size="icon-sm"
              variant="ghost"
            >
              <DicesIcon />
            </Button>
          </Tip>
        ) : null}
        <Button disabled={!changed || busy} onClick={save} size="sm">
          {busy ? <Spinner size="xs" /> : null}
          {busy ? "Saving" : "Save"}
        </Button>
      </div>

      <div className="grid gap-1 text-caption leading-4.5 text-muted-foreground" data-vault-readers>
        {value.sensitive ? (
          <p className="flex items-center gap-1.5">
            <LockIcon aria-hidden="true" className="size-3 shrink-0" />
            {mates
              ? `Hidden from everyone. ${props.mateName ?? "Your Mate"} still gets it.`
              : `Hidden from everyone, ${props.mateName ?? "your Mate"} included. Your apps still get it.`}
          </p>
        ) : null}
        {slow ? <p role="status">{STILL_WAITING}</p> : null}
        {revealRefusal === null ? null : <Failure cause={revealRefusal} role="alert" size="line" />}
        {stepUp ? <VaultStepUp onConfirmed={() => void show()} /> : null}
        <p>
          {usedByWords(value, scope, props.mateName)}
          {restarts.length > 0 ? (
            <span className="text-warning-foreground">
              {" "}
              {restarts.map((reader) => reader.hostname).join(", ")}{" "}
              {oneOrMany(restarts.length, "still runs", "still run")} the old value
              {props.actor === "mate" && props.mateName !== null
                ? ` — ${props.mateName} applies it with your next message.`
                : "."}
            </span>
          ) : null}
        </p>
        {props.actor === "environment" && restarts.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {restarts.map((reader) => (
              <Button
                disabled={props.restarting.has(reader.serviceId)}
                key={reader.serviceId}
                onClick={() => props.onRestart(reader.serviceId, reader.hostname)}
                size="sm"
                variant="secondary"
              >
                {props.restarting.has(reader.serviceId) ? <Spinner size="xs" /> : <RotateCwIcon />}
                Restart {reader.hostname}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      <Separator />
      <div className="flex flex-wrap items-center gap-0.5">
        {reference === null ? null : <CopyReference label={reference.own} text={reference.own} />}
        <span className="grow" />
        {!masked ? null : (
          <Button disabled={busy} onClick={() => setLocking(true)} size="sm" variant="ghost">
            <EyeOffIcon />
            Hide it
          </Button>
        )}
        {/* With nothing reading it, one press removes it: the red is the only warning. */}
        <Button disabled={busy} onClick={remove} size="sm" variant="destructive">
          Remove
        </Button>
      </div>

      {locking ? (
        <Card aria-label={`Hide ${props.label}`} role="alertdialog" variant="inset">
          <div className="grid gap-2.5 px-3 py-2.5 text-line leading-4.75">
            <p>
              {mates
                ? `Nobody reads it back once it's hidden. You can still show it to yourself here, and ${props.mateName ?? "your Mate"} still gets it.`
                : `Nobody reads it back once it's hidden, ${props.mateName ?? "your Mate"} included. You can still show it to yourself here, and your apps still get it.`}
            </p>
            <div className="flex justify-end gap-1.5">
              <Button onClick={() => setLocking(false)} size="sm" variant="ghost">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  setLocking(false);
                  props.onWrite({
                    kind: "update",
                    id: value.id,
                    key: value.key,
                    value: value.value ?? "",
                    sensitive: true,
                  });
                }}
                size="sm"
              >
                Hide it
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {guard ? (
        <Alert
          aria-label={`Remove ${value.key}`}
          controlAlignment="first-line"
          icon={<TriangleAlertIcon aria-hidden="true" />}
          role="alertdialog"
          surface="tint"
          variant="warning"
        >
          <p className="m-0">
            <VaultWords
              parts={removeGuardWords(value.key, {
                literal: breaks.map((service) => service.hostname),
                absent: (removal?.absent ?? []).map((service) => service.hostname),
                shared: (removal?.shared ?? []).map((service) => service.hostname),
              })}
            />
          </p>
          {breaks.length === 0 ? null : (
            <p className="m-0" data-vault-remove-breaks>
              Removing it breaks {listWords(breaks.map((service) => service.hostname))} until it's
              replaced, so nothing restarts {oneOrMany(breaks.length, "it", "them")} now.
            </p>
          )}
          <div className="mt-2 flex justify-end gap-1.5">
            <Button onClick={remove} size="sm" variant="destructive">
              Remove anyway
            </Button>
            <Button onClick={() => setGuard(false)} size="sm" variant="secondary">
              Cancel
            </Button>
          </div>
        </Alert>
      ) : null}
    </div>
  );
}

/** A service Zerops runs for the environment (a database): its values, read only. */
export function VaultManagedRows({
  scope,
  revealOf,
  renderValueSummary,
}: {
  readonly scope: VaultScope;
  /** Decrypts a secret of this row for the person who asks; absent where nothing can. */
  readonly revealOf: (
    value: VaultValue,
  ) => ((scope: VaultScopeRef, id: string) => Promise<VaultRevealed>) | undefined;
  readonly renderValueSummary?: ((scope: VaultScope, value: VaultValue) => ReactNode) | undefined;
}) {
  return (
    <>
      {scope.values.map((value) => (
        <VaultManagedRow
          key={value.id}
          onReveal={revealOf(value)}
          scope={scope}
          summary={renderValueSummary?.(scope, value)}
          value={value}
        />
      ))}
    </>
  );
}

/** A value shown read only: its key, its value or summary, and Show where it can be decrypted. */
export function VaultManagedRow({
  scope,
  value,
  onReveal,
  summary,
}: {
  readonly scope: VaultScope;
  readonly value: VaultValue;
  readonly onReveal?: ((scope: VaultScopeRef, id: string) => Promise<VaultRevealed>) | undefined;
  readonly summary?: ReactNode;
}) {
  const reference = referenceFor(scope, value.key).own;
  const hidden = value.sensitive || looksSecret(value.key);
  const [shown, setShown] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [stepUp, setStepUp] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const slow = useHeldFor(revealing, SLOW_AFTER_MS);
  const show = async () => {
    if (!value.sensitive) return setShown(value.value ?? "");
    if (onReveal === undefined) return;
    setRevealing(true);
    const answer = await onReveal(scope.ref, value.id);
    setRevealing(false);
    setStepUp(!answer.ok && answer.code === SUDO_REFUSAL);
    if (answer.ok) {
      setShown(answer.value);
      setRefusal(null);
    } else setRefusal(revealRefusalWords(answer.code));
  };
  return (
    <div
      className="relative flex min-h-11 flex-wrap items-center gap-x-3 px-3.5 py-1"
      data-vault-row={value.key}
    >
      <span className="min-w-0 shrink truncate text-line text-foreground">{value.key}</span>
      <Text
        className="ml-auto flex min-w-0 max-w-[62%] items-center justify-end gap-1"
        variant="remark"
      >
        <span className="min-w-0 truncate" data-vault-shown={shown === null ? undefined : ""}>
          {shown ?? summary ?? (hidden ? <VaultDots /> : value.value)}
        </span>
        {(value.sensitive ? onReveal !== undefined : summary === undefined && hidden) ? (
          <Tip tip={shown === null ? "Show it to you" : "Hide"}>
            <Button
              aria-label={shown === null ? "Show" : "Hide"}
              disabled={revealing}
              onClick={() => (shown === null ? void show() : setShown(null))}
              size="icon-sm"
              variant="ghost"
            >
              {revealing ? <Spinner size="xs" /> : shown === null ? <EyeIcon /> : <EyeOffIcon />}
            </Button>
          </Tip>
        ) : null}
        <CopyReference text={reference} />
      </Text>
      {slow ? (
        <Text className="w-full pb-1.5" render={<p />} variant="remark" role="status">
          {STILL_WAITING}
        </Text>
      ) : null}
      {refusal === null ? null : (
        <Text className="w-full pb-1.5" render={<p />} variant="error" role="alert">
          {refusal}
        </Text>
      )}
      {stepUp ? (
        <Text className="w-full pb-1.5" render={<div />} variant="note">
          <VaultStepUp onConfirmed={() => void show()} />
        </Text>
      ) : null}
    </div>
  );
}
