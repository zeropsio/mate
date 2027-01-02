/**
 * *Add automated Mates*, in words and choices: how many, who they are, and the facts of what they
 * take, run on, may spend and how soon they start. Automated Mates belong to the organization — whoever sees the project sees them —
 * so the dialog asks nobody's access, and their names and faces are picked for the person.
 *
 * Pure: no React, no store, no clock.
 */
import {
  MONTHLY_BUDGET_STOP,
  monthSpend,
  type SettingValue,
  type TaskLimits,
} from "@t3tools/client-runtime/data";
import type { EnvironmentRecipeChoice, ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import { MATE_SHAPE_OF_TINT, MATE_TINT_IDS, type MateTintId } from "@t3tools/shared/brand";
import type { HqNavigationIntake } from "@t3tools/shared/hqStream";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import {
  automatedModelOf,
  automatedModelOffer,
  OPENCODE_KEY_PROVIDERS,
} from "@t3tools/shared/openCodeKeyProviders";

import { AUTOMATED_KEY_PROVIDER } from "~/zerops/automatedMate.logic";

import { newMateSubmit } from "./ZeropsEnvironmentCreationDialog.logic";
import type { NewMateRecipe } from "@t3tools/client-runtime/zerops/newMateDoor";

/** How many automated Mates one Add makes: the segmented choice. */
export const AUTOMATED_COUNTS = [1, 2, 3] as const;

export function addAutomatedTitle(groupName: string): string {
  return `Adding automated Mates to ${groupName}`;
}

/** Add's words: the one by its name, as New Mate's button says it, or how many. */
export function addAutomatedButton(names: ReadonlyArray<string>, groupName: string): string {
  const [name = ""] = names;
  return oneOrMany(
    names.length,
    `Add ${name.trim() === "" ? "the Mate" : name.trim()} to ${groupName}`,
    `Add ${String(names.length)} automated Mates`,
  );
}

/**
 * The names for `count` Mates: the ones already there kept, in order — a count raised proposes
 * new ones (`propose`, given every name taken so far), a count lowered drops the last.
 */
export function automatedNames(
  current: ReadonlyArray<string>,
  count: number,
  propose: (taken: ReadonlyArray<string>) => string,
): ReadonlyArray<string> {
  const names = current.slice(0, count);
  while (names.length < count) names.push(propose(names));
  return names;
}

/**
 * Each Mate's face: the tint the account gives its name (`tintFor`), moved on to the next free one
 * where an earlier Mate of the same Add wears it — three new Mates never look alike — and that
 * tint's shape.
 */
export function automatedFaces(
  names: ReadonlyArray<string>,
  tintFor: (name: string) => MateTintId,
): ReadonlyArray<ZeropsMateFace> {
  const worn = new Set<MateTintId>();
  return names.map((name) => {
    let index = MATE_TINT_IDS.indexOf(tintFor(name.trim()));
    if (worn.size < MATE_TINT_IDS.length)
      while (worn.has(MATE_TINT_IDS[index]!)) index = (index + 1) % MATE_TINT_IDS.length;
    const tint = MATE_TINT_IDS[index]!;
    worn.add(tint);
    return { tint, shape: MATE_SHAPE_OF_TINT[tint] };
  });
}

const SAME_NAME = "Two of them have the same name.";

/**
 * What pressing Add does now: refuse a name — which one, and why — wait on a read, or create
 * every Mate with the project's recipe. Each name is judged as New Mate judges one, the others of
 * this Add counted as taken.
 */
type AutomatedSubmit =
  | { readonly kind: "refuse"; readonly index: number; readonly error: string }
  | { readonly kind: "wait"; readonly on: "names" | "recipe" }
  | { readonly kind: "create"; readonly recipe: EnvironmentRecipeChoice };

export function automatedSubmit(input: {
  readonly names: ReadonlyArray<string>;
  readonly appName: string;
  readonly takenBotNames: TakenBotNames;
  readonly tier: Extract<EnvironmentRecipeChoice, { kind: "tier" }> | undefined;
  readonly tierLoading: boolean;
}): AutomatedSubmit {
  const tidy = input.names.map((name) => name.replace(/\s+/g, " ").trim().toLowerCase());
  let waiting: AutomatedSubmit | undefined;
  let created: AutomatedSubmit | undefined;
  for (const [index, name] of input.names.entries()) {
    if (tidy[index] !== "" && tidy.indexOf(tidy[index]!) !== index)
      return { kind: "refuse", index, error: SAME_NAME };
    const verdict = newMateSubmit({
      botName: name,
      appName: input.appName,
      takenBotNames: input.takenBotNames,
      tier: input.tier,
      tierLoading: input.tierLoading,
    });
    if (verdict.kind === "refuse") return { kind: "refuse", index, error: verdict.error };
    if (verdict.kind === "wait") waiting ??= verdict;
    else created ??= verdict;
  }
  return waiting ?? created ?? { kind: "wait", on: "names" };
}

type ChannelRead = SettingValue<{ readonly channel: { readonly channel: string } | null }>;
type ListRead = SettingValue<ReadonlyArray<unknown>>;

/** Where a project's tasks come from, as read for the dialog. */
interface AutomatedSourceReads {
  /** Its GitHub intake: `undefined` while not read, `null` where none. */
  readonly intake: HqNavigationIntake | null | undefined;
  readonly slack: ChannelRead;
  readonly discord: ChannelRead;
  readonly webhooks: ListRead;
  readonly schedules: ListRead;
}

/**
 * Where its tasks come from, as the dialog can tell: `reading` until every source is read, then
 * the sources `named`, `none`, or `withheld` where some are refused to the reader or failed to
 * read — never none while one of them is not known.
 */
export type AutomatedSources =
  | { readonly kind: "reading" }
  | { readonly kind: "none" }
  | { readonly kind: "withheld" }
  | { readonly kind: "named"; readonly words: string };

/** The sources in words, joined, once every one of them is read. */
export function automatedSourcesWords(reads: AutomatedSourceReads): AutomatedSources {
  const settings = [reads.slack, reads.discord, reads.webhooks, reads.schedules];
  if (
    reads.intake === undefined ||
    settings.some((setting) => setting.state === "unread" || setting.state === "reading")
  )
    return { kind: "reading" };
  if (settings.some((setting) => setting.state === "withheld" || setting.state === "failed"))
    return { kind: "withheld" };
  const held = <T>(setting: SettingValue<T>) =>
    setting.state === "known" ? setting.held : undefined;
  const parts: Array<string> = ["The Board"];
  if (reads.intake !== null) parts.push("GitHub issues");
  const slack = held(reads.slack)?.channel;
  if (slack != null) parts.push(`#${slack.channel}`);
  const discord = held(reads.discord)?.channel;
  if (discord != null) parts.push(`#${discord.channel} on Discord`);
  const webhooks = held(reads.webhooks)?.length ?? 0;
  if (webhooks > 0) parts.push(oneOrMany(webhooks, "a webhook", `${String(webhooks)} webhooks`));
  const schedules = held(reads.schedules)?.length ?? 0;
  if (schedules > 0)
    parts.push(oneOrMany(schedules, "a schedule", `${String(schedules)} schedules`));
  if (parts.length === 1) return { kind: "none" };
  return {
    kind: "named",
    words: listWords(parts),
  };
}

/**
 * Where their tasks come from: the Board always, as anybody puts one there by hand, and what feeds
 * it by itself once that is read.
 */
export function automatedSourcesSaid(sources: AutomatedSources): string {
  switch (sources.kind) {
    case "named":
      return sources.words;
    case "withheld":
      return "The Board and what feeds it";
    case "none":
    case "reading":
      return "The Board";
  }
}

const dollars = (amount: number) =>
  Number.isInteger(amount) ? `$${String(amount)}` : `$${amount.toFixed(2)}`;

/** The model automated Mates run on, and whose: "GLM-5.3 on Nebius", the organization's pick, else the default. */
export function automatedModelSaid(picked?: string): string {
  const provider = OPENCODE_KEY_PROVIDERS.find((one) => one.id === AUTOMATED_KEY_PROVIDER);
  if (provider === undefined) return "The organization's key";
  const model =
    automatedModelOffer(automatedModelOf(picked))?.name ??
    provider.automatedModel.split("/").pop() ??
    provider.automatedModel;
  return `${model} on ${provider.name.split(" ")[0] ?? provider.name}`;
}

/**
 * What they may spend: what stops one task, and the organization's month where it set one. A month
 * already spent says so: nothing starts until the next.
 */
export function automatedSpend(limits: TaskLimits): string {
  const minutes = `${String(limits.minutes)} minutes`;
  const task =
    !("costUsd" in limits) || limits.costUsd === null
      ? minutes
      : `${dollars(limits.costUsd)} or ${minutes}`;
  const month = monthSpend(limits);
  const budget = month.budget === null ? "" : `, ${month.budget} a month`;
  return `${task} a task${budget}${month.reached ? `. ${MONTHLY_BUDGET_STOP}` : ""}`;
}

/**
 * What comes of Add: how long until they take their first task (their computers, and the project's
 * setup where it has one), and that each one's computer is billed.
 */
export function automatedNext(count: number, recipe: NewMateRecipe): string {
  const ready = recipe === "recipe" ? "in up to 20 minutes" : "in about 4 minutes";
  return `Ready ${ready}. ${oneOrMany(count, "Its computer is", "Their computers are")} billed by use.`;
}
