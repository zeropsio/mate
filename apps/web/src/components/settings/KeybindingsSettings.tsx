/**
 * Settings › Shortcuts: every shortcut by where it works, its keys the press that records new ones;
 * a run of like ones (model 1 to 9) is one row that opens to each. Find, As a file and Add stand in
 * the bar. The primary's own server keeps them; the hosted app shows them as they are.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  ChevronDownIcon,
  EllipsisIcon,
  FileCode2Icon,
  PlusIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useMemo,
  useReducer,
  useState,
} from "react";
import type {
  KeybindingCommand,
  KeybindingWhenNode,
  ServerRemoveKeybindingInput,
  ServerUpsertKeybindingInput,
} from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";

import { isHostedStaticApp } from "../../hostedPairing";
import { appBasePath } from "../../basePath";
import { isElectron } from "../../env";
import { onMac } from "../../lib/onMac";
import { useOpenInPreferredEditor } from "../../editorPreferences";
import {
  primaryServerAvailableEditorsAtom,
  primaryServerKeybindingsAtom,
  primaryServerKeybindingsConfigPathAtom,
  serverEnvironment,
} from "../../state/server";
import { usePrimaryEnvironment } from "../../state/environments";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { EmptyState } from "../ui/empty";
import { Failure } from "../ui/failure";
import { Input } from "../ui/input";
import { Kbd, KbdGroup } from "../ui/kbd";
import { List } from "../ui/list";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { SpinnerOver } from "../ui/spinner";
import { Text } from "../ui/text";
import {
  buildKeybindingCommandOptions,
  commandLabel,
  keybindingConflictLabels,
  keybindingFromKeyboardEvent,
  keyCap,
  shortcutGroups,
  shortcutRows,
  type KeybindingCommandOption,
  type KeybindingRow,
  type ShortcutEntry,
  whenAstToExpression,
} from "./KeybindingsSettings.logic";
import { SettingsBarEnd } from "./SettingsBar";
import {
  SettingsGroup,
  SettingsLines,
  SettingsPageContainer,
  SettingsRow,
  useSettingsSearchTarget,
} from "./settingsLayout";
import { SettingsFind } from "./settingsParts";
import { searchableSetting } from "./settingsSearch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useAtomCommand } from "../../state/use-atom-command";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";

const MODIFIER_CAPS = {
  mac: { mod: "⌘", alt: "⌥", shift: "⇧", ctrl: "⌃" },
  other: { mod: "Ctrl", alt: "Alt", shift: "⇧", ctrl: "⌃" },
} as const;

/** A shortcut's keycaps, the key last: a "+" key is a keycap of its own. */
function KeybindingKeys({
  parts,
  upTo,
}: {
  readonly parts: ReadonlyArray<string>;
  readonly upTo?: string | undefined;
}) {
  const caps = MODIFIER_CAPS[navigator.platform.toLowerCase().includes("mac") ? "mac" : "other"];
  const keyPart = parts.at(-1);
  return (
    <KbdGroup>
      {parts.slice(0, -1).map((part) => (
        <Kbd key={part} tone="plain">
          {caps[part as keyof typeof caps] ?? part}
        </Kbd>
      ))}
      {keyPart === undefined ? null : <Kbd tone="plain">{keyCap(keyPart)}</Kbd>}
      {upTo === undefined ? null : (
        <>
          <Text variant="note">to</Text>
          <Kbd tone="plain">{keyCap(upTo)}</Kbd>
        </>
      )}
    </KbdGroup>
  );
}

/** The keys as one press, or standing alone where they cannot be changed. */
function KeysFace({ children }: { readonly children: ReactNode }) {
  return (
    <span className="flex h-7 items-center rounded-control px-1.5 ring-1 ring-border transition-colors duration-150 ease-out-strong group-hover/keys:bg-item-hover motion-reduce:transition-none">
      {children}
    </span>
  );
}

function KeybindingConflictWarning({ labels }: { labels: ReadonlyArray<string> }) {
  if (labels.length === 0) return null;
  const description = oneOrMany(
    labels.length,
    `Conflicts with ${labels[0]}.`,
    `Conflicts with ${labels.slice(0, 3).join(", ")}${labels.length > 3 ? ", and more" : ""}.`,
  );

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            aria-label={description}
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-mark text-warning outline-none transition-colors hover:bg-warning/10 focus-visible:ring-3 focus-visible:ring-warning/25"
          >
            <TriangleAlertIcon className="size-3.5" />
          </span>
        }
      />
      <TooltipPopup variant="rich" side="top">
        {description} The most recent matching binding wins when both conditions can apply.
      </TooltipPopup>
    </Tooltip>
  );
}

type KeybindingRowDraftState = {
  keyDraft: string;
  whenDraft: KeybindingWhenNode | undefined;
  isRecording: boolean;
  isWhenDraftValid: boolean;
};

function createKeybindingRowDraft(row: KeybindingRow): KeybindingRowDraftState {
  return {
    keyDraft: row.key,
    whenDraft: row.binding.whenAst,
    isRecording: false,
    isWhenDraftValid: true,
  };
}

function keybindingRowDraftReducer(
  state: KeybindingRowDraftState,
  patch: Partial<KeybindingRowDraftState>,
): KeybindingRowDraftState {
  return { ...state, ...patch };
}

function rowKeybindingTarget(row: KeybindingRow): ServerRemoveKeybindingInput {
  return {
    command: row.command,
    key: row.key,
    ...(row.when.trim().length > 0 ? { when: row.when } : {}),
  };
}

/** What a row's presses do; none where the shortcuts cannot be changed (the hosted app). */
export interface ShortcutActions {
  /** The command of the row whose save or removal is on its way. */
  readonly saving: KeybindingRow["command"] | null;
  /** A save or removal refused, said under its row until the next press: "new" for Add's row. */
  readonly refusal: { readonly command: string; readonly words: string } | null;
  readonly save: (input: ServerUpsertKeybindingInput) => void;
  readonly reset: (row: KeybindingRow) => void;
  readonly remove: (row: KeybindingRow) => void;
}

/** One shortcut: what it does, and its keys, the press that records new ones. */
function ShortcutLine({
  name,
  row,
  allRows,
  actions,
}: {
  readonly name: string;
  readonly row: KeybindingRow;
  readonly allRows: ReadonlyArray<KeybindingRow>;
  readonly actions: ShortcutActions | null;
}) {
  const [draft, setDraft] = useReducer(keybindingRowDraftReducer, row, createKeybindingRowDraft);
  const { keyDraft, whenDraft, isRecording, isWhenDraftValid } = draft;
  const whenDraftExpression = whenAstToExpression(whenDraft);
  const isDirty = keyDraft !== row.key || whenDraftExpression !== row.when;
  const saving = actions?.saving === row.command;
  const canReset = row.source === "Custom" && row.defaultKey !== null;
  const canRemove = row.source !== "Default";
  const showKeys = !isRecording && keyDraft === row.key && row.key.length > 0 && !isDirty;
  const conflictLabels = keybindingConflictLabels(allRows, {
    rowId: row.id,
    key: keyDraft,
    when: whenDraftExpression,
  });

  const captureKeybinding = (event: KeyboardEvent<HTMLInputElement>) => {
    // Tab is recorded like any key while recording; after that it moves focus on.
    if (event.key === "Tab" && !isRecording) return;
    event.preventDefault();
    if (event.key === "Escape") {
      setDraft({ keyDraft: row.key, isRecording: false });
      return;
    }
    const next = keybindingFromKeyboardEvent(event.nativeEvent, navigator.platform);
    if (!next) return;
    setDraft({ keyDraft: next, isRecording: false });
  };

  return (
    <div>
      <div className="flex min-h-11 items-center gap-2 ps-4 pe-2.5">
        <span className="min-w-0 flex-1 truncate text-body">{name}</span>
        {row.kept ? <Badge tone="warning">Browser’s</Badge> : null}
        <KeybindingConflictWarning labels={conflictLabels} />
        {actions === null ? (
          <KeysFace>
            <KeybindingKeys parts={row.keyParts} />
          </KeysFace>
        ) : showKeys ? (
          <Button
            aria-label={`Change the shortcut to ${commandLabel(row.command)}, now ${row.label}`}
            className="group/keys"
            onClick={() => setDraft({ isRecording: true })}
            variant="bare"
          >
            <KeysFace>
              <KeybindingKeys parts={row.keyParts} />
            </KeysFace>
          </Button>
        ) : (
          <>
            <span className="grid w-36 max-sm:w-28">
              <Input
                aria-label={`Shortcut to ${commandLabel(row.command)}`}
                autoFocus={isRecording}
                data-keybinding-capture=""
                font="mono"
                onBlur={() => setDraft({ isRecording: false })}
                onChange={(event) => setDraft({ keyDraft: event.currentTarget.value })}
                onFocus={() => setDraft({ isRecording: true })}
                onKeyDown={captureKeybinding}
                placeholder={isRecording ? "Press keys" : "None"}
                size="compact"
                value={isRecording ? "" : keyDraft}
              />
            </span>
            {isDirty ? (
              <Button
                disabled={saving || keyDraft.trim().length === 0 || !isWhenDraftValid}
                onClick={() =>
                  actions.save({
                    command: row.command,
                    key: keyDraft,
                    when: whenDraftExpression.trim().length > 0 ? whenDraftExpression : undefined,
                    replace: rowKeybindingTarget(row),
                  })
                }
                size="sm"
              >
                <SpinnerOver waitsFor={saving ? "Saving" : undefined}>Save</SpinnerOver>
              </Button>
            ) : null}
          </>
        )}
        {actions !== null && (canReset || canRemove) ? (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  aria-label={`More for ${commandLabel(row.command)}`}
                  disabled={saving}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              {canReset ? (
                <MenuItem disabled={saving} onClick={() => actions.reset(row)}>
                  Reset to default
                </MenuItem>
              ) : null}
              {canRemove ? (
                <MenuItem
                  disabled={saving}
                  onClick={() => actions.remove(row)}
                  variant="destructive"
                >
                  Remove
                </MenuItem>
              ) : null}
            </MenuPopup>
          </Menu>
        ) : null}
      </div>
      {actions?.refusal?.command === row.command ? (
        <RowRefusal words={actions.refusal.words} />
      ) : null}
    </div>
  );
}

/**
 * A run of like shortcuts (model 1 to 9, a period of Usage) as one row: its keys first to last,
 * opening to each, which changes as any other.
 */
function ShortcutSeriesLine({
  entry,
  allRows,
  actions,
  open: opened,
}: {
  readonly entry: Extract<ShortcutEntry, { kind: "series" }>;
  readonly allRows: ReadonlyArray<KeybindingRow>;
  readonly actions: ShortcutActions | null;
  /** Open from the start: a search found its members. */
  readonly open: boolean;
}) {
  const first = entry.members[0]!.row;
  const last = entry.members.at(-1)!.row;
  const same =
    entry.members.length > 1 &&
    entry.members.every(
      ({ row }) => row.keyParts.slice(0, -1).join("+") === first.keyParts.slice(0, -1).join("+"),
    );
  return (
    <Collapsible defaultOpen={opened}>
      <div className="flex min-h-11 items-center gap-2 ps-4 pe-2.5">
        <CollapsibleTrigger className="group/series flex min-w-0 flex-1 items-center gap-1.5 text-start text-body outline-none focus-visible:underline">
          <span className="truncate">{entry.name}</span>
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-data-panel-open/series:rotate-180 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
        <CollapsibleTrigger className="group/keys outline-none" aria-label={`Change ${entry.name}`}>
          <KeysFace>
            {same ? (
              <KeybindingKeys parts={first.keyParts} upTo={last.keyParts.at(-1)} />
            ) : (
              <KeybindingKeys parts={first.keyParts} />
            )}
          </KeysFace>
        </CollapsibleTrigger>
      </div>
      <CollapsiblePanel>
        <List className="ms-4" edges="top">
          {entry.members.map(({ name, row }) => (
            <ShortcutLine actions={actions} allRows={allRows} key={row.id} name={name} row={row} />
          ))}
        </List>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** Add's row: a command, its keys, Save; it goes once saved or cancelled. */
function NewShortcut({
  commandOptions,
  allRows,
  actions,
  onCancel,
}: {
  readonly commandOptions: ReadonlyArray<KeybindingCommandOption>;
  readonly allRows: ReadonlyArray<KeybindingRow>;
  readonly actions: ShortcutActions;
  readonly onCancel: () => void;
}) {
  const [commandDraft, setCommandDraft] = useState<KeybindingCommand | "">("");
  const [draft, setDraft] = useReducer(keybindingRowDraftReducer, {
    keyDraft: "",
    whenDraft: undefined,
    isRecording: false,
    isWhenDraftValid: true,
  });
  const { keyDraft, whenDraft, isRecording, isWhenDraftValid } = draft;
  const whenDraftExpression = whenAstToExpression(whenDraft);
  const saving = actions.saving !== null;
  const conflictLabels = keybindingConflictLabels(allRows, {
    rowId: "new",
    key: keyDraft,
    when: whenDraftExpression,
  });
  const commandLabelText = commandDraft ? commandLabel(commandDraft) : "the new shortcut";

  const captureKeybinding = (event: KeyboardEvent<HTMLInputElement>) => {
    // Tab is recorded like any key while recording; after that it moves focus on.
    if (event.key === "Tab" && !isRecording) return;
    event.preventDefault();
    if (event.key === "Escape") {
      setDraft({ keyDraft: "", isRecording: false });
      return;
    }
    const next = keybindingFromKeyboardEvent(event.nativeEvent, navigator.platform);
    if (!next) return;
    setDraft({ keyDraft: next, isRecording: false });
  };

  return (
    <SettingsGroup title="New shortcut">
      <div className="flex flex-wrap items-center gap-2 px-2.5 py-2.5">
        <span className="grid min-w-0 flex-1 basis-60">
          <Select
            onValueChange={(value) => setCommandDraft(value as KeybindingCommand)}
            value={commandDraft}
          >
            <SelectTrigger aria-label="What it does" size="compact">
              <SelectValue placeholder="What it does" />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} matchTriggerWidth={false}>
              {commandOptions.map((command) => (
                <SelectItem key={command} value={command}>
                  {commandLabel(command)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </span>
        <KeybindingConflictWarning labels={conflictLabels} />
        <span className="grid w-36">
          <Input
            aria-label={`Shortcut to ${commandLabelText}`}
            data-keybinding-capture=""
            font="mono"
            onBlur={() => setDraft({ isRecording: false })}
            onChange={(event) => setDraft({ keyDraft: event.currentTarget.value })}
            onFocus={() => setDraft({ isRecording: true })}
            onKeyDown={captureKeybinding}
            placeholder={isRecording ? "Press keys" : "Keys"}
            size="compact"
            value={isRecording ? "" : keyDraft}
          />
        </span>
        <Button
          disabled={saving || !commandDraft || keyDraft.trim().length === 0 || !isWhenDraftValid}
          onClick={() => {
            if (!commandDraft) return;
            actions.save({
              command: commandDraft,
              key: keyDraft,
              ...(whenDraftExpression.trim().length > 0 ? { when: whenDraftExpression } : {}),
            });
          }}
          size="sm"
        >
          <SpinnerOver waitsFor={saving ? "Saving" : undefined}>Save</SpinnerOver>
        </Button>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Cancel the new shortcut"
                disabled={saving}
                onClick={onCancel}
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <XIcon />
          </TooltipTrigger>
          <TooltipPopup side="top">Cancel</TooltipPopup>
        </Tooltip>
      </div>
      {actions.refusal?.command === "new" ? <RowRefusal words={actions.refusal.words} /> : null}
    </SettingsGroup>
  );
}

/** How the browser stands toward the shortcuts: none in the desktop app. */
export interface BrowserKeeps {
  /** How many of the shortcuts listed it keeps for itself. */
  readonly count: number;
  /** A Mac with a mouse, for which the Mac app is. */
  readonly mac: boolean;
}

/** The page itself, as its flow draws it. */
export function ShortcutsView({
  rows,
  allRows,
  browser,
  query,
  adding,
  commandOptions,
  actions,
  onCancelAdding,
}: {
  /** The shortcuts found. */
  readonly rows: ReadonlyArray<KeybindingRow>;
  /** Every shortcut, which a new key may clash with. */
  readonly allRows: ReadonlyArray<KeybindingRow>;
  readonly browser: BrowserKeeps | null;
  readonly query: string;
  readonly adding: boolean;
  readonly commandOptions: ReadonlyArray<KeybindingCommandOption>;
  readonly actions: ShortcutActions | null;
  readonly onCancelAdding: () => void;
}) {
  const setting = searchableSetting("keybindings");
  const anchor = useSettingsSearchTarget<HTMLDivElement>(setting.id);
  const groups = useMemo(() => shortcutGroups(rows), [rows]);
  const searching = query.trim().length > 0;
  return (
    <>
      {browser === null ? null : (
        <SettingsLines>
          <SettingsRow
            control={
              browser.mac ? (
                <Button
                  render={<a href={`${appBasePath()}/mac`} rel="noreferrer" target="_blank" />}
                  size="sm"
                  variant="secondary"
                >
                  Get the app
                </Button>
              ) : undefined
            }
            description={browser.mac ? "The Mac app has them all" : undefined}
            title={
              browser.count === 0
                ? "Your browser keeps some shortcuts for itself"
                : oneOrMany(
                    browser.count,
                    "Your browser keeps one shortcut for itself",
                    `Your browser keeps ${String(browser.count)} shortcuts for itself`,
                  )
            }
          />
        </SettingsLines>
      )}
      {adding && actions !== null ? (
        <NewShortcut
          actions={actions}
          allRows={allRows}
          commandOptions={commandOptions}
          onCancel={onCancelAdding}
        />
      ) : null}
      <div id={setting.id} ref={anchor} tabIndex={-1}>
        {groups.length === 0 ? (
          <Card size="rows">
            <EmptyState size="row">
              {searching ? `No shortcut matches “${query.trim()}”` : "No shortcuts"}
            </EmptyState>
          </Card>
        ) : (
          <div className="grid items-start gap-x-6 gap-y-12 lg:grid-cols-2">
            {groups.map((group) => (
              <SettingsGroup bare key={group.title} title={group.title}>
                <Card>
                  <List>
                    {group.entries.map((entry) =>
                      entry.kind === "one" ? (
                        <ShortcutLine
                          actions={actions}
                          allRows={allRows}
                          key={entry.row.id}
                          name={entry.name}
                          row={entry.row}
                        />
                      ) : (
                        <ShortcutSeriesLine
                          actions={actions}
                          allRows={allRows}
                          entry={entry}
                          key={entry.name}
                          open={searching}
                        />
                      ),
                    )}
                  </List>
                </Card>
              </SettingsGroup>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export function KeybindingsSettingsPanel() {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const keybindingsConfigPath = useAtomValue(primaryServerKeybindingsConfigPathAtom);
  const availableEditors = useAtomValue(primaryServerAvailableEditorsAtom);
  const primaryEnvironment = usePrimaryEnvironment();
  const upsertKeybinding = useAtomCommand(serverEnvironment.upsertKeybinding, {
    reportFailure: false,
  });
  const removeKeybindingMutation = useAtomCommand(serverEnvironment.removeKeybinding, {
    reportFailure: false,
  });
  const openInPreferredEditor = useOpenInPreferredEditor(
    primaryEnvironment?.environmentId ?? null,
    availableEditors,
  );
  const [query, setQuery] = useState("");
  const [savingCommand, setSavingCommand] = useState<KeybindingCommand | null>(null);
  const [isAddingBinding, setIsAddingBinding] = useState(false);
  // A save or removal the server refused, said under its row until the next press (§9 Answered).
  const [refusal, setRefusal] = useState<ShortcutActions["refusal"]>(null);
  const hosted = isHostedStaticApp();
  const allRows = useMemo(
    () => shortcutRows(keybindings, "", navigator.platform, hosted),
    [hosted, keybindings],
  );
  const rows = useMemo(
    () => shortcutRows(keybindings, query, navigator.platform, hosted),
    [hosted, keybindings, query],
  );
  const commandOptions = useMemo(() => buildKeybindingCommandOptions(keybindings), [keybindings]);

  const openKeybindingsFile = useCallback(() => {
    if (!keybindingsConfigPath) return;
    void (async () => {
      const result = await openInPreferredEditor(keybindingsConfigPath);
      if (result._tag === "Success" || isAtomCommandInterrupted(result)) {
        return;
      }
      const error = squashAtomCommandFailure(result);
      noticeDoor.add({
        title: "Unable to open keybindings file",
        description: failureWords(error, "The keybindings file was not opened."),
        type: "error",
      });
    })();
  }, [keybindingsConfigPath, openInPreferredEditor]);

  // Only the new shortcut's own save closes its row; saving another row keeps its draft.
  const saveKeybinding = useCallback(
    (input: ServerUpsertKeybindingInput, closesNewRow = false) => {
      if (!primaryEnvironment) return;
      setSavingCommand(input.command);
      setRefusal(null);
      const payload: ServerUpsertKeybindingInput = {
        command: input.command,
        key: input.key.trim(),
        ...(input.when?.trim() ? { when: input.when.trim() } : {}),
        ...(input.replace ? { replace: input.replace } : {}),
      };
      void (async () => {
        const result = await upsertKeybinding({
          environmentId: primaryEnvironment.environmentId,
          input: payload,
        });
        setSavingCommand(null);
        if (result._tag === "Success") {
          if (closesNewRow) setIsAddingBinding(false);
          return;
        }
        if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          setRefusal({
            command: closesNewRow ? "new" : input.command,
            words: failureWords(error, "The keybinding was not saved."),
          });
        }
      })();
    },
    [primaryEnvironment, upsertKeybinding],
  );

  const removeKeybinding = useCallback(
    (row: KeybindingRow) => {
      if (!primaryEnvironment) return;
      setSavingCommand(row.command);
      setRefusal(null);
      void (async () => {
        const result = await removeKeybindingMutation({
          environmentId: primaryEnvironment.environmentId,
          input: rowKeybindingTarget(row),
        });
        setSavingCommand(null);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          setRefusal({
            command: row.command,
            words: failureWords(error, "The keybinding was not removed."),
          });
        }
      })();
    },
    [primaryEnvironment, removeKeybindingMutation],
  );

  const resetKeybinding = useCallback(
    (row: KeybindingRow) => {
      if (!row.defaultKey) return;
      saveKeybinding({
        command: row.command,
        key: row.defaultKey,
        when: row.defaultWhen.trim().length > 0 ? row.defaultWhen : undefined,
        replace: {
          command: row.command,
          key: row.key,
          ...(row.when.trim().length > 0 ? { when: row.when } : {}),
        },
      });
    },
    [saveKeybinding],
  );

  const actions = useMemo(
    (): ShortcutActions | null =>
      hosted
        ? null
        : {
            saving: savingCommand,
            refusal,
            save: (input) => saveKeybinding(input, input.replace === undefined),
            reset: resetKeybinding,
            remove: removeKeybinding,
          },
    [hosted, refusal, removeKeybinding, resetKeybinding, saveKeybinding, savingCommand],
  );

  return (
    <SettingsPageContainer>
      <SettingsBarEnd>
        <SettingsFind label="Find a shortcut" onChange={setQuery} value={query} />
        {hosted ? null : (
          <>
            <Button
              disabled={!keybindingsConfigPath}
              onClick={openKeybindingsFile}
              size="sm"
              variant="ghost"
            >
              <FileCode2Icon />
              <span className="max-sm:hidden">As a file</span>
            </Button>
            <Button
              aria-label="Add a shortcut"
              onClick={() => setIsAddingBinding(true)}
              size="sm"
              variant="secondary"
            >
              <PlusIcon />
              <span className="max-sm:hidden">Add</span>
            </Button>
          </>
        )}
      </SettingsBarEnd>
      <ShortcutsView
        actions={actions}
        adding={isAddingBinding}
        allRows={allRows}
        browser={
          isElectron ? null : { count: allRows.filter((row) => row.kept).length, mac: onMac() }
        }
        commandOptions={commandOptions}
        onCancelAdding={() => setIsAddingBinding(false)}
        query={query}
        rows={rows}
      />
    </SettingsPageContainer>
  );
}

/** A shortcut's save or removal refused, said under its row. */
function RowRefusal({ words }: { readonly words: string }) {
  return (
    <div className="ps-4 pe-2.5 pb-2.5">
      <Failure cause={words} role="alert" size="line" />
    </div>
  );
}
