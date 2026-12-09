/**
 * What a project row's places tag draws: the tag every device says (`projectSites`), on a row
 * whose own Work is a merged change the answer beside that Work (`sitesBesideWork`), and where it is calm, what this
 * tab watched land (`headingLanding`) for `LANDING_MS`.
 *
 * Pure: no clock of its own, no platform globals.
 */
import { sitesBesideWork } from "@t3tools/client-runtime/data";
import type {
  ProjectSitesRead,
  SitesTag,
  SitesWork,
} from "@t3tools/client-runtime/data/projections/project";
import { productionStanding } from "@t3tools/client-runtime/zerops/work/placeLine";

import type { HeadingLanding } from "./SidebarHeadingLine.logic";

/** The tag to draw: the places' own beside the row's Work, else, while calm, what this tab watched land. */
export function shownSitesTag(
  sites: ProjectSitesRead,
  landing: HeadingLanding | undefined,
  rowChange: SitesWork | undefined,
): SitesTag | undefined {
  const answer = sitesBesideWork(sites, rowChange);
  if (!answer.calm || landing === undefined) return answer.tag;
  if (landing.kind === "live") {
    const { text } = productionStanding({ chip: { state: "ok", version: landing.version } });
    return { tone: "ok", word: text, sentence: `${text} · just now` };
  }
  const word = `${landing.name} is up`;
  return { tone: "ok", word, sentence: `${word} · just now` };
}
