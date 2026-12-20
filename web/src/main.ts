import './styles.css';
import {
  compareTexts,
  type CompareMode,
  type CompareOptions,
  type ComparisonResult,
} from './engine/compareEngine';
import { exportAsMarkdown, exportAsPlainText } from './engine/exporter';
import {
  SAMPLE_LABEL_A,
  SAMPLE_LABEL_B,
  SAMPLE_TEXT_A,
  SAMPLE_TEXT_B,
} from './engine/sampleData';
import {
  renderFilterPills,
  renderResultsBody,
  renderSummaryCards,
  type CategoryFilter,
  type ViewLayout,
} from './ui/renderResults';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) {
    throw new Error(`Missing required element #${id}`);
  }
  return node as T;
}

const textA = el<HTMLTextAreaElement>('text-a');
const textB = el<HTMLTextAreaElement>('text-b');
const labelA = el<HTMLInputElement>('label-a');
const labelB = el<HTMLInputElement>('label-b');
const countA = el<HTMLSpanElement>('count-a');
const countB = el<HTMLSpanElement>('count-b');
const fileInputA = el<HTMLInputElement>('file-input-a');
const fileInputB = el<HTMLInputElement>('file-input-b');
const dropzoneA = el<HTMLDivElement>('dropzone-a');
const dropzoneB = el<HTMLDivElement>('dropzone-b');

const optMode = el<HTMLSelectElement>('opt-mode');
const optMinWords = el<HTMLInputElement>('opt-min-words');
const optShowArtifacts = el<HTMLInputElement>('opt-show-artifacts');
const optCoalesce = el<HTMLInputElement>('opt-coalesce');
const optContext = el<HTMLInputElement>('opt-context');
const optMaxDiffWords = el<HTMLInputElement>('opt-max-diff-words');

const compareBtn = el<HTMLButtonElement>('compare-btn');
const heroSampleBtn = el<HTMLButtonElement>('hero-sample-btn');
const loadSampleBtn = el<HTMLButtonElement>('load-sample-btn');
const swapTextsBtn = el<HTMLButtonElement>('swap-texts-btn');
const clearBothBtn = el<HTMLButtonElement>('clear-both-btn');
const clearABtn = el<HTMLButtonElement>('clear-a-btn');
const clearBBtn = el<HTMLButtonElement>('clear-b-btn');
const liveStatus = el<HTMLParagraphElement>('live-status');

const resultsSection = el<HTMLElement>('results-section');
const resultsMeta = el<HTMLParagraphElement>('results-meta');
const summaryGrid = el<HTMLDivElement>('summary-grid');
const filterPills = el<HTMLDivElement>('filter-pills');
const resultsBody = el<HTMLDivElement>('results-body');
const viewSideBtn = el<HTMLButtonElement>('view-side-btn');
const viewInlineBtn = el<HTMLButtonElement>('view-inline-btn');

const exportMdBtn = el<HTMLButtonElement>('export-md-btn');
const exportTxtBtn = el<HTMLButtonElement>('export-txt-btn');
const copySummaryBtn = el<HTMLButtonElement>('copy-summary-btn');

let lastResult: ComparisonResult | null = null;
let activeFilter: CategoryFilter = 'all';
let viewLayout: ViewLayout = 'side-by-side';

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function updateCounters(): void {
  const a = countWords(textA.value);
  const b = countWords(textB.value);
  countA.textContent = `${a.toLocaleString()} ${a === 1 ? 'word' : 'words'}`;
  countB.textContent = `${b.toLocaleString()} ${b === 1 ? 'word' : 'words'}`;
}

function readOptions(): CompareOptions {
  const minWordsRaw = parseInt(optMinWords.value, 10);
  const contextRaw = parseInt(optContext.value, 10);
  const maxDiffRaw = parseInt(optMaxDiffWords.value, 10);

  return {
    mode: (optMode.value as CompareMode) || 'all',
    minMajorWords: Number.isFinite(minWordsRaw) && minWordsRaw >= 1 ? minWordsRaw : 10,
    showArtifacts: optShowArtifacts.checked,
    noCoalesce: !optCoalesce.checked,
    contextN: Number.isFinite(contextRaw) && contextRaw >= 0 ? contextRaw : 6,
    maxDiffWords: Number.isFinite(maxDiffRaw) && maxDiffRaw >= 0 ? maxDiffRaw : 60,
  };
}

function renderAll(): void {
  if (!lastResult) return;

  const nameA = labelA.value.trim() || 'version_a.txt';
  const nameB = labelB.value.trim() || 'version_b.txt';

  resultsSection.classList.remove('hidden');
  resultsMeta.textContent = `${nameA} (${lastResult.tokensA.length.toLocaleString()} cleaned words, ${lastResult.removedA.length} layout lines stripped) vs ${nameB} (${lastResult.tokensB.length.toLocaleString()} cleaned words, ${lastResult.removedB.length} layout lines stripped)`;

  summaryGrid.innerHTML = renderSummaryCards(lastResult, activeFilter);
  filterPills.innerHTML = renderFilterPills(lastResult, activeFilter);
  resultsBody.innerHTML = renderResultsBody(lastResult, nameA, nameB, activeFilter, viewLayout);

  viewSideBtn.classList.toggle('active', viewLayout === 'side-by-side');
  viewInlineBtn.classList.toggle('active', viewLayout === 'inline');
}

function runComparison(options?: { scrollToResults?: boolean }): void {
  const rawA = textA.value;
  const rawB = textB.value;

  if (!rawA.trim() && !rawB.trim()) {
    liveStatus.textContent = 'Add or paste text into Version A and Version B, or click "Load sample texts".';
    return;
  }

  const t0 = performance.now();
  lastResult = compareTexts(rawA, rawB, readOptions());
  const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

  liveStatus.textContent = `Compared locally in ${elapsedMs} ms — adjust any setting above to re-run instantly without re-uploading.`;
  renderAll();

  if (options?.scrollToResults) {
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function maybeRerunLive(): void {
  if (lastResult !== null || (textA.value.trim() && textB.value.trim())) {
    runComparison();
  }
}

function loadSampleData(scrollToResults: boolean): void {
  labelA.value = SAMPLE_LABEL_A;
  labelB.value = SAMPLE_LABEL_B;
  textA.value = SAMPLE_TEXT_A;
  textB.value = SAMPLE_TEXT_B;
  activeFilter = 'all';
  optShowArtifacts.checked = true;
  updateCounters();
  runComparison({ scrollToResults });
}

async function handleFileLoad(file: File, side: 'a' | 'b'): Promise<void> {
  const content = await file.text();
  if (side === 'a') {
    textA.value = content;
    labelA.value = file.name;
  } else {
    textB.value = content;
    labelB.value = file.name;
  }
  updateCounters();
  if (textA.value.trim() && textB.value.trim()) {
    runComparison();
  } else {
    liveStatus.textContent = `Loaded ${file.name}. Add the other version to compare.`;
  }
}

function wireDropzone(zone: HTMLElement, side: 'a' | 'b'): void {
  const prevent = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  zone.addEventListener('dragenter', (e) => {
    prevent(e);
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragover', (e) => {
    prevent(e);
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', (e) => {
    prevent(e);
    if (!zone.contains(e.relatedTarget as Node | null)) {
      zone.classList.remove('drag-over');
    }
  });
  zone.addEventListener('drop', (e) => {
    prevent(e);
    zone.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      void handleFileLoad(file, side);
    }
  });
}

function downloadFile(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Event listeners
wireDropzone(dropzoneA, 'a');
wireDropzone(dropzoneB, 'b');

fileInputA.addEventListener('change', () => {
  const file = fileInputA.files?.[0];
  if (file) void handleFileLoad(file, 'a');
  fileInputA.value = '';
});

fileInputB.addEventListener('change', () => {
  const file = fileInputB.files?.[0];
  if (file) void handleFileLoad(file, 'b');
  fileInputB.value = '';
});

textA.addEventListener('input', updateCounters);
textB.addEventListener('input', updateCounters);

compareBtn.addEventListener('click', () => runComparison({ scrollToResults: true }));
heroSampleBtn.addEventListener('click', () => loadSampleData(true));
loadSampleBtn.addEventListener('click', () => loadSampleData(false));

swapTextsBtn.addEventListener('click', () => {
  [textA.value, textB.value] = [textB.value, textA.value];
  [labelA.value, labelB.value] = [labelB.value, labelA.value];
  updateCounters();
  maybeRerunLive();
});

clearABtn.addEventListener('click', () => {
  textA.value = '';
  labelA.value = 'version_a.txt';
  updateCounters();
});

clearBBtn.addEventListener('click', () => {
  textB.value = '';
  labelB.value = 'version_b.txt';
  updateCounters();
});

clearBothBtn.addEventListener('click', () => {
  textA.value = '';
  textB.value = '';
  labelA.value = 'version_a.txt';
  labelB.value = 'version_b.txt';
  lastResult = null;
  resultsSection.classList.add('hidden');
  liveStatus.textContent = '';
  updateCounters();
});

// Seamless re-run when any setting changes
for (const control of [optMode, optMinWords, optShowArtifacts, optCoalesce, optContext, optMaxDiffWords]) {
  control.addEventListener('change', () => {
    if (control === optMode && optMode.value !== 'all') {
      activeFilter = 'all';
    }
    maybeRerunLive();
  });
}

// Summary card click -> filter
summaryGrid.addEventListener('click', (e) => {
  const card = (e.target as HTMLElement).closest<HTMLButtonElement>('.summary-card');
  if (!card) return;
  const cat = card.dataset.cat as CategoryFilter;
  activeFilter = activeFilter === cat ? 'all' : cat;
  renderAll();
});

// Filter pill click
filterPills.addEventListener('click', (e) => {
  const pill = (e.target as HTMLElement).closest<HTMLButtonElement>('.pill-btn');
  if (!pill) return;
  activeFilter = (pill.dataset.filter as CategoryFilter) || 'all';
  renderAll();
});

// View layout toggle
viewSideBtn.addEventListener('click', () => {
  viewLayout = 'side-by-side';
  renderAll();
});

viewInlineBtn.addEventListener('click', () => {
  viewLayout = 'inline';
  renderAll();
});

// Exports
exportMdBtn.addEventListener('click', () => {
  if (!lastResult) return;
  const md = exportAsMarkdown(
    lastResult,
    labelA.value.trim() || 'version_a.txt',
    labelB.value.trim() || 'version_b.txt',
  );
  downloadFile(md, 'text-comparison-report.md', 'text/markdown;charset=utf-8');
});

exportTxtBtn.addEventListener('click', () => {
  if (!lastResult) return;
  const txt = exportAsPlainText(
    lastResult,
    labelA.value.trim() || 'version_a.txt',
    labelB.value.trim() || 'version_b.txt',
  );
  downloadFile(txt, 'text-comparison-report.txt', 'text/plain;charset=utf-8');
});

copySummaryBtn.addEventListener('click', async () => {
  if (!lastResult) return;
  const nameA = labelA.value.trim() || 'version_a.txt';
  const nameB = labelB.value.trim() || 'version_b.txt';
  const summary = [
    `Text Comparison: ${nameA} vs ${nameB}`,
    `- Major Structural Changes (>= ${lastResult.options.minMajorWords} words): ${lastResult.majorDiffs.length}`,
    `- Vocabulary Edits (< ${lastResult.options.minMajorWords} words): ${lastResult.vocabDiffs.length}`,
    `- Punctuation & Spelling Tweaks: ${lastResult.punctDiffs.length}`,
    `- Extraction Artifacts: ${lastResult.artifactDiffs.length} inline + ${lastResult.removedA.length + lastResult.removedB.length} stripped layout lines`,
  ].join('\n');

  try {
    await navigator.clipboard.writeText(summary);
    const original = copySummaryBtn.textContent;
    copySummaryBtn.textContent = 'Copied!';
    setTimeout(() => {
      copySummaryBtn.textContent = original;
    }, 1800);
  } catch {
    liveStatus.textContent = 'Could not access clipboard in this browser context.';
  }
});

updateCounters();
