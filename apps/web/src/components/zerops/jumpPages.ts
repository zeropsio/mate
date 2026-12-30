/**
 * The app's own pages as the jump box finds them (`JumpPage`): every project and Mate, Code and
 * Usage as the capsule's panel names them, each settings section by its name, and each setting by
 * its title or the words people use for it (`searchSettings`), opened on its section scrolled to it.
 */
import {
  settingsPageOffered,
  searchSettings,
  SETTINGS_SECTION_LABELS,
  type SettingsPath,
  type SettingsViewer,
} from "../settings/settingsSearch";
import { foldForSearch, wordStarts } from "~/lib/wordStart";
import { SETTINGS_ROOMS } from "../settings/settingsRooms";
import type { JumpPage } from "./JumpBox.logic";
import { PROJECTS_PAGE_NAME } from "./projects/projectsView.logic";

/** Two sections of one name say whose each is. */
const sectionPlace = (to: SettingsPath): string => {
  const [whose, ...more] = (["organization", "you"] as const).filter((room) =>
    SETTINGS_ROOMS[room].some(({ label }) => label === SETTINGS_SECTION_LABELS[to]),
  );
  if (whose === undefined || more.length === 0) return "Settings";
  return SETTINGS_ROOMS.you.some((page) => page.to === to)
    ? "Settings · You"
    : "Settings · Organization";
};

/** What else people call the pages beside the settings: their former names among it. */
const ALSO_CALLED: Readonly<Record<string, ReadonlyArray<string>>> = {
  "/zerops": ["overview", "home"],
  "/git": ["git", "repositories"],
  "/usage": ["cost", "tokens", "voice"],
};

/** The pages beside the settings' own: every project and Mate, Code, Usage. */
const APP_PAGES: ReadonlyArray<JumpPage> = [
  { key: "projects", title: PROJECTS_PAGE_NAME, where: undefined, to: "/zerops", hash: undefined },
  ...SETTINGS_ROOMS.organization
    .filter(({ to }) => to === "/git" || to === "/usage")
    .map(({ to, label }) => ({ key: to, title: label, where: undefined, to, hash: undefined })),
];

/**
 * The pages for what was typed. A section is found by its name, or by "settings" with it; a
 * setting titled as its section is the section, found by that setting's words too. `viewer`: the
 * pages offered to them, as the capsule's panel offers them.
 */
export function findJumpPages(text: string, viewer: SettingsViewer): ReadonlyArray<JumpPage> {
  const query = text.trim();
  if (query.length === 0) return [];
  const offered = (to: SettingsPath) => settingsPageOffered(to, viewer);
  const found = searchSettings(text).filter(
    (item) => offered(item.to) && (item.id !== "notify-me-here" || viewer.notifyHere === true),
  );
  const isSection = (item: (typeof found)[number]) =>
    foldForSearch(item.title) === foldForSearch(SETTINGS_SECTION_LABELS[item.to]);
  const sections = (Object.keys(SETTINGS_SECTION_LABELS) as SettingsPath[])
    .filter(
      (to) =>
        offered(to) &&
        (wordStarts(`settings ${SETTINGS_SECTION_LABELS[to]}`, query) ||
          found.some((item) => item.to === to && isSection(item))),
    )
    .map((to): JumpPage => ({
      key: `section:${to}`,
      title: SETTINGS_SECTION_LABELS[to],
      where: sectionPlace(to),
      to,
      hash: undefined,
    }));
  const settings = found
    .filter((item) => !isSection(item))
    .map((item): JumpPage => ({
      key: `setting:${item.id}`,
      title: item.title,
      where: `Settings · ${SETTINGS_SECTION_LABELS[item.to]}`,
      to: item.to,
      hash: item.targetId ?? item.id,
    }));
  const pages = APP_PAGES.filter((page) =>
    [page.title, ...(ALSO_CALLED[page.to] ?? [])].some((words) => wordStarts(words, query)),
  );
  return [...pages, ...sections, ...settings];
}
