/**
 * What a call is told of the page Your computers: which are connected and answer, what the Mate may do
 * on each, and what goes on there, from the view the page itself draws.
 */
import type { ComputersView, ComputerView } from "@t3tools/client-runtime/zerops/computers";

import { appPlainName, computerLevelOf, computerName } from "~/components/zerops/computer.logic";
import { rightPanelKindLabel } from "~/rightPanelKinds";
import { toldText } from "~/zerops/voice/call/callWork";

import type { PictureFor } from "./callPicture";

/** Those told one by one, each on its own line, and what runs on each. */
const TOLD = 4;
const RUNS_TOLD = 3;
const LABEL_CHARS = 40;
/** The voice hears of a run that lasts: each short one would have it told the whole picture again. */
const LASTS_MS = 10_000;
const SYSTEMS = { mac: "Mac", windows: "Windows", linux: "Linux" } as const;

const WORDS = {
  cs: {
    page: (label: string, told: string) => `Jeho počítače, stránka panelu ${label}: ${told}.`,
    several: (label: string, count: number) => `${label}, celkem ${count}`,
    another: (told: string) => `Další jeho počítač: ${told}.`,
    none: "žádný není připojený, připojí ho odtamtud",
    unread: "teď se nedají přečíst",
    maybeMore: "možná jich je víc, všechny se nedají přečíst",
    here: "připojený",
    away: "teď se neozývá (spí, je vypnutý nebo bez spojení)",
    asking: "zjišťuje se, jestli se ozývá",
    may: {
      files: "smíš si s ním jen vyměňovat soubory",
      programs: "smíš používat jeho programy, soubory a účty",
      before: "spouštíš tam programy; co tam smíš, ještě nevybral",
      unknown: "co tam smíš, se nedá přečíst",
    },
    waits:
      "dívat se tam můžeš kdykoli; když u něj pracuje, klikání a psaní čeká, dokud na té stránce nestiskne Let it click now",
    now: "řekl, že tam teď můžeš klikat a psát, i když u něj pracuje",
    apps: {
      on: "vidíš a ovládáš tam aplikace",
      asking: "na aplikace se tam čeká na jeho ano",
      "getting-ready": "aplikace se tam ještě připravují",
      blocked: "aplikacím tam chybí povolení od systému",
    },
    lastSaid: (what: string) => `jak řekl naposledy a mohlo se to změnit: ${what}`,
    stopped: "zastavil tě tam a nic tam nesmíš, dokud tě na té stránce zase nepustí",
    over: "půjčil ti ho na čas a ten skončil, nic nového tam nezačneš, dokud ti ho u toho počítače zase nepůjčí",
    runs: (what: string) => `běží tam ${what}`,
    open: (app: string) => `naposledy jsi tam otevřel aplikaci ${app}`,
  },
  en: {
    page: (label: string, told: string) => `Their computers, the panel's page ${label}: ${told}.`,
    several: (label: string, count: number) => `${label}, ${count} of them`,
    another: (told: string) => `Another of their computers: ${told}.`,
    none: "none is connected, they connect one from there",
    unread: "they can't be read now",
    maybeMore: "there may be more, not all can be read",
    here: "connected",
    away: "does not answer now (asleep, off or without a connection)",
    asking: "whether it answers is being found out",
    may: {
      files: "you may only exchange files with it",
      programs: "you may use its programs, files and accounts",
      before: "you run programs there; what you may do they have not chosen yet",
      unknown: "what you may do there can't be read",
    },
    waits:
      "you can look there at any time; while they use it your clicks and typing wait, until they press Let it click now on that page",
    now: "they said you may click and type there now, also while they use it",
    apps: {
      on: "you see and use apps there",
      asking: "apps wait there for their yes",
      "getting-ready": "apps are still being got ready there",
      blocked: "apps still lack the system's permission there",
    },
    lastSaid: (what: string) => `as it last said, and that may have changed: ${what}`,
    stopped:
      "they stopped you there, and you may do nothing until they let you go on, on that page",
    over: "they lent it to you for a time and that is over: you start nothing there until they lend it again, at that computer",
    runs: (what: string) => `running there: ${what}`,
    open: (app: string) => `the app you opened there last: ${app}`,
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
  const { apps, loan, settingUp, stopped, system } = one.computer;
  const level = computerLevelOf(one.computer);
  // Seeing apps is allowed on top of programs, and holds only once the system lets it.
  const may = level === "apps" ? "programs" : level;
  const asks = apps === "asking" && settingUp === true ? "getting-ready" : apps;
  const runs = one.runs
    .filter(({ startedAt }) => reads === "head" || at - startedAt >= LASTS_MS)
    .slice(0, RUNS_TOLD)
    .map(({ label }) => short(label));
  // A stop and the end of a loan close everything there, whatever was allowed before.
  const allowed =
    stopped !== undefined
      ? words.stopped
      : loan?.over !== undefined
        ? words.over
        : [
            words.may[may],
            ...(level === "files" || level === "unknown" || asks === "none" || asks === "off"
              ? []
              : [words.apps[asks]]),
            ...(one.goAhead !== undefined
              ? [words.now]
              : asks === "on" && one.takesGoAhead === true
                ? [words.waits]
                : []),
          ].join(", ");
  return [
    `"${short(computerName(one, all))}" (${SYSTEMS[system]})`,
    words[one.presence],
    // They may have taken some of it back at that computer since it was last heard.
    one.presence === "here" ? allowed : words.lastSaid(allowed),
    ...(runs.length === 0 ? [] : [words.runs(runs.join(", "))]),
    ...(one.app === undefined ? [] : [words.open(short(appPlainName(one.app)))]),
  ].join(", ");
}

/** A line for each, those that answer first; none while the page is not offered or the Mate has not said yet. */
export function computersLines(
  view: ComputersView | "unavailable" | undefined,
  at: number,
  reads: PictureFor,
): ReadonlyArray<string> {
  if (view === undefined) return [];
  const words = WORDS[reads === "cs" ? "cs" : "en"];
  const label = rightPanelKindLabel("computer") ?? "";
  if (view === "unavailable") return [words.page(label, words.unread)];
  const { computers, unreadable } = view;
  const [first, ...others] = [
    ...computers.filter(({ presence }) => presence === "here"),
    ...computers.filter(({ presence }) => presence !== "here"),
  ]
    .slice(0, TOLD)
    .map((one) => computerWords(one, computers, at, reads));
  if (first === undefined) return [words.page(label, unreadable ? words.unread : words.none)];
  return [
    words.page(
      computers.length > 1 ? words.several(label, computers.length) : label,
      unreadable ? `${first}; ${words.maybeMore}` : first,
    ),
    ...others.map(words.another),
  ];
}
