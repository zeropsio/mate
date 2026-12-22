/** What the app's source says is out: `latest.json`, beside the files it names, each by its build ("mac-arm64"). */
export interface Latest {
  readonly version: string;
  readonly files: Readonly<Record<string, { readonly name: string; readonly sha256: string }>>;
}

const VERSION = /^\d+\.\d+\.\d+$/u;
const FILE = /^[\w.-]+\.zip$/u;
const SHA256 = /^[0-9a-f]{64}$/u;

export function readLatest(value: unknown): Latest | null {
  if (typeof value !== "object" || value === null) return null;
  const { version, files } = value as Partial<Latest>;
  if (typeof version !== "string" || !VERSION.test(version)) return null;
  return typeof files === "object" && files !== null ? { version, files } : null;
}

export function fileFor(latest: Latest, build: string) {
  const file = latest.files[build];
  return file !== undefined && FILE.test(file.name) && SHA256.test(file.sha256) ? file : null;
}

export function isNewer(version: string, than: string): boolean {
  const [a, b] = [version, than].map((text) => text.split(".").map(Number));
  for (const at of [0, 1, 2]) {
    const difference = (a?.[at] ?? 0) - (b?.[at] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}
