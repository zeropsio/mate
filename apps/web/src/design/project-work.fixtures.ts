/**
 * Each record's Dev work as `devWork` answers it (`DevWorkRead`): the projects production showed on
 * 2026-12-09 (Mate s.r.o.: Kanboard, Mate Web, xyz, Nebius Demo, Noibit, ZIT; KRLS: p2-red, p2-team,
 * p2-empty), rewritten as the answer's own type. Flows import these; none computes an answer.
 */
import type {
  DevDraft,
  DevWorkMate,
  DevPreview,
  DevWorkRead,
} from "@t3tools/client-runtime/data/devWork";

const mate = (projectId: string, name: string, tint: string, shape: string): DevWorkMate => ({
  projectId,
  name,
  face: { tint, shape } as DevWorkMate["face"],
});

const draft = (
  owner: DevWorkMate,
  number: number,
  title: string,
  state: DevDraft["state"],
  host?: string,
): DevDraft => ({
  key: `app#${String(number)}`,
  mate: owner,
  number,
  title,
  state,
  host: host === undefined ? { kind: "none" } : { kind: "open", host, url: `https://${host}` },
});

const preview = (owner: DevWorkMate, runs: string, host: string, part?: string): DevPreview => ({
  key: host,
  mate: owner,
  part,
  runs,
  host,
  url: `https://${host}`,
});

const NONE_TOGETHER: DevWorkRead["together"] = { state: undefined, noAddress: false };

const KANBOARD_TAM = mate("kanboard-tam", "Tam", "sky", "squircle");

const kanboard: DevWorkRead = {
  line: "1 Mate · 1 Draft open",
  drafts: [
    draft(
      KANBOARD_TAM,
      4,
      "Redesign the Kanban board",
      { word: "Ready to try", tone: "info", moving: false },
      "kanboardpool-318e-4003.prg1.zerops.app",
    ),
  ],
  started: [],
  previews: [
    preview(
      KANBOARD_TAM,
      "Redesign the Kanban board · version 1 · accepted Dec 2",
      "kanboardstage-318e-4001.prg1.zerops.app",
    ),
  ],
  together: NONE_TOGETHER,
};
const MATEWEB_BEX = mate("mateweb-bex", "Bex", "coral", "pentagon");
const MATEWEB_R2_D2 = mate("mateweb-r2-d2", "R2-D2", "sky", "squircle");
const MATEWEB_FIA = mate("mateweb-fia", "Fia", "sky", "gem");
const MATEWEB_FLO = mate("mateweb-flo", "Flo", "coral", "pentagon");
const MATEWEB_UXUI = mate("mateweb-uxui", "Uxui", "olive", "clover");

const mateweb: DevWorkRead = {
  line: "6 Mates · 2 Drafts open",
  drafts: [
    draft(MATEWEB_BEX, 86, "Project page: Publishing, Previews, Mates and Access redesign", {
      word: "Clashes with main",
      tone: "danger",
      moving: false,
    }),
    draft(
      MATEWEB_R2_D2,
      69,
      "Design kit pages scroll; the kit shows a two-paragraph thought",
      { word: "No longer builds on main", tone: "warning", moving: false },
      "webpool-3b62-5742.prg1.zerops.app",
    ),
  ],
  started: [],
  previews: [
    preview(
      MATEWEB_BEX,
      "Project page: Publishing, Previews, Mates and Access redesign · version 5 · accepted Dec 1",
      "webstage-3b1f.prg1.zerops.app",
    ),
    preview(
      MATEWEB_FIA,
      "Live browser take stops flashing between frames · version 1 · accepted Dec 3",
      "webstage-3860.prg1.zerops.app",
    ),
    preview(
      MATEWEB_FLO,
      "Watched conversation's last messages no longer fade under its footer · version 1 · accepted Dec 3",
      "webstage-3c20.prg1.zerops.app",
    ),
    preview(MATEWEB_UXUI, "main as first built", "webstage-3b21.prg1.zerops.app"),
  ],
  together: { state: undefined, noAddress: false },
};
const XYZ_TOBY = mate("xyz-toby", "Toby", "amber", "hexagon");
const XYZ_LUX = mate("xyz-lux", "Lux", "violet", "flower");
const XYZ_GAEL = mate("xyz-gael", "Gael", "rose", "seal");

const xyz: DevWorkRead = {
  line: "3 Mates · No Draft open",
  drafts: [],
  started: [],
  previews: [
    preview(XYZ_TOBY, "main as first built", "appstage-2fec-3000.prg1.zerops.app"),
    preview(XYZ_LUX, "main as first built", "appstage-385c-3000.prg1.zerops.app"),
    preview(XYZ_GAEL, "main as first built", "appstage-3861-3000.prg1.zerops.app"),
  ],
  together: NONE_TOGETHER,
};
const NEBIUS_MIRA = mate("nebius-mira", "Mira", "sand", "flower");
const NEBIUS_INES = mate("nebius-ines", "Ines", "amber", "seal");
const NEBIUS_RAYA = mate("nebius-raya", "Raya", "olive", "clover");

const nebius: DevWorkRead = {
  line: "3 Mates · 6 Drafts open",
  drafts: [
    draft(NEBIUS_INES, 23, "Store each tea's caffeine level with the tea's data", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NEBIUS_INES, 21, "Show how much is left as a bar under each tea", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NEBIUS_INES, 19, "Remember Hide sold out between visits", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NEBIUS_INES, 18, "Show the price per cup next to the price per 100 g", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NEBIUS_RAYA, 22, "Add a Back to top link at the end of the tea list", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NEBIUS_RAYA, 20, "Let shoppers sort the tea list by price", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
  ],
  started: [],
  previews: [
    preview(NEBIUS_MIRA, "main as first built", "appstage-29f-3000.ny1.zerops.app"),
    preview(
      NEBIUS_INES,
      "A caffeine level for every tea, carried with its data · version 1 · accepted Dec 1",
      "appstage-31a3-3000.prg1.zerops.app",
    ),
    preview(
      NEBIUS_RAYA,
      "Back to top link at the end of the tea list · version 1 · accepted Dec 1",
      "appstage-2ff8-3000.prg1.zerops.app",
    ),
  ],
  together: {
    state: { word: "none can merge: GitHub disconnected", tone: "danger", moving: false },
    noAddress: true,
  },
};
const ZIT_THEO = mate("zit-theo", "Theo", "violet", "gem");

const zit: DevWorkRead = {
  line: "1 Mate · No Draft open",
  drafts: [],
  started: [],
  previews: [
    preview(ZIT_THEO, "main as first built", "weatherstage-2ff3-3000.prg1.zerops.app", "weather"),
    preview(ZIT_THEO, "main as first built", "zitstage-2ff3.prg1.zerops.app", "zit"),
  ],
  together: NONE_TOGETHER,
};

const p2red: DevWorkRead = {
  line: "1 Mate · No Draft open",
  drafts: [],
  started: [],
  previews: [],
  together: NONE_TOGETHER,
};
const P2TEAM_DISPO = mate("p2team-dispo", "Dispo", "violet", "gem");
const P2TEAM_AUTO = mate("p2team-auto", "Auto", "amber", "squircle");

const p2team: DevWorkRead = {
  line: "4 Mates · 2 Drafts open",
  drafts: [
    draft(P2TEAM_DISPO, 7, "Add the FAQ page", {
      word: "Waits for Dispo",
      tone: "info",
      moving: true,
    }),
    draft(P2TEAM_AUTO, 1, "Add a footer with the year", {
      word: "Failed",
      tone: "danger",
      moving: false,
    }),
  ],
  started: [],
  previews: [],
  together: { state: undefined, noAddress: true },
};

const p2empty: DevWorkRead = {
  line: "No Mates yet",
  drafts: [],
  started: [],
  previews: [],
  together: NONE_TOGETHER,
};
const NOIBIT_EMIL = mate("noibit-emil", "Emil", "rose", "pentagon");
const NOIBIT_SKKL = mate("noibit-skkl", "SKKL", "slate", "hexagon");

const noibit: DevWorkRead = {
  line: "2 Mates · 3 Drafts open",
  drafts: [
    draft(
      NOIBIT_EMIL,
      11,
      "Home page for production: no tweak panel, no SCROLL in the last beat",
      { word: "Ready to try", tone: "info", moving: false },
      "webpool-3dad-4003.prg1.zerops.app",
    ),
    draft(
      NOIBIT_EMIL,
      10,
      "Scene 1: the final look",
      { word: "Ready to try", tone: "info", moving: false },
      "webpool-3dad-4002.prg1.zerops.app",
    ),
    draft(
      NOIBIT_EMIL,
      9,
      "Defensive security page: one block at a time, the bar from the start, Certified staff",
      { word: "Ready to try", tone: "info", moving: false },
    ),
  ],
  started: [],
  previews: [
    preview(NOIBIT_EMIL, "main as first built", "webstage-3dad-3000.prg1.zerops.app"),
    preview(
      NOIBIT_SKKL,
      "Petr's answers on the scene 1 brief · version 1 · accepted Dec 4",
      "appstage-328a.prg1.zerops.app",
      "app",
    ),
    preview(NOIBIT_SKKL, "version 1", "deckstage-328a-3000.prg1.zerops.app", "deck"),
    preview(
      NOIBIT_SKKL,
      "Previs tweaks 3: motion curves in the timeline, selected row lit · version 1 · accepted Dec 3",
      "previsstage-328a-3000.prg1.zerops.app",
      "previs",
    ),
    preview(
      NOIBIT_SKKL,
      "Home page film, round 3: lines on the blocks no longer flicker · version 1 · accepted Nov 30",
      "webstage-328a-3000.prg1.zerops.app",
      "web",
    ),
  ],
  together: { state: { word: "all ready to try", tone: "info", moving: false }, noAddress: false },
};

export const devWorkFixtures = {
  kanboard,
  mateweb,
  xyz,
  nebius,
  zit,
  p2red,
  p2team,
  p2empty,
  noibit,
} as const satisfies Readonly<Record<string, DevWorkRead>>;

export type DevWorkRecord = keyof typeof devWorkFixtures;
