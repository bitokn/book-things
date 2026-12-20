import {
  contextStr,
  type ComparisonResult,
  type DiffEntry,
  type RemovedLine,
} from '../engine/compareEngine';

export type CategoryFilter = 'all' | 'major' | 'vocab' | 'punct' | 'artifacts' | 'removed';
export type ViewLayout = 'side-by-side' | 'inline';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderDiffSegment(
  words: readonly string[],
  markClass: string,
  before: string,
  after: string,
  maxDiffWords: number,
): string {
  const beforeHtml = before ? `<span class="ctx">&hellip;${escapeHtml(before)}</span> ` : '';
  const afterHtml = after ? ` <span class="ctx">${escapeHtml(after)}&hellip;</span>` : '';

  if (maxDiffWords <= 0 || words.length <= maxDiffWords) {
    return `${beforeHtml}<mark class="${markClass}">${escapeHtml(words.join(' '))}</mark>${afterHtml}`.trim();
  }

  const headN = Math.min(30, Math.floor(words.length / 2));
  const tailN = Math.min(20, words.length - headN - 1);
  const omitted = words.length - headN - tailN;
  if (omitted <= 0) {
    return `${beforeHtml}<mark class="${markClass}">${escapeHtml(words.join(' '))}</mark>${afterHtml}`.trim();
  }

  const headText = escapeHtml(words.slice(0, headN).join(' '));
  const tailText = escapeHtml(words.slice(-tailN).join(' '));
  const omittedBadge = `<span class="omitted-badge">&hellip; [${omitted.toLocaleString()} words omitted] &hellip;</span>`;
  const shortened = `<mark class="${markClass}">${headText} ${omittedBadge} ${tailText}</mark>`;
  const full = escapeHtml(words.join(' '));

  return `${beforeHtml}${shortened}${afterHtml}
    <details class="expand-hunk">
      <summary>Show full text (${words.length.toLocaleString()} words)</summary>
      <div class="expand-hunk-body"><mark class="${markClass}">${full}</mark></div>
    </details>`;
}

function renderReorderedSide(
  entry: DiffEntry,
  side: 'a' | 'b',
  before: string,
  after: string,
): string {
  const opcodes = entry.innerOpcodes ?? [];
  const words = side === 'a' ? entry.aWords : entry.bWords;
  const markClass = side === 'a' ? 'mark-del' : 'mark-add';

  const chunks: string[] = [];
  for (const [itag, i1, i2, j1, j2] of opcodes) {
    const slice = side === 'a' ? words.slice(i1, i2) : words.slice(j1, j2);
    if (slice.length === 0) continue;
    const escaped = escapeHtml(slice.join(' '));
    if (itag === 'equal') {
      chunks.push(escaped);
    } else {
      chunks.push(`<mark class="${markClass}">${escaped}</mark>`);
    }
  }

  const beforeHtml = before ? `<span class="ctx">&hellip;${escapeHtml(before)}</span> ` : '';
  const afterHtml = after ? ` <span class="ctx">${escapeHtml(after)}&hellip;</span>` : '';
  return `${beforeHtml}${chunks.join(' ')}${afterHtml}`.trim();
}

function renderReorderedInline(entry: DiffEntry, aBefore: string, aAfter: string): string {
  const opcodes = entry.innerOpcodes ?? [];
  const chunks: string[] = [];
  for (const [itag, i1, i2, j1, j2] of opcodes) {
    const aSlice = entry.aWords.slice(i1, i2);
    const bSlice = entry.bWords.slice(j1, j2);
    if (itag === 'equal') {
      chunks.push(escapeHtml(aSlice.join(' ')));
    } else {
      if (aSlice.length > 0) {
        chunks.push(`<mark class="mark-del">${escapeHtml(aSlice.join(' '))}</mark>`);
      }
      if (bSlice.length > 0) {
        chunks.push(`<mark class="mark-add">${escapeHtml(bSlice.join(' '))}</mark>`);
      }
    }
  }
  const beforeHtml = aBefore ? `<span class="ctx">&hellip;${escapeHtml(aBefore)}</span> ` : '';
  const afterHtml = aAfter ? ` <span class="ctx">${escapeHtml(aAfter)}&hellip;</span>` : '';
  return `${beforeHtml}${chunks.join(' ')}${afterHtml}`.trim();
}

function badgeForEntry(entry: DiffEntry): { cls: string; label: string; wordMeta: string } {
  if (entry.tag === 'reordered') {
    const simPct = Math.round((entry.similarity ?? 0) * 100);
    return {
      cls: 'badge-reordered',
      label: `Reordered (${simPct}% match)`,
      wordMeta: `${entry.aWords.length} vs ${entry.bWords.length} words`,
    };
  }
  if (entry.kind === 'punctuation') {
    return {
      cls: 'badge-punct',
      label: 'Punctuation',
      wordMeta: `${entry.aWords.length} vs ${entry.bWords.length} words`,
    };
  }
  if (entry.kind === 'artifact-ligature') {
    return {
      cls: 'badge-artifact',
      label: 'Missing Ligature',
      wordMeta: `${entry.aWords.length} vs ${entry.bWords.length} words`,
    };
  }
  if (entry.kind === 'artifact-spacing') {
    return {
      cls: 'badge-artifact',
      label: 'Spacing / Case',
      wordMeta: `${entry.aWords.length} vs ${entry.bWords.length} words`,
    };
  }
  if (entry.tag === 'delete') {
    return {
      cls: 'badge-delete',
      label: 'Deleted in B',
      wordMeta: `-${entry.aWords.length} words`,
    };
  }
  if (entry.tag === 'insert') {
    return {
      cls: 'badge-insert',
      label: 'Added in B',
      wordMeta: `+${entry.bWords.length} words`,
    };
  }
  return {
    cls: 'badge-replace',
    label: 'Replaced',
    wordMeta: `${entry.aWords.length} vs ${entry.bWords.length} words`,
  };
}

function renderDiffCard(
  entry: DiffEntry,
  index: number,
  result: ComparisonResult,
  labelA: string,
  labelB: string,
  layout: ViewLayout,
): string {
  const { tokensA, tokensB, options } = result;
  const { before: aBefore, after: aAfter } = contextStr(tokensA, entry.aSpan, options.contextN);
  const { before: bBefore, after: bAfter } = contextStr(tokensB, entry.bSpan, options.contextN);
  const { cls, label, wordMeta } = badgeForEntry(entry);

  let bannerHtml = '';
  if (entry.tag === 'reordered') {
    const simPct = Math.round((entry.similarity ?? 0) * 100);
    bannerHtml = `<div class="diff-banner">Reordered / transposed paragraph (${simPct}% text match). Appears in different relative locations in Version A and Version B — inner edits are highlighted below.</div>`;
  } else if (entry.duplicateNotice) {
    const srcLabel = entry.duplicateNotice.source === 'A' ? labelA : labelB;
    bannerHtml = `<div class="diff-banner">Duplicate section notice: matches ~${entry.duplicateNotice.matchedWords} words appearing earlier in ${escapeHtml(srcLabel)}.</div>`;
  }

  let bodyHtml = '';
  if (layout === 'side-by-side') {
    let aContent: string;
    let bContent: string;

    if (entry.tag === 'reordered') {
      aContent = renderReorderedSide(entry, 'a', aBefore, aAfter);
      bContent = renderReorderedSide(entry, 'b', bBefore, bAfter);
    } else {
      aContent =
        entry.aWords.length > 0
          ? renderDiffSegment(entry.aWords, 'mark-del', aBefore, aAfter, options.maxDiffWords)
          : `<span class="ctx">&hellip;${escapeHtml(aBefore)} ${escapeHtml(aAfter)}&hellip;</span> <span class="no-text">(Not present in Version A)</span>`;

      bContent =
        entry.bWords.length > 0
          ? renderDiffSegment(entry.bWords, 'mark-add', bBefore, bAfter, options.maxDiffWords)
          : `<span class="ctx">&hellip;${escapeHtml(bBefore)} ${escapeHtml(bAfter)}&hellip;</span> <span class="no-text">(Not present in Version B)</span>`;
    }

    bodyHtml = `
      <div class="side-by-side-grid">
        <div class="diff-pane diff-pane-a">
          <div class="pane-label">Version A &middot; ${escapeHtml(labelA)}</div>
          <div class="pane-text">${aContent}</div>
        </div>
        <div class="diff-pane diff-pane-b">
          <div class="pane-label">Version B &middot; ${escapeHtml(labelB)}</div>
          <div class="pane-text">${bContent}</div>
        </div>
      </div>`;
  } else {
    let inlineHtml: string;
    if (entry.tag === 'reordered') {
      inlineHtml = renderReorderedInline(entry, aBefore, aAfter);
    } else {
      const ctxBefore = aBefore || bBefore;
      const ctxAfter = bAfter || aAfter;
      const beforePart = ctxBefore ? `<span class="ctx">&hellip;${escapeHtml(ctxBefore)}</span> ` : '';
      const afterPart = ctxAfter ? ` <span class="ctx">${escapeHtml(ctxAfter)}&hellip;</span>` : '';
      const delPart =
        entry.aWords.length > 0
          ? `<mark class="mark-del">${escapeHtml(entry.aWords.join(' '))}</mark>`
          : '';
      const addPart =
        entry.bWords.length > 0
          ? `<mark class="mark-add">${escapeHtml(entry.bWords.join(' '))}</mark>`
          : '';
      const spacer = delPart && addPart ? ' ' : '';
      inlineHtml = `${beforePart}${delPart}${spacer}${addPart}${afterPart}`.trim();
    }
    bodyHtml = `<div class="inline-body">${inlineHtml}</div>`;
  }

  let innerEditsHtml = '';
  if (entry.tag === 'reordered' && entry.innerEdits && entry.innerEdits.length > 0) {
    const items = entry.innerEdits
      .map((e) => {
        const ia = escapeHtml(e.aWords.join(' '));
        const ib = escapeHtml(e.bWords.join(' '));
        if (e.tag === 'replace') {
          return `<li><mark class="mark-del">${ia}</mark> &rarr; <mark class="mark-add">${ib}</mark></li>`;
        }
        if (e.tag === 'delete') {
          return `<li>Omitted in B: <mark class="mark-del">${ia}</mark></li>`;
        }
        return `<li>Added in B: <mark class="mark-add">${ib}</mark></li>`;
      })
      .join('');
    innerEditsHtml = `
      <div class="inner-edits-list">
        <strong>Inner revisions (${entry.innerEdits.length})</strong>
        <ul>${items}</ul>
      </div>`;
  }

  return `
    <article class="diff-card">
      <div class="diff-card-header">
        <span class="diff-index">#${index}</span>
        <span class="badge ${cls}">${label}</span>
        <span class="diff-word-meta">${wordMeta}</span>
      </div>
      ${bannerHtml}
      ${bodyHtml}
      ${innerEditsHtml}
    </article>`;
}

function renderRemovedSection(
  removedA: readonly RemovedLine[],
  removedB: readonly RemovedLine[],
  labelA: string,
  labelB: string,
): string {
  const renderList = (items: readonly RemovedLine[]) => {
    if (items.length === 0) {
      return '<div class="empty-state">No layout lines stripped from this version.</div>';
    }
    const rows = items
      .map(
        (item) => `
          <li>
            <span class="badge badge-artifact">${escapeHtml(item.reason)}</span>
            <span class="removed-line-text">${escapeHtml(item.text)}</span>
          </li>`,
      )
      .join('');
    return `<ul class="removed-list">${rows}</ul>`;
  };

  return `
    <section class="diff-group">
      <div class="diff-group-header">
        <h3 class="diff-group-title">Stripped Layout &amp; PDF Header Lines (${removedA.length + removedB.length})</h3>
        <span class="diff-group-note">Removed before word-level diffing</span>
      </div>
      <div class="removed-grid">
        <div class="removed-panel">
          <div class="removed-panel-title">Version A &middot; ${escapeHtml(labelA)} (${removedA.length})</div>
          ${renderList(removedA)}
        </div>
        <div class="removed-panel">
          <div class="removed-panel-title">Version B &middot; ${escapeHtml(labelB)} (${removedB.length})</div>
          ${renderList(removedB)}
        </div>
      </div>
    </section>`;
}

export function renderSummaryCards(
  result: ComparisonResult,
  activeFilter: CategoryFilter,
): string {
  const totalRemovedLines = result.removedA.length + result.removedB.length;
  const totalArtifacts = result.artifactDiffs.length + totalRemovedLines;

  const cards: Array<{
    cat: CategoryFilter;
    count: number;
    label: string;
    sub: string;
  }> = [
    {
      cat: 'major',
      count: result.majorDiffs.length,
      label: 'Major Structural Changes',
      sub: `Blocks ≥ ${result.options.minMajorWords} words & reordered paragraphs`,
    },
    {
      cat: 'vocab',
      count: result.vocabDiffs.length,
      label: 'Vocabulary Edits',
      sub: `Substitutions < ${result.options.minMajorWords} words`,
    },
    {
      cat: 'punct',
      count: result.punctDiffs.length,
      label: 'Punctuation & Spelling',
      sub: 'Same letters/digits, punctuation tweaked',
    },
    {
      cat: 'artifacts',
      count: totalArtifacts,
      label: 'Extraction Artifacts',
      sub: `${result.artifactDiffs.length} inline + ${totalRemovedLines} stripped layout lines`,
    },
  ];

  return cards
    .map(
      (c) => `
      <button
        type="button"
        class="summary-card ${activeFilter === c.cat ? 'active' : ''}"
        data-cat="${c.cat}"
      >
        <div class="summary-count">${c.count}</div>
        <div class="summary-label">${c.label}</div>
        <div class="summary-sub">${c.sub}</div>
      </button>`,
    )
    .join('');
}

export function renderFilterPills(
  result: ComparisonResult,
  activeFilter: CategoryFilter,
): string {
  const totalRemoved = result.removedA.length + result.removedB.length;
  const pills: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: 'All Visible' },
    { id: 'major', label: `Major (${result.majorDiffs.length})` },
    { id: 'vocab', label: `Vocabulary (${result.vocabDiffs.length})` },
    { id: 'punct', label: `Punctuation (${result.punctDiffs.length})` },
    { id: 'artifacts', label: `Inline Artifacts (${result.artifactDiffs.length})` },
    { id: 'removed', label: `Stripped Lines (${totalRemoved})` },
  ];

  return pills
    .map(
      (p) => `
      <button
        type="button"
        role="tab"
        aria-selected="${activeFilter === p.id ? 'true' : 'false'}"
        class="pill-btn ${activeFilter === p.id ? 'active' : ''}"
        data-filter="${p.id}"
      >
        ${p.label}
      </button>`,
    )
    .join('');
}

export function renderResultsBody(
  result: ComparisonResult,
  labelA: string,
  labelB: string,
  activeFilter: CategoryFilter,
  layout: ViewLayout,
): string {
  const { options, majorDiffs, vocabDiffs, punctDiffs, artifactDiffs, removedA, removedB } = result;
  const sections: string[] = [];

  const renderGroup = (title: string, note: string, entries: readonly DiffEntry[], emptyText: string) => {
    const cardsHtml =
      entries.length > 0
        ? entries.map((e, i) => renderDiffCard(e, i + 1, result, labelA, labelB, layout)).join('')
        : `<div class="empty-state">${emptyText}</div>`;
    return `
      <section class="diff-group">
        <div class="diff-group-header">
          <h3 class="diff-group-title">${title} (${entries.length})</h3>
          <span class="diff-group-note">${note}</span>
        </div>
        ${cardsHtml}
      </section>`;
  };

  const showMajor = activeFilter === 'major' || (activeFilter === 'all' && options.mode !== 'vocab');
  const showVocab = activeFilter === 'vocab' || (activeFilter === 'all' && options.mode !== 'major');
  const showPunct = activeFilter === 'punct' || (activeFilter === 'all' && options.showArtifacts);
  const showInlineArtifacts =
    activeFilter === 'artifacts' || (activeFilter === 'all' && options.showArtifacts);
  const showRemoved =
    activeFilter === 'removed' ||
    activeFilter === 'artifacts' ||
    (activeFilter === 'all' && options.showArtifacts);

  if (showMajor) {
    sections.push(
      renderGroup(
        'Major Structural Changes',
        `Sorted largest to smallest (≥ ${options.minMajorWords} words)`,
        majorDiffs,
        'No major structural additions, deletions, or paragraph rewrites found.',
      ),
    );
  }

  if (showVocab) {
    sections.push(
      renderGroup(
        'Vocabulary & Word-Choice Edits',
        `Sorted largest to smallest (< ${options.minMajorWords} words)`,
        vocabDiffs,
        'No minor vocabulary edits found.',
      ),
    );
  }

  if (showPunct) {
    sections.push(
      renderGroup(
        'Punctuation & Spelling Tweaks',
        'Underlying letters and digits are identical',
        punctDiffs,
        'No punctuation-only differences found.',
      ),
    );
  }

  if (showInlineArtifacts) {
    sections.push(
      renderGroup(
        'Inline Extraction Artifacts',
        'Missing ligatures (fi, fl, ffi, ffl, ff), split words, and case-only differences',
        artifactDiffs,
        'No inline ligature or spacing artifacts found.',
      ),
    );
  }

  if (showRemoved) {
    sections.push(renderRemovedSection(removedA, removedB, labelA, labelB));
  }

  if (sections.length === 0) {
    return '<div class="empty-state">No categories selected for display.</div>';
  }

  return sections.join('\n');
}
