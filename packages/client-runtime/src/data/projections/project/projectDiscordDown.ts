/**
 * Whether an application's Discord channel is down, as HQ answers its health from the bot's last
 * post or edit of a task's message there (`DiscordChannelView.health`). The one home of
 * `project.discordDown`.
 *
 * @module data/projections/project/projectDiscordDown
 */
import { settingId } from "../../families/hqTaskSources.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { HqAppKey } from "../hqAppDetail.ts";
import type { SourceDown } from "./index.ts";
import { sourceDownOf } from "./sourceDown.ts";

/**
 * Facts `project.discordDown` · Is this application's Discord channel down, since when, and why:
 * `null` while it delivers, before its first attempt, or while no channel is set or read.
 */
export const discordDownOfProject = {
  name: "projectDiscordDown",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const discord = read.fact("hqAppDiscord", settingId({ orgId, appId }));
    return discord.kind === "known" ? sourceDownOf(discord.value.channel?.health) : null;
  },
  equals: sameValue,
} satisfies Projection<HqAppKey, SourceDown | null>;
