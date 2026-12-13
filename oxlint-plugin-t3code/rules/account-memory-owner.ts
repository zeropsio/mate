import { defineRule, type ESTree } from "@oxlint/plugins";

/**
 * What the server said is kept beyond a component's life only in `accountMemory`
 * (`apps/web/src/zerops/accountMemory.ts`): bounded, and emptied when the account's lifetime
 * closes. A module-level `Map` keeps it for whoever signs in next and grows without end, whatever it
 * is named, so its shape is refused: a module-scope `new Map()` that starts empty, can be written
 * (not typed `ReadonlyMap`) and either holds values of a wire type (`@t3tools/contracts`,
 * `@t3tools/client-runtime`) or is written in a `.then` callback, from a reply. A table filled
 * where it is declared, a `Set` of done-once marks and a `WeakMap` keyed by a live object are
 * not memories of the server.
 */
const RULE_NAME = "account-memory-owner";
const OWNERS = ["apps/web/src/zerops/accountMemory.ts", "apps/web/src/zerops/accountLifetime.ts"];
const SOURCE_PATH = /(?:^|\/)(apps\/web\/src\/.+)$/u;
const OUT_OF_SCOPE =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|design\/|kit\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
const WIRE_SOURCE = /^@t3tools\/(?:contracts|client-runtime)(?:\/|$)/u;
const READ_ONLY = "ReadonlyMap";
const MESSAGE =
  "Keep what the server said in accountMemory (apps/web/src/zerops/accountMemory.ts): a module Map outlives the account and grows without end.";

type Loose = { readonly type?: string; readonly [key: string]: unknown };

const typeNames = (value: unknown, into: Set<string>): Set<string> => {
  if (value === null || typeof value !== "object") return into;
  if (Array.isArray(value)) {
    for (const item of value) typeNames(item, into);
    return into;
  }
  const node = value as Loose;
  if (node.type === "TSTypeReference") {
    const name = node.typeName as Loose | undefined;
    if (name?.type === "Identifier") into.add(name.name as string);
  }
  for (const [key, child] of Object.entries(node)) if (key !== "parent") typeNames(child, into);
  return into;
};

const annotationOf = (id: ESTree.Node): unknown =>
  (id as unknown as { typeAnnotation?: { typeAnnotation?: unknown } }).typeAnnotation
    ?.typeAnnotation;

const isModuleScope = (declarator: ESTree.VariableDeclarator): boolean => {
  const declaration = declarator.parent;
  const holder = declaration?.parent;
  return (
    holder?.type === "Program" ||
    (holder?.type === "ExportNamedDeclaration" && holder.parent?.type === "Program")
  );
};

// Whether a write runs on a reply: inside a `.then` callback.
const onReply = (node: ESTree.Node): boolean => {
  for (let at = node.parent; at !== null && at !== undefined; at = at.parent) {
    if (
      at.type === "CallExpression" &&
      at.callee.type === "MemberExpression" &&
      !at.callee.computed &&
      at.callee.property.type === "Identifier" &&
      at.callee.property.name === "then" &&
      at.arguments.some((argument) => argument === node || isInside(node, argument))
    )
      return true;
  }
  return false;
};

const isInside = (node: ESTree.Node, outer: ESTree.Node): boolean => {
  for (let at: ESTree.Node | null | undefined = node; at; at = at.parent)
    if (at === outer) return true;
  return false;
};

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Keep what the server said only in accountMemory." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || OUT_OF_SCOPE.test(path) || OWNERS.includes(path)) return {};
    const wireTypes = new Set<string>();
    const collections = new Map<string, ESTree.VariableDeclarator>();
    const reported = new Set<ESTree.Node>();
    const report = (node: ESTree.Node) => {
      if (reported.has(node)) return;
      reported.add(node);
      context.report({ node, message: `[${RULE_NAME}] ${MESSAGE}` });
    };
    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (!WIRE_SOURCE.test(node.source.value)) return;
        for (const specifier of node.specifiers) wireTypes.add(specifier.local.name);
      },
      VariableDeclarator(node: ESTree.VariableDeclarator) {
        const init = node.init;
        if (
          init?.type !== "NewExpression" ||
          init.callee.type !== "Identifier" ||
          init.callee.name !== "Map" ||
          init.arguments.length > 0 ||
          node.id.type !== "Identifier" ||
          !isModuleScope(node)
        )
          return;
        const annotated = typeNames(annotationOf(node.id), new Set());
        if (annotated.has(READ_ONLY)) return;
        collections.set(node.id.name, node);
      },
      CallExpression(node: ESTree.CallExpression) {
        const callee = node.callee;
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.object.type !== "Identifier" ||
          callee.property.type !== "Identifier" ||
          callee.property.name !== "set"
        )
          return;
        const declarator = collections.get(callee.object.name);
        if (declarator !== undefined && onReply(node)) report(declarator);
      },
      "Program:exit"() {
        for (const declarator of collections.values()) {
          // The values a map holds: its second type argument, written on `new Map` or its annotation.
          const valueType = (args: unknown) =>
            ((args as { params?: unknown[] } | undefined)?.params ?? [])[1];
          const annotation = annotationOf(declarator.id) as Loose | undefined;
          const held = typeNames(
            [
              valueType(annotation?.typeArguments),
              valueType((declarator.init as unknown as Loose).typeArguments),
            ],
            new Set(),
          );
          if ([...held].some((name) => wireTypes.has(name))) report(declarator);
        }
      },
    };
  },
});
