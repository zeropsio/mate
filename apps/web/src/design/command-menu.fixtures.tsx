import { EnvironmentId, ProviderDriverKind } from "@t3tools/contracts";

import {
  ComposerCommandMenu,
  type ComposerCommandItem,
} from "~/components/chat/ComposerCommandMenu";

import type states from "./command-menu.states";
import { harnessAppearance } from "./harnessPage";

export interface CommandMenuNoteKit {
  readonly snapshot?: "absent" | "pending";
  /** The menu lists files and folders after an @. */
  readonly paths?: true;
  readonly items: ReadonlyArray<ComposerCommandItem>;
}

const CLAUDE = ProviderDriverKind.make("claudeAgent");

const machineCommand = (name: string, description: string): ComposerCommandItem => ({
  id: `provider-slash-command:${name}`,
  type: "provider-slash-command",
  provider: CLAUDE,
  command: { name, description },
  label: `/${name}`,
  description,
});

const MACHINE_COMMANDS: ReadonlyArray<ComposerCommandItem> = [
  machineCommand("review", "Review the current change"),
  machineCommand("compact", "Summarize the conversation and reduce context usage"),
  machineCommand("init", "Write a CLAUDE.md for this folder"),
];

const file = (folder: string, name: string): ComposerCommandItem => ({
  id: `path:file:${folder}/${name}`,
  type: "path",
  path: `${folder}/${name}`,
  pathKind: "file",
  searchTarget: {
    environmentId: EnvironmentId.make("environment-local"),
    cwd: "/app",
    query: "index",
  },
  label: name,
  description: folder,
});

const PATHS: ReadonlyArray<ComposerCommandItem> = [
  file("src/checkout", "index.tsx"),
  file(
    "packages/storefront/src/features/catalogue/components/product-card/variants/seasonal-sale/with-badges",
    "index.tsx",
  ),
  file(
    "packages/storefront/src/features/catalogue/components/product-card/variants/seasonal-sale/with-prices",
    "index.tsx",
  ),
  file("src/orders", "indexOfPaidOrdersByMonthAndCountryForTheYearlyReport.test.ts"),
];

/** The menu as it stands over the composer, its note read from what the Mate states. */
export function KitCommandMenuNote(props: CommandMenuNoteKit) {
  return (
    <div className="mx-auto w-full max-w-2xl p-6" data-command-menu-kit={props.snapshot ?? "in"}>
      <ComposerCommandMenu
        listId="kit-command-menu"
        items={[...props.items]}
        resolvedTheme={harnessAppearance}
        isLoading={false}
        workspaceScan={props.snapshot}
        triggerKind={props.paths ? "path" : "slash-command"}
        activeItemId={props.items[0]?.id ?? null}
        onHighlightedItemChange={() => undefined}
        onSelect={() => undefined}
      />
    </div>
  );
}

export const commandMenuFixtures: Readonly<
  Record<(typeof states.states)[number]["id"], CommandMenuNoteKit>
> = {
  "loading-empty": { snapshot: "absent", items: [] },
  "loading-full": { snapshot: "absent", items: MACHINE_COMMANDS },
  "pending-empty": { snapshot: "pending", items: [] },
  "pending-full": { snapshot: "pending", items: MACHINE_COMMANDS },
  paths: { paths: true, items: PATHS },
};
