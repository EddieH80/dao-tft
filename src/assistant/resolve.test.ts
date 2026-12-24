import { describe, expect, it } from "vitest";
import { aliases, catalog } from "@/data";
import { QuickLexicon } from "@/engine/quick";
import { resolveName as generatorResolve } from "../../scripts/ml/vocab";
import { resolveName, suggest } from "./resolve";

const lexicon = new QuickLexicon(catalog, aliases);
const id = (name: string) => {
  const r = resolveName(name, lexicon);
  return r.kind === "found" ? r.entry.id : null;
};

describe("resolveName", () => {
  it("finds aliases, full names, numerals, plurals and unique prefixes", () => {
    expect(id("ie")).toBe(lexicon.exact("ie")[0].id);
    expect(id("bows")).toBe(lexicon.exact("bow")[0].id);
    expect(id("B.F. Swords")).toBe(lexicon.exact("bfsword")[0].id);
    const numbered = catalog.snapshot.augments.find((a) => / II$/.test(a.name) && !catalog.untrackedReason(a.id))!;
    expect(id(numbered.name.replace(/ II$/, " 2"))).toBe(numbered.id);
  });

  it("resolves names in the same order as the data generator, so labels and the app agree", () => {
    // Every key, with the plural, numeral and prefix forms the fallbacks handle.
    const forms = new Set<string>();
    for (const { key } of lexicon.keys()) {
      forms.add(key).add(`${key}s`).add(`${key}es`).add(key.replace(/ii$/, "2")).add(key.replace(/i$/, "1"));
      for (let n = 3; n < key.length; n++) forms.add(key.slice(0, n));
    }
    let checked = 0;
    for (const f of forms) {
      expect(id(f), f).toBe(generatorResolve(lexicon, f));
      checked++;
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("reports several matches as ambiguous and nothing as unknown", () => {
    expect(resolveName("tons of stats", lexicon).kind).toBe("ambiguous");
    expect(resolveName("sett opener", lexicon).kind).toBe("unknown");
  });
});

describe("suggest: close names, offered and never substituted", () => {
  it("suggests by spelling", () => {
    const unit = catalog.snapshot.units.find((u) => u.name.length >= 6 && /^[a-z]+$/i.test(u.name))!;
    const typo = unit.name.slice(0, 2) + unit.name[3] + unit.name[2] + unit.name.slice(4); // swap two letters
    expect(suggest(typo, lexicon).map((e) => e.name)).toContain(unit.name);
  });

  it("suggests by a shared word", () => {
    const item = catalog.holdables.find((h) => h.name.split(" ").length >= 2 && h.name.split(" ")[0].length >= 5)!;
    const word = item.name.split(" ")[0];
    expect(suggest(`${word} slayer`, lexicon).map((e) => e.name)).toContain(item.name);
  });

  it("suggests nothing for a phrase that is nothing like a name", () => {
    expect(suggest("zzzz qqqq", lexicon)).toEqual([]);
  });
});
