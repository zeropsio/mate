import type { AddressPlace, Answers, AppAddress, AppAddressesInput } from "./appAddresses.ts";
import type { AddressVersion } from "./mateAddresses.ts";

export function answersOf(
  _address: {
    readonly place: AddressPlace;
    readonly projectId: string | undefined;
    readonly service: string;
    readonly host: string;
  },
  _input: AppAddressesInput,
): Answers {
  return "unknown";
}

export function offered(address: AppAddress): boolean {
  return address.answers === "serves" || address.answers === "unknown";
}

export function answerLine(
  _version: AddressVersion,
  _answers: Answers,
  line: ReadonlyArray<string>,
): ReadonlyArray<string> {
  return line;
}
