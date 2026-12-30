/**
 * How a person says a declared Zerops service type: what kind of service it is and which
 * version, for every surface that names a service by its type.
 */

/** A service type for people: `postgresql@17` → postgresql, `valkey:single` → valkey. */
export function typeWord(serviceType: string | null): string | null {
  return serviceType === null ? null : (serviceType.split(/[@:]/u)[0] ?? null);
}

export const RUNTIME_WORDS: Readonly<Record<string, string>> = {
  alpine: "Container",
  bun: "Bun app",
  deno: "Deno app",
  docker: "Docker container",
  dotnet: ".NET app",
  elixir: "Elixir app",
  gleam: "Gleam app",
  go: "Go app",
  java: "Java app",
  nginx: "Static site",
  nodejs: "Node.js app",
  php: "PHP app",
  "php-apache": "PHP app",
  "php-nginx": "PHP app",
  python: "Python app",
  ruby: "Ruby app",
  rust: "Rust app",
  static: "Static site",
  swarm: "Container pool",
  "swarm-vm": "Container pool",
  ubuntu: "Container",
};

export type VaultServiceKind = "app" | "database" | "cache" | "search" | "storage" | "messaging";

export const MANAGED_WORDS: Readonly<
  Record<string, { readonly kind: VaultServiceKind; readonly words: string }>
> = {
  clickhouse: { kind: "database", words: "Analytics database · ClickHouse" },
  elasticsearch: { kind: "search", words: "Search · Elasticsearch" },
  kafka: { kind: "messaging", words: "Messaging · Kafka" },
  keydb: { kind: "cache", words: "Cache · KeyDB" },
  mariadb: { kind: "database", words: "Database · MariaDB" },
  meilisearch: { kind: "search", words: "Search · Meilisearch" },
  mongodb: { kind: "database", words: "Database · MongoDB" },
  mysql: { kind: "database", words: "Database · MySQL" },
  nats: { kind: "messaging", words: "Messaging · NATS" },
  "object-storage": { kind: "storage", words: "File storage" },
  postgresql: { kind: "database", words: "Database · PostgreSQL" },
  qdrant: { kind: "database", words: "Vector database · Qdrant" },
  rabbitmq: { kind: "messaging", words: "Messaging · RabbitMQ" },
  redis: { kind: "cache", words: "Cache · Redis" },
  "shared-storage": { kind: "storage", words: "Shared disk" },
  typesense: { kind: "search", words: "Search · Typesense" },
  valkey: { kind: "cache", words: "Cache · Valkey" },
};

/** What a service Zerops runs is, by its type; a type not known is a database. */
export const managedKind = (serviceType: string | null): VaultServiceKind =>
  MANAGED_WORDS[typeWord(serviceType) ?? ""]?.kind ?? "database";

/**
 * A declared service type as a person reads it, with its version: `postgresql@18` → "Database ·
 * PostgreSQL 18", `nodejs@22` → "Node.js app 22"; a type nobody named here stays as written.
 */
export function serviceTypeWords(serviceType: string): string {
  const type = typeWord(serviceType) ?? serviceType;
  const words = MANAGED_WORDS[type]?.words ?? RUNTIME_WORDS[type] ?? type;
  const version = serviceType.split("@")[1]?.trim();
  // A pool's version is the platform's own, never a choice of the app's.
  const unsaid = version === undefined || version === "" || version === "latest";
  return unsaid || type.startsWith("swarm") ? words : `${words} ${version}`;
}

/**
 * What a declared service runs, short, as a sheet names a service it creates: its technology and
 * version ("PostgreSQL 18", "Valkey 7.2", "Bun 1.4", "File storage"), never its base image.
 */
export function serviceKindWords(serviceType: string): string {
  const words = serviceTypeWords(serviceType.replace(/^(?:alpine|ubuntu)\//u, ""));
  const at = words.indexOf(" · ");
  return (at === -1 ? words : words.slice(at + 3)).replace(/ app\b/u, "");
}
