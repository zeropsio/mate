/**
 * What a call is told of the page Your computers: which are connected and answer, what the Mate may do
 * on each, and what goes on there, from the view the page itself draws.
 */
import type { ComputersView, ComputerView } from "@t3tools/client-runtime/zerops/computers";

import { appPlainName, computerLevelOf, computerName } from "~/components/zerops/computer.logic";
import { rightPanelKindLabel } from "~/rightPanelKinds";
import { toldText } from "~/zerops/voice/call/callWork";

import type { PictureFor } from "./callPicture";

/** Those told one by one, and what runs on each. */
const TOLD = 4;
const RUNS_TOLD = 3;
const LABEL_CHARS = 40;
/** The voice hears of a run that lasts: each short one would have it told the whole picture again. */
const LASTS_MS = 10_000;
const SYSTEMS = { mac: "Mac", windows: "Windows", linux: "Linux" } as const;

const WORDS = {
  cs: {
    page: (label: string, told: string) => `Jeho počítače, stránka panelu ${label}: ${told}.`,
    none: "žádný není připojený, připojí ho odtamtud",
    old: "tvoje verze je ještě neumí, musí se aktualizovat",
    maybeMore: "možná jich je víc, všechny se nedají přečíst",
    more: (count: number) => `další, počet: ${count}`,
    here: "připojený",
    away: "teď se neozývá (spí, je vypnutý nebo bez spojení)",
    asking: "zjišťuje se, jestli se ozývá",
    may: {
      files: "smíš si s ním jen vyměňovat soubory",
      programs: "smíš používat jeho programy, soubory a účty",
      before: "spouštíš tam programy; co tam smíš, ještě nevybral",
      unknown: "co tam smíš, se nedá přečíst",
    },
    apps: {
      on: "vidíš a ovládáš tam aplikace",
      asking: "na aplikace se tam čeká na jeho ano",
      "getting-ready": "aplikace se tam ještě připravují",
      blocked: "aplikacím tam chybí povolení od systému",
    },
    stopped: "zastavil tě tam a nic nespustíš, dokud tě na té stránce zase nepustí",
    runs: (what: string) => `běží tam ${what}`,
    open: (app: string) => `otevřená je tam aplikace ${app}`,
  },
  en: {
    page: (label: string, told: string) => `Their computers, the panel's page ${label}: ${told}.`,
    none: "none is connected, they connect one from there",
    old: "your version can't use them yet, it needs an update",
    maybeMore: "there may be more, not all can be read",
    more: (count: number) => `more of them, how many: ${count}`,
    here: "connected",
    away: "does not answer now (asleep, off or without a connection)",
    asking: "whether it answers is being found out",
    may: {
      files: "you may only exchange files with it",
      programs: "you may use its programs, files and accounts",
      before: "you run programs there; what you may do they have not chosen yet",
      unknown: "what you may do there can't be read",
    },
    apps: {
      on: "you see and use apps there",
      asking: "apps wait there for their yes",
      "getting-ready": "apps are still being got ready there",
      blocked: "apps still lack the system's permission there",
    },
    stopped: "they stopped you there, and you start nothing until they let you go on, on that page",
    runs: (what: string) => `running there: ${what}`,
    open: (app: string) => `open there: the app ${app}`,
  },
} as const;

const short = (text: string) => toldText(text).replace(/\s+/gu, " ").slice(0, LABEL_CHARS).trim();

function computerWords(
  one: ComputerView,
  all: ReadonlyArray<ComputerView>,
  at: number,
  reads: PictureFor,
): string {
  const words = WORDS[reads === "cs" ? "cs" : "en"];
  const { apps, settingUp, stopped, system } = one.computer;
  const level = computerLevelOf(one.computer);
  // Seeing apps is allowed on top of programs, and holds only once the system lets it.
  const may = level === "apps" ? "programs" : level;
  const asks = apps === "asking" && settingUp === true ? "getting-ready" : apps;
  const runs = one.runs
    .filter(({ startedAt }) => reads === "head" || at - startedAt >= LASTS_MS)
    .slice(0, RUNS_TOLD)
    .map(({ label }) => short(label));
  return [
    `"${short(computerName(one, all))}" (${SYSTEMS[system]})`,
    words[one.presence],
    ...(stopped === undefined ? [] : [words.stopped]),
    words.may[may],
    ...(level === "files" || level === "unknown" || asks === "none" || asks === "off"
      ? []
      : [words.apps[asks]]),
    ...(runs.length === 0 ? [] : [words.runs(runs.join(", "))]),
    ...(one.app === undefined ? [] : [words.open(short(appPlainName(one.app)))]),
  ].join(", ");
}

/** One line; `undefined`: the page is not offered here, or the Mate has not said yet. */
export function computersLine(
  view: ComputersView | "unavailable" | undefined,
  at: number,
  reads: PictureFor,
): string {
  if (view === undefined) return "";
  const words = WORDS[reads === "cs" ? "cs" : "en"];
  const label = rightPanelKindLabel("computer") ?? "";
  if (view === "unavailable") return words.page(label, words.old);
  const { computers, unreadable } = view;
  const told = [
    ...computers.slice(0, TOLD).map((one) => computerWords(one, computers, at, reads)),
    ...(computers.length > TOLD ? [words.more(computers.length - TOLD)] : []),
    ...(unreadable ? [words.maybeMore] : computers.length === 0 ? [words.none] : []),
  ];
  return words.page(label, told.join("; "));
}
