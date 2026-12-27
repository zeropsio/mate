/**
 * The vault's two editors, each a card at the rows' own inset: the add card on top of the list
 * (where the value goes, a key, a value, the Hidden switch that turns itself on for a
 * secret-sounding name, inline validation; a pasted `.env` jumps to the text), and one part as
 * `.env` text with its review: one line per change and what it means, with confirmation for removals.
 * Their headings are their page's.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  hidesValue,
  type VaultImpact,
  type VaultRemoval,
  type VaultScope,
  type VaultWrite,
} from "@t3tools/client-runtime/data";
import { ChevronDownIcon, CircleAlertIcon, DicesIcon, LockIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Input } from "../../ui/input";
import { List } from "../../ui/list";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Spinner } from "../../ui/spinner";
import { Switch } from "../../ui/switch";
import { Textarea } from "../../ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import {
  addKeyProblem,
  generateVaultValue,
  reviewLine,
  type VaultAddSent,
  vaultName,
  sensitiveWordIn,
  vaultReach,
} from "./vault.logic";
import { VAULT_MASK } from "./vaultReview.logic";
import {
  diffVaultText,
  envPasteLines,
  type VaultText,
  type VaultTextEdit,
  type VaultTextSection,
} from "./vaultText.logic";
import { HIDDEN_READERS } from "~/zerops/vaultWords";
import { Text } from "~/components/ui/text";
import { Separator } from "~/components/ui/separator";

interface VaultAddCardProps {
  /**
   * Where a value can go: every app first, then each app, then the Mate's own; the first is where
   * it starts.
   */
  readonly scopes: ReadonlyArray<VaultScope>;
  /** The Mate whose own vault is one of them, by name; `null` where none is known. */
  readonly mateName: string | null;
  /** Why the platform refused the last add, if it did. */
  readonly refusal: string | null;
  readonly busy: boolean;
  readonly onAdd: (scope: VaultScope, write: Extract<VaultWrite, { kind: "add" }>) => void;
  readonly onCancel: () => void;
  /**
   * A multi-line `.env` pasted into the key: the panel opens that part's text with it. Without it
   * (where no text editor stands) a paste is only typed.
   */
  readonly onPasteEnv?: (scope: VaultScope, pasted: string) => void;
  /** Drawn in a popup, which is its frame: no card of its own. */
  readonly framed?: boolean;
  /**
   * Given from the message box, where the saved key goes into the message: the card says so, and a
   * value starts hidden.
   */
  readonly forMessage?: boolean;
}

export function VaultAddCard(props: VaultAddCardProps) {
  const [scopeId, setScopeId] = useState(props.scopes[0]?.id ?? "");
  const scope = props.scopes.find((candidate) => candidate.id === scopeId) ?? props.scopes[0]!;
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  /** The person's own say on the switch; until then the name decides. */
  const [chosen, setChosen] = useState<boolean | null>(null);
  const word = sensitiveWordIn(key);
  const sensitive = chosen ?? (props.forMessage === true || word !== null);
  const mate = props.mateName ?? "the Mate";
  const [sent, setSent] = useState<VaultAddSent | null>(null);
  const problem = addKeyProblem(key, scope, sent);
  const error = problem ?? props.refusal;
  const canSave = key !== "" && problem === null && !props.busy;

  const save = () => {
    if (!canSave) return;
    setSent({ key, scopeId: scope.id });
    props.onAdd(scope, { kind: "add", key, value, sensitive });
  };
  const onKeys = (event: React.KeyboardEvent) => {
    if (event.key === "Enter") save();
    if (event.key === "Escape") props.onCancel();
  };

  const body = (
    <>
      <Text className="flex items-center gap-1 px-4 pt-2.5" render={<div />} variant="heading">
        {props.forMessage === true ? `Give ${mate} a key or secret, kept in` : "New value in"}
        <Menu>
          <MenuTrigger
            render={
              <Button aria-label="Where it goes" size="sm" variant="ghost" className="-ml-0.5" />
            }
          >
            {vaultName(scope, props.mateName)}
            <ChevronDownIcon />
          </MenuTrigger>
          <MenuPopup align="start" width="fit">
            {props.scopes.map((candidate) => (
              <MenuItem key={candidate.id} onClick={() => setScopeId(candidate.id)}>
                {`${vaultName(candidate, props.mateName)} · ${vaultReach(candidate, props.mateName)}`}
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      </Text>
      <div className="grid gap-2 px-4 pt-2.5 pb-3">
        <div className="grid grid-cols-[156px_minmax(0,1fr)_auto] items-center gap-2 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:*:first:col-span-2">
          <Input
            aria-invalid={problem !== null}
            aria-label="Key"
            autoComplete="off"
            autoFocus
            font="mono"
            onChange={(event) => setKey(event.currentTarget.value)}
            onKeyDown={onKeys}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData("text");
              if (props.onPasteEnv === undefined || envPasteLines(pasted) === null) return;
              event.preventDefault();
              props.onPasteEnv(scope, pasted);
            }}
            placeholder="NAME"
            size="sm"
            spellCheck={false}
            value={key}
          />
          <Input
            aria-label="Value"
            autoComplete="off"
            font="mono"
            onChange={(event) => setValue(event.currentTarget.value)}
            onKeyDown={onKeys}
            placeholder="Value"
            size="sm"
            spellCheck={false}
            type={sensitive ? "password" : "text"}
            value={value}
          />
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Generate a value"
                  onClick={() => setValue(generateVaultValue())}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <DicesIcon />
            </TooltipTrigger>
            <TooltipPopup>Generate a value · 32 random bytes</TooltipPopup>
          </Tooltip>
        </div>
        {props.forMessage === true && error === null ? (
          <Text render={<p />} variant="note" data-vault-add-message>
            {`${mate} gets ${key === "" ? "its name" : key} in your message, never the value.`}
          </Text>
        ) : null}
        {error === null ? null : (
          <Text
            className="flex items-center gap-1.5"
            render={<p />}
            variant="error"
            data-vault-add-error
            role="alert"
          >
            <CircleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />
            {error}
          </Text>
        )}
        <div className="flex min-w-0 items-center gap-2">
          <Text
            className="flex h-7 cursor-pointer items-center gap-2"
            render={<label />}
            variant="note"
          >
            <Switch
              aria-label="Hidden"
              checked={sensitive}
              onCheckedChange={(next) => setChosen(next)}
            />
            <LockIcon aria-hidden="true" className="size-3" />
            <span className={sensitive ? "text-foreground" : undefined}>Hidden</span>
          </Text>
          <span className={cn("grow", props.framed === false && "max-sm:pointer-coarse:hidden")} />
          {/* On a phone the popup that frames it closes by its bar. */}
          <Button
            className={props.framed === false ? "max-sm:pointer-coarse:hidden" : undefined}
            onClick={props.onCancel}
            size="sm"
            variant="ghost"
          >
            Cancel
          </Button>
          <Button
            className={props.framed === false ? "max-sm:pointer-coarse:flex-1" : undefined}
            disabled={!canSave}
            onClick={save}
            size="sm"
          >
            {props.busy ? <Spinner size="xs" /> : null}
            {props.forMessage === true ? "Add to message" : "Save"}
          </Button>
        </div>
        {/* Given for a message, the line above says where the value goes and who reads it. */}
        {props.forMessage === true || !sensitive ? null : (
          <Text data-vault-add-auto render={<p />} variant="note">
            {HIDDEN_READERS}
          </Text>
        )}
        {props.onPasteEnv === undefined ? null : (
          <Text render={<p />} variant="note">
            Paste a whole .env into the name to add many at once.
          </Text>
        )}
      </div>
    </>
  );
  // The rows' own card, unless its place draws one.
  return props.framed === false ? (
    <div data-vault-add>{body}</div>
  ) : (
    <Card data-vault-add variant="flat">
      {body}
    </Card>
  );
}

const MARK_CLASS = {
  "+": "text-status-ok-text",
  "~": "text-warning-foreground",
  "!": "text-status-failed-text",
} as const;

/** Each line with where it starts in its section: a key that stays while lines above it hold. */
function lineStarts(lines: ReadonlyArray<string>) {
  let start = 0;
  return lines.map((text, line) => {
    const entry = { start, line };
    start += text.length + 1;
    return entry;
  });
}

interface VaultTextEditorProps extends VaultTextEdit {
  readonly scope: VaultScope;
  readonly onChange: (text: VaultText) => void;
  readonly onCancel: () => void;
  readonly onReview: () => void;
}

/** The scope as `.env` text: plain and sensitive, each line marked by what it would do. */
export function VaultTextEditor(props: VaultTextEditorProps) {
  const diff = diffVaultText(props.scope, props);
  const changes = diff.writes.length;
  const section = (which: VaultTextSection, label: string) => {
    const lines = props.text[which] === "" ? [""] : props.text[which].split("\n");
    return (
      <div className="grid gap-1.5">
        <Text className="flex items-center gap-1.5" variant="label">
          {which === "sensitive" ? <LockIcon aria-hidden="true" className="size-3" /> : null}
          {label}
        </Text>
        <Textarea
          aria-label={`${label} values as text`}
          // One mark per line, at the line's height.
          gutter={lineStarts(lines).map(({ start, line }) => {
            const mark = diff.marks[which][line] ?? null;
            return (
              <span className={mark === null ? undefined : MARK_CLASS[mark]} key={start}>
                {mark}
              </span>
            );
          })}
          onChange={(event) =>
            props.onChange({ ...props.text, [which]: event.currentTarget.value })
          }
          size="code"
          spellCheck={false}
          value={props.text[which]}
        />
      </div>
    );
  };
  return (
    <Card data-vault-text variant="flat">
      <div className="grid gap-3 px-4 pt-3 pb-3">
        {section("plain", "Readable")}
        {section("sensitive", "Hidden")}
        {diff.problems.length === 0 ? null : (
          <ul className="grid gap-1" data-vault-text-problems>
            {diff.problems.map((problem) => (
              <Text
                className="flex items-center gap-1.5"
                render={<li />}
                variant="error"
                key={`${problem.section}:${problem.line}`}
              >
                <CircleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />
                {problem.message}
              </Text>
            ))}
          </ul>
        )}
        <Text render={<p />} variant="note">
          {VAULT_MASK} keeps the stored value. Type over it to replace it; delete the line to remove
          it.
        </Text>
        <div className="flex items-center justify-end gap-2">
          <Button onClick={props.onCancel} size="sm" variant="ghost">
            Cancel
          </Button>
          <Button
            disabled={changes === 0 || diff.problems.length > 0}
            onClick={props.onReview}
            size="sm"
          >
            {changes === 0 ? "Review" : `Review ${changes} change${oneOrMany(changes, "", "s")}`}
          </Button>
        </div>
      </div>
    </Card>
  );
}

interface VaultReviewProps {
  readonly writes: ReadonlyArray<VaultWrite>;
  readonly impactOf: (write: VaultWrite) => VaultImpact;
  readonly removalOf: (id: string) => VaultRemoval;
  readonly mateName: string | null;
  readonly applying: boolean;
  /** Why the last apply did not save a value; none for one not tried. */
  readonly reasonOf: (key: string) => string | undefined;
  /** That somebody changed or removed the value since the text was opened. */
  readonly overtakenLineOf: (key: string, removes: boolean) => string | undefined;
  readonly onApply: (writes: ReadonlyArray<VaultWrite>) => void;
  readonly onBack: () => void;
}

const REVIEW_MARK_CLASS = {
  "+": "text-status-ok-text",
  "~": "text-warning-foreground",
  "−": "text-destructive-foreground",
} as const;

/** Why a change was not saved, under what it means. */
function ReviewReason({ reason }: { readonly reason: string | undefined }) {
  if (reason === undefined) return null;
  return (
    <Text
      className="mt-1 flex items-center gap-1.5"
      data-vault-review-refused
      render={<div />}
      role="alert"
      variant="error"
    >
      <CircleAlertIcon aria-hidden="true" className="size-3.5 shrink-0" />
      {reason}
    </Text>
  );
}

export function VaultReview(props: VaultReviewProps) {
  const [confirmed, setConfirmed] = useState<ReadonlyMap<string, string | null>>(() => new Map());
  const lines = props.writes.map((write) => ({
    write,
    line: reviewLine(write, props, confirmed),
    overtaken: props.overtakenLineOf(write.key, write.kind === "remove"),
  }));
  const applied = lines.filter(({ line }) => line.state !== "held");
  return (
    <Card data-vault-review variant="flat">
      <div className="grid grid-cols-[minmax(0,1fr)] px-4 pt-1 pb-3">
        <List>
          {lines.map(({ write, line, overtaken }) => (
            <div
              // A line held back until it is forced stands on the warning's ground, out to the
              // card's text edge; the others are parted by the list's rule.
              className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-1.5 pt-2.25 pb-2.5 data-held:-mx-2 data-held:rounded-control data-held:bg-warning-surface data-held:px-2"
              data-held={line.state === "held" ? "" : undefined}
              data-vault-review-line={write.key}
              key={`${write.kind}:${write.key}`}
            >
              <span
                className={`text-center font-mono font-medium text-line leading-5 ${REVIEW_MARK_CLASS[line.mark]}`}
              >
                {line.mark}
              </span>
              <div className="min-w-0">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="shrink-0 font-mono font-medium text-line leading-5 text-foreground">
                    {line.key}
                  </span>
                  <span className="min-w-0 truncate font-mono text-caption leading-5 text-muted-foreground">
                    {write.kind === "remove"
                      ? ""
                      : hidesValue(write)
                        ? write.kind === "add"
                          ? "hidden"
                          : "new value"
                        : write.value}
                  </span>
                </div>
                <Text render={<div />} variant="remark">
                  {line.state === "confirmed"
                    ? `${line.consequence} · removing anyway`
                    : line.consequence}
                </Text>
                {overtaken === undefined ? null : (
                  <Text
                    className="text-warning-foreground"
                    data-vault-underneath=""
                    render={<div />}
                    role="status"
                    variant="remark"
                  >
                    {overtaken}
                  </Text>
                )}
                <ReviewReason reason={props.reasonOf(write.key)} />
                {line.state === "held" && write.kind === "remove" ? (
                  <div className="mt-2 flex gap-1.5">
                    <Button
                      onClick={() =>
                        setConfirmed((current) => new Map(current).set(write.id, write.from))
                      }
                      size="sm"
                      variant="destructive"
                    >
                      Remove anyway
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </List>
        <Separator />
        <div className="flex items-center gap-2 pt-3 pb-1">
          <Button
            disabled={applied.length === 0 || props.applying}
            onClick={() => props.onApply(applied.map(({ write }) => write))}
            size="sm"
          >
            {props.applying ? <Spinner size="xs" /> : null}
            {props.applying
              ? "Applying"
              : `Apply ${applied.length} change${oneOrMany(applied.length, "", "s")}`}
          </Button>
          <Button disabled={props.applying} onClick={props.onBack} size="sm" variant="ghost">
            Back to text
          </Button>
        </div>
        <Text className="pb-1" render={<p />} variant="note">
          {props.mateName === null
            ? "Each one shows what it needs once applied"
            : `${props.mateName} hears about them with your next message`}
        </Text>
      </div>
    </Card>
  );
}
