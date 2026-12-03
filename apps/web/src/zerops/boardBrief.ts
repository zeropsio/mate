/**
 * A Board task's brief as its draft holds it — the composer's text, each picture's place in it —
 * and as the put sends it: each picture's label where it stands (`materializePicturePrompt`), which
 * the put writes as the picture's markdown once HQ keeps it (`briefWithPictures`). What a brief
 * holds (`BOARD_BRIEF_MAX`) counts those markdown lines.
 */
import { BOARD_BRIEF_MAX } from "@t3tools/shared/hqIntake";
import {
  briefWithPictures,
  taskPictureMarkdown,
  taskPicturePath,
} from "@t3tools/shared/taskPictures";

import {
  materializePicturePrompt,
  picturesBlockReason,
  type ComposerPicture,
} from "~/lib/composerPictures";

type DraftPicture = { readonly picture?: Pick<ComposerPicture, "marks"> | undefined };

/** A task picture's path at its longest, as a brief names it: two lowercase UUIDs. */
const PATH_AT_MOST = taskPicturePath("0".repeat(36), "0".repeat(36));

/** The characters one picture takes of a brief: its markdown line. */
export const BRIEF_PICTURE_CHARACTERS = taskPictureMarkdown(1, PATH_AT_MOST).length;

/** The brief a put sends of the draft's words `brief` and its pictures: their labels where they stand. */
export const briefOfDraft = (brief: string, pictures: ReadonlyArray<DraftPicture>): string =>
  materializePicturePrompt(brief, pictures).trim();

/** How many characters the brief runs past what HQ keeps, its pictures' markdown counted: 0 within. */
export function briefOverBy(brief: string, pictures: ReadonlyArray<DraftPicture> = []): number {
  const put = briefWithPictures(
    briefOfDraft(brief, pictures),
    pictures.map(() => PATH_AT_MOST),
  );
  return Math.max(0, put.length - BOARD_BRIEF_MAX);
}

/** The direct put a complete draft can send, and the reasons that hold an incomplete one. */
export function taskPutOfDraft(
  title: string,
  brief: string,
  pictures: ReadonlyArray<{
    readonly picture?: Pick<ComposerPicture, "marks" | "preparing"> | undefined;
  }>,
) {
  const words = { title: title.trim(), brief: briefOfDraft(brief, pictures) };
  const over = briefOverBy(brief, pictures);
  const preparing = picturesBlockReason(pictures);
  return {
    over,
    preparing,
    request:
      words.title !== "" && words.brief !== "" && over === 0 && preparing === null ? words : null,
  };
}
