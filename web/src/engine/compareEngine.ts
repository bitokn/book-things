import { SequenceMatcher, type Match, type Opcode, type OpcodeTag } from './sequenceMatcher';

export const LIGATURES = ['ffi', 'ffl', 'ff', 'fi', 'fl'] as const;

export const MINOR_WORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'at', 'for', 'and', 'or', 'to',
  'by', 'from', 'with', 'as', 'is', 'it', 'this', 'that',
]);

export type RemovedLineReason =
  | 'page-number'
  | 'header/title'
  | 'caption/credit'
  | 'table/key-artifact';

export interface RemovedLine {
  reason: RemovedLineReason;
  text: string;
}

export type HunkKind =
  | 'artifact-spacing'
  | 'artifact-ligature'
  | 'punctuation'
  | 'vocab-edit'
  | 'major-structural';

export type DiffTag = OpcodeTag | 'reordered';

export interface InnerEdit {
  tag: OpcodeTag;
  aWords: string[];
  bWords: string[];
  aSpan: [number, number];
  bSpan: [number, number];
}

export interface DuplicateNotice {
  source: 'A' | 'B';
  matchedWords: number;
}

export interface DiffEntry {
  tag: DiffTag;
  kind: HunkKind;
  aSpan: [number, number];
  bSpan: [number, number];
  aWords: string[];
  bWords: string[];
  similarity?: number;
  innerEdits?: InnerEdit[];
  innerOpcodes?: Opcode[];
  duplicateNotice?: DuplicateNotice | null;
}

export type CompareMode = 'all' | 'major' | 'vocab';

export interface CompareOptions {
  mode: CompareMode;
  minMajorWords: number;
  showArtifacts: boolean;
  contextN: number;
  noCoalesce: boolean;
  maxDiffWords: number;
}

export const DEFAULT_COMPARE_OPTIONS: CompareOptions = {
  mode: 'all',
  minMajorWords: 10,
  showArtifacts: false,
  contextN: 6,
  noCoalesce: false,
  maxDiffWords: 60,
};

export interface ComparisonResult {
  tokensA: string[];
  tokensB: string[];
  removedA: RemovedLine[];
  removedB: RemovedLine[];
  majorDiffs: DiffEntry[];
  vocabDiffs: DiffEntry[];
  punctDiffs: DiffEntry[];
  artifactDiffs: DiffEntry[];
  options: CompareOptions;
}

// --------------------------------------------------------------------------
// Helpers matching Python str.isalpha() / str.isupper() semantics
// --------------------------------------------------------------------------

const ALPHA_RE = /\p{L}/u;
const UPPER_RE = /\p{Lu}/u;
const LOWER_RE = /\p{Ll}/u;
const ALNUM_RE = /[\p{L}\p{N}]/u;

function isPythonUpper(str: string): boolean {
  return UPPER_RE.test(str) && !LOWER_RE.test(str);
}

// --------------------------------------------------------------------------
// Cleaning pipeline & Artifact Filters
// --------------------------------------------------------------------------

export function looksLikeHeader(strippedLine: string): boolean {
  if (strippedLine.length > 70) {
    return false;
  }
  if (/[.,;:!?"']$/.test(strippedLine)) {
    return false;
  }
  const words = strippedLine.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return false;
  }
  const alphaWords = words.filter((w) => ALPHA_RE.test(w));
  if (alphaWords.length === 0) {
    return false;
  }

  if (isPythonUpper(strippedLine) && strippedLine.length > 3) {
    return true;
  }

  let good = 0;
  let hasUpper = false;
  for (const w of alphaWords) {
    const match = w.match(ALPHA_RE);
    if (!match) continue;
    const first = match[0];
    if (UPPER_RE.test(first)) {
      good += 1;
      hasUpper = true;
    } else if (MINOR_WORDS.has(w.toLowerCase())) {
      good += 1;
    }
  }
  return good === alphaWords.length && hasUpper && alphaWords.length >= 2;
}

export function looksLikeCaptionOrCredit(strippedLine: string): boolean {
  if (/\(photo credit\s+[\w\d.]+\)/i.test(strippedLine)) {
    return true;
  }
  if (/^Figure\s+\d+.*$/i.test(strippedLine)) {
    return true;
  }
  return false;
}

export function looksLikeTableArtifact(line: string): boolean {
  const lower = line.toLowerCase();
  if (lower.includes('plain alphabet') || lower.includes('cipher alphabet')) {
    return true;
  }
  if (/alphabet\s+[a-z\s\u2013-]{10,}/.test(lower)) {
    return true;
  }
  if (lower === 'letter percentage' || lower.startsWith('letter percentage')) {
    return true;
  }
  if (/^[a-z]\s+\d+(\.\d+)?$/i.test(line.trim())) {
    return true;
  }
  if (/^table\s+\d+\s+this table of relative frequencies/.test(lower)) {
    return true;
  }
  return false;
}

export function stripHeadersAndArtifacts(text: string): {
  cleanedText: string;
  removedLines: RemovedLine[];
} {
  // Normalize CRLF / CR to LF (matches Python's universal newlines in open())
  let normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Strip inline photo credit tags
  normalized = normalized.replace(/\(photo credit\s+[\w\d.]+\)/gi, '');

  const lines = normalized.split('\n');
  const cleaned: string[] = [];
  const removedLines: RemovedLine[] = [];

  for (const line of lines) {
    const stripped = line.trim();
    if (stripped === '') {
      cleaned.push(line);
      continue;
    }
    if (/^\d{1,4}$/.test(stripped)) {
      removedLines.push({ reason: 'page-number', text: stripped });
      continue;
    }
    if (looksLikeHeader(stripped)) {
      removedLines.push({ reason: 'header/title', text: stripped });
      continue;
    }
    if (looksLikeCaptionOrCredit(stripped)) {
      removedLines.push({ reason: 'caption/credit', text: stripped });
      continue;
    }
    if (looksLikeTableArtifact(stripped)) {
      removedLines.push({ reason: 'table/key-artifact', text: stripped });
      continue;
    }
    cleaned.push(line);
  }

  return { cleanedText: cleaned.join('\n'), removedLines };
}

export function fixHyphenation(text: string): string {
  return text.replace(/(\w+)-\n(\w+)/g, '$1$2');
}

export function normalizeTypography(text: string): string {
  return text
    .replace(/\u2018/g, "'")
    .replace(/\u2019/g, "'")
    .replace(/\u201c/g, '"')
    .replace(/\u201d/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '-');
}

export function cleanPipeline(rawText: string): {
  tokens: string[];
  removedLines: RemovedLine[];
} {
  const { cleanedText, removedLines } = stripHeadersAndArtifacts(rawText);
  const dehyphenated = fixHyphenation(cleanedText);
  const normalized = normalizeTypography(dehyphenated);
  const tokens = normalized.match(/\S+/g) ?? [];
  return { tokens, removedLines };
}

// --------------------------------------------------------------------------
// Classification logic
// --------------------------------------------------------------------------

export function ligatureNormalize(s: string): string {
  let out = s;
  for (const lig of LIGATURES) {
    out = out.split(lig).join('');
  }
  return out;
}

export function alnumOnly(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function classifyHunk(
  aWords: readonly string[],
  bWords: readonly string[],
  minMajorWords = 10,
): HunkKind {
  const aStr = aWords.join('').toLowerCase();
  const bStr = bWords.join('').toLowerCase();

  if (aStr === bStr) {
    return 'artifact-spacing';
  }
  if (ligatureNormalize(aStr) === ligatureNormalize(bStr)) {
    return 'artifact-ligature';
  }
  if (alnumOnly(aStr) === alnumOnly(bStr)) {
    return 'punctuation';
  }

  const maxWords = Math.max(aWords.length, bWords.length);
  if (maxWords >= minMajorWords) {
    return 'major-structural';
  }
  return 'vocab-edit';
}

export function isTrivialMatch(words: readonly string[]): boolean {
  if (words.length === 0) {
    return true;
  }
  if (words.length === 1) {
    const w = words[0].toLowerCase().replace(/[^a-z0-9]/g, '');
    return MINOR_WORDS.has(w) || w.length <= 2 || !ALNUM_RE.test(words[0]);
  }
  if (words.length <= 2) {
    const clean = words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ''));
    return clean.every((w) => MINOR_WORDS.has(w));
  }
  return false;
}

export function coalesceOpcodes(
  opcodes: readonly Opcode[],
  tokensA: readonly string[],
): Opcode[] {
  const merged: Opcode[] = [];

  for (const op of opcodes) {
    const [tag, , i2, , j2] = op;
    if (merged.length === 0) {
      merged.push([...op]);
      continue;
    }

    if (
      tag !== 'equal' &&
      merged.length >= 2 &&
      merged[merged.length - 1][0] === 'equal' &&
      merged[merged.length - 2][0] !== 'equal'
    ) {
      const eqOp = merged[merged.length - 1];
      const eqWords = tokensA.slice(eqOp[1], eqOp[2]);
      if (isTrivialMatch(eqWords)) {
        merged.pop();
        const prev = merged[merged.length - 1];
        prev[2] = i2;
        prev[4] = j2;
        const hasA = prev[2] > prev[1];
        const hasB = prev[4] > prev[3];
        if (hasA && hasB) {
          prev[0] = 'replace';
        } else if (hasA) {
          prev[0] = 'delete';
        } else {
          prev[0] = 'insert';
        }
        continue;
      }
    }

    merged.push([...op]);
  }

  return merged;
}

export function findSelfDuplicate(
  tokens: readonly string[],
  span: [number, number],
  minLen = 12,
  threshold = 0.85,
): Match | null {
  const [start, end] = span;
  const length = end - start;
  if (length < minLen) {
    return null;
  }
  const target = tokens.slice(start, end);
  const searchRegion = tokens.slice(0, start);
  if (searchRegion.length === 0) {
    return null;
  }
  const sm = new SequenceMatcher(searchRegion, target);
  const match = sm.findLongestMatch(0, searchRegion.length, 0, target.length);
  if (match.size >= length * threshold) {
    return match;
  }
  return null;
}

export function computeInnerDiff(
  aWords: readonly string[],
  bWords: readonly string[],
): { innerEdits: InnerEdit[]; innerOpcodes: Opcode[] } {
  const sm = new SequenceMatcher(
    aWords.map((w) => w.toLowerCase()),
    bWords.map((w) => w.toLowerCase()),
  );
  const innerOpcodes = sm.getOpcodes();
  const innerEdits: InnerEdit[] = [];
  for (const [tag, i1, i2, j1, j2] of innerOpcodes) {
    if (tag !== 'equal') {
      innerEdits.push({
        tag,
        aWords: aWords.slice(i1, i2),
        bWords: bWords.slice(j1, j2),
        aSpan: [i1, i2],
        bSpan: [j1, j2],
      });
    }
  }
  return { innerEdits, innerOpcodes };
}

export function reconcileTranspositions(
  majorDiffs: readonly DiffEntry[],
  minSimilarity = 0.45,
  minWords = 15,
): DiffEntry[] {
  const deletes = majorDiffs.filter(
    (d) => d.tag === 'delete' && d.aWords.length >= minWords,
  );
  const inserts = majorDiffs.filter(
    (i) => i.tag === 'insert' && i.bWords.length >= minWords,
  );

  const matchedDelObjs = new Set<DiffEntry>();
  const matchedInsIndices = new Set<number>();
  const matchedInsObjs = new Set<DiffEntry>();
  const reorderedEntries: DiffEntry[] = [];

  for (const d of deletes) {
    let bestSim = 0.0;
    let bestIIdx: number | null = null;
    const dLower = d.aWords.map((w) => w.toLowerCase());

    for (let iIdx = 0; iIdx < inserts.length; iIdx++) {
      if (matchedInsIndices.has(iIdx)) continue;
      const ins = inserts[iIdx];
      const iLower = ins.bWords.map((w) => w.toLowerCase());
      const sim = new SequenceMatcher(dLower, iLower).ratio();
      if (sim > bestSim) {
        bestSim = sim;
        bestIIdx = iIdx;
      }
    }

    if (bestSim >= minSimilarity && bestIIdx !== null) {
      matchedDelObjs.add(d);
      matchedInsIndices.add(bestIIdx);
      const insEntry = inserts[bestIIdx];
      matchedInsObjs.add(insEntry);

      const { innerEdits, innerOpcodes } = computeInnerDiff(d.aWords, insEntry.bWords);

      reorderedEntries.push({
        tag: 'reordered',
        kind: 'major-structural',
        similarity: bestSim,
        aSpan: d.aSpan,
        bSpan: insEntry.bSpan,
        aWords: d.aWords,
        bWords: insEntry.bWords,
        innerEdits,
        innerOpcodes,
      });
    }
  }

  const finalMajor = majorDiffs.filter(
    (d) => !matchedDelObjs.has(d) && !matchedInsObjs.has(d),
  );
  finalMajor.push(...reorderedEntries);
  return finalMajor;
}

export function contextStr(
  tokens: readonly string[],
  span: [number, number],
  n = 6,
): { before: string; after: string } {
  const [start, end] = span;
  const before = tokens.slice(Math.max(0, start - n), start).join(' ');
  const after = tokens.slice(end, end + n).join(' ');
  return { before, after };
}

export function compareTexts(
  rawA: string,
  rawB: string,
  partialOptions: Partial<CompareOptions> = {},
): ComparisonResult {
  const options: CompareOptions = {
    ...DEFAULT_COMPARE_OPTIONS,
    ...partialOptions,
  };

  const { tokens: tokensA, removedLines: removedA } = cleanPipeline(rawA);
  const { tokens: tokensB, removedLines: removedB } = cleanPipeline(rawB);

  const sm = new SequenceMatcher(tokensA, tokensB);
  let opcodes = sm.getOpcodes();
  if (!options.noCoalesce) {
    opcodes = coalesceOpcodes(opcodes, tokensA);
  }

  let majorDiffs: DiffEntry[] = [];
  const vocabDiffs: DiffEntry[] = [];
  const punctDiffs: DiffEntry[] = [];
  const artifactDiffs: DiffEntry[] = [];

  for (const [tag, i1, i2, j1, j2] of opcodes) {
    if (tag === 'equal') continue;

    const aWords = tokensA.slice(i1, i2);
    const bWords = tokensB.slice(j1, j2);
    const kind = classifyHunk(aWords, bWords, options.minMajorWords);

    const entry: DiffEntry = {
      tag,
      kind,
      aSpan: [i1, i2],
      bSpan: [j1, j2],
      aWords,
      bWords,
    };

    if (kind === 'major-structural') {
      majorDiffs.push(entry);
    } else if (kind === 'vocab-edit') {
      vocabDiffs.push(entry);
    } else if (kind === 'punctuation') {
      punctDiffs.push(entry);
    } else {
      artifactDiffs.push(entry);
    }
  }

  majorDiffs = reconcileTranspositions(majorDiffs, 0.45, 15);

  const bySizeDesc = (a: DiffEntry, b: DiffEntry) =>
    Math.max(b.aWords.length, b.bWords.length) -
    Math.max(a.aWords.length, a.bWords.length);

  majorDiffs.sort(bySizeDesc);
  vocabDiffs.sort(bySizeDesc);

  // Attach self-duplicate notices (matching Python's print_hunk_details & HTML report)
  const attachDuplicate = (entry: DiffEntry) => {
    if (entry.tag === 'insert') {
      const dup = findSelfDuplicate(tokensB, entry.bSpan);
      entry.duplicateNotice = dup ? { source: 'B', matchedWords: dup.size } : null;
    } else if (entry.tag === 'delete') {
      const dup = findSelfDuplicate(tokensA, entry.aSpan);
      entry.duplicateNotice = dup ? { source: 'A', matchedWords: dup.size } : null;
    } else {
      entry.duplicateNotice = null;
    }
  };

  majorDiffs.forEach(attachDuplicate);
  vocabDiffs.forEach(attachDuplicate);

  return {
    tokensA,
    tokensB,
    removedA,
    removedB,
    majorDiffs,
    vocabDiffs,
    punctDiffs,
    artifactDiffs,
    options,
  };
}
