import { expect, test } from "bun:test";
import { parseAppRelease, shouldOfferUpdate } from "./update.ts";

const release = { versionCode: 500, versionName: "0.3.0", builtAt: "2026-12-03T09:00:00Z", bytes: 10, sha256: "a".repeat(64) };

test("only a complete release is accepted", () => {
  expect(parseAppRelease(release)).toEqual(release);
  for (const bad of [null, "x", { ...release, versionCode: 0 }, { ...release, bytes: 0 }, { ...release, sha256: "zz" }])
    expect(parseAppRelease(bad)).toBeNull();
});

test("offers newer builds only, and not one put off with Later", () => {
  expect(shouldOfferUpdate(499, release)).toBe(true);
  expect(shouldOfferUpdate(500, release)).toBe(false);
  expect(shouldOfferUpdate(499, release, 500)).toBe(false);
  expect(shouldOfferUpdate(498, release, 499)).toBe(true);
  expect(shouldOfferUpdate(null, release)).toBe(false);
});
