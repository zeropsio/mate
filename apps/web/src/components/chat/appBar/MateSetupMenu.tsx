/**
 * The Mate's set-up pages in its menu in the app bar, one row each: its mark, its name, and at its
 * end how it stands where the owner of that fact already holds it (a crew at work, the persona
 * chosen); nothing where it is not known without a read of its own. A row opens its page as a visit
 * over the side panel (`openVisit`). On a phone the same rows stand in the menu's sheet, finger-sized.
 */
import {
  Drama as PersonaIcon,
  KeyRound,
  Laptop,
  Plug,
  Server,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { ExpressMark } from "~/components/express/ExpressMark";
import { VISIT_WORDS, type PanelVisit } from "~/components/sidePanel/sidePanel.logic";
import { MenuItem } from "~/components/ui/menu";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

/** Adobe's mark at a menu glyph's size, its tile rounded like the glyphs' strokes. */
function ExpressGlyph({ className }: { readonly className?: string }) {
  return <ExpressMark className={cn("size-4 shrink-0", className, "rounded-mark")} />;
}

const VISIT_MARKS: Readonly<Record<PanelVisit, LucideIcon | typeof ExpressGlyph>> = {
  vault: KeyRound,
  tools: Plug,
  persona: PersonaIcon,
  crew: Users,
  services: Server,
  mac: Laptop,
  express: ExpressGlyph,
  subagents: Users,
};

/** What the menu lists and how each row stands. */
export interface MateSetupPages {
  /** The set-up pages the person may open here, in the menu's order. */
  readonly visits: ReadonlyArray<PanelVisit>;
  /** The visit standing open over the panel, if any: its row is checked. */
  readonly visiting: PanelVisit | null;
  readonly onVisit: (visit: PanelVisit) => void;
}

/** How a row stands, where its owner holds it. */
export type MateSetupStates = Partial<Record<PanelVisit, ReactNode>>;

function StateWords({ children }: { readonly children: ReactNode }) {
  return children === undefined || children === null ? null : (
    <span className="ms-auto flex min-w-0 shrink-0 items-center justify-end">
      {typeof children === "string" ? (
        <Text render={<span />} truncate variant="meta">
          {children}
        </Text>
      ) : (
        children
      )}
    </span>
  );
}

export function MateSetupItems({
  setup,
  states,
}: {
  readonly setup: MateSetupPages;
  readonly states: MateSetupStates;
}) {
  return setup.visits.map((visit) => {
    const Mark = VISIT_MARKS[visit];
    return (
      <MenuItem
        aria-current={setup.visiting === visit ? "page" : undefined}
        data-mate-setup={visit}
        density="roomy"
        key={visit}
        onClick={() => setup.onVisit(visit)}
      >
        <Mark />
        <span className="min-w-0 truncate">{VISIT_WORDS[visit]}</span>
        <StateWords>{states[visit]}</StateWords>
      </MenuItem>
    );
  });
}

/** The same rows in a phone's sheet; `onPicked` shuts the sheet as one opens. */
export function MateSetupRows({
  setup,
  states,
  onPicked,
}: {
  readonly setup: MateSetupPages;
  readonly states: MateSetupStates;
  readonly onPicked: () => void;
}) {
  return (
    <div className="grid min-h-0 auto-rows-max overflow-y-auto px-2 pt-1 pb-3">
      {setup.visits.map((visit) => {
        const Mark = VISIT_MARKS[visit];
        return (
          <Row
            data-mate-setup={visit}
            key={visit}
            lead={<Mark />}
            meta={states[visit]}
            onClick={() => {
              onPicked();
              setup.onVisit(visit);
            }}
            pressable
            render={<button type="button" />}
            size="touch"
            title={VISIT_WORDS[visit]}
          />
        );
      })}
    </div>
  );
}
