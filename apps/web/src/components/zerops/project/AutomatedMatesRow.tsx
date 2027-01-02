/**
 * The project's automated Mates on its page. With some, they have a card of their own under its
 * Mates, headed by what they do and the presses that are theirs alone: where this project's tasks
 * come from, what the organization lets them run on and spend (`settings`, for who may set it), and
 * adding another. With none there is no card, whose mark and name would say they are there: the
 * Mates' own list ends with one quiet line that adds the first (`FirstAutomatedMate`).
 */
import { Link } from "@tanstack/react-router";
import { BotIcon, PlusIcon, Settings2Icon, WalletIcon } from "lucide-react";
import type { ReactElement } from "react";

import { PageRow, RowSeat } from "~/components/settingsNext/pageRows";
import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import { Text } from "~/components/ui/text";

import { SOURCES_WORDS } from "../projectAutomation/projectAutomation.logic";

export function AutomatedMatesRow({
  groupId,
  onAdd,
  held,
  settings,
}: {
  readonly groupId: string;
  /** Adds another; absent for a reader who can add no Mate. */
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
        Add another
      </Button>
    );
  return (
    <PageRow
      fix={
        <span className="flex min-w-0 flex-wrap items-center gap-1">
          {/* Under the words on a phone, their first letter stands on the words' edge. */}
          <span className="flex items-center gap-1 max-sm:-ms-2.5">
            <Button
              render={
                <Link params={{ groupId }} search={{ sub: "sources" }} to="/group/$groupId/board" />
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

/** The last line of the Mates' list while none of them is automated: the whole of it adds the first. */
export function FirstAutomatedMate({ onAdd }: { readonly onAdd: () => void }) {
  return (
    <div data-zerops-surface="add-automated-mate">
      <PageRow
        badges={
          <Text className="ms-1.5" render={<span />} variant="meta">
            Takes tasks from the Board by itself
          </Text>
        }
        lead={
          <RowSeat>
            <PlusIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          </RowSeat>
        }
        onPress={onAdd}
        title={<span className="font-normal text-muted-foreground">Add an automated Mate</span>}
      />
    </div>
  );
}
