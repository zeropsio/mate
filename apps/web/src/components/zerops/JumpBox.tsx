/**
 * The jump box: one field that finds anything the left menu holds — a Mate, a
 * project, a change, a place — and the app's own pages and settings, with what
 * matched marked, and, after `@`, writes to a Mate without opening it.
 *
 * ⌘K opens it, and `/` anywhere nothing is being typed. Picking a Mate to write to — "Write to
 * another Mate", or `@nova` with Tab or Enter — stands Nova's chip, its face and name, in the
 * field: the field is for Nova from then on, a line under it says who reads what is written and
 * when (`jumpWritePlan`), and only the next Enter, or the press beside the words, sends.
 * Backspace on an empty field goes back to `@nova`; Escape leaves the Mate, and then the box.
 *
 * It is the app's own palette — the same field, list and keys row
 * (`CommandPaletteContent`) — with the menu's own glyphs in its rows: a
 * Mate's face, a place's dot, a settings section's glyph, a change's stop. Its
 * "Actions" are writing to a Mate and what `jumpActions` offers where the person is.
 *
 * `useJumpBoxState` keeps what is typed and which Mate the words are for,
 * `useJumpBoxModel` reads the menu's index with it, and `JumpBoxView` draws
 * that. What finding and writing do in the app is `SidebarJumpBox`'s; the
 * design harness drives the same three with its own.
 */
import { countWords } from "@t3tools/shared/listWords";
import { useRoleOffers } from "~/zerops/usePlatformCapabilities";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CableIcon,
  Drama as PersonaIcon,
  FileSearchIcon,
  FolderIcon,
  PenLineIcon,
  PlugIcon,
  PlusIcon,
  SearchIcon,
  TextSearchIcon,
} from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { isMacPlatform } from "~/lib/utils";
import { useApplicationsRead } from "~/zerops/nearApplications";
import { useOrganizations } from "./useOrganizationSwitch";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useHqAssistants } from "~/zerops/assistants";
import { useBellDeviceOffered } from "~/zerops/bellSettings";
import { matchesDeviceSetting } from "../settings/settingsSearch";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";

import { CommandPaletteContent } from "../CommandPaletteContent";
import { shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import {
  CommandCollection,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "../ui/command";
import { DesignIcon, ProjectsIcon, type Icon } from "../Icons";
import { SETTINGS_PAGE_ICONS } from "../settings/settingsSectionIcons";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Kbd, KbdGroup } from "../ui/kbd";
import {
  highlightParts,
  jumpFirstMates,
  jumpGroups,
  jumpKey,
  jumpSharingGroups,
  changeFoundLine,
  jumpEnterWaits,
  mateFoundLine,
  NEW_PROJECT_LABEL,
  readJumpQuery,
  type JumpActionId,
  type JumpDesign,
  type JumpChange,
  type JumpFrom,
  type JumpGroup,
  type JumpItem,
  type JumpMate,
  type JumpPage,
  jumpReads,
  type JumpStop,
  type SidebarJumpIndex,
} from "./JumpBox.logic";
import { findJumpPages } from "./jumpPages";
import { ChangeStopGlyph } from "./ChangeToken";
import { OrganizationMark } from "./OrganizationMark";
import { organizationKey } from "./OrganizationSwitch.logic";
import { MateFace } from "./primitives";
import { EnvDot } from "./SidebarProductionChip";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { Text } from "~/components/ui/text";

export interface JumpBoxModel {
  readonly value: string;
  readonly setValue: (value: string) => void;
  /** The Mate the words are for, once picked. */
  readonly target: JumpMate | undefined;
  readonly groups: ReadonlyArray<JumpGroup>;
  /** The row the keys are on; the list's first until they move. */
  readonly highlighted: JumpItem | undefined;
  readonly setHighlighted: (value: string | null) => void;
  /** The words typed for the picked Mate, kept while no other is picked. */
  readonly words: string;
  readonly setWords: (words: string) => void;
  readonly pick: (mate: JumpMate) => void;
  /** Back to the Mates by the picked one's name. */
  readonly backToList: () => void;
  /** Back to the empty box. */
  readonly backToFind: () => void;
}

/** Words typed in the box, kept with the Mate they are for: another pick drops them. */
interface JumpDraft {
  readonly projectId: string;
  readonly text: string;
}

/** What is typed, the Mate it is for, and the row the keys are on. */
interface JumpBoxState {
  readonly value: string;
  readonly setRawValue: (value: string) => void;
  readonly targetId: string | null;
  readonly setTargetId: (projectId: string | null) => void;
  /** The words typed for a Mate, with that Mate. */
  readonly draft: JumpDraft | null;
  readonly setDraft: (draft: JumpDraft | null) => void;
  /** The empty box's Mates in the order it opened with; `null` until the menu named any. */
  readonly first: ReadonlyArray<string> | null;
  readonly setFirst: (first: ReadonlyArray<string>) => void;
  readonly highlightedValue: string | null;
  readonly setHighlighted: (value: string | null) => void;
}

export function useJumpBoxState(): JumpBoxState {
  const [value, setRawValue] = useState("");
  const [targetId, setTargetId] = useState<string | null>(null);
  const [draft, setDraft] = useState<JumpDraft | null>(null);
  const [first, setFirst] = useState<ReadonlyArray<string> | null>(null);
  const [highlightedValue, setHighlighted] = useState<string | null>(null);
  return {
    value,
    setRawValue,
    targetId,
    setTargetId,
    draft,
    setDraft,
    first,
    setFirst,
    highlightedValue,
    setHighlighted,
  };
}

const NONE_YET: ReadonlyArray<string> = [];

export function useJumpBoxModel(
  state: JumpBoxState,
  index: SidebarJumpIndex,
  from: Pick<JumpFrom, "readOnly" | "actions" | "here" | "findDesigns"> & {
    /** The Mates opened on this device, the last first, by project. */
    readonly opened: ReadonlyArray<string>;
  },
): JumpBoxModel {
  const { value, setRawValue, targetId, setTargetId, highlightedValue, setHighlighted } = state;
  const { draft, setDraft, first, setFirst } = state;
  const { readOnly, actions, here, opened, findDesigns } = from;
  if (first === null && index.mates.length > 0) setFirst(jumpFirstMates(index.mates, opened));
  // A Mate that leaves the menu while the box is open is no one to write to.
  const target =
    targetId === null ? undefined : index.mates.find((mate) => mate.projectId === targetId);
  const newProject = useRoleOffers().newProject;
  // The team and persona templates are found where the settings nav offers them: in an organization.
  const organization = useZeropsSessionOptional()?.activeOrganization ?? null;
  const withOrganization = organization !== null;
  const administers = mayReadBilling(organization?.roleCode);
  const connectsApps = useHqAssistants() !== null;
  const notifyHere = useBellDeviceOffered(target === undefined && matchesDeviceSetting(value));
  const person = useOrganizations();
  const organizations = useMemo(
    () =>
      person.organizations
        .map(({ membershipId, name, picture }, place) => ({
          membershipId,
          name,
          picture: picture ?? null,
          shortcut: organizationKey(place, isMacPlatform(navigator.platform)),
        }))
        .filter(({ membershipId }) => membershipId !== person.current?.membershipId),
    [person.current, person.organizations],
  );
  const groups = useMemo(
    () =>
      target === undefined
        ? jumpGroups(index, value, {
            readOnly,
            newProject,
            findPages: (text) =>
              findJumpPages(text, { withOrganization, administers, connectsApps, notifyHere }),
            organizations,
            actions,
            here,
            first: first ?? NONE_YET,
            ...(findDesigns === undefined ? {} : { findDesigns }),
          })
        : [],
    [
      actions,
      administers,
      connectsApps,
      findDesigns,
      first,
      here,
      index,
      newProject,
      notifyHere,
      organizations,
      readOnly,
      target,
      value,
      withOrganization,
    ],
  );
  const items = groups.flatMap((group) => group.items);
  useApplicationsRead(jumpReads(index, value, items));
  const highlighted = items.find((item) => item.value === highlightedValue) ?? items[0];
  const setValue = useCallback(
    (next: string) => {
      setRawValue(next);
      setHighlighted(null);
    },
    [setHighlighted, setRawValue],
  );
  const words = target !== undefined && draft?.projectId === target.projectId ? draft.text : "";
  const setWords = useCallback(
    (text: string) => {
      if (target !== undefined) setDraft({ projectId: target.projectId, text });
    },
    [setDraft, target],
  );
  const pick = useCallback(
    (mate: JumpMate) => {
      if (draft?.projectId !== mate.projectId) setDraft(null);
      setTargetId(mate.projectId);
      setRawValue("");
      setHighlighted(null);
    },
    [draft, setDraft, setHighlighted, setRawValue, setTargetId],
  );
  const backToList = useCallback(() => {
    setRawValue(target === undefined ? "@" : `@${target.name.toLocaleLowerCase()}`);
    setTargetId(null);
    setHighlighted(target === undefined ? null : `write:${target.projectId}`);
  }, [setHighlighted, setRawValue, setTargetId, target]);
  const backToFind = useCallback(() => {
    setRawValue("");
    setTargetId(null);
    setHighlighted(null);
  }, [setHighlighted, setRawValue, setTargetId]);
  return {
    value,
    setValue,
    target,
    groups,
    highlighted,
    setHighlighted,
    words,
    setWords,
    pick,
    backToList,
    backToFind,
  };
}

/** Where each find opens. */
export interface JumpPages {
  readonly openMate: (mate: JumpMate) => void;
  readonly openProject: (groupId: string) => void;
  /** Switches the app to it. */
  readonly openOrganization: (membershipId: string) => void;
  readonly openStop: (stop: JumpStop) => void;
  readonly openChange: (change: JumpChange) => void;
  /** The app's own page: the overview, a settings section, or one setting scrolled to. */
  readonly openPage: (page: JumpPage) => void;
  /** Starts a new project, where projects are made. */
  readonly newProject: () => void;
  /** Does one of the box's actions; the box closes unless the action opens its own view in it. */
  readonly act: (id: JumpActionId) => void;
  /** Opens a design of the open conversation's Mate on its canvas, a screen or component in view. */
  readonly openDesign?: (design: JumpDesign) => void;
}

/**
 * What choosing a row does. A Mate to write to becomes the one written to, nothing sent yet;
 * writing to a Mate still to be named types `@`. Anything else found opens: a Mate its
 * conversation, a project, a place, a change or a page of the app its own page.
 */
export function chooseJumpItem(
  item: JumpItem,
  input: {
    readonly model: JumpBoxModel;
    readonly close: () => void;
    readonly pages: JumpPages;
  },
): void {
  const { model, close, pages } = input;
  if (item.kind === "write") {
    model.pick(item.mate);
    return;
  }
  if (item.kind === "write-to") {
    if (item.mate === undefined) model.setValue("@");
    else model.pick(item.mate);
    return;
  }
  if (item.kind === "action") {
    pages.act(item.action.id);
    return;
  }
  close();
  switch (item.kind) {
    case "mate":
      pages.openMate(item.mate);
      return;
    case "project":
      pages.openProject(item.project.groupId);
      return;
    case "organization":
      pages.openOrganization(item.organization.membershipId);
      return;
    case "stop":
      pages.openStop(item.stop);
      return;
    case "page":
      pages.openPage(item.page);
      return;
    case "change":
      pages.openChange(item.change);
      return;
    case "design":
      pages.openDesign?.(item.design);
      return;
    case "new-project":
      pages.newProject();
      return;
  }
}

/** What the line under a picked Mate says, and what Enter does now. */
export interface JumpWriteLine {
  readonly hint: string;
  /** What Enter does, in a word, the press beside the words says it too; nothing where it does nothing. */
  readonly enter: string | undefined;
  /** Enter opens its conversation, words or none. */
  readonly opens: boolean;
  readonly error: string | undefined;
  readonly sending: boolean;
  /** Past 10 s under way, whose wait and how long; the send's answer lost, what is known. */
  readonly line: string | null;
}

export function JumpBoxView({
  model,
  write,
  onChoose,
  onSend,
  reading = false,
}: {
  /** The menu has not named its Mates yet: an Enter waits for them (`jumpEnterWaits`). */
  readonly reading?: boolean;
  readonly model: JumpBoxModel;
  /** The picked Mate's line; unread while nobody is picked. */
  readonly write: JumpWriteLine | undefined;
  readonly onChoose: (item: JumpItem) => void;
  readonly onSend: (text: string) => void;
}) {
  const { target, backToFind } = model;

  // Escape while a Mate is picked leaves the Mate, not the box: caught before
  // the dialog hears it, the way the palette's other modes step back.
  useEffect(() => {
    if (target === undefined) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      backToFind();
    };
    window.addEventListener("keydown", onEscape, true);
    return () => {
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [backToFind, target]);

  return target === undefined ? (
    <JumpFindView model={model} onChoose={onChoose} reading={reading} />
  ) : (
    <JumpWriteView
      key={target.projectId}
      model={model}
      onSend={onSend}
      target={target}
      write={write}
    />
  );
}

/** The box asking only which of these Mates gets the files shared to the app. */
export function JumpBoxSharing({
  mates,
  readOnlyMates,
  sharing,
  onChoose,
}: {
  readonly mates: SidebarJumpIndex;
  /** The Mates the viewer may not write to (D6): never offered. */
  readonly readOnlyMates: ReadonlySet<string>;
  /** The files, in words. */
  readonly sharing: string;
  readonly onChoose: (item: JumpItem) => void;
}) {
  const [value, setValue] = useState("");
  const [highlightedValue, setHighlighted] = useState<string | null>(null);
  const groups = useMemo(
    () => jumpSharingGroups(mates, value, readOnlyMates),
    [mates, readOnlyMates, value],
  );
  const items = groups.flatMap((group) => group.items);
  return (
    <JumpFindView
      model={{
        value,
        setValue,
        groups,
        highlighted: items.find((item) => item.value === highlightedValue) ?? items[0],
        setHighlighted,
      }}
      onChoose={onChoose}
      sharing={sharing}
    />
  );
}

function JumpFindView({
  model,
  onChoose,
  sharing,
  reading = false,
}: {
  readonly model: Pick<
    JumpBoxModel,
    "value" | "setValue" | "groups" | "highlighted" | "setHighlighted"
  >;
  readonly onChoose: (item: JumpItem) => void;
  readonly sharing?: string;
  /** The menu has not named its Mates yet. */
  readonly reading?: boolean;
}) {
  const { value, groups, highlighted } = model;
  const best = groups[0]?.items[0];
  // The words an Enter waits with until the Mates are read; then it opens their best match.
  const [held, setHeld] = useState<string | null>(null);
  const waits = held === value;
  const opened = useRef(false);
  useEffect(() => {
    if (reading || !waits || opened.current || best === undefined) return;
    opened.current = true;
    onChoose(best);
  }, [best, onChoose, reading, waits]);
  const writing = readJumpQuery(value).mode === "write";
  const asks = sharing === undefined ? undefined : `Which Mate gets ${sharing}?`;
  const promise = asks !== undefined && groups.length > 0;
  const footerKeys = promise ? (
    <span>It waits in the message until you send it.</span>
  ) : asks !== undefined ? undefined : (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <KbdGroup>
        <Kbd>
          <ArrowUpIcon />
        </Kbd>
        <Kbd>
          <ArrowDownIcon />
        </Kbd>
        <span>Navigate</span>
      </KbdGroup>
      {writing ? (
        <>
          <KbdGroup>
            <Kbd>Tab</Kbd>
            <Kbd>Enter</Kbd>
            <span>Write to</span>
          </KbdGroup>
          <KbdGroup>
            <Kbd>Esc</Kbd>
            <span>Close</span>
          </KbdGroup>
        </>
      ) : (
        <KbdGroup>
          <Kbd>Enter</Kbd>
          <span>Open</span>
        </KbdGroup>
      )}
    </div>
  );
  return (
    <CommandPaletteContent
      aria-label={asks ?? "Go to"}
      autoHighlight="always"
      footerKeys={footerKeys}
      // A keyboard's own keys mean nothing under a finger.
      footerKeysOnTouch={promise}
      inputProps={{
        // As long as a phone's box can show whole.
        placeholder: asks ?? "Mate, project, change or setting",
        "aria-label": asks ?? "Go to a Mate, project, change or setting",
        onKeyDown: (event) => {
          const action = jumpKey({
            key: event.key,
            shift: event.shiftKey,
            composing: event.nativeEvent.isComposing,
            repeat: event.repeat,
            targeted: false,
            value,
          });
          const enters = event.key === "Enter" && !event.nativeEvent.isComposing;
          if (action !== "choose" && !enters) return;
          const moved = highlighted?.value !== best?.value;
          const pressed = event.repeat ? null : held;
          if (jumpEnterWaits({ reading, value, moved, held: pressed })) {
            event.preventDefault();
            // The list opens its row on Enter itself.
            event.preventBaseUIHandler();
            setHeld(value);
            return;
          }
          if (action !== "choose") return;
          event.preventDefault();
          if (highlighted !== undefined) onChoose(highlighted);
        },
      }}
      // The list's own count of its rows: without it the first arrow only lights the first row again.
      items={groups.flatMap((group) => group.items.map((item) => item.value))}
      mode="none"
      onItemHighlighted={(highlightedValue) => {
        model.setHighlighted(typeof highlightedValue === "string" ? highlightedValue : null);
      }}
      onValueChange={(next) => {
        // Enter itself reports the same words again.
        if (next !== value) setHeld(null);
        model.setValue(next);
      }}
      testId="jump-box"
      value={value}
    >
      {reading && value.trim().length > 0 ? (
        <Text className="px-4 pb-2" render={<p role="status" />} variant="remark">
          {waits ? "Opens the best match once your Mates are read." : "Reading your Mates…"}
        </Text>
      ) : null}
      {groups.length === 0 ? (
        reading ? null : (
          <Text
            className="px-4 py-10 text-center"
            render={<div />}
            variant="description"
            data-zerops-surface="jump-empty"
          >
            {emptyLine(asks ? `@${value}` : value)}
          </Text>
        )
      ) : (
        <CommandList>
          {groups.map((group) => (
            <CommandGroup items={group.items} key={group.id}>
              <CommandGroupLabel>{group.label}</CommandGroupLabel>
              <CommandCollection>
                {(item: JumpItem) => (
                  <CommandItem
                    active={highlighted?.value === item.value}
                    key={item.value}
                    onClick={() => {
                      onChoose(item);
                    }}
                    onMouseDown={(event) => {
                      event.preventDefault();
                    }}
                    value={item.value}
                  >
                    <JumpRow item={item} match={group.match} />
                    <JumpRowKeys item={item} />
                  </CommandItem>
                )}
              </CommandCollection>
            </CommandGroup>
          ))}
        </CommandList>
      )}
    </CommandPaletteContent>
  );
}

/**
 * The field once a Mate is picked: its chip — face and name — where the words
 * start, the words after it, and under them who reads them and when. Drawn in
 * the palette's own field's measure, so the search glyph and the row's height
 * stay where they were when the list steps aside.
 */
function JumpWriteView({
  model,
  target,
  write,
  onSend,
}: {
  readonly model: JumpBoxModel;
  readonly target: JumpMate;
  readonly write: JumpWriteLine | undefined;
  readonly onSend: (text: string) => void;
}) {
  const text = model.words;
  const sendable = write?.sending !== true && (write?.opens === true || text.trim().length > 0);
  const input = useRef<HTMLInputElement>(null);
  // The list's field leaves as this one comes: the keys follow the words.
  useLayoutEffect(() => {
    input.current?.focus();
  }, []);
  return (
    <div className="contents" data-testid="jump-box">
      <div className="px-2 py-1.5">
        <div className="flex h-10 items-center gap-2 border border-transparent ps-2.25 pe-10 text-typed text-foreground sm:h-9 sm:text-body">
          <SearchIcon
            aria-hidden="true"
            className="size-4.5 shrink-0 text-icon-muted opacity-80 sm:size-4"
          />
          <Button
            aria-label={`Writing to ${target.name}. Write to another Mate`}
            className="max-w-1/2"
            data-zerops-surface="jump-target"
            onClick={() => {
              model.backToList();
            }}
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            shape="round"
            size="sm"
            variant="secondary"
          >
            <MateFace shape={target.shape} size={20} state={target.face} tint={target.tint} />
            <span className="min-w-0 truncate">{target.name}</span>
          </Button>
          <Input
            aria-describedby="jump-write-hint"
            aria-label={`Write to ${target.name}`}
            autoComplete="off"
            className="min-w-0 flex-1"
            data-zerops-surface="jump-write-input"
            nativeInput
            unstyled
            onChange={(event) => {
              model.setWords(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              const action = jumpKey({
                key: event.key,
                shift: event.shiftKey,
                composing: event.nativeEvent.isComposing,
                repeat: event.repeat,
                targeted: true,
                value: text,
              });
              if (action === undefined || action === "back-to-find") return;
              event.preventDefault();
              if (action === "send") onSend(text);
              else if (action === "back-to-list") model.backToList();
            }}
            placeholder={`Write to ${target.name}`}
            ref={input}
            spellCheck={false}
            type="text"
            value={text}
          />
          {write?.enter === undefined ? null : (
            <Button
              data-zerops-surface="jump-send"
              disabled={!sendable}
              onClick={() => {
                onSend(text);
              }}
              // The field keeps the keys, and a phone its keyboard.
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              size="sm"
            >
              {write.enter}
            </Button>
          )}
        </div>
      </div>
      <Text
        className="flex flex-col gap-1 px-4 pt-1 pb-3.5"
        render={<div />}
        variant="remark"
        data-zerops-surface="jump-write-hint"
        id="jump-write-hint"
      >
        <p role="status">
          {write?.sending === true
            ? (write.line ?? `Sending to ${target.name}…`)
            : (write?.line ?? write?.hint)}
        </p>
        {write?.error === undefined ? null : (
          <Text render={<p />} role="alert" variant="error">
            {write.error}
          </Text>
        )}
      </Text>
      <CommandFooter className="max-sm:flex-col max-sm:items-start pointer-coarse:hidden">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {write?.enter === undefined ? null : (
            <KbdGroup>
              <Kbd>Enter</Kbd>
              <span>{write.enter}</span>
            </KbdGroup>
          )}
          <KbdGroup>
            <Kbd>Backspace</Kbd>
            <span>Another Mate</span>
          </KbdGroup>
          <KbdGroup>
            <Kbd>Esc</Kbd>
            <span>Cancel</span>
          </KbdGroup>
        </div>
      </CommandFooter>
    </div>
  );
}

/** The keys that do the same as the row, where a keyboard has them. */
function JumpRowKeys({ item }: { readonly item: JumpItem }) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const keys =
    item.kind === "write-to" && item.mate === undefined
      ? "@"
      : item.kind === "action" && item.action.shortcutCommand !== undefined
        ? shortcutLabelForCommand(keybindings, item.action.shortcutCommand)
        : item.kind === "organization"
          ? item.organization.shortcut
          : null;
  return keys === null ? null : (
    <CommandShortcut className="pointer-coarse:hidden">{keys}</CommandShortcut>
  );
}

const ACTION_ICON: Record<JumpActionId, Icon> = {
  "find-file": FileSearchIcon,
  "search-code": TextSearchIcon,
  tools: PlugIcon,
  persona: PersonaIcon,
  design: DesignIcon,
  "connect-app": CableIcon,
};

/** What the box says when it finds nothing for what was typed. */
function emptyLine(value: string): string {
  const query = readJumpQuery(value);
  if (query.mode === "find") {
    return query.text === ""
      ? "Type a name to go to a project or setting."
      : `Nothing matches “${query.text}”.`;
  }
  return query.name.length === 0
    ? "No Mate you can write to."
    : `No Mate you can write to is called “${query.name}”.`;
}

/** The words, with what matched marked the way the app marks a search's. */
function Marked({ text, match }: { readonly text: string; readonly match: string }) {
  return highlightParts(text, match).map((part) =>
    part.match ? (
      <mark className="bg-transparent font-semibold text-foreground" key={part.start}>
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

/** A change's mark as its card, its link and its page's head wear it: the glyph of its stop. */
function ChangeLead({ change }: { readonly change: JumpChange }) {
  return <ChangeStopGlyph face={useChangeTokenFace(change.groupId, change)} />;
}

/** One row: the menu's own glyph, what matched, and where it lives. */
function JumpRow({ item, match }: { readonly item: JumpItem; readonly match: string }) {
  let lead: ReactNode;
  let title: ReactNode;
  let sub: ReactNode;
  switch (item.kind) {
    case "mate":
    case "write": {
      const { mate } = item;
      lead = <MateFace shape={mate.shape} size={20} state={mate.face} tint={mate.tint} />;
      title = <Marked match={match} text={mate.name} />;
      // Writing finds a Mate by its name alone.
      const found = item.kind === "mate" ? match : "";
      const line = mateFoundLine(mate, found);
      sub = line === "" ? "" : <Marked match={found} text={line} />;
      break;
    }
    case "project":
      lead = <FolderIcon aria-hidden="true" className="size-4" />;
      title = <Marked match={match} text={item.project.name} />;
      sub = countWords(item.project.mates, "Mate");
      break;
    case "organization": {
      const { name, picture } = item.organization;
      lead = <OrganizationMark name={name} picture={picture} size="sm" />;
      title = <Marked match={match} text={name} />;
      sub = "";
      break;
    }
    case "change": {
      const { change } = item;
      lead = <ChangeLead change={change} />;
      title = <Marked match={match} text={change.label} />;
      sub = <Marked match={match} text={changeFoundLine(change, match)} />;
      break;
    }
    case "stop":
      lead = <EnvDot dot={item.stop.dot} label={item.stop.word} />;
      title = (
        <Marked
          match={match}
          text={[item.stop.projectName, item.stop.title].filter((part) => part !== "").join(" · ")}
        />
      );
      // Unread, its line keeps its height: what it runs comes a moment later.
      sub = item.stop.unread ? (
        "\u00a0"
      ) : item.stop.line === "" ? (
        ""
      ) : (
        <Marked match={match} text={item.stop.line} />
      );
      break;
    case "design": {
      const { design } = item;
      lead = <DesignIcon aria-hidden="true" className="size-4" />;
      title = <Marked match={match} text={design.name} />;
      sub =
        design.kind === "design"
          ? "Design"
          : `${design.kind === "screen" ? "Screen" : "Component"} in ${design.designName}`;
      break;
    }
    case "page": {
      const { page } = item;
      const Icon = page.to === "/zerops" ? ProjectsIcon : SETTINGS_PAGE_ICONS[page.to];
      lead = <Icon className="size-4" />;
      title = <Marked match={match} text={page.title} />;
      sub = page.where ?? "";
      break;
    }
    case "new-project":
      lead = <PlusIcon aria-hidden="true" className="size-4" />;
      title = <Marked match={match} text={NEW_PROJECT_LABEL} />;
      sub = "";
      break;
    case "write-to":
      lead = <PenLineIcon aria-hidden="true" className="size-4" />;
      title = <Marked match={match} text={item.title} />;
      sub = "";
      break;
    case "action": {
      const Icon = ACTION_ICON[item.action.id];
      lead = <Icon aria-hidden="true" className="size-4" />;
      title = <Marked match={match} text={item.action.title} />;
      sub = "";
      break;
    }
  }
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5" data-zerops-jump-kind={item.kind}>
      <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground">
        {lead}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body leading-5 text-foreground">{title}</span>
        {sub === "" ? null : (
          <Text truncate variant="note">
            {sub}
          </Text>
        )}
      </span>
    </span>
  );
}
