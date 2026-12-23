/**
 * Archived game data, so each test set is always prompted, checked and scored against the names that
 * existed when it was made (docs/ml-plan.md, decision log 2026-12-22). The app's data (src/data/)
 * refreshes and will move to a new set; a test set typed in Set 18 must keep Set 18's names.
 *
 * An archive is a copy of the name-bearing files: the snapshot, aliases.json, the three augment
 * pools and, from Set 19's galaxies on, galaxies.json, plus a manifest with their sha256. It is
 * never edited; a new set (or a new kind of name) gets a new archive.
 *
 * Usage: npm run ml:archive-snapshot -- --id set18-2026-11-14   (copies the current src/data files)
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { aliases as currentAliases, gameAugmentStages as currentStages, catalog as currentCatalog } from "../../src/data";
import { AliasesSchema, GalaxiesSchema, StageAugmentsSchema, type Aliases, type Snapshot } from "../../src/data/schema";
import { validateAliases } from "../../src/data/validate";
import { Catalog } from "../../src/engine/catalog";

const ROOT = resolve(__dirname, "../..");
export const SNAPSHOTS_DIR = resolve(ROOT, "ml-data", "snapshots");
const DATA_DIR = resolve(ROOT, "src", "data");

/** The three augment selections and their pool files, in the order they are offered. */
const POOL_FILES = [
  ["2-1", "augments-2-1.json"],
  ["3-2", "augments-3-2.json"],
  ["4-2", "augments-4-2.json"],
] as const;
/** Every file a new archive holds: everything buildVocab reads names from. */
export const SNAPSHOT_FILES = ["snapshot.json", "aliases.json", ...POOL_FILES.map(([, f]) => f), "galaxies.json"] as const;

/** What buildVocab needs: the catalog, the aliases and the augment pools. */
export interface GameData {
  /** The archive id, or "current" for the live src/data files. */
  id: string;
  catalog: Catalog;
  aliases: Aliases;
  augmentStages: readonly { stage: (typeof POOL_FILES)[number][0]; patch?: string; augments: { id: string }[] }[];
}

export interface SnapshotManifest {
  id: string;
  set: number;
  fetchedAt: string;
  /** sha256 of each file, by name. */
  files: Record<string, string>;
  /** Where the copy was taken from. */
  archivedFrom: { dir: "src/data"; commit: string; dirty: boolean; at: string };
}

/**
 * src/data as the game has it, built like an archive: untracked augments (Blind Box) stay in, since
 * the app, not the model, ignores them (src/data/untracked-augments.json).
 */
export const CURRENT_DATA: GameData = {
  id: "current",
  catalog: new Catalog(currentCatalog.snapshot, currentCatalog.galaxies),
  aliases: currentAliases,
  augmentStages: currentStages,
};

const sha256 = (content: string | Buffer) => createHash("sha256").update(content).digest("hex");

/** Loads an archive, refusing one whose files don't match its manifest. */
export function loadSnapshot(id: string, dir = SNAPSHOTS_DIR): GameData {
  const base = resolve(dir, id);
  const manifestPath = resolve(base, "manifest.json");
  if (!existsSync(manifestPath)) throw new Error(`No game-data archive "${id}" (${relative(ROOT, manifestPath)} is missing)`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as SnapshotManifest;
  if (manifest.id !== id) throw new Error(`Archive ${id}: its manifest says id "${manifest.id}"`);
  const read = (file: string) => {
    const content = readFileSync(resolve(base, file));
    if (sha256(content) !== manifest.files[file]) throw new Error(`Archive ${id}: ${file} doesn't match its manifest's sha256`);
    return JSON.parse(content.toString("utf8")) as unknown;
  };
  // Same parsing and checks as src/data/index.ts.
  const snapshot = read("snapshot.json") as Snapshot;
  // Archives made before galaxies existed have no galaxies.json, and so no galaxies.
  const galaxies = manifest.files["galaxies.json"] ? GalaxiesSchema.parse(read("galaxies.json")) : null;
  if (galaxies && galaxies.set !== snapshot.set) throw new Error(`Archive ${id}: galaxies.json is for set ${galaxies.set}`);
  const catalog = new Catalog(snapshot, galaxies?.galaxies ?? []);
  const aliases = AliasesSchema.parse(read("aliases.json"));
  const problems = validateAliases(aliases, catalog);
  if (problems.length) throw new Error(`Archive ${id}: invalid aliases:\n${problems.join("\n")}`);
  const augmentStages = POOL_FILES.map(([stage, file]) => {
    const pool = StageAugmentsSchema.parse(read(file));
    const unknown = pool.augments.filter((a) => !catalog.hasAugment(a.id)).map((a) => a.id);
    if (unknown.length) throw new Error(`Archive ${id}: unknown ${stage} augments: ${unknown.join(", ")}`);
    return { stage, ...pool };
  });
  return { id, catalog, aliases, augmentStages };
}

/** The archive's manifest, for recording which data a file was made with. */
export function snapshotManifest(id: string, dir = SNAPSHOTS_DIR): SnapshotManifest {
  return JSON.parse(readFileSync(resolve(dir, id, "manifest.json"), "utf8")) as SnapshotManifest;
}

/** Whether the live src/data files are byte-identical to an archive. */
export function currentMatchesSnapshot(id: string, dir = SNAPSHOTS_DIR): boolean {
  const manifest = snapshotManifest(id, dir);
  return SNAPSHOT_FILES.every((f) => sha256(readFileSync(resolve(DATA_DIR, f))) === manifest.files[f]);
}

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
}

/** Copies the current src/data files into a new archive. Never overwrites one. */
export function archiveCurrent(id: string, dir = SNAPSHOTS_DIR): SnapshotManifest {
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(id)) throw new Error(`--id: lowercase letters, digits, "." and "-" only`);
  const base = resolve(dir, id);
  if (existsSync(base)) throw new Error(`${relative(ROOT, base)} already exists; archives are never overwritten`);
  const files = Object.fromEntries(SNAPSHOT_FILES.map((f) => [f, sha256(readFileSync(resolve(DATA_DIR, f)))]));
  const snapshot = currentCatalog.snapshot;
  const manifest: SnapshotManifest = {
    id,
    set: snapshot.set,
    fetchedAt: snapshot.fetchedAt,
    files,
    archivedFrom: {
      dir: "src/data",
      commit: git(["rev-parse", "HEAD"]),
      dirty: git(["status", "--porcelain", "--", ...SNAPSHOT_FILES.map((f) => `src/data/${f}`)]) !== "",
      at: new Date().toISOString(),
    },
  };
  mkdirSync(base, { recursive: true });
  for (const f of SNAPSHOT_FILES) copyFileSync(resolve(DATA_DIR, f), resolve(base, f));
  writeFileSync(resolve(base, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  loadSnapshot(id, dir); // fails now, not at eval time, if the copy is unusable
  return manifest;
}

function main() {
  const i = process.argv.indexOf("--id");
  if (i < 0 || !process.argv[i + 1]) throw new Error("Usage: npm run ml:archive-snapshot -- --id <id>");
  const m = archiveCurrent(process.argv[i + 1]);
  console.log(`Archived set ${m.set} (fetched ${m.fetchedAt}) as ${relative(ROOT, resolve(SNAPSHOTS_DIR, m.id))}`);
}

if (require.main === module) main();
