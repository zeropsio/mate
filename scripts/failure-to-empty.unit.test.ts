import { isServerFailureFallback } from "@t3tools/oxlint-plugin-t3code/rules/no-failure-to-empty";
import { parseSync, Visitor } from "oxc-parser";
import { expect, it } from "vite-plus/test";

// witness: oxlint-plugin-t3code/rules/no-failure-to-empty.ts | fallback.value === false → fallback.value === true
it("GA16: A failure turned into a value in the Mate's Zerops code is reported unless the ledger holds it; breaks: the next reader's failure reads as no", () => {
  const findings = [
    "Effect.orElseSucceed(() => false)",
    'Effect.catch(() => Effect.succeed("off"))',
    'Effect.catch(read, () => { return Effect.succeed("off"); })',
    'Effect.catch((cause) => { if (missing(cause)) return Effect.succeed("off"); return Effect.fail(cause); })',
    "readable ?? false",
  ];
  const source = [
    ...findings,
    "Effect.orElse(() => read)",
    "Effect.catch((cause) => Effect.fail(cause))",
    'Effect.catch((cause) => { const unrelated = () => { return Effect.succeed("off"); }; return Effect.fail(cause); })',
    "readable === true",
    'readable ?? "unread"',
  ].join(";\n");
  const { program, errors } = parseSync("reader.ts", source);
  expect(errors).toEqual([]);
  const reported: string[] = [];
  const check = (node: { start: number; end: number }) => {
    if (
      isServerFailureFallback(node, (callee) => {
        if (
          typeof callee !== "object" ||
          callee === null ||
          !("start" in callee) ||
          !("end" in callee)
        )
          return undefined;
        return /^Effect\.(\w+)$/u.exec(source.slice(Number(callee.start), Number(callee.end)))?.[1];
      })
    )
      reported.push(source.slice(node.start, node.end));
  };
  new Visitor({ CallExpression: check, LogicalExpression: check }).visit(program);
  expect(reported).toEqual(findings);
});
