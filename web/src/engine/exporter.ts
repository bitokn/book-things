import { contextStr, type ComparisonResult, type DiffEntry } from './compareEngine';

function formatHunkText(
  idx: number,
  entry: DiffEntry,
  labelA: string,
  labelB: string,
  tokensA: readonly string[],
  tokensB: readonly string[],
  contextN: number,
): string {
  const lines: string[] = [];
  const { before: aBefore, after: aAfter } = contextStr(tokensA, entry.aSpan, contextN);
  const { before: bBefore, after: bAfter } = contextStr(tokensB, entry.bSpan, contextN);

  if (entry.tag === 'reordered') {
    const simPct = Math.round((entry.similarity ?? 0) * 100);
    lines.push(
      `--- Difference #${idx} [REORDERED / REVISED PARAGRAPH] (${simPct}% match, ${entry.aWords.length} words in A vs ${entry.bWords.length} words in B) ---`,
    );
    lines.push(
      '  * Note: This paragraph appears in different relative locations in File A and File B (e.g. transposed across a table/float).',
    );
    lines.push(`  FILE A (${labelA}):`);
    lines.push(`    ...${aBefore}\n    >>> ${entry.aWords.join(' ')} <<<\n    ${aAfter}...`);
    lines.push(`  FILE B (${labelB}):`);
    lines.push(`    ...${bBefore}\n    >>> ${entry.bWords.join(' ')} <<<\n    ${bAfter}...`);
    if (entry.innerEdits && entry.innerEdits.length > 0) {
      lines.push(`  Inner revisions within paragraph (${entry.innerEdits.length} edits):`);
      for (const e of entry.innerEdits) {
        const ia = e.aWords.join(' ');
        const ib = e.bWords.join(' ');
        if (e.tag === 'replace') {
          lines.push(`    • [WORDING] "${ia}" <--> "${ib}"`);
        } else if (e.tag === 'delete') {
          lines.push(`    • [OMITTED IN B] "${ia}"`);
        } else if (e.tag === 'insert') {
          lines.push(`    • [ADDED IN B] "${ib}"`);
        }
      }
    }
    lines.push('');
    return lines.join('\n');
  }

  let wordCountStr = '';
  if (entry.tag === 'delete') {
    wordCountStr = `[-${entry.aWords.length} words in B]`;
  } else if (entry.tag === 'insert') {
    wordCountStr = `[+${entry.bWords.length} words in B]`;
  } else if (entry.tag === 'replace') {
    wordCountStr = `[${entry.aWords.length} words in A vs ${entry.bWords.length} words in B]`;
  }

  lines.push(
    `--- Difference #${idx} [${entry.kind.toUpperCase()}] (${entry.tag.toUpperCase()}) ${wordCountStr} ---`,
  );

  if ((entry.tag === 'replace' || entry.tag === 'delete') && entry.aWords.length > 0) {
    lines.push(`  FILE A (${labelA}):`);
    if (entry.aWords.length > 30) {
      lines.push(`    ...${aBefore}\n    >>> ${entry.aWords.join(' ')} <<<\n    ${aAfter}...`);
    } else {
      lines.push(`    ...${aBefore} >>> ${entry.aWords.join(' ')} <<< ${aAfter}...`);
    }
  }

  if ((entry.tag === 'replace' || entry.tag === 'insert') && entry.bWords.length > 0) {
    lines.push(`  FILE B (${labelB}):`);
    if (entry.bWords.length > 30) {
      lines.push(`    ...${bBefore}\n    >>> ${entry.bWords.join(' ')} <<<\n    ${bAfter}...`);
    } else {
      lines.push(`    ...${bBefore} >>> ${entry.bWords.join(' ')} <<< ${bAfter}...`);
    }
  }

  if (entry.duplicateNotice) {
    const srcLabel = entry.duplicateNotice.source === 'A' ? labelA : labelB;
    lines.push(
      `    [Note: Looks like a duplicate text box / pull-quote of ~${entry.duplicateNotice.matchedWords} words seen earlier in ${srcLabel}]`,
    );
  }

  lines.push('');
  return lines.join('\n');
}

export function exportAsPlainText(
  result: ComparisonResult,
  labelA: string,
  labelB: string,
): string {
  const { options, tokensA, tokensB, removedA, removedB, majorDiffs, vocabDiffs, punctDiffs, artifactDiffs } = result;
  const bar = '='.repeat(80);
  const out: string[] = [
    bar,
    ' TEXT COMPARISON REPORT',
    ` File A: ${labelA} (${tokensA.length} words, ${removedA.length} layout/header lines removed)`,
    ` File B: ${labelB} (${tokensB.length} words, ${removedB.length} layout/header lines removed)`,
    bar,
    '',
    'SUMMARY OF DIFFERENCES FOUND:',
    `  • Major Structural Changes (>= ${options.minMajorWords} words): ${majorDiffs.length}`,
    `  • Vocabulary / Minor Word Edits (< ${options.minMajorWords} words): ${vocabDiffs.length}`,
    `  • Punctuation / Typo Differences: ${punctDiffs.length}`,
    `  • Extraction Artifacts Filtered (ligatures/spacing/tables): ${artifactDiffs.length}`,
    `  • Layout Lines Removed (headers/page numbers/captions/tables): ${removedA.length + removedB.length}`,
    '',
    bar,
    ` [SECTION 1] MAJOR EDITION-LEVEL CONTENT BLOCKS (${majorDiffs.length} found, sorted by size)`,
    bar,
    '',
  ];

  if (majorDiffs.length === 0) {
    out.push('  No major structural paragraph/section additions or deletions found.\n');
  } else {
    majorDiffs.forEach((entry, i) => {
      out.push(formatHunkText(i + 1, entry, labelA, labelB, tokensA, tokensB, options.contextN));
    });
  }

  if (options.mode === 'all' || options.mode === 'vocab') {
    out.push(bar);
    out.push(` [SECTION 2] VOCABULARY & WORD-CHOICE EDITS (${vocabDiffs.length} found)`);
    out.push(bar);
    out.push('');
    if (vocabDiffs.length === 0) {
      out.push('  No minor word-level edits found.\n');
    } else {
      vocabDiffs.forEach((entry, i) => {
        out.push(formatHunkText(i + 1, entry, labelA, labelB, tokensA, tokensB, options.contextN));
      });
    }
  } else {
    out.push(
      `  (Skipping ${vocabDiffs.length} minor vocabulary edits in 'major' mode. Switch to 'all' to display them)\n`,
    );
  }

  if (options.showArtifacts) {
    out.push(bar);
    out.push(` [SECTION 3] FILTERED ARTIFACTS & PUNCTUATION (${artifactDiffs.length + punctDiffs.length} total)`);
    out.push(bar);
    out.push('');
    for (const entry of [...punctDiffs, ...artifactDiffs]) {
      out.push(`  [${entry.kind}] A: ${entry.aWords.join(' ')} <-> B: ${entry.bWords.join(' ')}`);
    }
    out.push('');
  }

  return out.join('\n');
}

export function exportAsMarkdown(
  result: ComparisonResult,
  labelA: string,
  labelB: string,
): string {
  const { options, tokensA, tokensB, removedA, removedB, majorDiffs, vocabDiffs, punctDiffs, artifactDiffs } = result;
  const lines: string[] = [
    '# Text Comparison Report',
    '',
    `- **Version A:** ${labelA} (${tokensA.length} cleaned words, ${removedA.length} layout lines removed)`,
    `- **Version B:** ${labelB} (${tokensB.length} cleaned words, ${removedB.length} layout lines removed)`,
    `- **Settings:** mode=\`${options.mode}\`, min-words=\`${options.minMajorWords}\`, coalesce=\`${!options.noCoalesce}\``,
    '',
    '## Summary',
    '',
    '| Category | Count |',
    '| --- | ---: |',
    `| Major Structural Changes (>= ${options.minMajorWords} words) | ${majorDiffs.length} |`,
    `| Vocabulary Edits (< ${options.minMajorWords} words) | ${vocabDiffs.length} |`,
    `| Punctuation & Spelling Tweaks | ${punctDiffs.length} |`,
    `| Extraction Artifacts (inline ligatures/spacing) | ${artifactDiffs.length} |`,
    `| Stripped Layout Lines (headers/page numbers/tables) | ${removedA.length + removedB.length} |`,
    '',
  ];

  const renderSection = (title: string, entries: readonly DiffEntry[]) => {
    lines.push(`## ${title} (${entries.length})`);
    lines.push('');
    if (entries.length === 0) {
      lines.push('_None found._');
      lines.push('');
      return;
    }
    entries.forEach((entry, i) => {
      const { before: aBefore, after: aAfter } = contextStr(tokensA, entry.aSpan, options.contextN);
      const { before: bBefore, after: bAfter } = contextStr(tokensB, entry.bSpan, options.contextN);
      const badge =
        entry.tag === 'reordered'
          ? `REORDERED (${Math.round((entry.similarity ?? 0) * 100)}% match)`
          : entry.tag.toUpperCase();
      lines.push(`### #${i + 1} — ${badge} (\`${entry.kind}\`)`);
      lines.push('');
      if (entry.aWords.length > 0) {
        lines.push(`- **${labelA}:** …${aBefore} **${entry.aWords.join(' ')}** ${aAfter}…`);
      }
      if (entry.bWords.length > 0) {
        lines.push(`- **${labelB}:** …${bBefore} **${entry.bWords.join(' ')}** ${bAfter}…`);
      }
      if (entry.innerEdits && entry.innerEdits.length > 0) {
        lines.push('- **Inner revisions:**');
        for (const e of entry.innerEdits) {
          if (e.tag === 'replace') {
            lines.push(`  - \`${e.aWords.join(' ')}\` → \`${e.bWords.join(' ')}\``);
          } else if (e.tag === 'delete') {
            lines.push(`  - Omitted: \`${e.aWords.join(' ')}\``);
          } else if (e.tag === 'insert') {
            lines.push(`  - Added: \`${e.bWords.join(' ')}\``);
          }
        }
      }
      if (entry.duplicateNotice) {
        lines.push(
          `- _Duplicate section notice: matches ~${entry.duplicateNotice.matchedWords} words earlier in Version ${entry.duplicateNotice.source}._`,
        );
      }
      lines.push('');
    });
  };

  if (options.mode !== 'vocab') {
    renderSection('Major Structural Changes', majorDiffs);
  }
  if (options.mode !== 'major') {
    renderSection('Vocabulary Edits', vocabDiffs);
  }
  if (options.showArtifacts) {
    renderSection('Punctuation & Spelling Tweaks', punctDiffs);
    renderSection('Extraction Artifacts', artifactDiffs);
  }

  return lines.join('\n');
}
