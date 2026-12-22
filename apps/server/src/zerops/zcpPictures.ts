// @effect-diagnostics nodeBuiltinImport:off - a picture's file is a plain path under the Mate's directory.
/**
 * The pictures zcp keeps for the Mate: every screenshot `zerops_browser` takes, by the id its
 * result names (`shot-3`). A Mate's words show one as `![what it shows](shot-3)`, in its answer as
 * in a change's description. zcp owns the store (`docs/spec-mate.md` in zcp, "A change's
 * pictures"): one file per kept picture, `<state dir>/pictures/<id>.png`, gone once zcp no longer
 * keeps it; a Mate's zcp keeps its state in `.zcp/state` under the Mate's working directory.
 *
 * @module zerops/zcpPictures
 */
import * as NodePath from "node:path";

// zcp's picture id, as its description reader matches it (`workflow.pictureRef`).
import { KEPT_PICTURE_ID } from "@t3tools/shared/filePreview";

/**
 * The file of the picture `target` names, under the Mate's working directory; none when `target`
 * is no picture id. The chat asks for a relative target as a path joined onto the folder it reads
 * the conversation's words in: the workspace root (`/var/www/shot-3`), or the code checkout the
 * conversation holds under it (`/var/www/weatherpool-2/shot-3`). The id is the target's last part,
 * when the target is inside that root.
 */
export const keptPictureFile = (
  cwd: string,
  target: string,
  workspaceRoot?: string,
): string | null => {
  const inside =
    workspaceRoot !== undefined && NodePath.isAbsolute(target)
      ? NodePath.relative(workspaceRoot, target)
      : target;
  if (inside.startsWith("..") || NodePath.isAbsolute(inside)) return null;
  const id = NodePath.basename(inside);
  return KEPT_PICTURE_ID.test(id)
    ? NodePath.join(cwd, ".zcp", "state", "pictures", `${id}.png`)
    : null;
};

/**
 * The picture ids an answer shows, as a Markdown image's destination: `![alt](shot-3)`, also in
 * angle brackets or with a title (`![alt](shot-3 "Home")`), as the chat's Markdown reads them.
 */
const ANSWER_PICTURE =
  /!\[[^\]]*\]\(\s*<?(shot-[1-9][0-9]*)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;

export const answerPictureIds = (text: string): ReadonlyArray<string> => [
  ...new Set(Array.from(text.matchAll(ANSWER_PICTURE), (match) => match[1] ?? "")),
];
