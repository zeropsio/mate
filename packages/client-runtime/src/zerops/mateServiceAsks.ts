import type { HqMate } from "./hq/client.ts";
import type { HqMateServiceAsk } from "@t3tools/shared/hqStream";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import { serviceKindWords } from "./serviceTypeWords.ts";

const words = {
  title: (mate: string, services: string) => `${mate}'s app needs ${services}`,
  phrase: (mate: string, services: string) => `Create ${services} for ${mate}?`,
  added: (who: string, object: string) => `${who} added ${object}.`,
  cost: (mate: string, plural: boolean, object: string) =>
    `${plural ? "They" : "It"} would run in ${mate}'s Zerops project, and Zerops bills for ${object}.`,
  meanwhile: (mate: string) => `Until then ${mate}'s app stays on its last version.`,
  creating: (services: string) => `Creating ${services}`,
  needs: (services: string, count: number) =>
    `Needs ${count === 1 ? services : countWords(count, "service")}`,
  owner: (mate: string, object: string) => `${mate}'s owner can create ${object}.`,
  failure: (service: string, failed: string) => `Zerops could not create ${service}: ${failed}`,
  create: "Create",
  retry: "Try again",
  notNow: "Not now",
  answering: "Answering…",
  starting: "Creating…",
  changed: "What it needs has changed. Look at it again.",
  alreadyCreating: "It is already being created.",
};

export function askedServiceName({ hostname, type }: Pick<HqMateServiceAsk, "hostname" | "type">) {
  if (!type) return hostname;
  const kind = serviceKindWords(type);
  return hostname.toLowerCase() === serviceKindWords(type.split("@")[0]!).toLowerCase()
    ? kind
    : `${hostname} (${kind})`;
}

export function mateServiceAsks(
  mate: Pick<HqMate, "serviceAsks" | "answersServices"> | null | undefined,
  name: string,
) {
  const all = mate?.serviceAsks;
  if (!mate || !all?.length) return undefined;
  const open = all.filter(({ answer }) => answer !== "create" && answer !== "not_now");
  const declined = all.filter(({ answer }) => answer === "not_now");
  const creating = all.filter(({ answer }) => answer === "create");
  const selected = open.length ? open : declined.length ? declined : creating;
  const state = open.length ? "open" : declined.length ? "declined" : "creating";
  const plural = selected.length > 1;
  const object = plural ? "them" : "it";
  const services = listWords(selected.map(askedServiceName));
  const changes = new Map(
    selected.flatMap(({ change }) => (change ? [[change.number, change.title] as const] : [])),
  );
  const source = listWords(
    [...changes].map(([number, title]) =>
      oneOrMany(changes.size, `#${number} “${title}”`, `#${number}`),
    ),
  );
  const failures =
    state === "creating"
      ? []
      : selected.flatMap((ask) =>
          ask.failed ? [words.failure(askedServiceName(ask), ask.failed)] : [],
        );
  const can =
    mate.answersServices === true &&
    selected.every(({ answer }) => answer === "asked" || answer === "not_now");
  // HQ takes 50 in one answer; the rest stay asked.
  const asks = selected.map(({ id }) => id).slice(0, 50);
  const title = words.title(name, services);
  const remark =
    state === "creating"
      ? ""
      : [
          source && selected.every((ask) => ask.change) && words.added(source, object),
          words.cost(name, plural, object),
          words.meanwhile(name),
          !mate.answersServices && words.owner(name, object),
          creating.length > 0 && words.creating(listWords(creating.map(askedServiceName))),
        ]
          .filter(Boolean)
          .join(" ");
  return {
    state,
    standing: state === "creating" ? "creating" : "needs",
    title,
    /** The badge names one service; several it only counts. */
    counted: plural,
    remark,
    failures,
    phrase: words.phrase(name, services),
    badge: state === "creating" ? words.creating(services) : words.needs(services, selected.length),
    label: failures.length ? words.retry : words.create,
    create: can ? { answer: "create" as const, asks } : undefined,
    notNow: can && state === "open" ? { answer: "not_now" as const, asks } : undefined,
  } as const;
}

export type MateServiceAsks = NonNullable<ReturnType<typeof mateServiceAsks>>;
export { words as SERVICE_ASK_WORDS };
