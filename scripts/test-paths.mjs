import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Default scratch root for playtest artifacts (Chrome profiles, screenshots,
 * reports). Lives inside the repo (D:) so the chronically tight C: drive never
 * fills with test junk. Override with TEST_TMP_ROOT if you need another disk.
 */
export const TEST_TMP_ROOT = process.env.TEST_TMP_ROOT || path.join(repoRoot, '.test-tmp');

/** Resolve a named artifact directory under the scratch root. */
export const testTmpPath = (name) => path.join(TEST_TMP_ROOT, name);
