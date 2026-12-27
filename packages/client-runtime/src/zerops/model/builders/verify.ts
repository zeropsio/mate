import { operationClosing } from "../../operations/phrases.ts";
import { humanizeCheckName } from "../../operations/phrases.ts";
import type { ZeropsCardPayload } from "../../cards/payloads.ts";
import type { ZeropsCall, ZeropsOperationStep } from "../types.ts";
import {
  type BuiltCardFields,
  KIND_LABEL,
  buildStep,
  decodeCall,
  errorInfoFor,
  firstLine,
  gatedStatusWord,
  mateVoiceFor,
  phaseFor,
  readInputString,
} from "./shared.ts";
import { ALL_SERVICES } from "../verifyAll.ts";

type CheckLine = Extract<ZeropsCardPayload, { readonly kind: "verify" }>["checks"][number];

function checkStep(check: CheckLine): ZeropsOperationStep {
  // The name already says HTTP ("HTTP internal"); the result is the code
  // alone — and a failed check says why beside it, in its first line.
  const code = check.httpStatus !== undefined ? String(check.httpStatus) : undefined;
  const step = buildStep(check.name, humanizeCheckName(check.name), check.status, code);
  const why = check.detail === undefined ? undefined : firstLine(check.detail).trim();
  if (step.state !== "failed" || why === undefined || why.length === 0) return step;
  return { ...step, note: code === undefined ? why : `${code} · ${why}` };
}

/** One service's verdict in a check of all, with the first of its failed checks as the reason. */
function serviceStep(service: CheckLine): ZeropsOperationStep {
  const checks = (service.checks ?? []).map(checkStep);
  const first = checks[0];
  const reason =
    first === undefined || first.note === undefined
      ? first?.label
      : `${first.label}: ${first.note}`;
  const step = buildStep(service.name, service.name, service.status, reason);
  return checks.length === 0 ? step : { ...step, checks };
}

export function buildVerifyFields(call: ZeropsCall): BuiltCardFields {
  const decoded = decodeCall(call);
  const errorInfo = errorInfoFor(call, decoded);
  const card = decoded.card?.kind === "verify" ? decoded.card : undefined;
  const callPhase = phaseFor(call.status);
  // `payloads.ts` folds the all-services shape's summary prose into
  // `hostname` when there is no single service — that prose is never a
  // subject, so the only trustworthy source is whether the call itself named
  // one service.
  const inputHostname = readInputString(call.input, "serviceHostname");
  const isAllServices = inputHostname === undefined;
  // zcp verifies a pair's stage when asked for its dev half (a push source,
  // `tools/verify.go`), so a settled card names the service its result
  // does: the checks were that service's, and so is the verdict.
  const subject = isAllServices ? ALL_SERVICES : (card?.hostname ?? inputHostname);
  const { voice, voiceSource } = mateVoiceFor("verify", subject);

  const steps = (card?.checks ?? []).map((check) =>
    isAllServices ? serviceStep(check) : checkStep(check),
  );
  const passed = steps.filter((s) => s.state === "done").length;
  const failedCount = steps.filter((s) => s.state === "failed").length;
  /**
   * The tool answers whether it could look; the checks answer what it saw.
   *
   * A verify over a service that was down came back `completed` — the look
   * succeeded — and the card said HEALTHY above "service running: failed" and
   * "http public: failed" (measured on the test account, 2026-09-20). A green
   * word over red steps is the one thing a status line must never do, so a
   * card with a failed check is a failed verify whatever the call's own status
   * was. A skipped check is not a failed one.
   */
  const phase = callPhase === "done" && failedCount > 0 ? "failed" : callPhase;

  const closing =
    phase === "running"
      ? undefined
      : phase !== "failed" && phase !== "done"
        ? operationClosing("verify", phase, {})
        : phase === "failed"
          ? card !== undefined
            ? operationClosing("verify", "failed", {
                checksFailed: failedCount,
                checksTotal: steps.length,
              })
            : errorInfo !== undefined
              ? firstLine(errorInfo.message)
              : "Failed."
          : card !== undefined
            ? operationClosing("verify", "done", {
                checksPassed: passed,
                checksTotal: steps.length,
              })
            : "Finished.";

  return {
    subject,
    kicker: `${KIND_LABEL.verify} · ${subject}`,
    voice,
    voiceSource,
    statusWord: gatedStatusWord("verify", phase, card !== undefined, call.resultText !== undefined),
    ...(closing !== undefined ? { closing } : {}),
    steps,
    links: [],
    target: { hostname: subject },
    hasResult: decoded.document !== undefined,
    ...(phase === callPhase ? {} : { phaseOverride: phase }),
  };
}
