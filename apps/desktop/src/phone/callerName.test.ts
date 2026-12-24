import { describe, expect, it } from "vitest";
import { checkCallerName } from "./callerName";

describe("checkCallerName", () => {
  it("accepts up to 15 letters, numbers, periods, commas and spaces", () => {
    for (const name of ["MAPLE ST VET", "St. Clair Vets", "Vets, No. 9", "ABCDEFGHIJKLMNO"]) {
      expect(checkCallerName(name)).toMatchObject({ fits: true, problems: [] });
    }
    expect(checkCallerName("  MAPLE ST VET ")).toMatchObject({ name: "MAPLE ST VET", length: 12, fits: true });
  });

  it("says what doesn't fit", () => {
    expect(checkCallerName("ABCDEFGHIJKLMNOP").problems).toEqual(["too_long"]);
    expect(checkCallerName("24 Hour Vets").problems).toEqual(["start"]);
    expect(checkCallerName("Paws & Claws").problems).toEqual(["characters"]);
    expect(checkCallerName("Clínica Vet").problems).toEqual(["characters"]);
    expect(checkCallerName("4 Paws & Claws Hospital").problems).toEqual(["too_long", "start", "characters"]);
  });

  it("has nothing to say about an empty name, which doesn't fit either", () => {
    expect(checkCallerName("   ")).toEqual({ name: "", length: 0, problems: [], fits: false });
  });
});
