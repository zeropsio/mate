/**
 * Each record's Dev work as `devWork` answers it (`DevWorkRead`): made-up projects of two
 * organizations (one holding Kanboard, Mate Web, xyz, Nursery Demo, Mosaic, Wiki; the other p2-red,
 * p2-team, p2-empty), written as the answer's own type. Flows import these; none computes an answer.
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
      "kanboardpool-4e87-4003.prg1.zerops.app",
    ),
  ],
  started: [],
  previews: [
    preview(
      KANBOARD_TAM,
      "Redesign the Kanban board · version 1 · accepted Dec 2",
      "kanboardstage-4e87-4001.prg1.zerops.app",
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
      "webpool-707c-5742.prg1.zerops.app",
    ),
  ],
  started: [],
  previews: [
    preview(
      MATEWEB_BEX,
      "Project page: Publishing, Previews, Mates and Access redesign · version 5 · accepted Dec 1",
      "webstage-69ae.prg1.zerops.app",
    ),
    preview(
      MATEWEB_FIA,
      "Live browser take stops flashing between frames · version 1 · accepted Dec 3",
      "webstage-667c.prg1.zerops.app",
    ),
    preview(
      MATEWEB_FLO,
      "Watched conversation's last messages no longer fade under its footer · version 1 · accepted Dec 3",
      "webstage-737b.prg1.zerops.app",
    ),
    preview(MATEWEB_UXUI, "main as first built", "webstage-6a16.prg1.zerops.app"),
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
    preview(XYZ_TOBY, "main as first built", "appstage-34e1-3000.prg1.zerops.app"),
    preview(XYZ_LUX, "main as first built", "appstage-640f-3000.prg1.zerops.app"),
    preview(XYZ_GAEL, "main as first built", "appstage-66ad-3000.prg1.zerops.app"),
  ],
  together: NONE_TOGETHER,
};
const NURSERY_MIRA = mate("nursery-mira", "Mira", "sand", "flower");
const NURSERY_INES = mate("nursery-ines", "Ines", "amber", "seal");
const NURSERY_RAYA = mate("nursery-raya", "Raya", "olive", "clover");

const nursery: DevWorkRead = {
  line: "3 Mates · 6 Drafts open",
  drafts: [
    draft(NURSERY_INES, 23, "Store each tea's caffeine level with the tea's data", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NURSERY_INES, 21, "Show how much is left as a bar under each tea", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NURSERY_INES, 19, "Remember Hide sold out between visits", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NURSERY_INES, 18, "Show the price per cup next to the price per 100 g", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NURSERY_RAYA, 22, "Add a Back to top link at the end of the tea list", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
    draft(NURSERY_RAYA, 20, "Let shoppers sort the tea list by price", {
      word: "Can't merge · GitHub disconnected",
      tone: "danger",
      moving: false,
    }),
  ],
  started: [],
  previews: [
    preview(NURSERY_MIRA, "main as first built", "appstage-3d5-3000.ny1.zerops.app"),
    preview(
      NURSERY_INES,
      "A caffeine level for every tea, carried with its data · version 1 · accepted Dec 1",
      "appstage-5b86-3000.prg1.zerops.app",
    ),
    preview(
      NURSERY_RAYA,
      "Back to top link at the end of the tea list · version 1 · accepted Dec 1",
      "appstage-3cf3-3000.prg1.zerops.app",
    ),
  ],
  together: {
    state: { word: "none can merge: GitHub disconnected", tone: "danger", moving: false },
    noAddress: true,
  },
};
const WIKI_THEO = mate("wiki-theo", "Theo", "violet", "gem");

const wiki: DevWorkRead = {
  line: "1 Mate · No Draft open",
  drafts: [],
  started: [],
  previews: [
    preview(WIKI_THEO, "main as first built", "weatherstage-3c57-3000.prg1.zerops.app", "weather"),
    preview(WIKI_THEO, "main as first built", "wikistage-3c57.prg1.zerops.app", "wiki"),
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
const MOSAIC_EMIL = mate("mosaic-emil", "Emil", "rose", "pentagon");
const MOSAIC_LUMI = mate("mosaic-lumi", "Lumi", "slate", "hexagon");

const mosaic: DevWorkRead = {
  line: "2 Mates · 3 Drafts open",
  drafts: [
    draft(
      MOSAIC_EMIL,
      11,
      "Home page for production: no debug panel, no jump in the last section",
      { word: "Ready to try", tone: "info", moving: false },
      "webpool-8d54-4003.prg1.zerops.app",
    ),
    draft(
      MOSAIC_EMIL,
      10,
      "Pricing page: the final look",
      { word: "Ready to try", tone: "info", moving: false },
      "webpool-8d54-4002.prg1.zerops.app",
    ),
    draft(
      MOSAIC_EMIL,
      9,
      "Security page: one block at a time, the progress bar from the start, the team photos",
      { word: "Ready to try", tone: "info", moving: false },
    ),
  ],
  started: [],
  previews: [
    preview(MOSAIC_EMIL, "main as first built", "webstage-8d54-3000.prg1.zerops.app"),
    preview(
      MOSAIC_LUMI,
      "Ivan's answers on the pricing brief · version 1 · accepted Dec 4",
      "appstage-5fee.prg1.zerops.app",
      "app",
    ),
    preview(MOSAIC_LUMI, "version 1", "deckstage-5fee-3000.prg1.zerops.app", "deck"),
    preview(
      MOSAIC_LUMI,
      "Editor tweaks 3: drag handles in the timeline, selected row lit · version 1 · accepted Dec 3",
      "studiostage-5fee-3000.prg1.zerops.app",
      "studio",
    ),
    preview(
      MOSAIC_LUMI,
      "Home page hero, round 3: lines on the blocks no longer flicker · version 1 · accepted Nov 30",
      "webstage-5fee-3000.prg1.zerops.app",
      "web",
    ),
  ],
  together: { state: { word: "all ready to try", tone: "info", moving: false }, noAddress: false },
};

export const devWorkFixtures = {
  kanboard,
  mateweb,
  xyz,
  nursery,
  wiki,
  p2red,
  p2team,
  p2empty,
  mosaic,
} as const satisfies Readonly<Record<string, DevWorkRead>>;

export type DevWorkRecord = keyof typeof devWorkFixtures;
