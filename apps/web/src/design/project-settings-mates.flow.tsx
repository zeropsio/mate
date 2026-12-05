import {
  MateDoor,
  MatePlatformButton,
  MatesBack,
  MatesView,
  SettingsMateRow,
  type ConfigurationSection,
  type MatesViewProps,
} from "~/components/settingsNext/mates/MatesView";
import { ValuesDoor, ValuesVault } from "~/components/settingsNext/values/ValuesVault";
import { Button } from "~/components/ui/button";

import { defineFlow } from "./mount";
import states from "./project-settings-mates.states";

const theo = { tint: "sky", state: "idle" } as const;
const press = (label: string, disabled = false) => (
  <Button size="sm" variant="secondary" disabled={disabled}>
    {label}
  </Button>
);
const nav = <Button variant="bare" render={<a href="?state=running" />} />;
const access = (
  <Button variant="bare" render={<a href="/design-settings-access.html?state=reader" />} />
);
const back = <MatesBack render={<a href="?state=list" />} />;
const valuesRow = (name: string) => ({
  title: "Values",
  element: (
    <ValuesDoor name={name} title="Values">
      <ValuesVault
        actor="mate"
        who={{ kind: "mate", name, tint: theo.tint }}
        view={{ status: "unread", complete: false, scopes: [], notLive: [] }}
        pending={new Map()}
        restarting={new Set()}
        impactOf={() => ({ restart: [], unread: false, literal: [] })}
        onWrite={async () => ({ ok: false, code: null, message: null })}
        onRestart={async () => {}}
      />
    </ValuesDoor>
  ),
});
const mainSections: ReadonlyArray<ConfigurationSection> = [
  {
    id: "agents",
    title: "Agents",
    rows: [
      { title: "Claude Code", line: "Signed in by Karel" },
      { title: "Codex", line: "Signed in by Karel" },
      { title: "Models and usage", link: nav },
    ],
  },
  {
    id: "mate",
    title: "Theo",
    rows: [
      {
        title: "Name and face",
        control: (
          <div className="flex flex-wrap gap-2">
            {press("Rename Mate")}
            {press("Change face")}
          </div>
        ),
      },
      { title: "Persona", link: nav },
      { title: "Tools", link: nav },
      valuesRow("Theo"),
    ],
  },
  {
    id: "workspace",
    title: "Workspace",
    rows: [
      { title: "Addresses", line: "2 open to the web", link: nav },
      {
        title: "Open in Platform",
        line: "2 services",
        control: <MatePlatformButton href="?state=running" />,
      },
    ],
  },
  {
    id: "access",
    title: "Access",
    rows: [
      { title: "Who reaches Theo", line: "You can write", link: access },
      { title: "Hand over this Mate", link: nav },
      { title: "Change project or role", link: nav },
      { title: "Delete Theo…", link: nav, destructive: true },
    ],
  },
];
const detail = {
  kind: "detail",
  name: "Theo",
  back,
  face: theo,
  line: "Running · Yours · Server v0.1.364",
  lifecycle: (
    <>
      {press("Restart")}
      {press("Stop")}
    </>
  ),
  sections: mainSections,
} as const satisfies MatesViewProps;
const add = (
  <>
    <MateDoor label="Add automated Mates" onSelect={() => {}} />
    <MateDoor label="Add a Mate" onSelect={() => {}} />
  </>
);

const show = (reading: MatesViewProps) => ({ reading });

export default defineFlow<
  (typeof states.states)[number],
  ReturnType<typeof show>,
  MatesViewProps["kind"]
>(states, {
  view: ({ reading }) => <MatesView {...reading} />,
  frame: "page",
  states: {
    list: show({
      kind: "list",
      rows: (
        <>
          <SettingsMateRow
            name="Theo"
            face={theo}
            line="Yours · Claude Code and Codex signed in · v0.1.364"
            render={nav}
          />
          <SettingsMateRow
            name="Fern"
            face={{ tint: "olive", state: "idle" }}
            line="Automated · Organization key"
            render={<a href="?state=automated" />}
          />
          <SettingsMateRow
            name="Fen"
            face={{ tint: "violet", state: "idle" }}
            line="Pepa’s · Read access"
            render={<a href="?state=read-only" />}
          />
        </>
      ),
      doorway: add,
    }),
    coming: show({
      kind: "list",
      rows: (
        <SettingsMateRow
          name="Theo"
          face={{ tint: "sky", state: "waking" }}
          line="Setting up Mate"
          render={nav}
        />
      ),
      doorway: add,
    }),
    empty: show({
      kind: "list",
      message: "No Mates in this project yet.",
      rows: null,
      doorway: add,
    }),
    reading: show({ kind: "loading" }),
    "hq-unavailable": show({ kind: "failure", cause: "HQ couldn’t read the Mates list." }),
    running: show(detail),
    "update-offered": show({
      ...detail,
      lifecycle: (
        <>
          {detail.lifecycle}
          {press("Update to 0.1.365")}
        </>
      ),
    }),
    restarting: show({ ...detail, line: "Restarting… · Yours", lifecycle: press("Restart", true) }),
    "restart-failed": show({
      ...detail,
      line: "Restart failed · Yours",
      trouble: "Zerops couldn’t restart Theo’s container.",
    }),
    stopped: show({
      ...detail,
      line: "Stopped · Yours · Server v0.1.364",
      lifecycle: press("Start"),
    }),
    "sign-in-needed": show({
      ...detail,
      sections: [
        {
          id: "agents",
          title: "Agents",
          rows: [
            { title: "Claude Code", line: "Not signed in", control: press("Sign in") },
            { title: "Models and usage", link: nav },
          ],
        },
        ...mainSections.slice(1),
      ],
    }),
    "read-only": show({
      ...detail,
      name: "Fen",
      face: { tint: "violet", state: "idle" },
      line: "Running · Pepa’s",
      lifecycle: undefined,
      sections: [
        ...mainSections.slice(0, -1).map((section) => ({
          ...section,
          title: section.id === "mate" ? "Fen" : section.title,
          rows: section.rows.map(({ title, line }) => ({ title, line })),
        })),
        {
          id: "access",
          title: "Access",
          rows: [{ title: "Who reaches Fen", line: "You can read" }],
        },
      ],
    }),
    automated: show({
      ...detail,
      name: "Fern",
      face: { tint: "olive", state: "idle" },
      line: "Running · Automated · Server v0.1.364",
      sections: [
        { id: "agents", title: "Agents", rows: [{ title: "Organization key", link: nav }] },
        ...mainSections.slice(1).map((section) => ({
          ...section,
          title: section.id === "mate" ? "Fern" : section.title,
          rows: section.rows.map((row) =>
            row.title === "Values"
              ? valuesRow("Fern")
              : { ...row, title: row.title.replace("Theo", "Fern") },
          ),
        })),
      ],
    }),
    "deletion-stopped": show({
      ...detail,
      line: "Deleting stopped · Sign in again to continue",
      lifecycle: (
        <div className="flex flex-wrap gap-2">
          {press("Continue deletion")}
          {press("End deletion")}
        </div>
      ),
      sections: [],
    }),
  },
});
