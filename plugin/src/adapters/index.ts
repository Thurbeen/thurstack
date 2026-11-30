import type { AlertSource } from "../ports/alerts.ts";
import type { ForgeListing } from "../ports/forge-listing.ts";
import type { Paging } from "../ports/paging.ts";
import type { Platform } from "../ports/platform.ts";
import type { ReviewEngine } from "../ports/review-engine.ts";
import type { Tracker } from "../ports/tracker.ts";
import { fakeAlerts, fakePaging, fakePlatform, fakeTracker } from "./fake.ts";
import { fakeForge } from "./fake-forge.ts";
import { github } from "./github.ts";
import { gitlab } from "./gitlab.ts";

export const forgeListings: Record<string, ForgeListing> = {
  fake: fakeForge,
  github,
  gitlab,
};

export const reviewEngines: ReviewEngine[] = [{ name: "generic" }, { name: "thurview" }];

export const trackers: Record<string, Tracker> = { fake: fakeTracker };

export const platforms: Record<string, Platform> = { fake: fakePlatform };

export const alertSources: Record<string, AlertSource> = { fake: fakeAlerts };

export const pagings: Record<string, Paging> = { fake: fakePaging };
