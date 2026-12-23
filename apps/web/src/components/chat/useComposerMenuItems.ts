import type { Crewmate, ProviderDriverKind, ServerProvider } from "@t3tools/contracts";
import type {
  ComposerPathSearchState,
  ComposerPathSearchTarget,
} from "@t3tools/client-runtime/state/threads";
import type { DesignMention } from "../zerops/designs/panel/designMentions";
import type { DataMentionEntry } from "@t3tools/client-runtime/zerops/dataConsole";
import { providerCommandOffered } from "@t3tools/client-runtime/zerops/composer/commandOffers";
import {
  formatProviderSkillDisplayName,
  getProviderSlashCommandsForSlashMenu,
  getProviderSkillsForSlashMenu,
} from "@t3tools/client-runtime/providerSkills";
import { useMemo } from "react";

import type { ComposerTrigger } from "../../composer-logic";
import { basenameOfPath } from "../../pierre-icons";
import { searchProviderSkills } from "../../providerSkillSearch";
import {
  mateMentionName,
  mateMenuDescription,
  mateMenuMatches,
  type MentionableMate,
} from "../../zerops/mateMentions";
import { crewmateMenuItems } from "../zerops/crew/CrewTellComposer.logic";
import type { ComposerCommandItem } from "./ComposerCommandMenu";
import {
  pathMatchesQuery,
  searchSlashCommandItems,
  slashCommandItemsForPromptPosition,
  withoutShadowedProviderCommands,
} from "./composerSlashCommandSearch";

/** The items the composer's menu offers for the trigger at the caret (`ChatComposer`): commands, skills, mentions, files and data. */
export function useComposerMenuItems({
  composerTrigger,
  mentionCrewmates,
  mentionMates,
  workspaceEntries,
  dataMentions,
  designMentions,
  mcpCommandOffered,
  boardCommandOffered,
  selectedProviderSkills,
  showSkillsInSlashMenu,
  selectedProviderSlashCommands,
  selectedProvider,
  compactSlashCommandAvailable,
}: {
  composerTrigger: ComposerTrigger | null;
  mentionCrewmates: ReadonlyArray<Crewmate> | undefined;
  mentionMates: ReadonlyArray<MentionableMate> | undefined;
  workspaceEntries: ComposerPathSearchState & { readonly searchedTarget: ComposerPathSearchTarget };
  dataMentions: ReadonlyArray<DataMentionEntry>;
  /** The Mate's designs, screens and components `@` offers (`useDesignMentions`). */
  designMentions: ReadonlyArray<DesignMention>;
  mcpCommandOffered: boolean;
  /** `/board`: the conversation's Mate may put work on its application's Board. */
  boardCommandOffered: boolean;
  selectedProviderSkills: ServerProvider["skills"];
  showSkillsInSlashMenu: boolean;
  selectedProviderSlashCommands: ServerProvider["slashCommands"];
  selectedProvider: ProviderDriverKind;
  compactSlashCommandAvailable: boolean;
}) {
  const composerMenuItems = useMemo<ComposerCommandItem[]>(() => {
    if (!composerTrigger) return [];
    if (composerTrigger.kind === "path" || composerTrigger.kind === "crewmate") {
      const crewmateItems =
        composerTrigger.kind === "crewmate" && mentionCrewmates !== undefined
          ? crewmateMenuItems(mentionCrewmates, composerTrigger.query)
          : [];
      const mateItems =
        mentionMates === undefined
          ? []
          : mateMenuMatches(mentionMates, composerTrigger.query).map((mate) => ({
              id: `mate:${mate.projectId}`,
              type: "mate" as const,
              projectId: mate.projectId,
              name: mateMentionName(mate, mentionMates),
              tint: mate.tint,
              shape: mate.shape,
              label: mate.name,
              description: mateMenuDescription(mate),
              blocked: mate.waits?.reason === "owner_only",
            }));
      const fileItems = workspaceEntries.entries
        .filter((entry) => pathMatchesQuery(entry.path, composerTrigger.query))
        .map((entry) => ({
          id: `path:${entry.kind}:${entry.path}`,
          type: "path" as const,
          path: entry.path,
          pathKind: entry.kind,
          searchTarget: workspaceEntries.searchedTarget,
          label: basenameOfPath(entry.path),
          description: entry.path.slice(0, Math.max(0, entry.path.lastIndexOf("/"))),
        }));
      const query = composerTrigger.query.trim().toLowerCase();
      const dataItems = dataMentions.map((entry) => ({
        id: `data:${entry.token}`,
        type: "data" as const,
        entry,
        label: entry.token,
        description:
          entry.kind === "service"
            ? `Data service · ${entry.serviceType}`
            : `Table in ${entry.service}`,
      }));
      // A data mention only outranks the file results when the user is
      // plainly typing its name; otherwise files stay first, as before.
      const named = (item: (typeof dataItems)[number]) =>
        query.length > 0 &&
        [item.entry.token, ...item.entry.aliases].some((candidate) =>
          candidate.toLowerCase().startsWith(query),
        );
      // A design, screen or component of the Mate's stands before the files: typed, it is what the
      // person names; with nothing typed, only the designs themselves stand there.
      const designItems = designMentions.map((mention) => ({
        id: mention.id,
        type: "design" as const,
        mention,
        label: mention.name,
        description:
          mention.kind === "design"
            ? "Design"
            : `${mention.kind === "screen" ? "Screen" : "Component"} in ${mention.designName}`,
      }));
      return [
        ...crewmateItems,
        ...mateItems,
        ...designItems,
        ...dataItems.filter((item) => named(item)),
        ...fileItems,
        ...dataItems.filter((item) => !named(item)),
      ];
    }
    if (composerTrigger.kind === "slash-command") {
      const builtInSlashCommandItems = [
        {
          id: "slash:model",
          type: "slash-command",
          command: "model",
          label: "/model",
          description: "Switch response model for this thread",
        },
        ...(mcpCommandOffered
          ? ([
              {
                id: "slash:mcp",
                type: "slash-command",
                command: "mcp",
                label: "/mcp",
                description: "Open Tools",
              },
            ] as const)
          : []),
        ...(boardCommandOffered
          ? ([
              {
                id: "slash:board",
                type: "slash-command",
                command: "board",
                label: "/board",
                description: "Put this on the Board for whoever takes it, instead of doing it now",
              },
            ] as const)
          : []),
      ] satisfies ReadonlyArray<Extract<ComposerCommandItem, { type: "slash-command" }>>;
      const slashMenuSkills = getProviderSkillsForSlashMenu(
        selectedProviderSkills,
        showSkillsInSlashMenu,
      );
      const providerSlashCommandItems = getProviderSlashCommandsForSlashMenu(
        selectedProviderSlashCommands,
        selectedProviderSkills,
      ).map((command) => ({
        id: `provider-slash-command:${selectedProvider}:${command.name}`,
        type: "provider-slash-command" as const,
        provider: selectedProvider,
        command,
        label: `/${command.name}`,
        description: command.description ?? command.input?.hint ?? "Run provider command",
      }));
      const query = composerTrigger.query.trim().toLowerCase();
      const skillItems = slashMenuSkills.map((skill) => ({
        id: `skill:${selectedProvider}:${skill.name}`,
        type: "skill" as const,
        provider: selectedProvider,
        skill,
        label: `/skill:${skill.name}`,
        description:
          skill.shortDescription ??
          skill.description ??
          (skill.scope ? `${skill.scope} skill` : ""),
      }));
      const visibleProviderSlashCommandItems = providerSlashCommandItems.filter((item) =>
        providerCommandOffered(item.command.name, compactSlashCommandAvailable),
      );
      const slashCommandItems = slashCommandItemsForPromptPosition(
        withoutShadowedProviderCommands([
          ...builtInSlashCommandItems,
          ...visibleProviderSlashCommandItems,
          ...skillItems,
        ]),
        composerTrigger.rangeStart === 0,
      );
      return searchSlashCommandItems(slashCommandItems, query);
    }
    if (composerTrigger.kind === "skill") {
      return searchProviderSkills(selectedProviderSkills, composerTrigger.query).map((skill) => ({
        id: `skill:${selectedProvider}:${skill.name}`,
        type: "skill" as const,
        provider: selectedProvider,
        skill,
        label: formatProviderSkillDisplayName(skill),
        description:
          skill.shortDescription ??
          skill.description ??
          (skill.scope ? `${skill.scope} skill` : "Run provider skill"),
      }));
    }
    return [];
  }, [
    boardCommandOffered,
    compactSlashCommandAvailable,
    composerTrigger,
    dataMentions,
    designMentions,
    mcpCommandOffered,
    mentionCrewmates,
    mentionMates,
    selectedProvider,
    selectedProviderSkills,
    selectedProviderSlashCommands,
    showSkillsInSlashMenu,
    workspaceEntries.entries,
    workspaceEntries.searchedTarget,
  ]);
  return composerMenuItems;
}
