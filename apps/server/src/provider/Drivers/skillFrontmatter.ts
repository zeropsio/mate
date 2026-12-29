/**
 * Quotes plain `key: value` scalars that contain `: `, which Claude Code and agy accept in a
 * skill's frontmatter but YAML rejects. Comments, quoted and flow values, block scalars and the
 * YAML structure stay as they are; a key holding a colon (`foo:bar: x`) is no `key: value` line.
 */
export function quoteColonPlainScalars(frontmatter: string): string {
  return frontmatter.replace(
    /^([\w-]+:[ \t]+)([^\r\n]*)/gm,
    (line, prefix: string, value: string) => {
      const comment = value.search(/[ \t]#/);
      const raw = comment === -1 ? value : value.slice(0, comment);
      const scalar = raw.replace(/[ \t]+$/, "");
      if (!/:[ \t]/.test(raw) || /^(?:["'[\]{}|>&*!#%@`]|[-?:](?:[ \t]|$))/.test(scalar)) {
        return line;
      }
      return `${prefix}${JSON.stringify(scalar)}${value.slice(scalar.length)}`;
    },
  );
}

/**
 * Quotes single-line `key: value` values holding a YAML special character, as Claude Code does
 * when a skill's frontmatter does not parse (`argument-hint: [file] [format]`). Comments, tags,
 * anchors, aliases, block headers, quoted values and indented lines stay as they are.
 */
export function quoteSpecialValues(frontmatter: string): string {
  return frontmatter.replace(
    /^([a-zA-Z_-]+:[ \t]+)(\S[^\r\n]*)/gm,
    (line, prefix: string, value: string) => {
      const trimmed = value.trimEnd();
      const isBlock = /^[|>](?:[1-9][+-]?|[+-][1-9]?)?(?:[ \t]+#.*)?$/.test(trimmed);
      const isQuoted = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')(?:[ \t]+#.*)?$/.test(trimmed);
      if (isBlock || isQuoted || /^(?:#|(?:!!?\S*|[&*]\S+)(?:\s|$))/.test(trimmed)) return line;
      // A ` #` that YAML-special text follows (`Tag #beta [now]`) is the value's, no comment.
      const found = trimmed.search(/[ \t]#/);
      const comment = /[{}[\]*&!|>%@`]|:[ \t]/.test(trimmed.slice(found + 2)) ? -1 : found;
      const scalar = (comment === -1 ? trimmed : trimmed.slice(0, comment)).replace(/[ \t]+$/, "");
      if (!/[{}[\]*&#!|>%@`]|:[ \t]/.test(scalar)) return line;
      return `${prefix}${JSON.stringify(scalar)}${trimmed.slice(scalar.length)}`;
    },
  );
}
