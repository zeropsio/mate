/**
 * Quotes plain `key: value` scalars that contain `: `, which Claude Code and agy accept in a
 * skill's frontmatter but YAML rejects. Comments, quoted and flow values, block scalars and the
 * YAML structure stay as they are.
 */
export function quoteColonPlainScalars(frontmatter: string): string {
  return frontmatter.replace(
    /^([\w-]+:[ \t]*)([^\r\n]*)/gm,
    (line, prefix: string, value: string) => {
      const scalar = value.split(/[ \t]+#/)[0] ?? "";
      if (!/:[ \t]/.test(scalar) || /^(?:["'[\]{}|>&*!#%@`]|[-?:](?:[ \t]|$))/.test(scalar)) {
        return line;
      }
      return `${prefix}${JSON.stringify(scalar)}${value.slice(scalar.length)}`;
    },
  );
}
