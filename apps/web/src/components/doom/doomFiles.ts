/** Where the game's own page and files are served, beside Mate's bundle. */
export const DOOM_HOME = `${import.meta.env.BASE_URL}doom/`;

/** One of the game's files, read when a person has opened it. */
export async function readDoomFile(name: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(DOOM_HOME + name, { signal });
  if (!response.ok) throw new Error(`${name} answered ${response.status}`);
  return response.arrayBuffer();
}

export async function unpacked(packed: ArrayBuffer): Promise<ArrayBuffer> {
  const [first, second] = new Uint8Array(packed);
  // Some servers have unpacked it already, by its content encoding.
  if (first !== 0x1f || second !== 0x8b) return packed;
  return new Response(
    new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}
