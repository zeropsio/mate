import { cn } from "~/lib/utils";
import { COMPOSER_ATTACHED_OUTLINE, COMPOSER_ATTACHED_RAISED } from "./composerAttached";
import {
  formatProviderSkillDisplayName,
  resolveProviderSkillSourceKind,
  type ProviderSkillSourceKind,
} from "@t3tools/client-runtime/providerSkills";
import type {
  ProjectEntry,
  ProviderDriverKind,
  ServerProviderSkill,
  ServerProviderSlashCommand,
} from "@t3tools/contracts";
import type { ComposerPathSearchTarget } from "@t3tools/client-runtime/state/threads";
import type { DataMentionEntry } from "@t3tools/client-runtime/zerops/dataConsole";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import {
  BlocksIcon,
  DatabaseIcon,
  FolderIcon,
  PackageIcon,
  SettingsIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import { memo, useCallback, useLayoutEffect, useRef, useState } from "react";

import type { ComposerSlashCommand, ComposerTriggerKind } from "../../composer-logic";
import { Badge } from "../ui/badge";
import { Command, CommandGroup, CommandItem, CommandList } from "../ui/command";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { MateFace } from "../zerops/primitives";
import { PierreEntryIcon } from "./PierreEntryIcon";
import { DesignMentionPicture } from "../zerops/designs/panel/DesignMentionPicture";
import type { DesignMention } from "../zerops/designs/panel/designMentions";
import { workspaceMenuNote, type WorkspaceMenuScan } from "./workspaceSnapshotRefresh.logic";

export type ComposerCommandItem =
  | {
      id: string;
      type: "path";
      path: string;
      pathKind: ProjectEntry["kind"];
      /** The search that offered this file: selecting it is refused once the live query moved on. */
      searchTarget: ComposerPathSearchTarget;
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "data";
      entry: DataMentionEntry;
      label: string;
      description: string;
    }
  | {
      /** One of the Mate's designs, a screen or a component of one: a pick is its design chip. */
      id: string;
      type: "design";
      mention: DesignMention;
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "slash-command";
      command: ComposerSlashCommand;
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "provider-slash-command";
      provider: ProviderDriverKind;
      command: ServerProviderSlashCommand;
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "skill";
      provider: ProviderDriverKind;
      skill: ServerProviderSkill;
      label: string;
      description: string;
    }
  | {
      /** *Tell the crew*'s `@` (PRD §5.3): a crewmate by its face, `@handle` and job line. */
      id: string;
      type: "crewmate";
      handle: string;
      tint: MateTintId;
      label: string;
      description: string;
    }
  | {
      /** Another of the person's Mates, by its face, name and project: a pick writes `@name` (`mateMentionName`). */
      id: string;
      type: "mate";
      projectId: string;
      name: string;
      tint: MateTintId;
      shape: MateShapeId;
      label: string;
      description: string;
      /** A colleague's Mate whose owner lets only their own Mates ask it: listed with why, never picked. */
      blocked: boolean;
    };

export const ComposerCommandMenu = memo(function ComposerCommandMenu(props: {
  /** The list's id: the composer's editor points a screen reader at its options by it. */
  listId: string;
  items: ComposerCommandItem[];
  resolvedTheme: "light" | "dark";
  isLoading: boolean;
  /** What the Mate states of the folder's commands and skills while they are not complete. */
  workspaceScan?: WorkspaceMenuScan | undefined;
  triggerKind: ComposerTriggerKind | null;
  emptyStateText?: string;
  activeItemId: string | null;
  onHighlightedItemChange: (itemId: string | null) => void;
  onSelect: (item: ComposerCommandItem) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  // The row the pointer highlighted: it is under the pointer already, and scrolling a partly
  // hidden one into view would slide the list under the pointer onto the next row.
  const pointerHighlightedItemIdRef = useRef<string | null>(null);
  const pendingNote =
    props.workspaceScan === undefined ? undefined : workspaceMenuNote(props.workspaceScan);

  const { onHighlightedItemChange } = props;
  const onPointerHighlight = useCallback(
    (itemId: string) => {
      pointerHighlightedItemIdRef.current = itemId;
      onHighlightedItemChange(itemId);
    },
    [onHighlightedItemChange],
  );

  useLayoutEffect(() => {
    const pointerHighlightedItemId = pointerHighlightedItemIdRef.current;
    pointerHighlightedItemIdRef.current = null;
    if (!props.activeItemId || !listRef.current) return;
    if (pointerHighlightedItemId === props.activeItemId) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-composer-item-id="${CSS.escape(props.activeItemId)}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [props.activeItemId]);

  return (
    <Command
      autoHighlight={false}
      mode="none"
      onItemHighlighted={(highlightedValue, { reason }) => {
        const itemId = typeof highlightedValue === "string" ? highlightedValue : null;
        if (reason === "pointer" && itemId !== null && itemId !== props.activeItemId) {
          onPointerHighlight(itemId);
          return;
        }
        pointerHighlightedItemIdRef.current = null;
        props.onHighlightedItemChange(itemId);
      }}
    >
      <div
        ref={listRef}
        className={cn(
          "chat-composer-drawer-surface chat-composer-drawer-attached relative flex min-h-0 w-full flex-col overflow-hidden **:data-[slot=scroll-area-scrollbar]:data-[orientation=vertical]:my-4",
          COMPOSER_ATTACHED_RAISED,
          COMPOSER_ATTACHED_OUTLINE,
        )}
        data-composer-command-drawer="true"
      >
        {props.items.length > 0 ? (
          <CommandList
            id={props.listId}
            aria-label={props.triggerKind ? LISTBOX_LABEL_BY_TRIGGER[props.triggerKind] : undefined}
            className="max-h-72 min-h-0 scroll-pb-6"
          >
            <CommandGroup>
              {props.items.map((item) => (
                <ComposerCommandMenuItem
                  key={item.id}
                  optionId={composerSuggestionOptionId(props.listId, item.id)}
                  item={item}
                  triggerKind={props.triggerKind}
                  resolvedTheme={props.resolvedTheme}
                  isActive={props.activeItemId === item.id}
                  onPointerHighlight={onPointerHighlight}
                  onSelect={props.onSelect}
                />
              ))}
            </CommandGroup>
          </CommandList>
        ) : (
          <div className="px-5 pt-3.5 pb-7">
            <p className="text-secondary-label text-caption">
              {pendingNote !== undefined
                ? pendingNote
                : props.isLoading
                  ? props.triggerKind === "skill"
                    ? "Searching workspace skills..."
                    : "Searching workspace files..."
                  : (props.emptyStateText ??
                    (props.triggerKind === "skill"
                      ? "No skills found. Try / to browse provider commands."
                      : props.triggerKind === "path"
                        ? "No matching files or folders."
                        : props.triggerKind === "crewmate"
                          ? "No crewmate or file by that name."
                          : "No matching command."))}
            </p>
          </div>
        )}
        {pendingNote !== undefined && props.items.length > 0 ? (
          <p
            className="text-secondary-label text-caption border-t border-border px-5 pt-2.5 pb-3"
            data-composer-menu-pending="true"
            aria-live="polite"
          >
            {pendingNote}
          </p>
        ) : null}
      </div>
    </Command>
  );
});

const ComposerCommandMenuItem = memo(function ComposerCommandMenuItem(props: {
  optionId: string;
  item: ComposerCommandItem;
  triggerKind: ComposerTriggerKind | null;
  resolvedTheme: "light" | "dark";
  isActive: boolean;
  onPointerHighlight: (itemId: string) => void;
  onSelect: (item: ComposerCommandItem) => void;
}) {
  const skillSourceKind =
    props.item.type === "skill" ? resolveProviderSkillSourceKind(props.item.skill) : null;
  const isSlashSkill =
    props.triggerKind === "slash-command" && props.item.type === "skill" ? props.item.skill : null;
  const path = props.item.type === "path";
  // A description cut off in its row shows whole beside the highlighted item.
  const descriptionRef = useRef<HTMLSpanElement>(null);
  const [descriptionTruncated, setDescriptionTruncated] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the drawn description so only cut-off text gets a tooltip
  useLayoutEffect(() => {
    const description = descriptionRef.current;
    setDescriptionTruncated(
      props.isActive && !!description && description.scrollWidth > description.clientWidth,
    );
  }, [props.isActive]);

  return (
    <CommandItem
      render={<div id={props.optionId} />}
      aria-selected={props.isActive}
      value={props.item.id}
      data-composer-item-id={props.item.id}
      active={props.isActive}
      onMouseMove={() => {
        if (!props.isActive) props.onPointerHighlight(props.item.id);
      }}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      aria-disabled={blockedItem(props.item) || undefined}
      className={blockedItem(props.item) ? "opacity-60" : undefined}
      onClick={() => {
        if (!blockedItem(props.item)) props.onSelect(props.item);
      }}
    >
      {props.item.type === "path" ? (
        <PierreEntryIcon
          pathValue={props.item.path}
          kind={props.item.pathKind}
          theme={props.resolvedTheme}
        />
      ) : null}
      {props.item.type === "data" ? (
        <DatabaseIcon aria-hidden="true" className="size-4 shrink-0 text-secondary-label" />
      ) : null}
      {props.item.type === "design" ? <DesignMentionPicture mention={props.item.mention} /> : null}
      {props.item.type === "crewmate" ? (
        <MateFace size={16} state="idle" tint={props.item.tint} />
      ) : null}
      {props.item.type === "mate" ? (
        <MateFace size={16} state="idle" tint={props.item.tint} shape={props.item.shape} />
      ) : null}
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span
          className={cn(
            "min-w-0 shrink-0 font-sans text-caption font-medium",
            path ? "max-w-[65%] wrap-anywhere" : "max-w-[45%] truncate",
          )}
        >
          {isSlashSkill ? (
            <>
              <span className="text-secondary-label">/skill:</span>
              {formatProviderSkillDisplayName(isSlashSkill)}
            </>
          ) : (
            props.item.label
          )}
        </span>
        {path ? (
          // Two files of one name differ by the folder they sit in, which a path says last: one too
          // long for the row loses its front.
          <span
            className="min-w-0 flex-1 truncate text-left text-secondary-label text-caption"
            dir="rtl"
          >
            <bdi dir="ltr">{props.item.description}</bdi>
          </span>
        ) : (
          <Tooltip open={descriptionTruncated}>
            <TooltipTrigger
              tabIndex={-1}
              render={
                <span
                  ref={descriptionRef}
                  className="min-w-0 flex-1 truncate text-left text-secondary-label text-caption"
                />
              }
            >
              {props.item.description}
            </TooltipTrigger>
            <TooltipPopup variant="rich">{props.item.description}</TooltipPopup>
          </Tooltip>
        )}
        {skillSourceKind ? (
          <SkillSourceBadge
            kind={skillSourceKind}
            showSkillSuffix={props.triggerKind === "skill"}
          />
        ) : null}
      </span>
    </CommandItem>
  );
});

/** An item the menu lists for its reason but a pick does nothing with. */
function blockedItem(item: ComposerCommandItem): boolean {
  return item.type === "mate" && item.blocked;
}

/** A suggestion's option id: apart for every item, and for every composer on the page. */
export function composerSuggestionOptionId(listId: string, itemId: string): string {
  // JSON escapes lone UTF-16 surrogates before URI encoding, without losing identity.
  return `${listId}-${encodeURIComponent(JSON.stringify(itemId))}`;
}

const LISTBOX_LABEL_BY_TRIGGER: Record<ComposerTriggerKind, string> = {
  path: "Files and folders",
  "slash-command": "Commands",
  skill: "Skills",
  crewmate: "Crewmates and files",
};

const SKILL_SOURCE_ICON_BY_KIND: Record<ProviderSkillSourceKind, LucideIcon> = {
  app: BlocksIcon,
  repo: FolderIcon,
  project: FolderIcon,
  personal: UserRoundIcon,
  system: SettingsIcon,
  other: PackageIcon,
};

const SKILL_SOURCE_LABEL_BY_KIND: Record<ProviderSkillSourceKind, string> = {
  app: "App",
  repo: "Repo",
  project: "Project",
  personal: "Personal",
  system: "System",
  other: "Provider",
};

function SkillSourceBadge(props: { kind: ProviderSkillSourceKind; showSkillSuffix: boolean }) {
  const Icon = SKILL_SOURCE_ICON_BY_KIND[props.kind];
  return (
    <Badge className="ms-auto" tone="neutral">
      <Icon aria-hidden="true" className="text-current" />
      {SKILL_SOURCE_LABEL_BY_KIND[props.kind]}
      {props.showSkillSuffix ? " Skill" : null}
    </Badge>
  );
}
