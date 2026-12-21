import { describe, expect, it } from "vitest";
import {
  cannotDisable, cannotEnable, changesBetween, cleanConfig, DEFAULT_CONFIG, defaultFeatures, setFeature, setType, type BusinessType, type Config,
} from "./features";

const business = (...types: BusinessType[]): Config => ({ types, features: defaultFeatures(types) });

describe("business types", () => {
  it.each([
    [["restaurant"], ["recipes", "kitchen", "tables"]],
    [["coffee"], ["recipes", "kitchen", "reception"]],
    [["restaurant", "coffee"], ["recipes", "kitchen", "reception", "tables"]],
    [["restaurant", "coffee", "bar"], ["recipes", "kitchen", "reception", "tables"]],
    [["retail", "supermarket"], []],
  ] as [BusinessType[], string[]][])("%s starts with %s, each once", (types, features) => {
    expect(defaultFeatures(types)).toEqual(features);
  });

  it("adds the new type's features and keeps the choices already made", () => {
    const chosen = setFeature(business("restaurant"), "tables", false);
    expect(setType(chosen, "coffee", true)).toEqual({ types: ["restaurant", "coffee"], features: ["recipes", "kitchen", "reception"] });
  });

  it("keeps features when a type is removed", () => {
    expect(setType(business("restaurant", "coffee"), "coffee", false).features).toEqual(["recipes", "kitchen", "reception", "tables"]);
  });

  it("needs at least one type", () => {
    expect(() => setType(business("bar"), "bar", false)).toThrow("at least one type");
  });
});

describe("feature dependencies", () => {
  it("will not switch off a feature another one needs, and says which", () => {
    expect(cannotDisable(DEFAULT_CONFIG, "kitchen")).toBe("Reception display needs Food and drink preparation. Switch it off first.");
    expect(() => setFeature(DEFAULT_CONFIG, "kitchen", false)).toThrow("Reception display");
  });

  it("will not switch on a feature before what it needs", () => {
    expect(cannotEnable(business("retail"), "reception")).toBe("Switch on Food and drink preparation first.");
  });

  it("refuses features that are not built", () => {
    expect(cannotEnable(business("bar"), "bottles")).toBe("Bottle reconciliation is not built yet.");
  });

  it("drops what this version does not know", () => {
    expect(cleanConfig({ types: ["coffee", "spa"], features: ["kitchen", "teleport"] })).toEqual({ types: ["coffee"], features: ["kitchen"] });
  });

  it("records each switch", () => {
    const after = setType(business("restaurant"), "coffee", true);
    expect(changesBetween(business("restaurant"), after, 5, "me").map((c) => `${c.kind}:${c.key}:${c.enabled}`))
      .toEqual(["type:coffee:true", "feature:reception:true"]);
  });
});
