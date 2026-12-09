import {
  humanizeToolName,
  operationStatusWord,
  plainSentenceOf,
  workflowActionWords,
} from "../../operations/phrases.ts";
import type { ZeropsCall } from "../types.ts";
import { type BuiltCardFields, decodeCall, errorInfoFor, firstLine, phaseFor } from "./shared.ts";

/**
 * A failed call whose tool is otherwise hidden/generic-shaped — always kind `error`. A workflow
 * call is named by what it set out to do ("Couldn't describe the Draft"), never by the tool's
 * name; its closing is the refusal's first sentence a person reads as theirs, else none: zcp
 * writes a refusal for the agent, naming its services and what to call next.
 */
export function buildErrorFields(call: ZeropsCall): BuiltCardFields {
  const decoded = decodeCall(call);
  const errorInfo = errorInfoFor(call, decoded);
  const toolLabel = humanizeToolName(call.toolName);
  const action =
    call.toolName === "zerops_workflow" ? workflowActionWords(call.input.action) : undefined;
  const phase = phaseFor(call.status);
  const code = decoded.card?.kind === "error" ? decoded.card.code : undefined;
  const literals = Object.values(call.input).filter(
    (value): value is string => typeof value === "string",
  );
  const closing =
    errorInfo === undefined ? undefined : plainSentenceOf(firstLine(errorInfo.message), literals);

  return {
    subject: toolLabel,
    kicker: `Error · ${code ?? toolLabel}`,
    voice: action === undefined ? `${toolLabel} failed.` : `${action.refused}.`,
    voiceSource: "mate",
    statusWord: operationStatusWord("error", phase),
    ...(closing === undefined ? {} : { closing }),
    steps: [],
    links: [],
    hasResult: decoded.document !== undefined,
    phaseOverride: "failed",
  };
}
