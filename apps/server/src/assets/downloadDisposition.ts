/** RFC 6266 disposition with an ASCII fallback name plus a UTF-8 `filename*`. */
export function downloadContentDisposition(fileName?: string): string {
  if (fileName === undefined) {
    return "attachment";
  }
  // toWellFormed: encodeURIComponent throws URIError on unpaired surrogates.
  // eslint-disable-next-line no-control-regex -- Header filenames must strip ASCII controls.
  const sanitized = fileName.toWellFormed().replace(/[\u0000-\u001f"\\]/g, "_");
  // Some browsers decode a `%XX` in the legacy name, saving `a%20b` as `a b`: the fallback
  // loses that `%`, and the exact name rides in `filename*`.
  const asciiFallback = sanitized.replace(/[^\u0020-\u007e]|%(?=[0-9a-f]{2})/gi, "_");
  const needsExtended = asciiFallback !== sanitized;
  const extendedName = encodeURIComponent(sanitized).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${asciiFallback}"${
    needsExtended ? `; filename*=UTF-8''${extendedName}` : ""
  }`;
}
