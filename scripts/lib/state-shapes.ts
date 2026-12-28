// @effect-diagnostics nodeBuiltinImport:off -- Build-time reader of the engine owners' state types.
/**
 * The shape of each engine owner kind's state, hashed: the key of its stored snapshot
 * (`EngineStore`). The server's pack writes these hashes into the bundle (`apps/server/vite.config.ts`),
 * so a build whose state holds other keys, optionality or types reads no snapshot an older build wrote,
 * and a build whose state kept its shape reads them all. Nobody keeps a version or a ledger by hand.
 *
 * The shape is read from the state's TypeScript type, followed through every type it holds.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import {
  API,
  isIntersectionType,
  isIntrinsicType,
  isLiteralType,
  isTypeReference,
  isUnionType,
  SymbolFlags,
  TypeFlags,
  type Checker,
  type Type,
} from "typescript/unstable/sync";

/** Every owner kind the engine stores (`OWNER_KINDS`): the module and the name of its state type. */
const stateShapeOwners = {
  conversation: { module: "apps/server/src/engine/domain/state.ts", state: "ConversationState" },
  crew: { module: "apps/server/src/zerops/crew/engine/state.ts", state: "CrewState" },
  work: { module: "apps/server/src/zerops/work/messageLifecycle.ts", state: "WorkState" },
} as const;

const OWNER_KINDS_MODULE = "packages/contracts/src/engine.ts";

/**
 * What a finished run kept as it is sent (`engine/wire/sentRuns.ts`) is made of: the records it
 * carries, and the code that reads, cuts and encodes them. A comment moved there makes the runs
 * again too, once each, which costs an opening some milliseconds.
 */
const sentRunRecords = [
  { module: "packages/contracts/src/engineWire.ts", record: "RunRecord" },
  { module: OWNER_KINDS_MODULE, record: "Item" },
  { module: OWNER_KINDS_MODULE, record: "Request" },
] as const;
const sentRunCode = [
  "apps/server/src/engine/read/runState.ts",
  "apps/server/src/engine/store/ItemContents.ts",
  "apps/server/src/engine/store/Requests.ts",
  "apps/server/src/engine/store/Runs.ts",
  "apps/server/src/engine/store/SentRuns.ts",
  "apps/server/src/engine/store/WindowItems.ts",
  "apps/server/src/engine/store/runTally.ts",
  "apps/server/src/engine/wire/budget.ts",
  "apps/server/src/engine/wire/records.ts",
  "apps/server/src/engine/wire/sentRuns.ts",
  "apps/server/src/engine/wire/sentWindow.ts",
  "packages/client-runtime/src/zerops/cards/payloads.ts",
  "packages/client-runtime/src/zerops/model/operations.ts",
  "packages/contracts/src/engine.ts",
  "packages/contracts/src/engineWire.ts",
] as const;

/**
 * One canonical text per type: each object's keys sorted with their optionality and types, union
 * members sorted, a branded primitive as its primitive. Equal shapes give equal texts whatever
 * the declaration order.
 */
function shapeReader(checker: Checker) {
  const memo = new Map<number, string>();
  const read = (type: Type, ancestors: ReadonlyArray<number>): string => {
    const known = memo.get(type.id);
    if (known !== undefined) return known;
    if (ancestors.includes(type.id))
      return `<recursive ${type.getAliasSymbol()?.name ?? type.getSymbol()?.name ?? "type"}>`;
    const inner = [...ancestors, type.id];
    const sorted = (members: ReadonlyArray<Type>) =>
      [...new Set(members.map((member) => read(member, inner)))].sort();
    let text: string;
    if (isUnionType(type)) text = sorted(type.getTypes()).join(" | ");
    else if (isIntersectionType(type)) {
      const primitives = type.getTypes().filter((member) => !(member.flags & TypeFlags.Object));
      text = primitives.length ? sorted(primitives).join(" & ") : objectText(type, inner);
    } else if (isLiteralType(type))
      text = typeof type.value === "string" ? JSON.stringify(type.value) : String(type.value);
    else if (isTypeReference(type) && checker.isArrayType(type))
      text = `Array<${read(checker.getTypeArguments(type)[0]!, inner)}>`;
    else if (isTypeReference(type) && checker.isTupleType(type))
      text = `[${checker
        .getTypeArguments(type)
        .map((argument) => read(argument, inner))
        .join(", ")}]`;
    else if (type.flags & TypeFlags.Object) text = objectText(type, inner);
    else text = isIntrinsicType(type) ? type.intrinsicName : checker.typeToString(type);
    // A text that names an ancestor depends on the path that reached it.
    if (!text.includes("<recursive ")) memo.set(type.id, text);
    return text;
  };
  const objectText = (type: Type, inner: ReadonlyArray<number>): string => {
    const properties = checker.getPropertiesOfType(type);
    const types = properties.length ? checker.getTypeOfSymbol(properties) : [];
    const fields = properties.map(
      (property, index) =>
        `${property.name}${property.flags & SymbolFlags.Optional ? "?" : ""}: ${
          types[index] ? read(types[index], inner) : "?"
        }`,
    );
    for (const info of checker.getIndexInfosOfType(type))
      fields.push(`[${read(info.keyType, inner)}]: ${read(info.valueType, inner)}`);
    return `{ ${fields.sort().join("; ")} }`;
  };
  return (type: Type) => read(type, []);
}

/**
 * Each owner kind's state shape hash, and `sentRun`, a sent run's, from the server's own TypeScript
 * project. Fails when an owner kind of `OWNER_KINDS` has no state listed here, so no build ships a
 * kind without its hash.
 */
export function stateShapeHashes(root: string): Readonly<Record<string, string>> {
  const api = new API({ cwd: root });
  try {
    const project = api
      .updateSnapshot({ openProjects: [NodePath.join(root, "apps/server/tsconfig.json")] })
      .getProjects()[0];
    if (!project) throw new Error("apps/server/tsconfig.json opened no project");
    const checker = project.checker;
    const exportOf = (module: string, name: string) => {
      const file = project.program.getSourceFile(NodePath.join(root, module));
      const exports = file && checker.getSymbolAtLocation(file);
      if (!exports) throw new Error(`${module} is not in the server project`);
      const symbol = checker.getMemberInModuleExports(exports, name);
      if (!symbol) throw new Error(`${module} exports no ${name}`);
      return symbol;
    };
    const kindsType = checker.getTypeOfSymbol(exportOf(OWNER_KINDS_MODULE, "OWNER_KINDS"));
    const kinds =
      kindsType && isTypeReference(kindsType) && checker.isTupleType(kindsType)
        ? checker
            .getTypeArguments(kindsType)
            .map((kind) => (isLiteralType(kind) ? kind.value : kind))
        : [];
    const listed = Object.keys(stateShapeOwners);
    if (
      kinds.length !== listed.length ||
      kinds.some((kind) => typeof kind !== "string" || !listed.includes(kind))
    )
      throw new Error(
        `OWNER_KINDS (${OWNER_KINDS_MODULE}) and the states of scripts/lib/state-shapes.ts differ: ${JSON.stringify(kinds)} against ${JSON.stringify(listed)}`,
      );
    const shapeOf = shapeReader(checker);
    const shapeIn = (module: string, name: string) =>
      shapeOf(checker.getDeclaredTypeOfSymbol(exportOf(module, name)));
    const hashOf = (texts: ReadonlyArray<string>) =>
      NodeCrypto.createHash("sha256").update(texts.join("\n")).digest("hex").slice(0, 16);
    return {
      ...Object.fromEntries(
        Object.entries(stateShapeOwners).map(([kind, { module, state }]) => [
          kind,
          hashOf([shapeIn(module, state)]),
        ]),
      ),
      sentRun: hashOf([
        ...sentRunRecords.map(({ module, record }) => shapeIn(module, record)),
        ...sentRunCode.map((path) => NodeFS.readFileSync(NodePath.join(root, path), "utf8")),
      ]),
    };
  } finally {
    api.close();
  }
}
