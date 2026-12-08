import { expect, it } from "vite-plus/test";

import { placeReadersOf } from "./place/placeReaders.ts";

// witness: packages/client-runtime/src/data/projections/place/placeReaders.ts | if (repository.access === "unavailable" && repositories[repository.repo] !== undefined) → if (repository.access === "unavailable" && repositories[repository.repo] === undefined)
it("PJ287: Who reads a repository has one wording: Code's row and a Git Stage's row name HQ's readers, public visibility or why HQ has no list in the same words, and a Stage whose read failed says why; breaks: one Stage's failed read of a shared repository overwrites the answer another Stage read", () => {
  const readers = placeReadersOf({
    weather: {
      state: "known",
      repositories: [
        { repo: "weather-web", access: "listed", readers: ["ada-git", "bo-git"] },
        { repo: "weather-api", access: "public", readers: [] },
      ],
    },
    forecast: {
      state: "known",
      repositories: [
        { repo: "weather-web", access: "unavailable", readers: [] },
        { repo: "forecast", access: "too_many", readers: [] },
      ],
    },
    harbor: { state: "failed", words: "HQ couldn't reach GitHub" },
  });
  expect(readers.repositories).toEqual({
    "weather-web": "Read by: ada-git, bo-git",
    "weather-api": "Anyone can read it",
    forecast: "The repository has too many readers for HQ to list here",
  });
  expect(readers.stages.weather?.repositories["weather-web"]).toBe(
    readers.repositories["weather-web"],
  );
  expect(readers.stages.harbor?.failed).toBe("HQ couldn't reach GitHub");
});
