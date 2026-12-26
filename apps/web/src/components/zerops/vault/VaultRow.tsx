/**
 * The vault's rows: one value as the page's row that unfolds in place, and a value shown read only
 * (a service Zerops runs, a value the viewer may not change). Drawn from props only; the panel
 * (`VaultPanel.tsx`) holds which row is open and what is in flight.
 */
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
import {
  isUnderway,
  vaultRemoval,
  vaultWrittenAt,
  type Underway,
} from "@t3tools/client-runtime/data";
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  CheckIcon,
  CopyIcon,
  DicesIcon,
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  LockIcon,
  RotateCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { SLOW_AFTER_MS, STILL_WAITING } from "@t3tools/client-runtime/data";

import { askConfirm } from "~/confirmDialog";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { useHeldFor } from "~/zerops/useHeldFor";

import { PanelRowEnd } from "../../sidePanel/PanelPageParts";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Input } from "../../ui/input";
import { LogoTile } from "../../ui/logo-tile";
import { MiddleTruncate } from "../../ui/middle-truncate";
import { Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import {
  changedUnderneathLine,
  generateVaultValue,
  hiddenUnderneath,
  referenceFor,
  removeAsk,
  savedUnderneath,
} from "./vault.logic";
import {
  looksSecret,
  revealRefusalWords,
  SUDO_REFUSAL,
  showOf,
  usedByWords,
  valueLabel,
  type VaultShow,
} from "./vaultGroups.logic";
import { VaultStepUp } from "./VaultStepUp";
import { HIDDEN_READERS } from "~/zerops/vaultWords";
import { Text } from "~/components/ui/text";
import { Separator } from "~/components/ui/separator";

/** What one row is doing now, as the panel knows it. */
export type VaultRowActivity =
  | { readonly kind: "idle" }
  | { readonly kind: "busy" }
  | { readonly kind: "settled"; readonly line: string | null; readonly check: boolean }
  | { readonly kind: "refused"; readonly reason: string };

function Tip({ tip, children }: { readonly tip: string; readonly children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      <TooltipPopup>{tip}</TooltipPopup>
    </Tooltip>
  );
}

function CopyReference({
  text,
  label,
  copy,
}: {
  readonly text: string;
  readonly label?: string;
  /** The row's own clipboard, so the row can say what was copied. */
  readonly copy: ReturnType<typeof useCopyToClipboard<void>>;
}) {
  const { copyToClipboard, isCopied } = copy;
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
  /** The value's name in words; its key stands under it. */
  readonly label: string;
  readonly open: boolean;
  readonly flash: boolean;
  readonly activity: VaultRowActivity;
  readonly actor: "mate" | "environment";
  readonly mateName: string | null;
  readonly nowMs: number;
  readonly restarts: Readonly<Record<string, Underway>>;
  readonly impactOf: (write: VaultWrite) => VaultImpact;
  readonly onToggle: () => void;
  readonly onWrite: (write: VaultWrite) => void;
  readonly onRestart: (serviceId: string, hostname: string) => void;
  /** Decrypts a secret for the person who asks; absent where nothing can. */
  readonly onReveal?: ((scope: VaultScopeRef, id: string) => Promise<VaultRevealed>) | undefined;
}

/**
 * What an opened row unfolds stands on the name's text edge: an `md` row's 10 px padding, its
 * 32 px mark and the 12 px between them.
 */
export const VAULT_UNDER_NAME = "ps-13.5 pe-2.5";

/** A value's lead: a lock where Zerops holds it secret, a key otherwise. */
function ValueMark({ sensitive }: { readonly sensitive: boolean }) {
  return <LogoTile>{sensitive ? <LockIcon /> : <KeyRoundIcon />}</LogoTile>;
}

/**
 * A value's name and the line under it: its name in words over its key in mono, or, where the
 * name says no more than the key (`PORT`, "Port"), the key alone as its name.
 */
function valueWords(
  label: string,
  key: string,
): { readonly title: ReactNode; readonly named: boolean } {
  const named = label.toLowerCase() !== key.toLowerCase();
  return { title: named ? label : <Text variant="code">{key}</Text>, named };
}

/** Past this many letters a phone has no room for a value beside its name: it stands under it. */
const VALUE_BESIDE_NAME = 14;

/**
 * A value at a row's right edge, bounded so its name keeps the room it needs; whatever it holds
 * (a long address, a refusal) truncates inside it.
 */
function ValueEnd({
  hidden = false,
  children,
}: {
  readonly hidden?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "flex min-w-0 max-w-[40cqi] items-center justify-end gap-1.5",
        // Open, the value is said in the row's body: its place on the line stays.
        hidden && "invisible",
      )}
    >
      {children}
    </span>
  );
}

/**
 * A row that unfolds in place: its head stays where it stands and what it opens comes under it,
 * by its grid row, so what is under it travels with it. A row found (`flash`) rings once.
 */
export function VaultFold({
  open,
  flash = false,
  head,
  children,
  ...data
}: {
  readonly open: boolean;
  readonly flash?: boolean;
  readonly head: ReactNode;
  readonly children: ReactNode;
} & { readonly [name: `data-${string}`]: string | undefined }) {
  return (
    <div
      className="rounded-card data-flash:motion-safe:animate-vault-flash"
      data-flash={flash ? "" : undefined}
      data-open={open ? "" : undefined}
      {...data}
    >
      {head}
      <div className={VAULT_ROW_BODY_CLASS} data-open={open ? "" : undefined} inert={!open}>
        <div className={VAULT_ROW_WORDS_CLASS} data-open={open ? "" : undefined}>
          {open ? children : null}
        </div>
      </div>
    </div>
  );
}

/**
 * A row's body opens by its grid row; its words fade in after. Both carry the row's `data-open`,
 * so a row open never opens the rows inside it.
 */
const VAULT_ROW_BODY_CLASS =
  "grid grid-rows-[0fr] transition-[grid-template-rows] duration-260 ease-out-strong data-open:grid-rows-[1fr] motion-reduce:transition-none";
const VAULT_ROW_WORDS_CLASS =
  "min-h-0 overflow-hidden opacity-0 transition-opacity duration-150 ease-out-strong data-open:opacity-100 data-open:delay-60 data-open:duration-200 motion-reduce:transition-none";

/**
 * One value as the page's row: its mark, its name over its key, the value at the right and the
 * mark that it unfolds; a mark when an app still runs the old one. Just saved, the line under the
 * name says what the save did; refused, why. Open, its verbs unfold under it.
 */
export function VaultRow(props: VaultRowProps) {
  const { value, open, activity } = props;
  const stale = value.readers.some((reader) => reader.state === "restart");
  const { title, named } = valueWords(props.label, value.key);
  const line =
    activity.kind === "refused" && !open ? (
      <span className="flex min-w-0 items-center gap-1.25 text-status-failed-text" role="alert">
        <TriangleAlertIcon aria-hidden="true" className="size-3 shrink-0" />
        <span className="truncate">{activity.reason}</span>
      </span>
    ) : activity.kind === "settled" && activity.line !== null && !open ? (
      <span data-vault-impact="">{activity.line}</span>
    ) : named ? (
      <Text variant="code">{value.key}</Text>
    ) : null;
  return (
    <VaultFold
      data-vault-row={value.key}
      flash={props.flash}
      head={
        <Row
          control={<PanelRowEnd does="unfolds" open={open} />}
          controlStays
          holdLine
          lead={<ValueMark sensitive={value.sensitive} />}
          line={line}
          meta={
            <ValueEnd hidden={open}>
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
              {props.summary ?? <VaultShown show={showOf(value)} />}
            </ValueEnd>
          }
          onClick={props.onToggle}
          pressable
          render={<button aria-expanded={open} type="button" />}
          title={title}
        />
      }
      open={open}
    >
      <RowBody {...props} />
    </VaultFold>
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
    case "leftEmpty":
      return <span className="text-muted-foreground/70">Left empty</span>;
    case "empty":
      return <span className="text-muted-foreground/70">Empty</span>;
    case "secret":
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
  const saved = value.sensitive ? "" : (value.value ?? "");
  const [draft, setDraft] = useState(saved);
  const [from, setFrom] = useState(saved);
  const [sent, setSent] = useState<string | null>(null);
  const [shownAt, setShownAt] = useState(value.changedAt);
  const [reveal, setReveal] = useState(false);
  /** A secret as Zerops decrypted it for this person, held only while the row is open. */
  const [revealed, setRevealed] = useState<string | null>(null);
  // A refused Save wrote nothing: the next change is somebody else's.
  const own = props.activity.kind === "refused" ? null : sent;
  const hiddenTyped = draft !== "" && draft !== revealed && draft !== from;
  const underneath = value.sensitive
    ? hiddenUnderneath({
        from: shownAt,
        changedAt: value.changedAt,
        typed: hiddenTyped,
        sent: own !== null,
      })
    : savedUnderneath({ from, saved, typed: draft, sent: own });
  if (underneath === "follow") {
    if (value.sensitive ? !hiddenTyped : draft === from) setDraft(saved);
    setFrom(saved);
    setShownAt(value.changedAt);
    // What was shown is the value before.
    setRevealed(null);
  }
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
  const [locking, setLocking] = useState(false);
  const busy = props.activity.kind === "busy";
  // The Mate's own vault: only the Mate gets the value, and no deploy config names it.
  const mates = scope.kind === "mate";
  const reference = mates ? null : referenceFor(scope, value.key);
  const copy = useCopyToClipboard();
  const changed = value.sensitive
    ? draft !== "" && draft !== revealed
    : draft !== (value.value ?? "");
  const restarts = value.readers.filter((reader) => reader.state === "restart");
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  const usedBy = usedByWords(value, scope, props.mateName);
  // A value not set yet whose name says secret is saved hidden.
  const unset = !value.sensitive && (value.value ?? "") === "";
  const save = () => {
    if (!changed || busy) return;
    setSent(draft);
    props.onWrite({
      kind: "update",
      id: value.id,
      key: value.key,
      value: draft,
      sensitive: value.sensitive || (unset && looksSecret(value.key)),
      from: vaultWrittenAt(value),
    });
  };
  // A removed value is gone from Zerops too, so every press asks first; an empty one loses nothing.
  const remove = async () => {
    const { literal, absent, shared } = vaultRemoval(props.view, scope.ref, value.id);
    const ask = removeAsk(
      value.key,
      { unset, usedBy },
      {
        literal: literal.map((service) => service.hostname),
        absent: absent.map((service) => service.hostname),
        shared: shared.map((service) => service.hostname),
      },
    );
    if (ask !== null && !(await askConfirm(ask))) return;
    props.onWrite({ kind: "remove", id: value.id, key: value.key, from: vaultWrittenAt(value) });
  };

  return (
    <div className={cn("grid gap-2.5 pt-1 pb-3", VAULT_UNDER_NAME)} data-vault-body={value.key}>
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
          placeholder={value.sensitive ? "New value" : "Paste it here"}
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

      <Text className="grid gap-1" data-vault-readers render={<div />} variant="remark">
        {value.sensitive ? (
          <p className="flex items-center gap-1.5">
            <LockIcon aria-hidden="true" className="size-3.5 shrink-0" />
            {mates
              ? `Hidden: ${HIDDEN_READERS}. ${props.mateName ?? "Your Mate"} still gets it.`
              : `Hidden: ${HIDDEN_READERS}, ${props.mateName ?? "your Mate"} can't. Your apps still get it.`}
          </p>
        ) : null}
        {underneath === "tell" && !busy ? (
          <p className="text-warning-foreground" data-vault-underneath="" role="status">
            {changedUnderneathLine(value.sensitive ? null : saved, masked)}
          </p>
        ) : null}
        {/* Open, the line above says none of it: how the last save ended is said here. */}
        {props.activity.kind === "refused" ? (
          <Failure cause={props.activity.reason} role="alert" size="line" />
        ) : null}
        {props.activity.kind === "settled" && props.activity.line !== null ? (
          <p role="status">{props.activity.line}</p>
        ) : null}
        {slow ? <p role="status">{STILL_WAITING}</p> : null}
        {revealRefusal === null ? null : <Failure cause={revealRefusal} role="alert" size="line" />}
        {stepUp ? <VaultStepUp onConfirmed={() => void show()} /> : null}
        <p>
          {usedBy}
          {restarts.length > 0 ? (
            <span className="text-warning-foreground">
              {" "}
              {restarts.map((reader) => reader.hostname).join(", ")}{" "}
              {oneOrMany(restarts.length, "still runs", "still run")} the old value
              {props.actor === "mate" && props.mateName !== null
                ? `. ${props.mateName} applies it with your next message.`
                : "."}
            </span>
          ) : null}
        </p>
        {props.actor === "environment" && restarts.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {restarts.map((reader) => (
              <Button
                disabled={isUnderway(props.restarts[reader.serviceId])}
                key={reader.serviceId}
                onClick={() => props.onRestart(reader.serviceId, reader.hostname)}
                size="sm"
                variant="secondary"
              >
                {isUnderway(props.restarts[reader.serviceId]) ? (
                  <>
                    <Spinner size="xs" />
                    Restarting {reader.hostname}…
                  </>
                ) : (
                  <>
                    <RotateCwIcon />
                    Restart {reader.hostname}
                  </>
                )}
              </Button>
            ))}
          </div>
        ) : null}
      </Text>

      <Separator />
      <div className="flex flex-wrap items-center gap-0.5">
        {reference === null ? null : (
          <CopyReference copy={copy} label={reference.own} text={reference.own} />
        )}
        <span className="grow" />
        {!masked ? null : (
          <Button disabled={busy} onClick={() => setLocking(true)} size="sm" variant="ghost">
            <EyeOffIcon />
            Hide it
          </Button>
        )}
        <Button disabled={busy} onClick={() => void remove()} size="sm" variant="destructive-ghost">
          Remove
        </Button>
      </div>

      {locking ? (
        <Card aria-label={`Hide ${props.label}`} role="alertdialog" variant="inset">
          <div className="grid gap-2.5 px-3 py-2.5 text-line leading-4.75">
            <p>
              {mates
                ? `Once it's hidden, ${HIDDEN_READERS}. ${props.mateName ?? "Your Mate"} still gets it.`
                : `Once it's hidden, ${HIDDEN_READERS}, ${props.mateName ?? "your Mate"} can't. Your apps still get it.`}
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
                    from: vaultWrittenAt(value),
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

/**
 * A value shown read only, as the page's row: its mark, its name over its key, its value or
 * summary, and Show where it can be decrypted and Copy of its reference at the end.
 */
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
  const copy = useCopyToClipboard();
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
  const { title, named } = valueWords(valueLabel(value.key), value.key);
  const words = shown ?? (hidden ? undefined : value.value);
  const long = summary === undefined && words != null && words.length > VALUE_BESIDE_NAME;
  const said = (
    <span data-vault-shown={shown === null ? undefined : ""}>
      {shown ?? summary ?? (hidden ? <VaultDots /> : value.value)}
    </span>
  );
  // Where a phone's value already stands under the name, the copied words cover it: the row keeps its height.
  const covers = copy.isCopied && !named && long;
  return (
    <div data-vault-row={value.key}>
      <Row
        control={
          <span className="flex items-center gap-0.5">
            {(value.sensitive ? onReveal !== undefined : summary === undefined && hidden) ? (
              <Tip tip={shown === null ? "Show it to you" : "Hide"}>
                <Button
                  aria-label={shown === null ? "Show" : "Hide"}
                  disabled={revealing}
                  onClick={() => (shown === null ? void show() : setShown(null))}
                  size="icon-sm"
                  variant="ghost"
                >
                  {revealing ? (
                    <Spinner size="xs" />
                  ) : shown === null ? (
                    <EyeIcon />
                  ) : (
                    <EyeOffIcon />
                  )}
                </Button>
              </Tip>
            ) : null}
            <CopyReference copy={copy} text={reference} />
          </span>
        }
        controlStays
        holdLine
        lead={<ValueMark sensitive={value.sensitive} />}
        line={
          named || long || copy.isCopied ? (
            <span className="relative block">
              {copy.isCopied ? (
                // The clipboard holds the value's name in a deploy config, not the value.
                <span
                  className={cn("block truncate", covers && "@max-md:absolute @max-md:inset-x-0")}
                >
                  <Text role="status" variant="code">
                    {reference}
                  </Text>
                </span>
              ) : named ? (
                <Text variant="code">{value.key}</Text>
              ) : null}
              {long ? (
                <span
                  className={cn("block [overflow-wrap:anywhere] @md:hidden", covers && "invisible")}
                >
                  {said}
                </span>
              ) : null}
            </span>
          ) : null
        }
        lineWraps={long}
        meta={
          <span className={cn("flex min-h-5 min-w-0 items-center", long && "@max-md:hidden")}>
            <ValueEnd>
              <span className="min-w-0 truncate">{said}</span>
            </ValueEnd>
          </span>
        }
        title={title}
        titleWraps
      />
      {slow || refusal !== null || stepUp ? (
        <div className={cn("grid gap-1 pb-2.5", VAULT_UNDER_NAME)}>
          {slow ? (
            <Text render={<p />} variant="remark" role="status">
              {STILL_WAITING}
            </Text>
          ) : null}
          {refusal === null ? null : <Failure cause={refusal} role="alert" size="line" />}
          {stepUp ? (
            <Text render={<div />} variant="remark">
              <VaultStepUp onConfirmed={() => void show()} />
            </Text>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
