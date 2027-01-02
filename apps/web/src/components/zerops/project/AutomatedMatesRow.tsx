/**
 * What heads the card of the project's automated Mates, under its Mates: what they do, and the presses
 * that are theirs alone — where this project's tasks come from, what the organization lets them
 * run on and spend (`settings`, for who may set it), and adding them. A project with none keeps the
 * row, as a project with no Stage keeps Stage's, with the one press that adds the first.
 */
import { Link } from "@tanstack/react-router";
import { BotIcon, PlusIcon, Settings2Icon, WalletIcon } from "lucide-react";
import type { ReactElement } from "react";

import { PageRow } from "~/components/settingsNext/pageRows";
import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";

import { SOURCES_WORDS } from "../projectAutomation/projectAutomation.logic";

export function AutomatedMatesRow({
  groupId,
  some,
  onAdd,
  held,
  settings,
}: {
  readonly groupId: string;
  /** The project has an automated Mate, or one on its way. */
  readonly some: boolean;
  /** Adds them; absent for a reader who can add no Mate. */
  readonly onAdd: (() => void) | undefined;
  /** The project takes no Mate now: the press stands off, as *Add a Mate* over it says why. */
  readonly held: boolean;
  /** Settings › Automation, as the link it renders as, for who may open it. */
  readonly settings: ReactElement | undefined;
}) {
  const add =
    onAdd === undefined ? null : (
      <Button
        data-zerops-surface="add-automated-mate"
        disabled={held}
        onClick={onAdd}
        size="sm"
        variant="secondary"
      >
        <PlusIcon aria-hidden="true" />
        {some ? "Add another" : "Add an automated Mate"}
      </Button>
    );
  return (
    <PageRow
      fix={
        !some ? (
          add
        ) : (
          <span className="flex min-w-0 flex-wrap items-center gap-1">
            {/* Under the words on a phone, their first letter stands on the words' edge. */}
            <span className="flex items-center gap-1 max-sm:-ms-2.5">
              <Button
                render={
                  <Link
                    params={{ groupId }}
                    search={{ sub: "sources" }}
                    to="/group/$groupId/board"
                  />
                }
                size="sm"
                variant="ghost"
              >
                <Settings2Icon aria-hidden="true" />
                {SOURCES_WORDS.name}
              </Button>
              {settings === undefined ? null : (
                <Button render={settings} size="sm" variant="ghost">
                  <WalletIcon aria-hidden="true" />
                  Model and budget
                </Button>
              )}
            </span>
            {add}
          </span>
        )
      }
      lead={
        <LogoTile>
          <BotIcon />
        </LogoTile>
      }
      line="Take tasks from the Board by themselves"
      title="Automated Mates"
    />
  );
}
