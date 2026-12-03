/**
 * Every state of Merging and releasing in project Settings, for the project
 * automation harness (`/design-project-automation.html?merging=<state>`). Made-up people only.
 *
 * `?merging=` takes `all` (every state, one under another) or one of `everyone`, `limited`,
 * `saving`, `refused`, `member`, `member-everyone`, `member-unseen`, `reading`, `left`,
 * `open-main`, `open-main-permission`. A state an Owner or Admin can edit is
 * interactive: the choices and the picker use the same controls as project Settings.
 *
 * Fixtures only. Nothing here ships.
 */
import type { MergersPeople } from "@t3tools/client-runtime/data";
import type { ZeropsOrganizationMember } from "@t3tools/client-runtime/zerops";
import {
  draftModeLiterals,
  newWorkStartLiteral,
} from "@t3tools/client-runtime/zerops/__fixtures__/draftModes";
import { draftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import type { HqApplicationModes } from "@t3tools/shared/hqModes";
import { useState } from "react";

import { ProjectMergingView } from "~/components/zerops/projectMerging/ProjectMerging";
import { openMains, type OpenMain } from "~/components/zerops/projectMerging/projectMerging.logic";

import type { MergingPress } from "~/zerops/useAppMergers";
import { Page } from "~/components/ui/page";
import { SectionHeader } from "~/components/ui/section";

const nothing = () => {};

const member = (id: string, fullName: string, roleCode: string): ZeropsOrganizationMember => ({
  id: `cu-${id}`,
  status: "ACTIVE",
  roleCode,
  user: { id: `u-${id}`, fullName },
});

const MEMBERS = [
  member("mira", "Mira Osei", "OWNER"),
  member("teo", "Teo Hartmann", "ADMIN"),
  member("ada", "Ada Keller", "BASIC_USER"),
  member("sam", "Sam Rivers", "BASIC_USER"),
  member("lee", "Lee Park", "NO_ACCESS"),
  member("noor", "Noor Tan", "READ_ONLY"),
  member("kim", "Kim Lund", "NO_ACCESS"),
];

const TWO_NAMED: MergersPeople = ["u-ada", "u-sam"];
const MODE_NAMES: Readonly<Record<string, string>> = {
  "u-ada": "Ada K.",
  "u-sam": "Sam R.",
  owner: "The Owner",
};

/** A repository on GitHub through the organization's app, as GitHub's rules on its main stand. */
const onGithub = (governance: "no_ruleset" | "permission_not_approved") =>
  openMains(
    [
      {
        name: "tea-shop",
        remote: {
          url: "https://github.com/acme/tea-shop.git",
          repositoryId: "7",
          keptAt: "2026-10-17T09:00:00Z",
          keptBy: "Mira Osei",
          expiresAt: null,
          invalidSince: null,
          via: "app",
          githubAppId: 123456,
        },
      },
    ],
    { "tea-shop": { kind: "read", governance } },
  );

interface MergingState {
  readonly title: string;
  /** Who merges as HQ holds it. */
  readonly current: MergersPeople;
  readonly editable: boolean | undefined;
  readonly press?: MergingPress;
  readonly reading?: boolean;
  /** Zerops does not let this person read the organization's people (a guest). */
  readonly unseen?: boolean;
  /** The project's repositories whose main is open on GitHub. */
  readonly open?: ReadonlyArray<OpenMain>;
  readonly modes?: HqApplicationModes;
}

const MERGING_STATES = {
  everyone: {
    title: "Everyone working here can merge and release — an Owner or Admin",
    current: null,
    editable: true,
  },
  limited: {
    title: "Limited, two people named — an Owner or Admin",
    current: TWO_NAMED,
    editable: true,
    modes: { ...draftModeLiterals.all, newWorkStart: newWorkStartLiteral },
  },
  saving: {
    title: "Applying Everyone",
    current: TWO_NAMED,
    editable: true,
    press: { kind: "applying" },
  },
  refused: {
    title: "HQ refused: someone picked left the organization",
    current: ["u-ada", "u-ines"],
    editable: true,
    press: {
      kind: "refused",
      choice: "limited",
      words:
        "Someone you picked is no longer an active member of this organization. Uncheck them and try again.",
    },
  },
  member: {
    title: "A member reads it",
    current: TWO_NAMED,
    editable: false,
  },
  "member-everyone": {
    title: "A member reads it — nothing limited",
    current: null,
    editable: false,
  },
  "member-unseen": {
    title: "A guest reads it — Zerops does not show them the organization's people",
    current: TWO_NAMED,
    editable: false,
    unseen: true,
  },
  reading: {
    title: "Limited, the organization's people still being read",
    current: TWO_NAMED,
    editable: true,
    reading: true,
  },
  left: {
    title: "Someone named is no longer in the organization",
    current: ["u-ada", "u-ines"],
    editable: true,
  },
  "open-main": {
    title: "Limited, and GitHub's main has no ruleset: a Mate can still push to it",
    current: TWO_NAMED,
    editable: true,
    open: onGithub("no_ruleset"),
  },
  "open-main-permission": {
    title: "Limited, and Mate's GitHub app cannot approve merges yet",
    current: TWO_NAMED,
    editable: true,
    open: onGithub("permission_not_approved"),
  },
} satisfies Readonly<Record<string, MergingState>>;

const MODE_STATES = {
  "G-modes": {
    title: "Draft modes",
    current: null,
    editable: true,
    modes: draftModeLiterals.all,
  },
  "G-modes-limited": {
    title: "Draft modes, merge rights limited",
    current: TWO_NAMED,
    editable: false,
    modes: draftModeLiterals.limited,
  },
  "G-modes-off": {
    title: "Draft modes, automatic steps off",
    current: null,
    editable: false,
    modes: draftModeLiterals.off,
  },
  "G-lower": {
    title: "Lower a mode while merges wait",
    current: null,
    editable: true,
    modes: draftModeLiterals.waiting,
  },
  "G-switch": {
    title: "Automatic steps",
    current: null,
    editable: true,
    modes: draftModeLiterals.off,
  },
  "G-base": {
    title: "Where new work starts",
    current: null,
    editable: true,
    modes: { ...draftModeLiterals.all, newWorkStart: newWorkStartLiteral },
  },
} satisfies Readonly<Record<string, MergingState>>;

type ModeStateName = keyof typeof MODE_STATES;
export const isModeState = (name: string): name is ModeStateName =>
  Object.hasOwn(MODE_STATES, name);

type MergingStateName = keyof typeof MERGING_STATES;

export const isMergingState = (name: string): name is MergingStateName =>
  Object.hasOwn(MERGING_STATES, name);

/** The actual settings section with a local receipt where the fixture can be edited. */
function MergingBody({ state }: { readonly state: MergingState }) {
  const [current, setCurrent] = useState(state.current);
  const modes = draftModeRows(
    state.modes?.draftMode,
    state.modes?.automaticSteps,
    state.modes?.newWorkStart,
  );
  const unknown = state.reading === true || state.unseen === true;
  return (
    <ProjectMergingView
      apply={async (people) => {
        setCurrent(people);
        return true;
      }}
      current={current}
      editable={state.editable}
      members={{
        fact: unknown
          ? { kind: "unknown" }
          : {
              kind: "known",
              value: MEMBERS,
              scope: "zerops:studio:members:studio",
              revision: { kind: "zerops", version: 1 },
            },
        members: unknown ? [] : MEMBERS,
        status: state.unseen ? "failed" : state.reading ? "loading" : "ready",
        refused: state.unseen ?? false,
      }}
      modes={{
        rows: modes,
        controls: {
          blocked: false,
          choose: nothing,
          setAutomatic: nothing,
          setNewWorkStart: nothing,
        },
      }}
      nameOf={(id) => MODE_NAMES[id]}
      open={state.open}
      press={state.press ?? { kind: "idle" }}
    />
  );
}

/** One state of Merging and releasing. */
function MergingStatePanel({ name }: { readonly name: MergingStateName | ModeStateName }) {
  const modes = isModeState(name);
  const state: MergingState = modes ? MODE_STATES[name] : MERGING_STATES[name];
  return (
    <section
      className="grid content-start gap-3"
      data-merging-state={name}
      data-kit-state={modes ? `project-automation/${name}` : undefined}
    >
      <SectionHeader title={state.title} />
      <MergingBody state={state} />
    </section>
  );
}

/** `?merging=all`, or one state by its name. */
export function MergingHarness({ show }: { readonly show: string }) {
  const names =
    isMergingState(show) || isModeState(show)
      ? [show]
      : (Object.keys(MERGING_STATES) as ReadonlyArray<MergingStateName>);
  return (
    <div className="grid min-h-dvh grid-cols-[435px_minmax(0,1fr)] bg-background text-foreground max-md:grid-cols-1">
      <div aria-hidden="true" className="bg-sidebar max-md:hidden" />
      <Page>
        {names.map((name) => (
          <MergingStatePanel key={name} name={name} />
        ))}
      </Page>
    </div>
  );
}
