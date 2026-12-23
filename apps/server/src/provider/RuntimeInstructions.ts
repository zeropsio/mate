import { CONTENT_CONTRACT } from "../contentContract.ts";
import { CREW_ASK_INSTRUCTIONS, CREW_STEER_INSTRUCTIONS } from "../crewAskInstructions.ts";
import { COMPUTER_INSTRUCTIONS } from "../computerInstructions.ts";
import { MATE_MANUAL_INSTRUCTIONS, MATE_PLACES_INSTRUCTIONS } from "../matePlacesInstructions.ts";
import { PICTURE_ASK_INSTRUCTIONS } from "../pictureAskInstructions.ts";
import { SCHEDULE_ASK_INSTRUCTIONS } from "../scheduleAskInstructions.ts";

/**
 * Shared runtime context; omit model and effort when the harness manages them dynamically.
 * `modelName` is the display name users see in the model picker; `model` is the slug.
 * The Mate's content contract follows it, then, for a model that takes no image
 * input, how to verify without seeing, then where the person does things in Mate and how to ask
 * them for a picture or propose a crew or a schedule, then how to work on the person's computer (unless `places`
 * is false: Codex takes each as an entry of its own, so none is cut across two).
 */
export function buildRuntimeInstructions(runtime: {
  readonly harness: string;
  readonly model?: string | undefined;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
  /** `false` when the model reads no images; absent when it does or nobody says. */
  readonly imageInput?: boolean | undefined;
  readonly places?: boolean | undefined;
}): string {
  const harness = toSingleLine(runtime.harness);
  const model = toSingleLine(runtime.model ?? "");
  const modelName = toSingleLine(runtime.modelName ?? "");
  const effort = toSingleLine(runtime.reasoningEffort ?? "");
  const modelLabel =
    modelName && modelName !== model ? `${modelName} (model slug: ${model})` : model;
  const modelInfo = model && model !== "auto" && model !== "default" ? `, as ${modelLabel}` : "";
  const effortInfo = effort ? ` with ${effort} reasoning effort` : "";
  return `<runtime_info>In case you're asked: you are running in Zerops Mate through the ${harness} harness${modelInfo}${effortInfo}. No need to mention this otherwise. You can embed images and videos in your response using Markdown with absolute file paths. Embed a picture's full-size file, never a smaller copy: the conversation fits it to its room, and the person opens, edits and reuses the file you embedded. Put independent reads and searches in one call or in parallel calls.</runtime_info>\n${CONTENT_CONTRACT}\n${runtime.imageInput === false ? `${TEXT_ONLY_INSTRUCTIONS}\n` : ""}${runtime.places === false ? "" : `${MATE_PLACES_INSTRUCTIONS}\n${MATE_MANUAL_INSTRUCTIONS}\n${PICTURE_ASK_INSTRUCTIONS}\n${CREW_ASK_INSTRUCTIONS}\n${CREW_STEER_INSTRUCTIONS}\n${SCHEDULE_ASK_INSTRUCTIONS}\n${COMPUTER_INSTRUCTIONS}`}`;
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
