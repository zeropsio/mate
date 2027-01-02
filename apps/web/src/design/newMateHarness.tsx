/**
 * The New Mate dialog, open over an empty page, in each of its states.
 *
 * Served by the dev server at `/design-newmate.html` (`?theme=dark`,
 * `?state=<id>`: `recipe` — the group repo read, a tier on main; `reading` —
 * the repo still being read; `none` — no recipe merged on main; `stage` — the
 * stage form, which keeps its own fields; `&name=<name>` proposes another
 * name; `&resolves=none` has a `reading` repo find no recipe; and the project
 * taking no Mate (`newMateDoor`): `waiting` — the recipe in Fen's change, `writer` — Fen still to
 * write it, `mates` — one of three to, `unreadable` — the read failed; `&resolves=<one of them>`
 * has a `reading` repo shut the door, to watch nothing move). *Shuffle* rolls another face and
 * name; *More settings* opens the persona and who can work with it. A press on
 * Add gives way to the new Mate's page at once, the steps this tab runs advancing under its copy
 * (`pressPage.tsx`, `&fail=` stops one). Open it at the owner's 1786 × 1000. The account holds three Mates —
 * Fen, Ada and Nova — so the proposed face walks past the tints they wear.
 * `window.__newMateHarness.read()` answers the recipe the moment it is asked
 * to, so a press made while it was being read can be watched going through.
 *
 * `&automated=set` opens it on automated Mates, `&automated=missing` with the organization holding
 * no API key for them yet: a key saved there (`&refuses=key`: HQ refuses it) turns it to them
 * (`&admin=no`: to one who can't set it); `&sources=none` a project with no source of tasks yet, `five` with many,
 * `withheld` with some refused to the viewer, `reading` while they are read, `late` named a second
 * after; `&project=<name>` names the project.
 *
 * `&unverified=<n>` says Zerops' project limit under Add, for an unverified organization holding n
 * projects (`ZeropsCreditForecast`).
 *
 * Fixtures only. Nothing here ships — `design-newmate.html` is not
 * `index.html`, and no route imports this module.
 */
import type { OrgAiKeysRead } from "@t3tools/client-runtime/data";
import { newMateTint } from "@t3tools/client-runtime/zerops";
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import { automatedKeyState } from "~/zerops/automatedMate.logic";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { AddAutomatedMatesForm, NoAutomatedKey } from "~/components/zerops/AddAutomatedMatesForm";
import {
  automatedMatesTitle,
  type AutomatedSources,
} from "~/components/zerops/addAutomatedMates.logic";
import { ZeropsEnvironmentCreationDialog } from "~/components/zerops/ZeropsEnvironmentCreationDialog";
import { CreditForecastLine } from "~/components/zerops/ZeropsCreditForecast";
import { newMateDoor } from "@t3tools/client-runtime/zerops/newMateDoor";
import "../index.css";

import { HarnessAccess } from "./accessFixtures";
import { beginHarnessPress, HarnessPressPage } from "./pressPage";

const params = new URLSearchParams(location.search);
const STATE = params.get("state") ?? "recipe";
const NAME = params.get("name") ?? "Quinn";
const PROJECT = params.get("project") ?? "Acme Docs";
const AUTOMATED = params.get("automated");
const UNVERIFIED = params.get("unverified");
/** Automated Mates: whether the organization holds their key, and whether the viewer may set it. */
const NO_KEY = AUTOMATED === "missing";
const SETS_KEY = params.get("admin") !== "no";
const SOURCES_SHOWN = params.get("sources");
const NAMED: AutomatedSources = {
  kind: "named",
  words:
    SOURCES_SHOWN === "five"
      ? "The Board, GitHub issues, #customer-support, #bugs on Discord, 2 webhooks and 3 schedules"
      : "The Board, GitHub issues and #support",
};
/** `&sources=late` reads them for a second, then names them: nothing under the line moves. */
const SOURCES: AutomatedSources =
  SOURCES_SHOWN === "none"
    ? { kind: "none" }
    : SOURCES_SHOWN === "withheld"
      ? { kind: "withheld" }
      : SOURCES_SHOWN === "reading" || SOURCES_SHOWN === "late"
        ? { kind: "reading" }
        : NAMED;
/** What the repo holds once read: its recipe, or none. */
const RESOLVES = STATE === "none" || params.get("resolves") === "none" ? "none" : "recipe";

const TIER = {
  kind: "tier" as const,
  revision: "a".repeat(40),
  tierFacts: {
    corePackage: "LIGHT",
    services: [{ hostname: "app", type: "", role: "empty", available: false, copies: 1 }],
  } as const,
  tier: "mate" as const,
  yaml: "services:\n  - hostname: app\n    startWithoutCode: true\n",
};

function mate(bot: string): ZeropsCandidate {
  const id = `acme-docs-${bot.toLowerCase()}`;
  return {
    key: `${id}:zcp`,
    group: "ready",
    project: {
      id,
      name: bot,
      status: "ACTIVE",
      tagList: ["mate"],
      hq: { appId: "acme", appName: PROJECT, kind: "mate", mate: { face: "" } },
    },
    service: { id: "zcp", name: "zcp", status: "ACTIVE" },
  };
}

const MATES = [mate("Fen"), mate("Ada"), mate("Nova")];
const REFUSED_KEY = "Nebius Token Factory didn't accept this key.";
/** What the die rolls, in turn: never the name it was rolled from. */
const ROLLS = ["Wren", "Milo", "Iris"];
const TAKEN = ["Acme Docs - Fen", "Acme Docs - Ada", "Acme Docs - Nova", "Acme Docs - stage"];

/** The project taking no Mate, as the door says it for each. */
const FEN = { projectId: "acme-docs-fen", name: "Fen" };
const door = (input: Partial<Parameters<typeof newMateDoor>[0]>) =>
  newMateDoor({
    groupName: PROJECT,
    recipe: "absent",
    mates: [FEN],
    change: undefined,
    rereading: false,
    ...input,
  });
const SHUT: Readonly<Record<string, ReturnType<typeof newMateDoor>>> = {
  waiting: door({ change: { number: 11, mate: "Fen" } }),
  writer: door({}),
  mates: door({
    mates: [
      FEN,
      { projectId: "acme-docs-ada", name: "Ada" },
      { projectId: "acme-docs-nova", name: "Nova" },
    ],
  }),
  unreadable: door({ recipe: "unreadable" }),
  "too-large": door({ recipe: "too_large" }),
};
const SHUTS = SHUT[STATE] ?? SHUT[params.get("resolves") ?? ""];

declare global {
  interface Window {
    __newMateHarness?: { readonly read: () => void; readonly created: ReadonlyArray<unknown> };
  }
}

const created: Array<unknown> = [];

function Harness() {
  const [open, setOpen] = useState(true);
  const [keys, setKeys] = useState<OrgAiKeysRead>({
    keys: {
      state: "known",
      keys: NO_KEY ? [] : [{ provider: "nebius", set: true, setAt: "", setBy: "" }],
      stale: false,
    },
    action: { kind: "idle" },
  });
  const noKey = automatedKeyState(keys.keys) === "missing";
  const setKey = (provider: string) => {
    setKeys((now) => ({ ...now, action: { kind: "working", verb: "set", provider } }));
    setTimeout(() => {
      setKeys((now) =>
        params.get("refuses") === "key"
          ? { ...now, action: { kind: "failed", verb: "set", provider, words: REFUSED_KEY } }
          : {
              keys: {
                state: "known",
                keys: [{ provider, set: true, setAt: "", setBy: "" }],
                stale: false,
              },
              action: { kind: "done", verb: "set", provider },
            },
      );
    }, 300);
  };
  const [sources, setSources] = useState(SOURCES);
  useEffect(() => {
    if (SOURCES_SHOWN !== "late") return;
    const timer = setTimeout(() => setSources(NAMED), 1000);
    return () => clearTimeout(timer);
  }, []);
  const [read, setRead] = useState(STATE !== "reading");
  // Add pressed: the dialog gives way to the new Mate's page, at once.
  const [page, setPage] = useState<string | null>(null);
  const [landed, setLanded] = useState<string | null>(null);
  useEffect(() => {
    window.__newMateHarness = {
      read: () => {
        setRead(true);
      },
      created,
    };
  }, []);
  const loaded = read && RESOLVES === "recipe" && SHUTS === undefined;
  if (page !== null) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <HarnessPressPage birthId={page} />
      </div>
    );
  }
  if (landed !== null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <p className="text-body text-muted-foreground" data-harness-landed>
          Arrived at {landed}
        </p>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-background text-foreground">
      <ZeropsEnvironmentCreationDialog
        access={(held, mate = "") => (
          <HarnessAccess
            addLabel="Add people to this Mate"
            held={held}
            label={`Who can work with ${mate.length === 0 ? "this Mate" : mate}`}
          />
        )}
        automated={
          AUTOMATED === null
            ? undefined
            : {
                title: automatedMatesTitle(PROJECT, noKey),
                at: noKey ? "key" : "mates",
                form: noKey ? (
                  <NoAutomatedKey
                    keys={
                      SETS_KEY
                        ? { provider: OPENCODE_KEY_PROVIDERS[0]!, read: keys, onSet: setKey }
                        : undefined
                    }
                  />
                ) : (
                  <AddAutomatedMatesForm
                    groupName={PROJECT}
                    limits={{
                      minutes: 60,
                      costUsd: 3,
                      monthlyBudgetUsd: 50,
                      spentThisMonthUsd: 6,
                      model: "nebius/zai-org/GLM-5.3",
                    }}
                    onCreate={(choice) => {
                      created.push(choice);
                      setOpen(false);
                    }}
                    propose={(names) => ROLLS.find((roll) => !names.includes(roll)) ?? "Juno"}
                    sources={sources}
                    takenBotNames={{ names: TAKEN, complete: true }}
                    tier={loaded ? TIER : undefined}
                    tierLoading={!read}
                    tintFor={(name) => newMateTint(MATES, name)}
                  />
                ),
              }
        }
        closed={read && SHUTS?.kind === "closed" ? SHUTS : undefined}
        defaultName={NAME}
        defaultTintFor={(name) => newMateTint(MATES, name)}
        forecast={
          // As the projection answers: only at the limit (`creditForecast`).
          UNVERIFIED === null || Number(UNVERIFIED) < 2 ? undefined : (
            <CreditForecastLine
              forecast={{ projects: Number(UNVERIFIED), limit: 2 }}
              organizationId="acme-org"
            />
          )
        }
        groupName={PROJECT}
        // As the app's host: Add lands on the new Mate's page, which takes the focus.
        landsElsewhere
        onCancel={() => setOpen(false)}
        onCreate={(choice) => {
          created.push(choice);
          setPage(
            beginHarnessPress({
              flow: "add",
              project: PROJECT,
              botName: choice.name,
            }),
          );
        }}
        onDoorAction={(action) => {
          if (action.kind === "retry") return;
          setLanded(
            action.kind === "change"
              ? `/change/acme/group/${String(action.number)}`
              : `/mate/${action.projectId}`,
          );
        }}
        onOpenChange={setOpen}
        open={open}
        proposeAnotherName={(current) => ROLLS.find((name) => name !== current) ?? current}
        takenBotNames={{ names: ["Fen", "Ada", "Nova"], complete: true }}
        tier={loaded ? TIER : undefined}
        recipe={!read ? "reading" : loaded ? "present" : "absent"}
      />
    </div>
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
