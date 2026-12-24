import { describe, expect, it } from "vitest";
import { nameRoutes, numberCountry } from "./area";

// 555-01xx numbers in real area codes: reserved for examples, never anyone's.
describe("numberCountry", () => {
  it.each([
    ["+12125550100", "us"], // New York
    ["+13105550100", "us"], // California
    ["+19075550100", "us"], // Alaska
    ["+14165550100", "ca"], // Toronto
    ["+15145550100", "ca"], // Montreal
    ["+18675550100", "ca"], // the territories
    ["+19425550100", "ca"], // a newer Ontario code
    ["+18005550100", "toll_free"],
    ["+18885550100", "toll_free"],
    ["+18765550100", "other"], // Jamaica
    ["+14415550100", "other"], // Bermuda
    ["+442079460100", "other"], // London
    ["+15555550100", "unsure"], // not an area code
    ["+17875550100", "unsure"], // Puerto Rico: a US territory
    ["+16005550100", "unsure"], // Canadian, but not tied to a place
    ["+1212555", "unsure"],
  ])("%s is %s", (number, country) => {
    expect(numberCountry(number)).toBe(country);
  });
});

describe("nameRoutes", () => {
  it("goes by who the number comes from first, then its country", () => {
    expect(nameRoutes("+12125550100", "verified")).toEqual(["own"]);
    expect(nameRoutes("+12125550100", "twilio_number")).toEqual(["us"]);
    expect(nameRoutes("+14165550100", "twilio_number")).toEqual(["ca"]);
    expect(nameRoutes("+18005550100", "twilio_number")).toEqual(["toll_free"]);
    expect(nameRoutes("+442079460100", "twilio_number")).toEqual(["other"]);
  });

  it("shows every case that could apply when it isn't sure", () => {
    expect(nameRoutes("+15555550100", "twilio_number")).toEqual(["us", "ca"]);
    expect(nameRoutes("+14165550100", null)).toEqual(["ca", "own"]);
    expect(nameRoutes("+15555550100", undefined)).toEqual(["us", "ca", "own"]);
  });
});
