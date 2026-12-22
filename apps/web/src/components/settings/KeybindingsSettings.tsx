import { oneOrMany } from "@t3tools/shared/listWords";
import { DoorButton } from "~/components/ui/opens";
import { Alert, AlertAction } from "~/components/ui/alert";
import {
  EllipsisIcon,
  FileJsonIcon,
  InfoIcon,
  PlusIcon,
  SearchIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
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
import { Button } from "../ui/button";
import { Failure } from "../ui/failure";
import { Input } from "../ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Kbd, KbdGroup } from "../ui/kbd";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import {
  buildKeybindingRows,
  buildKeybindingCommandOptions,
  commandLabel,
  hostedKeybindings,
  keybindingConflictLabels,
  keybindingFromKeyboardEvent,
  keyCap,
  type KeybindingCommandOption,
  type KeybindingRow,
  whenAstToExpression,
} from "./KeybindingsSettings.logic";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useAtomCommand } from "../../state/use-atom-command";
import { Text } from "~/components/ui/text";
import { List } from "~/components/ui/list";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";

/** A shortcut's keycaps, the key last: a "+" key is a keycap of its own. */
function KeybindingPill({ parts }: { parts: ReadonlyArray<string> }) {
  const isMac = navigator.platform.toLowerCase().includes("mac");
  const modifierParts = parts.slice(0, -1);
  const keyPart = parts.at(-1);
  return (
    <KbdGroup>
      {modifierParts.map((part) => (
        <Kbd key={part}>
          {part === "mod"
            ? isMac
              ? "⌘"
              : "Ctrl"
            : part === "shift"
              ? "⇧"
              : part === "alt"
                ? isMac
                  ? "⌥"
                  : "Alt"
                : part === "ctrl"
                  ? "⌃"
                  : part}
        </Kbd>
      ))}
      {keyPart === undefined ? null : <Kbd key="key">{keyCap(keyPart)}</Kbd>}
    </KbdGroup>
  );
}

function ExpandableHeaderSearch({
  query,
  onChange,
  isOpen,
  onOpenChange,
  inputRef,
  collapsedAccessory,
}: {
  query: string;
  onChange: (next: string) => void;
  isOpen: boolean;
  onOpenChange: (next: boolean) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  collapsedAccessory?: ReactNode;
}) {
  if (!isOpen) {
    return (
      <>
        {collapsedAccessory}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => onOpenChange(true)}
                aria-label="Search keybindings"
              >
                <SearchIcon />
              </Button>
            }
          />
          <TooltipPopup side="top">Search keybindings</TooltipPopup>
        </Tooltip>
      </>
    );
  }

  return (
    <InputGroup className="w-44">
      <InputGroupAddon>
        <SearchIcon aria-hidden className="size-3" />
      </InputGroupAddon>
      <InputGroupInput
        ref={inputRef}
        autoFocus
        // Native search inputs clear on Escape even during IME composition.
        type="text"
        role="searchbox"
        value={query}
        onChange={(event) => onChange(event.currentTarget.value)}
        onBlur={() => {
          if (query.length === 0) onOpenChange(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault();
            onChange("");
            onOpenChange(false);
          }
        }}
        placeholder="Search keybindings"
        aria-label="Search keybindings"
        size="compact"
      />
    </InputGroup>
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

function KeybindingTableRow({
  row,
  allRows,
  isSaving,
  onSave,
  onReset,
  onRemove,
}: {
  row: KeybindingRow;
  allRows: ReadonlyArray<KeybindingRow>;
  isSaving: boolean;
  onSave: (input: ServerUpsertKeybindingInput) => void;
  onReset: (row: KeybindingRow) => void;
  onRemove: (row: KeybindingRow) => void;
}) {
  const [draft, setDraft] = useReducer(keybindingRowDraftReducer, row, createKeybindingRowDraft);
  const { keyDraft, whenDraft, isRecording, isWhenDraftValid } = draft;
  const whenDraftExpression = whenAstToExpression(whenDraft);
  const isDirty = keyDraft !== row.key || whenDraftExpression !== row.when;
  const canReset = row.source === "Custom" && row.defaultKey !== null;
  const canRemove = row.source !== "Default";
  const hasRowActions = canReset || canRemove;
  const showPill = !isRecording && keyDraft === row.key && row.key.length > 0 && !isDirty;
  const conflictLabels = keybindingConflictLabels(allRows, {
    rowId: row.id,
    key: keyDraft,
    when: whenDraftExpression,
  });

  const save = () => {
    onSave({
      command: row.command,
      key: keyDraft,
      when: whenDraftExpression.trim().length > 0 ? whenDraftExpression : undefined,
      replace: rowKeybindingTarget(row),
    });
  };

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
    <div className="grid grid-cols-[minmax(140px,1.1fr)_minmax(120px,1fr)_60px] items-center px-4 py-1.5 text-body even:bg-muted/15 hover:bg-item-hover">
      <div className="min-w-0 pr-4">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="min-w-0 font-medium text-foreground">{commandLabel(row.command)}</div>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-2 pr-4">
        {showPill ? (
          <Button
            variant="ghost"
            size="sm"
            className="group"
            onClick={() => setDraft({ isRecording: true })}
            aria-label={`Edit shortcut for ${commandLabel(row.command)}`}
          >
            <KeybindingPill parts={row.keyParts} />
            <span className="text-3xs uppercase tracking-wider text-muted-foreground/70 opacity-0 transition-opacity duration-150 ease-out-strong group-hover:opacity-100 group-focus-visible:opacity-100">
              Edit
            </span>
          </Button>
        ) : (
          <Input
            font="mono"
            data-keybinding-capture=""
            autoFocus={isRecording}
            aria-label={`Keybinding for ${commandLabel(row.command)}`}
            value={isRecording ? "" : keyDraft}
            placeholder={isRecording ? "Press shortcut" : "Unassigned"}
            className="w-44"
            size="compact"
            onFocus={() => setDraft({ isRecording: true })}
            onBlur={() => setDraft({ isRecording: false })}
            onChange={(event) => setDraft({ keyDraft: event.currentTarget.value })}
            onKeyDown={captureKeybinding}
          />
        )}
        {isDirty ? (
          <Button
            size="sm"
            disabled={isSaving || keyDraft.trim().length === 0 || !isWhenDraftValid}
            onClick={save}
          >
            {isSaving ? "Saving…" : "Save"}
          </Button>
        ) : null}
      </div>
      <div className="flex items-center justify-end gap-1">
        <KeybindingConflictWarning labels={conflictLabels} />
        {hasRowActions ? (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7 sm:size-7"
                  disabled={isSaving}
                  aria-label={`Actions for ${commandLabel(row.command)}`}
                />
              }
            >
              <EllipsisIcon className="size-3.5" />
            </MenuTrigger>
            <MenuPopup align="end">
              {canReset ? (
                <MenuItem disabled={isSaving} onClick={() => onReset(row)}>
                  Reset to default
                </MenuItem>
              ) : null}
              {canRemove ? (
                <MenuItem variant="destructive" disabled={isSaving} onClick={() => onRemove(row)}>
                  Remove
                </MenuItem>
              ) : null}
            </MenuPopup>
          </Menu>
        ) : null}
        <span className="sr-only">{row.label}</span>
      </div>
    </div>
  );
}

function NewKeybindingTableRow({
  commandOptions,
  allRows,
  isSaving,
  onSave,
  onCancel,
}: {
  commandOptions: ReadonlyArray<KeybindingCommandOption>;
  allRows: ReadonlyArray<KeybindingRow>;
  isSaving: boolean;
  onSave: (input: ServerUpsertKeybindingInput) => void;
  onCancel: () => void;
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
  const conflictLabels = keybindingConflictLabels(allRows, {
    rowId: "new",
    key: keyDraft,
    when: whenDraftExpression,
  });
  const commandLabelText = commandDraft ? commandLabel(commandDraft) : "new keybinding";

  const save = () => {
    if (!commandDraft) return;
    onSave({
      command: commandDraft,
      key: keyDraft,
      ...(whenDraftExpression.trim().length > 0 ? { when: whenDraftExpression } : {}),
    });
  };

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
    <div className="grid grid-cols-[minmax(140px,1.1fr)_minmax(120px,1fr)_60px] items-center px-4 py-1.5 text-body even:bg-muted/15 hover:bg-item-hover">
      <div className="min-w-0 pr-4">
        <Select
          value={commandDraft}
          onValueChange={(value) => setCommandDraft(value as KeybindingCommand)}
        >
          <SelectTrigger size="compact" className="w-full max-w-60">
            <SelectValue placeholder="Command" />
          </SelectTrigger>
          <SelectContent
            alignItemWithTrigger={false}
            matchTriggerWidth={false}
            className="max-h-72"
          >
            {commandOptions.map((command) => (
              <SelectItem key={command} value={command} className="w-full">
                <span className="truncate">{commandLabel(command)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex min-w-0 items-center gap-2 pr-4">
        <Input
          font="mono"
          data-keybinding-capture=""
          aria-label={`Keybinding for ${commandLabelText}`}
          value={isRecording ? "" : keyDraft}
          placeholder={isRecording ? "Press shortcut" : "Unassigned"}
          size="compact"
          className="w-44"
          onFocus={() => setDraft({ isRecording: true })}
          onBlur={() => setDraft({ isRecording: false })}
          onChange={(event) => setDraft({ keyDraft: event.currentTarget.value })}
          onKeyDown={captureKeybinding}
        />
        <Button
          size="sm"
          disabled={isSaving || !commandDraft || keyDraft.trim().length === 0 || !isWhenDraftValid}
          onClick={save}
        >
          {isSaving ? "Saving…" : "Save"}
        </Button>
      </div>
      <div className="flex items-center justify-end gap-1">
        <KeybindingConflictWarning labels={conflictLabels} />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-7"
                disabled={isSaving}
                aria-label="Cancel new keybinding"
                onClick={onCancel}
              />
            }
          >
            <XIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup side="top">Cancel</TooltipPopup>
        </Tooltip>
      </div>
    </div>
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
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [savingCommand, setSavingCommand] = useState<KeybindingCommand | null>(null);
  const [isAddingBinding, setIsAddingBinding] = useState(false);
  // A save or removal HQ refused, said under its row until the next press (§9 Answered).
  const [refusal, setRefusal] = useState<{
    /** The row's command, or "new" for the row being added. */
    readonly command: string;
    readonly words: string;
  } | null>(null);
  const hosted = isHostedStaticApp();
  const rows = useMemo(
    () =>
      buildKeybindingRows(
        hosted ? hostedKeybindings(keybindings, navigator.platform) : keybindings,
        query,
        navigator.platform,
      ),
    [hosted, keybindings, query],
  );
  const commandOptions = useMemo(() => buildKeybindingCommandOptions(keybindings), [keybindings]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      const isMod = event.metaKey || event.ctrlKey;
      if (!isMod || event.altKey || event.key.toLowerCase() !== "f") return;

      const target = event.target;
      if (
        target !== searchInputRef.current &&
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }

      event.preventDefault();
      setIsSearchOpen(true);
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      });
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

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

  // Only the new keybinding row's own save closes it; saving another row keeps its draft.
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

  const bindingsCount = (
    <span className="text-2xs text-muted-foreground">
      {rows.length + (isAddingBinding ? 1 : 0)}{" "}
      {oneOrMany(rows.length + (isAddingBinding ? 1 : 0), "binding", "bindings")}
    </span>
  );

  return (
    <SettingsPageContainer width="wide">
      <SettingsSection
        {...searchableSetting("keybindings")}
        headerAction={
          <div className="flex items-center gap-1.5">
            <ExpandableHeaderSearch
              query={query}
              onChange={setQuery}
              isOpen={isSearchOpen}
              onOpenChange={setIsSearchOpen}
              inputRef={searchInputRef}
              collapsedAccessory={bindingsCount}
            />
            {hosted ? null : (
              <>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => setIsAddingBinding(true)}
                        aria-label="Add keybinding"
                      >
                        <PlusIcon />
                      </Button>
                    }
                  />
                  <TooltipPopup side="top">Add keybinding</TooltipPopup>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={!keybindingsConfigPath}
                        onClick={openKeybindingsFile}
                        aria-label="Open keybindings.json"
                      >
                        <FileJsonIcon />
                      </Button>
                    }
                  />
                  <TooltipPopup side="top">Open keybindings.json</TooltipPopup>
                </Tooltip>
              </>
            )}
          </div>
        }
      >
        {!isElectron ? (
          <Alert icon={<InfoIcon />} surface="band" variant="warning">
            Your browser keeps some shortcuts for itself.
            {onMac() ? " The Mac app has them all." : ""}
            {onMac() ? (
              <AlertAction>
                <DoorButton
                  render={<a href={`${appBasePath()}/mac`} rel="noreferrer" target="_blank" />}
                  to="away"
                >
                  Get the Mac app
                </DoorButton>
              </AlertAction>
            ) : null}
          </Alert>
        ) : null}

        <ScrollArea
          radius="none"
          chainVerticalScroll
          scrollFade
          hideScrollbars
          className="w-full max-w-full"
        >
          <List className="min-w-[320px]">
            <div className="grid grid-cols-[minmax(140px,1.1fr)_minmax(120px,1fr)_60px] bg-muted/25 px-4 py-2 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
              <div>Command</div>
              <div>Keybinding</div>
              <div>{hosted ? null : "Status"}</div>
            </div>
            {isAddingBinding ? (
              <NewKeybindingTableRow
                commandOptions={commandOptions}
                allRows={rows}
                isSaving={savingCommand !== null}
                onSave={(input) => saveKeybinding(input, true)}
                onCancel={() => setIsAddingBinding(false)}
              />
            ) : null}
            {isAddingBinding && refusal?.command === "new" ? (
              <RowRefusal words={refusal.words} />
            ) : null}
            {rows.map((row) =>
              hosted ? (
                <div
                  key={row.id}
                  className="grid grid-cols-[minmax(140px,1.1fr)_minmax(120px,1fr)_60px] items-center px-4 py-1.5 text-body even:bg-muted/15"
                >
                  <div className="min-w-0 pr-4 font-medium">{commandLabel(row.command)}</div>
                  <div className="pr-4">
                    <KeybindingPill parts={row.keyParts} />
                  </div>
                </div>
              ) : (
                <Fragment key={row.id}>
                  <KeybindingTableRow
                    row={row}
                    allRows={rows}
                    isSaving={savingCommand === row.command}
                    onSave={saveKeybinding}
                    onReset={resetKeybinding}
                    onRemove={removeKeybinding}
                  />
                  {refusal?.command === row.command ? <RowRefusal words={refusal.words} /> : null}
                </Fragment>
              ),
            )}
            {rows.length === 0 && !isAddingBinding ? (
              <Text className="px-4 py-12 text-center" render={<div />} variant="description">
                No keybindings match your search.
              </Text>
            ) : null}
          </List>
        </ScrollArea>
      </SettingsSection>
    </SettingsPageContainer>
  );
}

/** A keybinding's save or removal refused, said under its row. */
function RowRefusal({ words }: { readonly words: string }) {
  return (
    <div className="px-4 pb-1.5">
      <Failure cause={words} role="alert" size="line" />
    </div>
  );
}
