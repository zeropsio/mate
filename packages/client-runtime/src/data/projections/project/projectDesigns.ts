/**
 * A project's designs touched last, as HQ keeps them from their saves (`designs:<appId>`), each as
 * the list of designs shows it, at the path it has on every Mate of the project.
 *
 * @module data/projections/project/projectDesigns
 */
import { folderInWords, projectDesignPath } from "@t3tools/shared/design/format";
import type { ProjectionReads } from "../../store.ts";
import type { ProjectDesignsRead } from "./index.ts";

export function designsOfProject(
  read: ProjectionReads,
  appId: string,
): ProjectDesignsRead | undefined {
  const designs = read.fact("hqAppDesigns", appId);
  if (designs.kind !== "known") return undefined;
  const { count, recent } = designs.value;
  // A part this build could not read is not known: never said as none.
  if (count === undefined || recent === undefined) return undefined;
  return {
    count,
    recent: recent.map((design) => ({
      summary: {
        path: projectDesignPath(design.name),
        name: design.title ?? folderInWords(design.name),
        // Its first page is the one read: the card draws that one.
        screens: 1,
        changedAt: design.at,
        // Merged is the one place HQ's line tells: a branch's against main is the Mate's to say.
        saved: {
          _tag: "saved",
          at: design.at,
          by: design.by,
          ...(design.merged ? { place: { main: "same" } } : {}),
        },
      },
      sha: design.sha,
    })),
  };
}
