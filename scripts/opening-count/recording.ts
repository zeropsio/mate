// @effect-diagnostics nodeBuiltinImport:off -- Host tooling for the openings count.
/** What `recording.json` holds and when two questions are the same. */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export interface Question {
  readonly to: "hq" | "zerops" | "mate";
  readonly method: string;
  readonly path: string;
  readonly ask?: unknown;
}
export interface Recording {
  readonly $provenance: { readonly recordedAt: string } & Record<string, string>;
  readonly person: string;
  readonly organisation: string;
  readonly app: string;
  readonly mate: string;
  readonly answers: ReadonlyArray<Question & { readonly status: number; readonly answer: unknown }>;
  readonly scopes: ReadonlyArray<{
    readonly scope: unknown;
    readonly frames: ReadonlyArray<Record<string, unknown>>;
  }>;
  readonly calls: Readonly<Record<string, ReadonlyArray<Record<string, unknown>>>>;
}

const file = NodePath.join(import.meta.dirname, "recording.json");
export const readRecording = () => JSON.parse(NodeFS.readFileSync(file, "utf8")) as Recording;
/** One answer a line, so a renewal shows which answers changed. */
export function writeRecording({ answers, scopes, calls, ...head }: Recording) {
  const lines = (list: readonly unknown[]) => list.map((one) => JSON.stringify(one)).join(",\n");
  NodeFS.writeFileSync(
    file,
    `${JSON.stringify(head).slice(0, -1)},\n"answers":[\n${lines(answers)}\n],\n"scopes":[\n${lines(scopes)}\n],\n"calls":${JSON.stringify(calls)}}\n`,
  );
}

const moments = /\d{4}-\d\d-\d\d(?:T[\d:.]+(?:Z|[+-]\d\d:\d\d)?)?/gu;
/** What a second opening asks the same: not its own names for a subscription, its token, its day or its clock. */
export function sameQuestion({ to, method, path, ask }: Partial<Question>) {
  return JSON.stringify([to, method, path, ask ?? {}], (key, value: unknown) =>
    /^(?:receiverId|subscriptionName|time_?zone|token)$/iu.test(key) ? undefined : value,
  ).replace(moments, "moment");
}
