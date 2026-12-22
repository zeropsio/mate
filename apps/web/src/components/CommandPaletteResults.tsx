import type { CommandPaletteActionItem, CommandPaletteGroup } from "./CommandPalette.logic";
import {
  CommandCollection,
  CommandGroup,
  CommandGroupLabel,
  CommandItem,
  CommandList,
} from "./ui/command";
import { Text } from "~/components/ui/text";

interface CommandPaletteResultsProps {
  emptyStateMessage?: string;
  statusMessage?: string | null;
  groups: ReadonlyArray<CommandPaletteGroup>;
  highlightedItemValue?: string | null;
  onExecuteItem: (item: CommandPaletteActionItem) => void;
}

/** The file picker's list: a file's name over its path, Enter opens it. */
export function CommandPaletteResults(props: CommandPaletteResultsProps) {
  if (props.groups.length === 0) {
    const message = props.statusMessage ?? props.emptyStateMessage ?? "Nothing matches.";
    return (
      <Text className="py-10 text-center" render={<div />} variant="description">
        {/* Nothing to say yet: the line's room is held, so the box never grows when the sentence
            comes. */}
        {message === "" ? <span aria-hidden="true">{"\u00a0"}</span> : message}
      </Text>
    );
  }

  return (
    <>
      {props.statusMessage ? (
        <Text className="px-3 py-2" render={<p />} variant="description" role="status">
          {props.statusMessage}
        </Text>
      ) : null}
      <CommandList>
        {props.groups.map((group) => (
          <CommandGroup items={group.items} key={group.value}>
            <CommandGroupLabel>{group.label}</CommandGroupLabel>
            <CommandCollection>
              {(item) => (
                <CommandPaletteResultRow
                  item={item}
                  key={item.value}
                  isActive={props.highlightedItemValue === item.value}
                  onExecuteItem={props.onExecuteItem}
                />
              )}
            </CommandCollection>
          </CommandGroup>
        ))}
      </CommandList>
    </>
  );
}

function CommandPaletteResultRow(props: {
  item: CommandPaletteActionItem;
  isActive: boolean;
  onExecuteItem: (item: CommandPaletteActionItem) => void;
}) {
  return (
    <CommandItem
      value={props.item.value}
      active={props.isActive}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={() => {
        props.onExecuteItem(props.item);
      }}
    >
      {props.item.icon}
      {props.item.description ? (
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-body text-foreground">{props.item.title}</span>
          <span className="min-w-0 text-muted-foreground/70 text-caption">
            {props.item.description}
          </span>
        </span>
      ) : (
        <span className="flex min-w-0 flex-1 items-center truncate text-body text-foreground">
          {props.item.title}
        </span>
      )}
    </CommandItem>
  );
}
