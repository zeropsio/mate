/**
 * Which branch, tag or commit the repository's pages read: Mate's branches, its changes' branches
 * by their titles, what HQ follows from GitHub, and tags, a page at a time from HQ, filtered on HQ
 * as the person types. A typed commit id is offered as a commit. `w` opens it.
 */
import type { GitRefKind } from "@t3tools/shared/hqGitBrowse/common";
import { REFS_QUERY_MAX, type GitRefItem } from "@t3tools/shared/hqGitBrowse/refs";
import { ChevronDownIcon, GitBranchIcon } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxStatus,
  ComboboxTrigger,
} from "~/components/ui/combobox";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { isEditableFocused } from "~/lib/editableFocus";
import { useDebouncedValue } from "~/state/queries";
import { useGitBrowseReads } from "~/zerops/useGitBrowse";
import { GitWhen } from "./GitWhen";
import { agoWords } from "@t3tools/shared/timeWords";
import { GitReadStopped, type GitReadStop } from "./GitAtCommit";
import { pickerSections, type PickerChange, type PickerRow } from "./GitRefPicker.logic";
import { Text } from "~/components/ui/text";

const FILTER_DEBOUNCE_MS = 200;
type ListKind = "branch" | "tag";
const listOf = (kind: GitRefKind | null): ListKind =>
  kind === "tag" || kind === "github-tag" ? "tag" : "branch";

export function GitRefPicker({
  appId,
  repo,
  label,
  kind,
  changes,
  mounted,
  onPick,
  title = "Branch or tag",
  shortcut = true,
}: {
  readonly appId: string;
  readonly repo: string;
  /** What the page reads now: a branch's or tag's name, or `Commit abc1234`. */
  readonly label: string;
  readonly kind: GitRefKind | null;
  readonly changes: ReadonlyArray<PickerChange>;
  /** Mounted from GitHub: what HQ does not follow yet is on GitHub. */
  readonly mounted: boolean;
  readonly onPick: (rev: string) => void;
  /** What the button is called, where a page has more than one. */
  readonly title?: string;
  /** `w` opens it: only the frame's picker answers it. */
  readonly shortcut?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // The list of the ref the page reads, read once home is, until the person picks the other.
  const [chosen, setChosen] = useState<ListKind | null>(null);
  const list = chosen ?? listOf(kind);
  const [typed, setTyped] = useState("");
  const q = useDebouncedValue(typed.trim(), FILTER_DEBOUNCE_MS);
  // "Show more" pages of this list and filter; another list or filter starts from its first page.
  const [more, setMore] = useState<{
    readonly of: string;
    readonly cursors: ReadonlyArray<string>;
  }>({ of: "", cursors: [] });
  const of = `${list}\n${q}`;
  const cursors = more.of === of ? more.cursors : [];
  const params = { kind: list, ...(q === "" ? {} : { q }) };
  const { views, again } = useGitBrowseReads(
    [undefined, ...cursors].map((cursor) => ({
      appId,
      repo,
      read: "refs" as const,
      params: cursor === undefined ? params : { ...params, cursor },
    })),
    // Refs are read while the picker is open, never for a page that only shows which one it reads.
    open ? true : undefined,
  );

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "w" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.defaultPrevented || isEditableFocused(event.target)) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);

  const items = useMemo(
    () =>
      views.flatMap((view): ReadonlyArray<GitRefItem> =>
        view.state === "known" ? view.answer.items : [],
      ),
    [views],
  );
  const sections = useMemo(
    () => pickerSections({ items, query: typed, changes }),
    [items, typed, changes],
  );
  const rows = useMemo(() => sections.flatMap((section) => section.rows), [sections]);
  const byValue = useMemo(() => new Map(rows.map((row) => [row.value, row])), [rows]);
  const indexOf = useMemo(() => new Map(rows.map((row, at) => [row.value, at])), [rows]);
  const last = views.at(-1);
  const next = last?.state === "known" ? last.answer.next : null;
  const trouble = open
    ? views.find((view): view is GitReadStop => view.state !== "known" && view.state !== "unread")
    : undefined;
  const reading = views.some(
    (view) => view.state === "unread" || (view.state === "known" && view.busy),
  );
  const noun = list === "branch" ? "branches" : "tags";
  const pick = (row: PickerRow) => {
    setOpen(false);
    setTyped("");
    setChosen(null);
    onPick(row.rev);
  };

  return (
    <Combobox<string>
      items={rows.map((row) => row.value)}
      filteredItems={rows.map((row) => row.value)}
      autoHighlight
      open={open}
      onOpenChange={setOpen}
      value={null}
      onValueChange={(value) => {
        const row = value === null ? undefined : byValue.get(value);
        if (row !== undefined) pick(row);
      }}
    >
      <ComboboxTrigger render={<Button variant="secondary" size="sm" />} aria-label={title}>
        <GitBranchIcon aria-hidden="true" />
        <span className="max-w-64 truncate">{label}</span>
        <ChevronDownIcon aria-hidden="true" />
      </ComboboxTrigger>
      <ComboboxPopup align="start" className="flex w-96 flex-col">
        <Text className="px-3 pt-2.5" render={<p />} variant="note">
          Browsing source does not switch a Mate’s checkout.
        </Text>
        <div className="px-3 pt-2.5">
          <ToggleGroup
            aria-label="List"
            variant="segmented"
            value={[list]}
            onValueChange={(value) => {
              if (value[0] === "branch" || value[0] === "tag") setChosen(value[0]);
            }}
          >
            <Toggle value="branch">Branches</Toggle>
            <Toggle value="tag">Tags</Toggle>
          </ToggleGroup>
        </div>
        <ComboboxSearchInput
          aria-label={`Find a ${list === "branch" ? "branch" : "tag"} or commit`}
          placeholder={list === "branch" ? "Find a branch" : "Find a tag"}
          value={typed}
          maxLength={REFS_QUERY_MAX}
          onChange={(event) => setTyped(event.target.value)}
        />
        <ComboboxEmpty>
          {reading ? "" : q === "" ? `No ${noun} yet.` : `No ${noun} match.`}
        </ComboboxEmpty>
        <ComboboxList>
          {sections.map((section) => (
            <Fragment key={section.name}>
              <Text className="px-2 pt-2 pb-1" render={<div />} variant="label">
                {section.name}
              </Text>
              {section.rows.map((row) => (
                <ComboboxItem
                  hideIndicator
                  key={row.value}
                  index={indexOf.get(row.value)}
                  value={row.value}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{row.label}</span>
                    {row.detail === null ? null : (
                      <span className="truncate font-mono text-caption text-muted-foreground">
                        {row.detail}
                      </span>
                    )}
                    {row.commit === undefined ? null : (
                      <Text truncate variant="note">
                        {row.commit.subject ?? "Commit metadata pending"}
                        {row.commit.committedAt === null ? null : (
                          <>
                            {" "}
                            ·{" "}
                            <GitWhen at={row.commit.committedAt}>
                              {agoWords(row.commit.committedAt, Date.now(), { style: "compact" })}
                            </GitWhen>
                          </>
                        )}
                      </Text>
                    )}
                  </span>
                  {row.outsideMate ? <Badge>outside Mate</Badge> : null}
                  {row.onGithub ? <Badge>on GitHub</Badge> : null}
                </ComboboxItem>
              ))}
            </Fragment>
          ))}
        </ComboboxList>
        {next === null ? null : (
          <div className="px-2 pb-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={reading}
              onClick={() => setMore({ of, cursors: [...cursors, next] })}
            >
              Show more
            </Button>
          </div>
        )}
        {trouble !== undefined ? (
          <div className="px-3 pb-2">
            <GitReadStopped view={trouble} at={null} onAgain={again} />
          </div>
        ) : null}
        <ComboboxStatus>
          {reading
            ? `Reading ${noun}…`
            : // Only a whole unfiltered list without one GitHub ref says HQ follows none yet.
              mounted &&
                q === "" &&
                next === null &&
                !items.some((item) => item.outsideMate || item.onGithub === true)
              ? "Other branches and tags are on GitHub."
              : ""}
        </ComboboxStatus>
      </ComboboxPopup>
    </Combobox>
  );
}
