/**
 * A design's card wherever designs are listed (the Design panel's list, a project's page): its
 * name, where it stands in its one word, who drew it last and when, its pages as pictures, and its
 * acts where the person may act. One card for one thing: a list that shows designs draws this one.
 *
 * `size="small"`: the same card in a cell of a row (a project's page): its picture first, in a
 * frame of its own that `picture` fills, then its name on a line of its own, then one quiet line,
 * who drew it last and when, and its word only where it fits beside them whole. Of its acts only
 * those that take it out of the project, in its picture's corner.
 */
import type { DesignListView } from "@t3tools/client-runtime/zerops/designList";
import { designStanding } from "@t3tools/client-runtime/zerops/designStanding";
import { countWords } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";
import { EllipsisIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";

import type { DesignAct } from "./DesignActs";

/** What a design's card in the list is given: the screens the list says it has, and a way to say its pages. */
/** A design as the list shows it. */
type ListedDesign = Extract<DesignListView, { readonly state: "known" }>["designs"][number];

export interface DesignCardShown {
  readonly screens: number;
  readonly onPages: (pages: number) => void;
}

export function DesignRow(props: {
  readonly design: ListedDesign;
  readonly mate: string;
  /** Who drew it last. */
  readonly drawers: ReactNode;
  readonly picture: (path: string, card: DesignCardShown) => ReactNode;
  readonly now: number;
  /** Its Mate's own list is still to come: its acts stand, waiting in their press. */
  readonly waiting: boolean;
  /** Its sheets stand taller: the list's first. */
  readonly tall?: boolean;
  readonly size?: "row" | "small";
  readonly onOpen: () => void;
  readonly onAct?: ((act: DesignAct) => void) | undefined;
}) {
  const { design } = props;
  // Where it stands, in its word alone (`designStanding`): a colleague sees which is merged.
  const standing = designStanding(design, props.mate, false);
  // Its pages once its card read them: a count of its files would count shapes lying loose.
  const [pages, setPages] = useState<number | null>(null);
  const said = [
    ...(pages === null ? [] : [countWords(pages, "page")]),
    ...(standing === null || !standing.listed ? [] : [standing.word]),
  ].join(" · ");
  const out = (
    <>
      <MenuItem onClick={() => props.onAct?.("copy")}>Copy to another project…</MenuItem>
      <MenuItem onClick={() => props.onAct?.("download")}>Download</MenuItem>
    </>
  );
  if (props.size === "small") {
    const card = (
      <Button
        aria-label={design.name}
        className="flex w-full min-w-0 flex-col text-start"
        onClick={props.onOpen}
        variant="bare"
      >
        {props.picture(design.path, { screens: design.screens, onPages: setPages })}
        <span className="mt-2 flex min-w-0 flex-col gap-0.5">
          <Text truncate variant="heading">
            {design.name}
          </Text>
          {/* One line: a part that does not fit wraps under it, out of sight, whole; the word
              last, so it goes first. */}
          <span className="flex h-5 min-w-0 flex-wrap items-center gap-x-2 overflow-hidden">
            {props.drawers}
            <Text className="shrink-0" variant="meta">
              {agoWords(design.changedAt, props.now, { style: "compact" })}
            </Text>
            {standing === null || !standing.listed ? null : (
              <Text className="shrink-0" variant="meta">
                {standing.word}
              </Text>
            )}
          </span>
        </span>
      </Button>
    );
    return props.onAct === undefined ? (
      card
    ) : (
      <span className="group/design relative flex min-w-0">
        {card}
        <span className="absolute end-1.5 top-1.5 flex opacity-0 transition-opacity duration-150 ease-out-strong group-hover/design:opacity-100 focus-within:opacity-100 has-data-popup-open:opacity-100 [@media(hover:none)]:opacity-100">
          <Menu>
            <MenuTrigger
              render={
                <Button aria-label={`More for ${design.name}`} size="icon-xs" variant="secondary" />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">{out}</MenuPopup>
          </Menu>
        </span>
      </span>
    );
  }
  return (
    <Row
      badges={<Text variant="meta">{said}</Text>}
      control={
        props.onAct === undefined ? (
          props.waiting ? (
            <Button aria-label={`More for ${design.name}`} disabled size="icon-sm" variant="ghost">
              <EllipsisIcon />
            </Button>
          ) : undefined
        ) : (
          <Menu>
            <MenuTrigger
              render={
                <Button aria-label={`More for ${design.name}`} size="icon-sm" variant="ghost" />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => props.onAct?.("rename")}>Rename</MenuItem>
              <MenuItem onClick={() => props.onAct?.("duplicate")}>Duplicate</MenuItem>
              {out}
              <MenuItem onClick={() => props.onAct?.("delete")} variant="destructive">
                Delete
              </MenuItem>
            </MenuPopup>
          </Menu>
        )
      }
      meta={
        <span className="flex items-center gap-2">
          {props.drawers}
          {agoWords(design.changedAt, props.now, { style: "compact" })}
        </span>
      }
      onPress={props.onOpen}
      pressable
      reading={
        <span className={`mt-2 mb-2 block min-w-0 ${props.tall ? "h-40" : "h-28"}`}>
          {props.picture(design.path, { screens: design.screens, onPages: setPages })}
        </span>
      }
      title={design.name}
    />
  );
}
