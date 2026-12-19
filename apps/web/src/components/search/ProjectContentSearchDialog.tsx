import type { ProjectContentMatch } from "@t3tools/contracts";
import { oneOrMany } from "@t3tools/shared/listWords";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { useActiveProjectTarget, type ActiveProjectTarget } from "~/hooks/useActiveProjectTarget";
import { useTheme } from "~/hooks/useTheme";
import { watchCrossings } from "~/lib/restingIntersections";
import { useRightPanelStore } from "~/rightPanelStore";
import { useProjectContentSearch } from "~/state/queries";

import { PierreEntryIcon } from "../chat/PierreEntryIcon";
import { CommandPaletteContent } from "../CommandPaletteContent";
import { EmptyState } from "../ui/empty";
import { Spinner } from "../ui/spinner";
import { Badge } from "../ui/badge";
import { Row } from "../ui/row";
import { ScrollArea } from "../ui/scroll-area";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { HighlightedSearchLine } from "./HighlightedSearchLine";
import { Text } from "~/components/ui/text";

interface ProjectContentSearchDialogProps {
  readonly onOpenChange: (open: boolean) => void;
}

/**
 * Result rows are syntax highlighted, so mounting all 500 possible rows at
 * once stalls the UI. Rows render in windows that grow as the sentinel at the
 * bottom of the list scrolls into view (or keyboard navigation moves past
 * the rendered window).
 */
const VISIBLE_MATCH_WINDOW = 100;

interface MatchGroup {
  readonly path: string;
  readonly matches: ReadonlyArray<ProjectContentMatch & { readonly resultIndex: number }>;
}

function splitPath(path: string): { readonly name: string; readonly directory: string } {
  const separator = path.lastIndexOf("/");
  return separator === -1
    ? { name: path, directory: "" }
    : { name: path.slice(separator + 1), directory: path.slice(0, separator) };
}

function groupMatches(matches: ReadonlyArray<ProjectContentMatch>): MatchGroup[] {
  const groups = new Map<string, Array<ProjectContentMatch & { readonly resultIndex: number }>>();
  matches.forEach((match, resultIndex) => {
    const group = groups.get(match.path);
    const indexedMatch = { ...match, resultIndex };
    if (group) {
      group.push(indexedMatch);
    } else {
      groups.set(match.path, [indexedMatch]);
    }
  });
  return [...groups].map(([path, groupedMatches]) => ({ path, matches: groupedMatches }));
}

function SearchOptionButton(props: {
  readonly label: string;
  readonly value: string;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Toggle
            aria-label={props.label}
            value={props.value}
            // A press keeps the typing in the search field.
            onMouseDown={(event) => event.preventDefault()}
          />
        }
      >
        <Text variant="code">{props.children}</Text>
      </TooltipTrigger>
      <TooltipPopup side="top">{props.label}</TooltipPopup>
    </Tooltip>
  );
}

function EmptyContentSearchDialog() {
  return (
    <CommandPaletteContent
      aria-label="Search project contents"
      escapeLabel="Back"
      footerActionLabel="Open file"
      inputProps={{ disabled: true, placeholder: "Search project contents…" }}
      mode="none"
      panelSize="fill"
      testId="project-content-search"
      value=""
    >
      <EmptyState>Open a project to search its files.</EmptyState>
    </CommandPaletteContent>
  );
}

function OpenContentSearchDialog(props: {
  readonly onOpenChange: (open: boolean) => void;
  readonly target: ActiveProjectTarget;
}) {
  const { target } = props;
  const { resolvedTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  // A row picked by the pointer is already in view: scrolling to it would slide another under it.
  const [scrollSelectionIntoView, setScrollSelectionIntoView] = useState(true);

  const [visibleCount, setVisibleCount] = useState(VISIBLE_MATCH_WINDOW);

  const search = useProjectContentSearch({
    environmentId: target.environmentId,
    cwd: target.cwd,
    query,
    caseSensitive,
    wholeWord,
    useRegex,
  });
  const canOpenMatches = !search.isPending;
  const matches = search.matches;
  const visibleMatches = useMemo(() => matches.slice(0, visibleCount), [matches, visibleCount]);
  const groups = useMemo(() => groupMatches(visibleMatches), [visibleMatches]);

  useEffect(() => {
    setSelectedIndex(0);
    setScrollSelectionIntoView(true);
    setVisibleCount(VISIBLE_MATCH_WINDOW);
  }, [matches]);

  useEffect(() => {
    if (selectedIndex >= visibleCount) {
      setVisibleCount(selectedIndex + VISIBLE_MATCH_WINDOW);
      return;
    }
    if (!scrollSelectionIntoView) return;
    document
      .querySelector<HTMLElement>(`[data-content-search-result="${selectedIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [scrollSelectionIntoView, selectedIndex, visibleCount]);

  const observeLoadMoreSentinel = useCallback((sentinel: HTMLElement | null) => {
    if (!sentinel) return;
    const observer = watchCrossings((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisibleCount((current) => current + VISIBLE_MATCH_WINDOW);
      }
    });
    observer?.observe(sentinel);
    return () => observer?.disconnect();
  }, []);

  const openMatch = (match: ProjectContentMatch) => {
    if (!canOpenMatches) return;
    props.onOpenChange(false);
    useRightPanelStore.getState().openFile(target.threadRef, match.path, match.lineNumber);
  };
  const fileCount = useMemo(() => new Set(matches.map((match) => match.path)).size, [matches]);
  const showSearchStatus =
    search.hasQuery || search.isPending || search.error !== null || search.invalidRegex;

  return (
    <CommandPaletteContent
      aria-label={`Search file contents in ${target.projectName}`}
      escapeLabel="Back"
      footerActionLabel="Open file"
      inputAccessory={
        // How the words match, on the segmented track: each a toggle of its own.
        <ToggleGroup
          aria-label="Match"
          className="absolute inset-e-2.5 top-1/2 shrink-0 -translate-y-1/2"
          multiple
          onValueChange={(value) => {
            setCaseSensitive(value.includes("case"));
            setWholeWord(value.includes("word"));
            setUseRegex(value.includes("regex"));
          }}
          value={[
            ...(caseSensitive ? ["case"] : []),
            ...(wholeWord ? ["word"] : []),
            ...(useRegex ? ["regex"] : []),
          ]}
        >
          <SearchOptionButton label="Match case" value="case">
            Aa
          </SearchOptionButton>
          <SearchOptionButton label="Match whole word" value="word">
            <span className="underline decoration-2 underline-offset-2">ab</span>
          </SearchOptionButton>
          <SearchOptionButton label="Use regular expression" value="regex">
            .*
          </SearchOptionButton>
        </ToggleGroup>
      }
      inputProps={{
        className: "pe-30",
        placeholder: `Search in ${target.projectName}`,
        onKeyDown: (event) => {
          if (event.key === "ArrowDown" && matches.length > 0) {
            event.preventDefault();
            setScrollSelectionIntoView(true);
            setSelectedIndex((current) => (current + 1) % matches.length);
          } else if (event.key === "ArrowUp" && matches.length > 0) {
            event.preventDefault();
            setScrollSelectionIntoView(true);
            setSelectedIndex((current) => (current - 1 + matches.length) % matches.length);
          } else if (event.key === "Enter") {
            // While a newer query is debouncing or in flight, the visible
            // matches belong to the previous query; opening one would jump
            // to a result the user did not ask for.
            if (!canOpenMatches) {
              event.preventDefault();
              return;
            }
            const match = matches[selectedIndex];
            if (match) {
              event.preventDefault();
              openMatch(match);
            }
          }
        },
      }}
      mode="none"
      onValueChange={setQuery}
      panelSize="fill"
      testId="project-content-search"
      value={query}
    >
      {showSearchStatus ? (
        <div className="flex h-9 shrink-0 items-center border-b px-3 text-caption text-muted-foreground">
          {search.isPending ? (
            <span className="flex items-center gap-2">
              <Spinner size="sm" /> Searching…
            </span>
          ) : search.error ? (
            <Text variant="error">{search.error}</Text>
          ) : search.invalidRegex ? (
            <Text variant="error">Invalid regular expression</Text>
          ) : (
            `${matches.length.toLocaleString()}${search.truncated ? "+" : ""} ${oneOrMany(matches.length, "result", "results")} in ${fileCount.toLocaleString()} ${oneOrMany(fileCount, "file", "files")}`
          )}
        </div>
      ) : null}

      {matches.length === 0 ? (
        <Text
          className="flex flex-1 items-center justify-center px-6 text-center"
          render={<div />}
          variant="description"
        >
          {!search.hasQuery
            ? "Type to search across your project."
            : !search.isPending && !search.error && !search.invalidRegex
              ? "No results found."
              : null}
        </Text>
      ) : (
        <ScrollArea className="min-h-0 flex-1" scrollFade>
          <div className="py-2">
            {groups.map((group) => {
              const path = splitPath(group.path);
              return (
                <section className="pb-2" key={group.path}>
                  <div className="sticky top-0 z-10 flex h-8 items-center gap-2 bg-popover px-3 text-caption">
                    <PierreEntryIcon
                      pathValue={group.path}
                      kind="file"
                      theme={resolvedTheme}
                      className="size-3.5"
                    />
                    <span className="font-medium text-foreground">{path.name}</span>
                    {path.directory ? (
                      <span className="min-w-0 truncate text-muted-foreground">
                        {path.directory}
                      </span>
                    ) : null}
                    <Badge className="ml-auto">{group.matches.length}</Badge>
                  </div>
                  {group.matches.map((match) => (
                    <Row
                      key={`${match.path}:${match.lineNumber}:${match.resultIndex}`}
                      size="xs"
                      pressable
                      data-content-search-result={match.resultIndex}
                      data-highlighted={match.resultIndex === selectedIndex ? "" : undefined}
                      onMouseEnter={() => {
                        setScrollSelectionIntoView(false);
                        setSelectedIndex(match.resultIndex);
                      }}
                      onClick={() => openMatch(match)}
                      render={<button type="button" disabled={!canOpenMatches} />}
                      title={
                        <Text className="flex min-w-0 gap-3" variant="code">
                          <span className="w-10 shrink-0 text-right tabular-nums text-muted-foreground/70">
                            {match.lineNumber}
                          </span>
                          <span className="min-w-0 flex-1 truncate whitespace-pre font-normal">
                            <HighlightedSearchLine
                              match={match}
                              path={group.path}
                              theme={resolvedTheme}
                            />
                          </span>
                        </Text>
                      }
                    />
                  ))}
                </section>
              );
            })}
            {matches.length > visibleCount ? (
              <div ref={observeLoadMoreSentinel} className="h-8" aria-hidden="true" />
            ) : null}
          </div>
        </ScrollArea>
      )}
    </CommandPaletteContent>
  );
}

export function ProjectContentSearchDialog(props: ProjectContentSearchDialogProps) {
  const target = useActiveProjectTarget();

  return target ? (
    <OpenContentSearchDialog
      // Reset the query and options whenever the workspace changes.
      key={`${target.environmentId}:${target.cwd}`}
      onOpenChange={props.onOpenChange}
      target={target}
    />
  ) : (
    <EmptyContentSearchDialog />
  );
}
