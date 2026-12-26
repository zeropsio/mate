import { CONTENT_CONTRACT } from "../contentContract.ts";
import { COMPUTER_INSTRUCTIONS } from "../computerInstructions.ts";
import { DESIGN_INSTRUCTIONS } from "../designInstructions.ts";
import { MATE_MANUAL_INSTRUCTIONS, MATE_PLACES_INSTRUCTIONS } from "../matePlacesInstructions.ts";
import { PICTURE_ASK_INSTRUCTIONS } from "../pictureAskInstructions.ts";
import { SCHEDULE_ASK_INSTRUCTIONS } from "../scheduleAskInstructions.ts";

/**
 * What a person's thread hears after how it writes, each block under the key Codex sends it by: an
 * entry of its own there, so none is cut across two. A crewmate hears none of them, since its gate
 * refuses or lacks everything they name. Zerops and the code are zcp's to tell (its rules file),
 * and a rule about one tool stands in that tool's description.
 */
export const PERSON_INSTRUCTIONS = {
  mate_places: MATE_PLACES_INSTRUCTIONS,
  mate_manual: MATE_MANUAL_INSTRUCTIONS,
  mate_picture_ask: PICTURE_ASK_INSTRUCTIONS,
  mate_schedule_ask: SCHEDULE_ASK_INSTRUCTIONS,
  mate_computers: COMPUTER_INSTRUCTIONS,
  mate_designs: DESIGN_INSTRUCTIONS,
} as const;

/**
 * Shared runtime context; omit model and effort when the harness manages them dynamically.
 * `modelName` is the display name users see in the model picker; `model` is the slug.
 * The Mate's content contract follows it, then, for a model that takes no image
 * input, how to verify without seeing, then `PERSON_INSTRUCTIONS` unless `person` is false.
 */
export function buildRuntimeInstructions(runtime: {
  readonly harness: string;
  readonly model?: string | undefined;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
  /** `false` when the model reads no images; absent when it does or nobody says. */
  readonly imageInput?: boolean | undefined;
  /** `false` for a crewmate's thread, and for Codex, which takes those as entries. */
  readonly person?: boolean | undefined;
}): string {
  const harness = toSingleLine(runtime.harness);
  const model = toSingleLine(runtime.model ?? "");
  const modelName = toSingleLine(runtime.modelName ?? "");
  const effort = toSingleLine(runtime.reasoningEffort ?? "");
  const modelLabel =
    modelName && modelName !== model ? `${modelName} (model slug: ${model})` : model;
  const modelInfo = model && model !== "auto" && model !== "default" ? `, as ${modelLabel}` : "";
  const effortInfo = effort ? ` with ${effort} reasoning effort` : "";
  const runtimeInfo = `<runtime_info>In case you're asked: you are running in Zerops Mate through the ${harness} harness${modelInfo}${effortInfo}. No need to mention this otherwise. You can embed images and videos in your response using Markdown with absolute file paths. Embed a picture's full-size file, never a smaller copy: the conversation fits it to its room, and the person opens, edits and reuses the file you embedded. Put independent reads and searches in one call or in parallel calls.</runtime_info>`;
  return [
    runtimeInfo,
    CONTENT_CONTRACT,
    ...(runtime.imageInput === false ? [TEXT_ONLY_INSTRUCTIONS] : []),
    ...(runtime.person === false ? [] : Object.values(PERSON_INSTRUCTIONS)),
  ].join("\n");
}

/**
 * A text-only model's harness swaps every image for an error (OpenCode: "Cannot
 * read image"), so a screenshot is never evidence to it.
 */
const TEXT_ONLY_INSTRUCTIONS = `<image_input>Your model takes no image input: you cannot see images. A screenshot, a pasted picture or an image a tool returns reaches you as an error, never as its content.
- Verify a UI by text: zerops_browser get, is, find text and snapshot, its console and network output, and HTTP responses.
- Take a screenshot only to show the person, and caption it only with what that text evidence proves.
- Never say what an image shows, and never report a check as passed on an image. When a check needs eyes, say you could not look and ask the person to.
- When the person sends a picture, tell them you cannot see it and ask what it shows.
</image_input>`;

function toSingleLine(value: string): string {
  return value.replaceAll(/\s+/g, " ").trim();
}
