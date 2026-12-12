import { defineRule, type CreateRule, type ESTree } from "@oxlint/plugins";
import * as Option from "effect/Option";
import {
  formatFindingMessage,
  loadExceptionLedger,
  normalizeFingerprint,
  shouldReportLedgered,
  type ExceptionEntry,
} from "../exceptions.ts";
import {
  OBJECTS,
  OWNER_MAP,
  type ObjectRow,
  type OwnerInputs,
  type OwnerRow,
} from "../ownerMap.ts";
import { getPropertyName, resolveVariable, unwrapExpression } from "../utils.ts";

const RULE_NAME = "owner-map";
const SOURCE_PATH = /(?:^|\/)((?:apps|packages|infra)\/[^/]+\/.+)$/u;
const FIXTURE =
  /(?:^|\/)(?:design|__tests__|__fixtures__|testing)\/|\.(?:test|spec|bench|scenario)\.[cm]?[jt]sx?$/u;
// The contracts define the records, the server and the relay write them and each family module
// decodes its wire into them: inputs are guarded where the client reads them, past those sources.
const INPUT_SOURCES =
  /^(?:packages\/contracts|packages\/client-runtime\/src\/data\/families|apps\/server|infra)\//u;
// The calls that read a data family's facts or one of its indexes by name.
const FAMILY_READS = new Set(["fact", "index"]);

// The client sources whose copy an owned phrase may not repeat.
const COPY_SOURCES = /^(?:apps\/(?:web|mobile|desktop)|packages\/client-runtime)\/src\//u;
const COPY_FIXTURE = /\.fixtures\./u;
const COPY_ROWS = OWNER_MAP.flatMap((row) =>
  row.copy === undefined ? [] : [{ row, copy: row.copy }],
);

type Kind = "derive-define" | "derive-use" | "wire-type" | "input" | "family" | "copy";

const rowsBy = (names: (row: OwnerRow) => ReadonlyArray<string>) =>
  new Map(OWNER_MAP.flatMap((row) => names(row).map((name) => [name, row] as const)));
const answers = rowsBy((row) => row.answer.map((name) => name.slice(name.lastIndexOf(".") + 1)));
const derivations = rowsBy((row) => [...row.derive, ...(row.restricted ?? [])]);
const inputsBy = (names: (inputs: OwnerInputs) => ReadonlyArray<string> | undefined) =>
  new Map(
    OWNER_MAP.flatMap((row) =>
      (row.inputs === undefined ? [] : (names(row.inputs) ?? [])).map(
        (input) => [input.slice(input.lastIndexOf(".") + 1), { row, input }] as const,
      ),
    ),
  );
const fields = inputsBy((inputs) => inputs.fields);
const families = inputsBy((inputs) => inputs.families);
const wireTypes = rowsBy((row) => row.wireTypes ?? []);
// What only an object's directory reads: a family, or one record kind of it (`family/record`).
const objectReads = OBJECTS.flatMap((row) =>
  row.families.map((entry) => {
    const slash = entry.indexOf("/");
    return {
      row,
      entry,
      family: slash < 0 ? entry : entry.slice(0, slash),
      record: slash < 0 ? undefined : entry.slice(slash + 1),
    };
  }),
);
const PLACEHOLDER = "\u0000";

/**
 * The record an id names past its owner id (`${appId}/repos` → `repos`), a placeholder standing
 * for each expression in it; `undefined` where the id is not written out.
 */
function recordOf(node: ESTree.Node | undefined): string | undefined {
  if (node === undefined) return undefined;
  const text =
    node.type === "TemplateLiteral"
      ? node.quasis.map((quasi) => quasi.value.cooked ?? "").join(PLACEHOLDER)
      : staticWord(node);
  const slash = text?.indexOf("/") ?? -1;
  return text === undefined || slash < 0 ? undefined : text.slice(slash + 1);
}

/** Whether a read of `record` may read the entry's record kind: `recipe:` names every `recipe:…`. */
function readsRecord(record: string | undefined, entry: string | undefined): boolean {
  if (record === undefined || entry === undefined) return true;
  const fixed = record.split(PLACEHOLDER)[0]!;
  if (fixed.length < record.length) return entry.startsWith(fixed) || fixed.startsWith(entry);
  return entry.endsWith(":") ? record.startsWith(entry) : record === entry;
}

/** How a record of one kind is told apart: its own names, its collections' names and its types. */
interface RecordKind {
  readonly name: RegExp;
  readonly collection: RegExp;
  readonly types: ReadonlySet<string>;
  /** The calls that return a list of these records, whatever the list is called. */
  readonly producers?: ReadonlySet<string>;
}

// State and adding are generic names. Restrict them to identifiable Change reads.
const CHANGE: RecordKind = {
  name: /^(?:change|pull|[\w$]+Change)$/u,
  collection: /^(?:changes|pulls|pullRequests|[\w$]+Changes)$/u,
  types: new Set([
    "HqChange",
    "HqNavigationChange",
    "HqTaskChange",
    "FlowPullRequest",
    "MateFlowChange",
    "ChangeFacts",
  ]),
};
// Failed is a generic name: a release, a notice or a delivery line says it too. Restrict it to
// identifiable reads of a work's Work verdict or row.
const WORK: RecordKind = {
  name: /^(?:work|[\w$]+Work)$/u,
  collection: /^(?:works|workRows|[\w$]+Works)$/u,
  types: new Set([
    "HqWorkRow",
    "HqWorkVerdict",
    "HqCurrentWork",
    "CurrentWork",
    "AppWorkRow",
    "MateBarHqWork",
    "WorkStepRow",
  ]),
  producers: new Set(["appWorkRows"]),
};
// Offers is a generic name: an operation, a placement and a page offer too. Restrict it to reads of
// a birth's own, which only the birth's projection answers for a person.
const BIRTH: RecordKind = {
  name: /^(?:birth|[\w$]+Birth)$/u,
  collection: /^(?:births|[\w$]+Births)$/u,
  types: new Set(["HqBirth"]),
};
// The generic names an input field may have, and the records a read of one must identify.
const GENERIC_FIELDS: ReadonlyMap<string, ReadonlyArray<RecordKind>> = new Map([
  ["state", [CHANGE]],
  ["adding", [CHANGE]],
  ["failed", [WORK]],
  // A release, a place and a crew run have a standing too: only a change's or a work's is HQ's.
  ["standing", [CHANGE, WORK]],
  ["offers", [BIRTH]],
]);
// Types that hold their first argument's fields: `Pick<HqWorkRow, "failed">` is a Work row.
const RECORD_WRAPPERS = new Set(["Pick", "Omit", "Readonly", "Partial", "Required", "NonNullable"]);

function typeOf(node: ESTree.Node | undefined) {
  return node !== undefined && "typeAnnotation" in node ? node.typeAnnotation : undefined;
}

function isRecordType(node: ESTree.Node, kind: RecordKind, collection = false): boolean {
  switch (node.type) {
    case "TSTypeAnnotation":
    case "TSParenthesizedType":
    case "TSTypeOperator":
      return isRecordType(node.typeAnnotation, kind, collection);
    case "TSUnionType":
    case "TSIntersectionType":
      return node.types.some((type) => isRecordType(type, kind, collection));
    case "TSArrayType":
      return collection && isRecordType(node.elementType, kind);
    case "TSTypeReference": {
      const name = node.typeName.type === "TSQualifiedName" ? node.typeName.right : node.typeName;
      if (name.type !== "Identifier") return false;
      const [first] = node.typeArguments?.params ?? [];
      if (RECORD_WRAPPERS.has(name.name))
        return first !== undefined && isRecordType(first, kind, collection);
      return collection
        ? (name.name === "Array" || name.name === "ReadonlyArray") &&
            first !== undefined &&
            isRecordType(first, kind)
        : kind.types.has(name.name);
    }
    default:
      return false;
  }
}

/** A type that names its records (`MateProjectChange`, `Pick<CardChange, "pull">`), not an inline shape. */
function namedType(node: ESTree.Node): boolean {
  switch (node.type) {
    case "TSTypeAnnotation":
    case "TSParenthesizedType":
    case "TSTypeOperator":
      return namedType(node.typeAnnotation);
    case "TSUnionType":
    case "TSIntersectionType":
      return node.types.every(
        (type) =>
          type.type === "TSUndefinedKeyword" || type.type === "TSNullKeyword" || namedType(type),
      );
    case "TSTypeReference":
      return true;
    default:
      return false;
  }
}

function staticField(key: ESTree.Node, computed: boolean): string | undefined {
  return computed && key.type === "Identifier"
    ? undefined
    : Option.getOrUndefined(getPropertyName(key));
}

function expressionName(node: ESTree.Node): string | undefined {
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression") return staticField(node.property, node.computed);
  return undefined;
}

function staticWord(node: ESTree.Node): string | undefined {
  if ((node.type === "Literal" || node.type === "JSXText") && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    const left = staticWord(node.left);
    const right = staticWord(node.right);
    if (left !== undefined && right !== undefined) return left + right;
  }
  return undefined;
}

export function createOwnerMapRule(entries: ReadonlyArray<ExceptionEntry>): CreateRule {
  const ledgerByPath = new Map<string, Map<string, number>>();
  for (const { path, kind, fingerprint } of entries) {
    const counts = ledgerByPath.get(path) ?? new Map<string, number>();
    const key = `${kind}:${fingerprint}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    ledgerByPath.set(path, counts);
  }

  return {
    meta: {
      type: "problem",
      docs: {
        description:
          "Domain verdicts are derived by the owners in the owner map, from inputs only their reader reads.",
      },
    },
    create(context) {
      const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
      if (path === undefined || FIXTURE.test(path)) return {};
      const inApp = path.startsWith("apps/");
      const inSource = INPUT_SOURCES.test(path);
      const remaining = new Map(ledgerByPath.get(path));
      const aliasedDerivations = new Set<string>();
      const includeLedgered = shouldReportLedgered();
      const textOf = (node: ESTree.Node) =>
        normalizeFingerprint(context.sourceCode.text.slice(node.start, node.end));

      // A ledger entry covers one occurrence: each finding uses up one.
      const consume = (key: string) => {
        const count = remaining.get(key) ?? 0;
        const ledgered = count > 0;
        if (ledgered) remaining.set(key, count - 1);
        return ledgered;
      };
      const report = (
        node: ESTree.Node,
        kind: Kind,
        name: string,
        row: OwnerRow,
        fingerprint: string,
        allowed: ReadonlyArray<string> = row.owner,
      ) => {
        if (allowed.includes(path)) return;
        const ledgered = consume(`${kind}:${fingerprint}`);
        if (ledgered && !includeLedgered) return;
        const answer = row.read ?? row.answer.map((item) => `\`${item}\``).join(" or ");
        const owner = kind === "input" ? `read only by ${row.inputs?.reader}` : row.owner[0];
        context.report({
          node,
          message: formatFindingMessage(
            {
              ruleName: RULE_NAME,
              kind,
              fingerprint,
              summary: `\`${name}\` belongs to ${row.concept} (${owner}). Read ${answer}.`,
              ledgered,
            },
            { suggestException: false },
          ),
        });
      };
      // An object's family is read only inside its directory; everyone else reads its door.
      const readObjectFamily = (node: ESTree.CallExpression, family: string, read: string) => {
        if (inSource) return;
        const record = read === "fact" ? recordOf(node.arguments[1]) : undefined;
        for (const { row, entry, family: owned, record: kind } of objectReads) {
          if (owned !== family || path.startsWith(`${row.directory}/`)) continue;
          if (!readsRecord(record, kind)) continue;
          reportObject(node, entry, row);
        }
      };
      const reportObject = (node: ESTree.Node, entry: string, row: ObjectRow) => {
        const ledgered = consume(`family:${entry}`);
        if (ledgered && !includeLedgered) return;
        context.report({
          node,
          message: formatFindingMessage(
            {
              ruleName: RULE_NAME,
              kind: "family",
              fingerprint: entry,
              summary: `\`${entry}\` belongs to the ${row.object} (${row.directory}). Read its door, ${row.directory}/index.ts.`,
              ledgered,
            },
            { suggestException: false },
          ),
        });
      };
      // Owned words: a client source outside the owner neither repeats a phrase nor, in a
      // presenter, writes a sentence of its own.
      const copyRows =
        COPY_SOURCES.test(path) && !COPY_FIXTURE.test(path)
          ? COPY_ROWS.filter(({ row }) => !row.owner.includes(path))
          : [];
      const presenterRows = copyRows.filter(({ copy }) => copy.presenters?.test(`/${path}`));
      const checkCopy = (node: ESTree.Node) => {
        for (let up = node.parent; up != null; up = up.parent) {
          if (up.type === "TemplateLiteral") return;
        }
        const text = context.sourceCode.text.slice(node.start, node.end);
        for (const { row, copy } of copyRows) {
          for (const phrase of copy.phrases) {
            const match = phrase.exec(text)?.[0];
            if (match !== undefined) report(node, "copy", match, row, match);
          }
        }
      };
      const literalSentence = (key: string | undefined, value: ESTree.Node | null | undefined) => {
        if (key !== "sentence" || value == null) return;
        const node =
          value.type === "JSXExpressionContainer"
            ? value.expression
            : Option.getOrUndefined(unwrapExpression(value));
        if (
          node === undefined ||
          !(node.type === "TemplateLiteral" || staticWord(node) !== undefined)
        )
          return;
        for (const { row } of presenterRows)
          report(node, "copy", "sentence", row, `sentence ${textOf(node)}`);
      };
      const define = (name: ESTree.BindingIdentifier | null) => {
        if (name === null) return;
        const row = derivations.get(name.name) ?? answers.get(name.name);
        if (row !== undefined) report(name, "derive-define", name.name, row, name.name);
      };
      const useWireType = (node: ESTree.Node, name: string, fingerprint: string) => {
        const row = wireTypes.get(name);
        if (inApp && row !== undefined) report(node, "wire-type", name, row, fingerprint);
      };

      const typedRecord = (node: ESTree.Node, kind: RecordKind) => {
        const annotation = typeOf(node);
        return annotation != null && isRecordType(annotation, kind);
      };
      // A list one of the kind's producers returns, called in place or bound to a name.
      const produces = (value: ESTree.Node, kind: RecordKind): boolean => {
        const node = Option.getOrUndefined(unwrapExpression(value));
        if (node?.type === "CallExpression")
          return kind.producers?.has(expressionName(node.callee) ?? "") === true;
        return (
          resolveVariable(context, node ?? value)?.defs.some(
            (def) =>
              def.node.type === "VariableDeclarator" &&
              def.node.init !== null &&
              def.node.init.type === "CallExpression" &&
              kind.producers?.has(expressionName(def.node.init.callee) ?? "") === true,
          ) ?? false
        );
      };
      const collectionItem = (binding: ESTree.Node, kind: RecordKind): boolean => {
        const callback = binding.parent;
        if (
          (callback?.type !== "ArrowFunctionExpression" &&
            callback?.type !== "FunctionExpression") ||
          callback.params[0] !== binding ||
          callback.parent?.type !== "CallExpression" ||
          callback.parent.callee.type !== "MemberExpression"
        )
          return false;
        const collection = callback.parent.callee.object;
        if (produces(collection, kind)) return true;
        const declarations = resolveVariable(context, collection)?.defs ?? [];
        const annotated = declarations
          .map((def) => typeOf(def.name))
          .filter((type) => type != null);
        return annotated.length > 0
          ? annotated.some((type) => isRecordType(type, kind, true))
          : kind.collection.test(expressionName(collection) ?? "");
      };
      const readsKind = (
        value: ESTree.Node,
        kind: RecordKind,
        seen = new Set<ESTree.Node>(),
      ): boolean => {
        const node = Option.getOrUndefined(unwrapExpression(value));
        if (node === undefined || seen.has(node)) return false;
        seen.add(node);
        const defs = resolveVariable(context, node)?.defs ?? [];
        // A declared type says what the record is, whatever it is called: a Mate's own project
        // change typed as such is no Change. An inline shape names no record: its name says.
        const declared = defs.map((def) => typeOf(def.name)).filter((type) => type != null);
        if (declared.some((type) => isRecordType(type, kind))) return true;
        if (declared.length > 0 && declared.every(namedType)) return false;
        if (kind.name.test(expressionName(node) ?? "")) return true;
        return defs.some(
          (def) =>
            collectionItem(def.name, kind) ||
            (def.node.type === "VariableDeclarator" &&
              def.node.id.type === "Identifier" &&
              def.node.init !== null &&
              readsKind(def.node.init, kind, seen)),
        );
      };
      // A property destructured out of a typed pattern is what its declared member type says;
      // otherwise its name says.
      const propertyRecord = (
        property: Extract<ESTree.Node, { type: "Property" }>,
        kind: RecordKind,
      ): boolean => {
        const key = staticField(property.key, property.computed) ?? "";
        const pattern = property.parent;
        const annotation = pattern?.type === "ObjectPattern" ? typeOf(pattern) : undefined;
        const literal =
          annotation?.type === "TSTypeAnnotation" ? annotation.typeAnnotation : undefined;
        const member =
          literal?.type === "TSTypeLiteral"
            ? literal.members.find(
                (item: ESTree.Node) =>
                  item.type === "TSPropertySignature" &&
                  staticField(item.key, item.computed) === key,
              )
            : undefined;
        const type = member?.type === "TSPropertySignature" ? member.typeAnnotation : undefined;
        if (type != null && isRecordType(type, kind)) return true;
        return type != null && namedType(type) ? false : kind.name.test(key);
      };
      // An input is its raw data, whatever the reading code calls it: only the row's reader reads it.
      const readInput = (node: ESTree.Node, read: { row: OwnerRow; input: string } | undefined) => {
        if (inSource || read?.row.inputs === undefined) return;
        report(node, "input", read.input, read.row, read.input, [read.row.inputs.reader]);
      };
      const readField = (
        node: ESTree.Node,
        field: string | undefined,
        record: (kind: RecordKind) => boolean,
      ) => {
        if (field === undefined) return;
        const kinds = GENERIC_FIELDS.get(field);
        if (kinds !== undefined && !kinds.some(record)) return;
        readInput(node, fields.get(field));
      };

      return {
        Program(node) {
          for (const statement of node.body) {
            if (statement.type !== "ImportDeclaration") continue;
            for (const specifier of statement.specifiers) {
              if (
                specifier.type === "ImportSpecifier" &&
                specifier.imported.type === "Identifier" &&
                specifier.imported.name !== specifier.local.name &&
                derivations.has(specifier.imported.name)
              ) {
                aliasedDerivations.add(specifier.local.name);
              }
            }
          }
        },
        FunctionDeclaration(node) {
          define(node.id);
        },
        FunctionExpression(node) {
          define(node.id);
        },
        VariableDeclarator(node) {
          if (
            node.parent.type === "VariableDeclaration" &&
            node.parent.kind === "const" &&
            node.id.type === "Identifier"
          ) {
            define(node.id);
          }
          if (node.id.type === "Identifier") literalSentence(node.id.name, node.init);
        },
        Literal(node) {
          if (copyRows.length > 0 && typeof node.value === "string") checkCopy(node);
        },
        TemplateLiteral(node) {
          if (copyRows.length > 0) checkCopy(node);
        },
        JSXText(node) {
          if (copyRows.length > 0) checkCopy(node);
        },
        Property(node) {
          literalSentence(staticField(node.key, node.computed), node.value);
        },
        AssignmentExpression(node) {
          if (node.left.type === "Identifier" || node.left.type === "MemberExpression")
            literalSentence(expressionName(node.left), node.right);
        },
        JSXAttribute(node) {
          if (node.name.type === "JSXIdentifier") literalSentence(node.name.name, node.value);
        },
        ImportSpecifier(node) {
          const name = Option.getOrUndefined(getPropertyName(node.imported));
          if (name === undefined) return;
          const row = derivations.get(name);
          const fingerprint = `import ${textOf(node)}`;
          if (row !== undefined) report(node, "derive-use", name, row, fingerprint);
          useWireType(node, name, fingerprint);
        },
        CallExpression(node) {
          const callee = Option.getOrUndefined(unwrapExpression(node.callee));
          if (callee === undefined) return;
          let name = expressionName(callee);
          if (callee.type === "Identifier" && aliasedDerivations.has(callee.name)) {
            const imported = resolveVariable(context, callee)?.defs.find(
              (def) => def.type === "ImportBinding",
            )?.node;
            if (imported?.type === "ImportSpecifier")
              name = Option.getOrUndefined(getPropertyName(imported.imported));
          }
          if (
            callee.type === "MemberExpression" &&
            FAMILY_READS.has(name ?? "") &&
            node.arguments[0] !== undefined
          ) {
            const family = staticWord(node.arguments[0]);
            if (family !== undefined) readInput(node, families.get(family));
            if (family !== undefined) readObjectFamily(node, family, name!);
          }
          if (name === undefined) return;
          const row = derivations.get(name);
          if (row !== undefined) report(node, "derive-use", name, row, `call ${textOf(callee)}`);
        },
        TSQualifiedName(node) {
          if (!inApp || !wireTypes.has(node.right.name)) return;
          if (
            resolveVariable(context, node.left)?.defs.some(
              (def) => def.node.type === "ImportNamespaceSpecifier",
            )
          ) {
            useWireType(node, node.right.name, `import ${textOf(node)}`);
          }
        },
        TSImportType(node) {
          const name =
            node.qualifier?.type === "TSQualifiedName" ? node.qualifier.right : node.qualifier;
          if (name !== null) useWireType(node, name.name, `import ${textOf(name)}`);
        },
        MemberExpression(node) {
          readField(node, staticField(node.property, node.computed), (kind) =>
            readsKind(node.object, kind),
          );
        },
        ObjectPattern(node) {
          const parent = node.parent;
          const readsPattern = (kind: RecordKind) =>
            typedRecord(node, kind) ||
            collectionItem(node, kind) ||
            (parent?.type === "VariableDeclarator" &&
              parent.init !== null &&
              readsKind(parent.init, kind)) ||
            (parent?.type === "Property" && propertyRecord(parent, kind));
          for (const property of node.properties) {
            if (property.type === "Property") {
              readField(property, staticField(property.key, property.computed), readsPattern);
            }
          }
        },
      };
    },
  };
}

export default defineRule(createOwnerMapRule(loadExceptionLedger(RULE_NAME).entries));
