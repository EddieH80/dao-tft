import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildVocab, resolveName } from "../vocab";
import { REAL_TEST_FILES, REAL_TEST_SNAPSHOTS, checkRealExamples, type RealTestName } from "../real-test";
import {
  SNAPSHOTS_DIR,
  SNAPSHOT_FILES,
  archiveCurrent,
  currentMatchesSnapshot,
  loadSnapshot,
  snapshotManifest,
  type SnapshotManifest,
} from "../snapshots";
import { DATA_SNAPSHOTS, DATA_VERSION } from "../generate";
import { exportTrainPrompts } from "./prompts";
import { SYNTHETIC_TEST_SNAPSHOT, loadTestSet, testSetSnapshot } from "./testsets";

const PINS = [SYNTHETIC_TEST_SNAPSHOT, ...Object.values(REAL_TEST_SNAPSHOTS)];
const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

/** A copy of an archive in a temp dir, with its snapshot changed and its manifest re-hashed. */
function alteredArchive(from: string, change: (snapshot: { units: { name: string }[] }) => void): { dir: string; id: string } {
  const dir = mkdtempSync(resolve(tmpdir(), "dao-snapshots-"));
  const id = "altered";
  mkdirSync(resolve(dir, id));
  // Only the files the source archive has: older ones predate galaxies.json.
  const files = SNAPSHOT_FILES.filter((f) => snapshotManifest(from).files[f]);
  for (const f of files) copyFileSync(resolve(SNAPSHOTS_DIR, from, f), resolve(dir, id, f));
  const snapshot = JSON.parse(readFileSync(resolve(dir, id, "snapshot.json"), "utf8"));
  change(snapshot);
  writeFileSync(resolve(dir, id, "snapshot.json"), JSON.stringify(snapshot));
  const manifest: SnapshotManifest = { ...snapshotManifest(from), id };
  manifest.files = Object.fromEntries(files.map((f) => [f, sha256(readFileSync(resolve(dir, id, f)))]));
  writeFileSync(resolve(dir, id, "manifest.json"), JSON.stringify(manifest));
  return { dir, id };
}

describe("game-data archives", () => {
  it("every test set is pinned to an archive that loads and matches its manifest", () => {
    for (const id of new Set(PINS)) {
      const data = loadSnapshot(id);
      expect(data.id).toBe(id);
      expect(data.catalog.snapshot.set).toBe(snapshotManifest(id).set);
      expect(data.augmentStages.map((s) => s.stage)).toEqual(["2-1", "3-2", "4-2"]);
    }
    expect(testSetSnapshot("synthetic")).toBe(SYNTHETIC_TEST_SNAPSHOT);
    for (const k of Object.keys(REAL_TEST_FILES) as RealTestName[]) expect(testSetSnapshot(k)).toBe(REAL_TEST_SNAPSHOTS[k]);
    expect(loadTestSet("real").snapshot).toBe(REAL_TEST_SNAPSHOTS.real);
  });

  // Data v1 is gitignored, like all generated data.
  const v1Manifest = resolve(SNAPSHOTS_DIR, "../v1/manifest.json");
  it.skipIf(!existsSync(v1Manifest))("synthetic-v1's pin is the snapshot data v1 was generated from", () => {
    const manifest = JSON.parse(readFileSync(v1Manifest, "utf8")) as { snapshot: { sha256: string } };
    expect(snapshotManifest(SYNTHETIC_TEST_SNAPSHOT).files["snapshot.json"]).toBe(manifest.snapshot.sha256);
  });

  it("every data version is tied to an archive that loads", () => {
    expect(DATA_SNAPSHOTS[DATA_VERSION]).toBeDefined();
    for (const id of new Set(Object.values(DATA_SNAPSHOTS))) expect(loadSnapshot(id).id).toBe(id);
  });

  // Generated data is gitignored.
  const dataManifests = Object.keys(DATA_SNAPSHOTS)
    .map((version) => ({ version, file: resolve(SNAPSHOTS_DIR, "..", version, "manifest.json") }))
    .filter(({ file }) => existsSync(file));
  it.skipIf(!dataManifests.length)("each generated data version's snapshot is its pin's", () => {
    for (const { version, file } of dataManifests) {
      const manifest = JSON.parse(readFileSync(file, "utf8")) as { snapshot: { sha256: string } };
      expect(snapshotManifest(DATA_SNAPSHOTS[version]).files["snapshot.json"], version).toBe(manifest.snapshot.sha256);
    }
  });

  const trainFile = resolve(SNAPSHOTS_DIR, "..", DATA_VERSION, "train.jsonl");
  it.skipIf(!existsSync(trainFile))("train prompts record the data version's pin", () => {
    expect(exportTrainPrompts("prompt-v2", "val").header.snapshot?.id).toBe(DATA_SNAPSHOTS[DATA_VERSION]);
  });

  it("refuses an archive whose files don't match its manifest", () => {
    const { dir, id } = alteredArchive(SYNTHETIC_TEST_SNAPSHOT, () => {});
    writeFileSync(resolve(dir, id, "aliases.json"), readFileSync(resolve(dir, id, "aliases.json"), "utf8") + " ");
    expect(() => loadSnapshot(id, dir)).toThrow(/aliases\.json doesn't match/);
    expect(() => loadSnapshot("no-such-archive")).toThrow(/No game-data archive/);
  });

  it("never overwrites an archive, and checks the id", () => {
    expect(() => archiveCurrent(SYNTHETIC_TEST_SNAPSHOT)).toThrow(/never overwritten/);
    expect(() => archiveCurrent("Set 19!")).toThrow(/--id/);
  });

  it("names come from the archive, not from src/data", () => {
    const { dir, id } = alteredArchive(SYNTHETIC_TEST_SNAPSHOT, (s) => {
      s.units.find((u) => u.name === "Akali")!.name = "Zzakali";
    });
    const pinned = buildVocab(loadSnapshot(id, dir));
    const current = buildVocab();
    expect(pinned.dataId).toBe(id);
    expect(resolveName(pinned.lexicon, "zzakali")).toBe("DA_18_Akali_AD");
    expect(resolveName(current.lexicon, "zzakali")).toBeNull();
    // The checker judges names against the vocab it is given.
    const row = JSON.stringify({ id: "r0001", text: "Zzakali 2", label: { set: [{ name: "Zzakali", stars: 2 }] }, status: "draft" });
    expect(checkRealExamples(row, pinned).issues).toEqual([]);
    expect(checkRealExamples(row, current).issues.map((i) => i.message)).toEqual([
      expect.stringMatching(/"Zzakali" in set doesn't resolve/),
    ]);
  });

  it("while src/data still equals a pin, its names are the current ones", () => {
    // After a data refresh this no longer holds, and nothing depends on it; it shows that pinning
    // changed no result made before the archive existed.
    for (const id of new Set(PINS)) {
      if (!currentMatchesSnapshot(id)) continue;
      const pinned = buildVocab(loadSnapshot(id));
      const current = buildVocab();
      expect(pinned.entities).toEqual(current.entities);
      expect(pinned.pools).toEqual(current.pools);
    }
  });
});
