import type { ListOpenChanges } from "../ports/forge-listing.ts";
import type { ReviewEngine } from "../ports/review-engine.ts";
import { fakeForge } from "./fake-forge.ts";
import { github } from "./github.ts";
import { gitlab } from "./gitlab.ts";

export const forgeListings: Record<string, ListOpenChanges> = {
  fake: fakeForge,
  github,
  gitlab,
};

export const reviewEngines: ReviewEngine[] = [{ name: "generic" }, { name: "thurview" }];
