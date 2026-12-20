import { describe, expect, it } from 'vitest';
import {
  classifyHunk,
  cleanPipeline,
  compareTexts,
  findSelfDuplicate,
  fixHyphenation,
  looksLikeCaptionOrCredit,
  looksLikeHeader,
  looksLikeTableArtifact,
  normalizeTypography,
  stripHeadersAndArtifacts,
} from '../src/engine/compareEngine';
import { exportAsMarkdown, exportAsPlainText } from '../src/engine/exporter';
import { SAMPLE_LABEL_A, SAMPLE_LABEL_B, SAMPLE_TEXT_A, SAMPLE_TEXT_B } from '../src/engine/sampleData';
import { SequenceMatcher } from '../src/engine/sequenceMatcher';

describe('SequenceMatcher', () => {
  it('computes matching blocks, opcodes, and similarity ratio like Python difflib', () => {
    const a = ['the', 'quick', 'brown', 'fox', 'jumps'];
    const b = ['the', 'fast', 'brown', 'fox', 'leaps', 'high'];
    const sm = new SequenceMatcher(a, b);
    const opcodes = sm.getOpcodes();
    expect(opcodes).toEqual([
      ['equal', 0, 1, 0, 1],
      ['replace', 1, 2, 1, 2],
      ['equal', 2, 4, 2, 4],
      ['replace', 4, 5, 4, 6],
    ]);
    expect(sm.ratio()).toBeCloseTo((2 * 3) / (5 + 6), 5);
  });
});

describe('Cleaning pipeline & artifact filters', () => {
  it('detects running headers and chapter titles without stripping prose sentences', () => {
    expect(looksLikeHeader('THE ART OF EARLY PRINTING')).toBe(true);
    expect(looksLikeHeader('Chapter II: Workshop Methods')).toBe(true);
    expect(looksLikeHeader('A normal sentence ending in a period.')).toBe(false);
    expect(looksLikeHeader('This is regular lowercase body prose without punctuation')).toBe(false);
  });

  it('detects captions, photo credits, and table/cipher artifacts', () => {
    expect(looksLikeCaptionOrCredit('Figure 1 Wooden screw press in Mainz')).toBe(true);
    expect(looksLikeCaptionOrCredit('Old engraving (photo credit 2.1)')).toBe(true);
    expect(looksLikeTableArtifact('Plain alphabet a b c d e f g h i j k')).toBe(true);
    expect(looksLikeTableArtifact('Letter Percentage')).toBe(true);
    expect(looksLikeTableArtifact('e 12.7')).toBe(true);
    expect(looksLikeTableArtifact('Table 1 This table of relative frequencies shows English letters')).toBe(true);
    expect(looksLikeTableArtifact('Printers dampened the paper overnight.')).toBe(false);
  });

  it('strips page numbers, headers, captions, inline credits, and table artifacts', () => {
    const raw = [
      'THE ART OF PRINTING',
      '42',
      'First sentence with credit (photo credit 3.2) inside.',
      'Figure 2 Early press',
      'Letter Percentage',
      'e 12.7',
      'Second sentence remains intact.',
    ].join('\r\n');

    const { cleanedText, removedLines } = stripHeadersAndArtifacts(raw);
    expect(removedLines.map((r) => r.reason)).toEqual([
      'header/title',
      'page-number',
      'caption/credit',
      'header/title',
      'table/key-artifact',
    ]);
    expect(cleanedText).not.toContain('photo credit');
    expect(cleanedText).toContain('First sentence with credit  inside.');
    expect(cleanedText).toContain('Second sentence remains intact.');
  });

  it('fixes line-break hyphenation and normalizes curly quotes and dashes', () => {
    expect(fixHyphenation('type-\nfounders worked')).toBe('typefounders worked');
    expect(normalizeTypography('\u201cHello,\u201d she said\u2014\u2018yes\u2019.')).toBe(
      '"Hello," she said-\'yes\'.',
    );
  });

  it('tokenizes cleaned text consistently', () => {
    const { tokens, removedLines } = cleanPipeline('42\ntype-\nfounders \u201cworked\u201d');
    expect(tokens).toEqual(['typefounders', '"worked"']);
    expect(removedLines).toHaveLength(1);
  });
});

describe('Hunk classification', () => {
  it('classifies spacing and case-only artifacts', () => {
    expect(classifyHunk(['hand', 'press'], ['handpress'])).toBe('artifact-spacing');
    expect(classifyHunk(['century,'], ['Century,'])).toBe('artifact-spacing');
  });

  it('classifies missing ligature artifacts', () => {
    expect(classifyHunk(['difficult'], ['dicult'])).toBe('artifact-ligature');
    expect(classifyHunk(['first'], ['rst'])).toBe('artifact-ligature');
    expect(classifyHunk(['flourish'], ['ourish'])).toBe('artifact-ligature');
  });

  it('classifies punctuation tweaks', () => {
    expect(classifyHunk(['afternoon,'], ['afternoon;'])).toBe('punctuation');
    expect(classifyHunk(['hand.'], ['hand!'])).toBe('punctuation');
    expect(classifyHunk(['oil-based'], ['oilbased'])).toBe('punctuation');
  });

  it('distinguishes vocabulary edits from major structural changes using minMajorWords', () => {
    expect(classifyHunk(['outmaneuver'], ['outsmart'], 10)).toBe('vocab-edit');
    const twelveWords = Array.from({ length: 12 }, (_, i) => `word${i}`);
    expect(classifyHunk(twelveWords, ['short'], 10)).toBe('major-structural');
    expect(classifyHunk(twelveWords, ['short'], 15)).toBe('vocab-edit');
  });
});

describe('Coalescing, transposition reconciliation, and duplicate detection', () => {
  it('coalesces adjacent diffs separated by trivial stop words unless noCoalesce is true', () => {
    const a = 'Start anchor alpha of the beta end anchor';
    const b = 'Start anchor gamma of the delta end anchor';
    const coalesced = compareTexts(a, b, { noCoalesce: false });
    const uncoalesced = compareTexts(a, b, { noCoalesce: true });

    expect(coalesced.vocabDiffs).toHaveLength(1);
    expect(coalesced.vocabDiffs[0].aWords).toEqual(['alpha', 'of', 'the', 'beta']);
    expect(uncoalesced.vocabDiffs).toHaveLength(2);
  });

  it('reconciles transposed paragraphs and computes inner edits', () => {
    const movedA =
      'Paper mills supplied heavy rag sheets that absorbed oil-based ink without bleeding through the reverse side of the printed folio.';
    const movedB =
      'Paper mills supplied sturdy rag sheets that absorbed oil-based ink without bleeding through the reverse side of the printed folio.';
    const middle =
      'Meanwhile guild masters in several independent river cities refined their punch-cutting techniques and guarded their secret metal alloy formulas carefully.';

    const res = compareTexts(`${movedA}\n\n${middle}`, `${middle}\n\n${movedB}`);
    const reordered = res.majorDiffs.filter((d) => d.tag === 'reordered');
    expect(reordered).toHaveLength(1);
    expect(reordered[0].similarity).toBeGreaterThan(0.8);
    expect(reordered[0].innerEdits).toHaveLength(1);
    expect(reordered[0].innerEdits?.[0].aWords).toEqual(['heavy']);
    expect(reordered[0].innerEdits?.[0].bWords).toEqual(['sturdy']);
  });

  it('detects self-duplicate pull-quotes', () => {
    const quote =
      'movable type transformed the way scholars preserved and shared written knowledge across every European university';
    const tokens = `${quote} some intervening prose here ${quote}`.split(' ');
    const spanStart = tokens.length - quote.split(' ').length;
    const match = findSelfDuplicate(tokens, [spanStart, tokens.length]);
    expect(match).not.toBeNull();
    expect(match!.size).toBeGreaterThanOrEqual(12);
  });
});

describe('Sample data smoke test', () => {
  it('produces differences in all four categories plus stripped layout artifacts', () => {
    const result = compareTexts(SAMPLE_TEXT_A, SAMPLE_TEXT_B);

    expect(result.tokensA).toHaveLength(246);
    expect(result.tokensB).toHaveLength(238);

    // 1. Major structural changes (including reordered paragraph)
    expect(result.majorDiffs).toHaveLength(2);
    expect(result.majorDiffs.some((d) => d.tag === 'reordered')).toBe(true);

    // 2. Vocabulary edits
    expect(result.vocabDiffs).toHaveLength(3);

    // 3. Punctuation & spelling tweaks
    expect(result.punctDiffs).toHaveLength(2);

    // 4. Extraction artifacts (both ligature and spacing + removed layout lines)
    expect(result.artifactDiffs).toHaveLength(3);
    expect(result.artifactDiffs.some((d) => d.kind === 'artifact-ligature')).toBe(true);
    expect(result.artifactDiffs.some((d) => d.kind === 'artifact-spacing')).toBe(true);
    expect(result.removedA).toHaveLength(9);
    expect(result.removedB).toHaveLength(4);
  });

  it('exports valid plain-text and Markdown reports respecting options', () => {
    const result = compareTexts(SAMPLE_TEXT_A, SAMPLE_TEXT_B, {
      mode: 'all',
      showArtifacts: true,
    });
    const txt = exportAsPlainText(result, SAMPLE_LABEL_A, SAMPLE_LABEL_B);
    const md = exportAsMarkdown(result, SAMPLE_LABEL_A, SAMPLE_LABEL_B);

    expect(txt).toContain('TEXT COMPARISON REPORT');
    expect(txt).toContain('[SECTION 1] MAJOR EDITION-LEVEL CONTENT BLOCKS');
    expect(txt).toContain('[SECTION 2] VOCABULARY & WORD-CHOICE EDITS');
    expect(txt).toContain('[SECTION 3] FILTERED ARTIFACTS');

    expect(md).toContain('# Text Comparison Report');
    expect(md).toContain('## Major Structural Changes');
    expect(md).toContain('## Vocabulary Edits');
    expect(md).toContain('## Extraction Artifacts');
  });
});
