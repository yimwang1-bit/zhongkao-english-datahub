(() => {
  'use strict';

  const STORAGE_KEY = 'zk_datahub_v1_state';
  const BOOK_PROGRESS_KEY = 'zk_datahub_book_progress';
  const THEME_KEY = 'zk_datahub_theme';
  const PAGE_SIZE = 50;

  const TIER_META = {
    gd_written_core: { label: '广东笔试核心', chipCls: 'ok' },
    fs_listening_speaking_core: { label: '佛山听说核心', chipCls: 'info' },
    gd_paper_listening: { label: '广东纸笔听力', chipCls: 'warn' },
    extension_or_non_core: { label: '扩展 / 非中考', chipCls: 'muted' },
  };

  const AUDIT_META = {
    verified: { label: '已核验通过', chipCls: 'ok', miniCls: 'ok' },
    needs_review: { label: '待复核', chipCls: 'warn', miniCls: 'warn' },
    mismatch: { label: '口径冲突', chipCls: 'err', miniCls: 'err' },
    missing_sample: { label: '缺样题占位', chipCls: 'err', miniCls: 'err' },
  };

  const STAGE_META = {
    junior_new: { label: '初中新增', chipCls: 'ok' },
    textbook_untagged: { label: '待补学段', chipCls: 'warn' },
    primary_base: { label: '小学基础', chipCls: 'muted' },
  };

  const QA_META = {
    verified: { label: '已核验', chipCls: 'ok' },
    clean: { label: '无问题', chipCls: 'ok' },
    auto_fixed: { label: '已自动清洗', chipCls: 'info' },
    needs_review: { label: '待复核', chipCls: 'warn' },
    excluded: { label: '已排除', chipCls: 'err' },
  };

  const ALL_POS = [
    'n.', 'v.', 'adj.', 'adv.', 'prep.', 'conj.', 'pron.',
    'det.', 'art.', 'num.', 'int.', 'modal', 'title',
    'phrase', 'phrasal_v.', 'prep_phrase'
  ];

  const state = {
    meta: null,
    blueprint: null,
    qtypesBase: [],
    booksCatalog: null,
    grammarBase: [],
    vocabBase: [],
    qaIssues: null,
    occMap: null,
    occLoading: false,
    schemaCache: {},

    edits: { vocab: {}, qtypes: {}, grammar: {}, log: [] },

    activeView: 'qtypes',

    // View 1: Single complete 120-pt Zhongkao paper (10 types in bottom filmstrip)
    qtypeSelectedId: 'zk_ls_imitation',
    qtypeViewMode: 'rendered', // 'rendered' | 'original'
    qtypeShowPoints: false,

    // View 2: Books Library & Mock Exam Archive (书库 · 电子课本 + 模拟卷)
    bookShelfTab: 'books', // 'books' | 'exams'
    bookFilterPublisher: 'all',
    bookFilterStatus: 'all', // 'all' | 'available' | 'planned'
    bookActiveId: null,
    bookReaderMode: 'scan', // 'scan' | 'decoded'
    activeDecodedUnitId: null,
    activeDecodedSectionId: null,
    activeDecodedPageFile: 10, // defaults to p.5 (A red, red rose)
    decodedInspectorTab: 'overview', // 'overview' | 'bilingual' | 'vocab' | 'answers'
    decodedSelectedSentId: null,
    unitCache: {},
    unitVocabMatchers: {},
    unitOpts: {
      highlightVocab: true,
      highlightGrammar: true,
      showNotes: true,
      fillAnswers: false,
    },
    examsRegistry: null,
    examCache: {},
    activeExamId: null,
    examStudioTab: 'paper', // 'paper' | 'tts' | 'answers' | 'knowledge' | 'vocab'
    examShowInlineAnswers: false,
    ttsRate: 0.95,
    ttsRepeat2x: false,
    ttsPlayingTrackId: null,
    ttsActiveLineIdx: -1,
    bookSpreads: [],
    bookSpreadIndex: 0,
    bookSinglePage: 1,
    bookTargetFilePage: null,
    bookViewMode: 'dual', // 'dual' | 'single'
    bookZoom: 100,
    bookShowToc: true,
    bookShowThumbs: false,
    bookTocSearch: '',
    bookExpandedSections: {},
    bookThumbsBuiltFor: null,
    bookPreloadCache: new Set(),

    // View 3: Grammar Library (语法库)
    grammarNode: 'all', // 'all' | 'tier:textbook_extracted' | 'has_book_ref' | 'cat:词类' | 'cat:构词法' | 'cat:句法' | 'lvl:掌握' | ...
    grammarSearch: '',
    grammarViewMode: 'table', // 'table' | 'card'
    grammarExpandedIds: new Set(),
    grammarSelectedId: 'gram_47_tense_present_perfect',

    // View 4: Vocab
    vocabNode: 'junior_core', // junior_core | all | vol:7-A | vol:7-B | vol:8-A | vol:义务教育主词表 | flag:ocr_unit_anomaly | ...
    vocabUnit: 'all',
    vocabSearch: '',
    vocabPos: 'all',
    vocabPage: 1,
    vocabSelected: new Set(),

    // View 5: Ops
    opsNode: 'audit_summary',
    activeSchema: 'grammar.schema.json',
  };

  // ==================== HELPERS ====================
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2500);
  }

  function formatGradeRange(grades) {
    if (!grades || !grades.length) return '7–9 年级';
    const sorted = [...grades].sort((a, b) => a - b);
    const contiguous = sorted.every((g, i) => i === 0 || g === sorted[i - 1] + 1);
    if (sorted.length === 1) return sorted[0] + ' 年级';
    if (contiguous) return sorted[0] + '–' + sorted[sorted.length - 1] + ' 年级';
    return sorted.join(' / ') + ' 年级';
  }

  function loadEdits() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      state.edits.vocab = parsed.vocab || {};
      state.edits.qtypes = parsed.qtypes || {};
      state.edits.grammar = parsed.grammar || {};
      state.edits.log = Array.isArray(parsed.log) ? parsed.log : [];
    } catch (_) {}
  }

  function saveEdits() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.edits));
    } catch (_) {}
    updateTopIndicators();
  }

  function pushLog(action, count, detail) {
    state.edits.log.unshift({
      ts: new Date().toLocaleString('zh-CN', { hour12: false }),
      action,
      count,
      detail,
    });
    if (state.edits.log.length > 80) state.edits.log.length = 80;
  }

  function getMergedQtype(b) {
    const p = state.edits.qtypes[b.id];
    return p ? { ...b, ...p, _edited: true } : { ...b, _edited: false };
  }

  function getAllQtypes() {
    return state.qtypesBase.map(getMergedQtype);
  }

  function getMergedGrammar(b) {
    const p = state.edits.grammar[b.grammar_id];
    return p ? { ...b, ...p, _edited: true } : { ...b, _edited: false };
  }

  function getAllGrammar() {
    return state.grammarBase.map(getMergedGrammar);
  }

  function getMergedVocab(b) {
    const p = state.edits.vocab[b.word_id];
    if (!p) return { ...b, _edited: false };
    const m = { ...b, ...p, _edited: true };
    m.in_junior_core = m.stage === 'junior_new' || m.stage === 'textbook_untagged';
    return m;
  }

  function getAllVocab() {
    return state.vocabBase.map(getMergedVocab);
  }

  function updateTopIndicators() {
    const totalEdits =
      Object.keys(state.edits.vocab).length +
      Object.keys(state.edits.qtypes).length +
      Object.keys(state.edits.grammar).length;
    const ind = document.getElementById('editIndicator');
    if (totalEdits > 0) {
      ind.textContent = `本地修订 ${totalEdits}`;
      ind.classList.add('visible');
    } else {
      ind.classList.remove('visible');
    }
    if (state.vocabBase.length) {
      const coreCnt = getAllVocab().filter((w) => w.in_junior_core && w.qa_status !== 'excluded').length;
      document.getElementById('pillVocabCount').textContent = coreCnt;
    }
    if (state.qtypesBase.length) {
      document.getElementById('pillQtypeCount').textContent = state.qtypesBase.length;
    }
    if (state.booksCatalog && state.booksCatalog.summary) {
      const el = document.getElementById('pillBookCount');
      if (el) el.textContent = state.booksCatalog.summary.available_books;
    }
    if (state.grammarBase.length) {
      const el = document.getElementById('pillGrammarCount');
      if (el) el.textContent = state.grammarBase.length;
    }
  }

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ==================== HD EXAM PAPER RENDERER (VANILLA CSS PORT) ====================
  function formatHdExamText(str) {
    return esc(str)
      .replace(/___(\d+)___/g, (_, n) => `<span class="hd-blank-num">${n}</span>`)
      .replace(/_{4,}/g, () => `<span class="hd-blank-line">&nbsp;</span>`)
      .replace(/\b(\d+)(st|nd|rd|th)\b/g, '$1<sup style="font-size:9px;">$2</sup>');
  }

  function renderHdClockSvg(hour, minute) {
    const cx = 60, cy = 38, r = 30;
    const ticks = Array.from({ length: 12 }, (_, i) => {
      const rad = (i * 30 * Math.PI) / 180;
      const inner = i % 3 === 0 ? r - 5 : r - 2.8;
      return `<line x1="${(cx + inner * Math.sin(rad)).toFixed(1)}" y1="${(cy - inner * Math.cos(rad)).toFixed(1)}" x2="${(cx + (r - 1) * Math.sin(rad)).toFixed(1)}" y2="${(cy - (r - 1) * Math.cos(rad)).toFixed(1)}" stroke="currentColor" stroke-width="${i % 3 === 0 ? 1.5 : 0.9}" />`;
    }).join('');
    const hRad = ((((hour % 12) + minute / 60) * 30) * Math.PI) / 180;
    const mRad = ((minute * 6) * Math.PI) / 180;
    const hx = (cx + 11.5 * Math.sin(hRad)).toFixed(1);
    const hy = (cy - 11.5 * Math.cos(hRad)).toFixed(1);
    const mx = (cx + 17.5 * Math.sin(mRad)).toFixed(1);
    const my = (cy - 17.5 * Math.cos(mRad)).toFixed(1);
    return `
      <svg viewBox="0 0 120 76" style="width:100%; height:70px; color:var(--foreground);" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <rect x="24" y="4" width="72" height="68" rx="6" stroke="currentColor" stroke-width="1.4" opacity="0.28"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" stroke="currentColor" stroke-width="1.8"/>
        ${ticks}
        <text x="60" y="17.5" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" font-family="sans-serif">12</text>
        <text x="82.5" y="40.5" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" font-family="sans-serif">3</text>
        <text x="60" y="63" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" font-family="sans-serif">6</text>
        <text x="37.5" y="40.5" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" font-family="sans-serif">9</text>
        <line x1="${cx}" y1="${cy}" x2="${hx}" y2="${hy}" stroke="currentColor" stroke-width="2.6"/>
        <line x1="${cx}" y1="${cy}" x2="${mx}" y2="${my}" stroke="currentColor" stroke-width="1.6"/>
        <circle cx="${cx}" cy="${cy}" r="2.2" fill="currentColor"/>
      </svg>`;
  }

  function renderListeningPicSvg(icon) {
    if (icon === 'clock_530') return renderHdClockSvg(5, 30);
    if (icon === 'clock_715') return renderHdClockSvg(7, 15);
    if (icon === 'clock_645') return renderHdClockSvg(6, 45);
    const body = {
      sport_basketball: `<circle cx="54" cy="18" r="7.5" stroke="currentColor" stroke-width="1.8"/><path d="M47 18h14M54 10.5v15M49 13c2.5 2 2.5 8 0 10M59 13c-2.5 2-2.5 8 0 10" stroke="currentColor" stroke-width="1"/><circle cx="62" cy="31" r="6" stroke="currentColor" stroke-width="1.7"/><path d="M55 28l-6-6M67 28l6-7M56 38l12 0 3 15-16 0z" stroke="currentColor" stroke-width="1.7"/><path d="M56 53l-6 13M66 53l7 12" stroke="currentColor" stroke-width="1.9"/><path d="M42 66h38" stroke="currentColor" stroke-width="1.2" opacity="0.35"/>`,
      sport_swimming: `<circle cx="67" cy="28" r="8" stroke="currentColor" stroke-width="1.8"/><path d="M64 27h.1M70 27h.1M64 31c1.8 1.6 4.2 1.6 6 0" stroke="currentColor" stroke-width="1.5"/><path d="M34 45c8-11 18-13 26-7l14 7c5 2 10-2 15-6" stroke="currentColor" stroke-width="1.8"/><path d="M18 51c7-4 13-4 20 0s13 4 20 0 13-4 20 0 13 4 24 0" stroke="currentColor" stroke-width="1.6"/><path d="M22 60c7-3.5 13-3.5 20 0s13 3.5 20 0 13-3.5 20 0 13 3.5 18 0" stroke="currentColor" stroke-width="1.3" opacity="0.6"/>`,
      sport_cycling: `<circle cx="38" cy="54" r="13" stroke="currentColor" stroke-width="1.8"/><circle cx="84" cy="54" r="13" stroke="currentColor" stroke-width="1.8"/><path d="M38 54l18-20h20l8 20M56 34l6 20H38M76 34l4-8h6" stroke="currentColor" stroke-width="1.7"/><circle cx="59" cy="18" r="5.5" stroke="currentColor" stroke-width="1.7"/><path d="M58 24l10 7 9-4M57 25l-5 12 9 8" stroke="currentColor" stroke-width="1.8"/><path d="M18 68h84" stroke="currentColor" stroke-width="1.2" opacity="0.35"/>`,
      landmark_eiffel: `<path d="M60 7v6M57 13h6l2 14h-10zM55 27l-5 18h20l-5-18M50 45l-12 22h11c2-8 6-12 11-12s9 4 11 12h11L70 45" stroke="currentColor" stroke-width="1.7"/><path d="M52 27h16M47 45h26M54 36h12M30 67h60" stroke="currentColor" stroke-width="1.5"/>`,
      landmark_opera: `<path d="M22 54c4-14 14-24 22-27-1 10 1 19 6 27z" stroke="currentColor" stroke-width="1.7"/><path d="M40 54c5-20 17-33 28-37-1 13 2 25 8 37z" stroke="currentColor" stroke-width="1.7"/><path d="M66 54c4-15 13-25 22-28-1 10 2 19 6 28z" stroke="currentColor" stroke-width="1.7"/><path d="M16 54h88M18 61c8-2.5 14-2.5 22 0s14 2.5 22 0 14-2.5 22 0 12 2.5 18 0" stroke="currentColor" stroke-width="1.5"/>`,
      landmark_bigben: `<path d="M74 66V26h14v40M72 26h18l-9-16zM81 10V6" stroke="currentColor" stroke-width="1.7"/><circle cx="81" cy="36" r="5" stroke="currentColor" stroke-width="1.4"/><path d="M81 36v-3M81 36h2.5" stroke="currentColor" stroke-width="1.2"/><path d="M26 66V44h48M32 44v-7l4 7M44 44v-9l4 9M58 44v-7l4 7M34 52v7M44 52v7M54 52v7M64 52v7M20 66h80" stroke="currentColor" stroke-width="1.5"/>`,
      food_noodles: `<path d="M36 42h48c0 16-10 24-24 24S36 58 36 42zM48 66h24" stroke="currentColor" stroke-width="1.8"/><path d="M44 42c4-6 10-6 16-2s12 2 16-2" stroke="currentColor" stroke-width="1.5"/><path d="M42 20l44-5M42 26l44-2" stroke="currentColor" stroke-width="1.7"/><path d="M53 26v14M58 25v15M63 25v15M68 24v16" stroke="currentColor" stroke-width="1.3"/><path d="M34 15c-2-3 2-5 0-8M48 12c-2-3 2-5 0-8" stroke="currentColor" stroke-width="1.2" opacity="0.6"/>`,
      food_dumplings: `<ellipse cx="60" cy="44" rx="40" ry="22" stroke="currentColor" stroke-width="1.7"/><ellipse cx="60" cy="44" rx="32" ry="16" stroke="currentColor" stroke-width="1.1" opacity="0.45"/><path d="M36 42c3-8 14-8 18 0-6 3-12 3-18 0zM53 36c3-8 14-8 18 0-6 3-12 3-18 0zM66 44c3-8 14-8 18 0-6 3-12 3-18 0zM43 51c3-8 14-8 18 0-6 3-12 3-18 0zM59 52c3-8 14-8 18 0-6 3-12 3-18 0z" stroke="currentColor" stroke-width="1.5"/>`,
      food_fish: `<ellipse cx="60" cy="44" rx="42" ry="21" stroke="currentColor" stroke-width="1.6"/><path d="M34 36c10-6 24-6 34 0-10 6-24 6-34 0zm34 0l9-5v10z" stroke="currentColor" stroke-width="1.5"/><circle cx="41" cy="35" r="1.2" fill="currentColor"/><path d="M40 48c10-6 24-6 34 0-10 6-24 6-34 0zm34 0l9-5v10z" stroke="currentColor" stroke-width="1.5"/><circle cx="47" cy="47" r="1.2" fill="currentColor"/><path d="M48 31v10M56 31v10M54 43v10M62 43v10" stroke="currentColor" stroke-width="1" opacity="0.55"/>`,
      family_3: `<circle cx="38" cy="24" r="7.5" stroke="currentColor" stroke-width="1.7"/><path d="M26 62c0-13 5-21 12-21s12 8 12 21" stroke="currentColor" stroke-width="1.7"/><circle cx="82" cy="22" r="8" stroke="currentColor" stroke-width="1.7"/><path d="M69 62c0-14 5-22 13-22s13 8 13 22" stroke="currentColor" stroke-width="1.7"/><circle cx="60" cy="38" r="6.5" stroke="currentColor" stroke-width="1.8" fill="var(--card)"/><path d="M49 64c0-10 4.5-16 11-16s11 6 11 16" stroke="currentColor" stroke-width="1.8" fill="var(--card)"/>`,
      family_4: `<circle cx="37" cy="21" r="7" stroke="currentColor" stroke-width="1.6"/><path d="M26 56c0-11 4.5-19 11-19s11 8 11 19" stroke="currentColor" stroke-width="1.6"/><circle cx="83" cy="21" r="7" stroke="currentColor" stroke-width="1.6"/><path d="M72 56c0-11 4.5-19 11-19s11 8 11 19" stroke="currentColor" stroke-width="1.6"/><circle cx="49" cy="39" r="6" stroke="currentColor" stroke-width="1.7" fill="var(--card)"/><path d="M39 64c0-9 4-15 10-15s10 6 10 15" stroke="currentColor" stroke-width="1.7" fill="var(--card)"/><circle cx="71" cy="39" r="6" stroke="currentColor" stroke-width="1.7" fill="var(--card)"/><path d="M61 64c0-9 4-15 10-15s10 6 10 15" stroke="currentColor" stroke-width="1.7" fill="var(--card)"/>`,
      family_5: `<circle cx="46" cy="20" r="6.5" stroke="currentColor" stroke-width="1.6"/><path d="M36 52c0-10 4-17 10-17s10 7 10 17" stroke="currentColor" stroke-width="1.6"/><circle cx="74" cy="20" r="6.5" stroke="currentColor" stroke-width="1.6"/><path d="M64 52c0-10 4-17 10-17s10 7 10 17" stroke="currentColor" stroke-width="1.6"/><circle cx="26" cy="37" r="5.5" stroke="currentColor" stroke-width="1.6" fill="var(--card)"/><path d="M18 64c0-9 3.5-15 8-15s8 6 8 15" stroke="currentColor" stroke-width="1.6" fill="var(--card)"/><circle cx="60" cy="40" r="5.5" stroke="currentColor" stroke-width="1.7" fill="var(--card)"/><path d="M52 64c0-8 3.5-13 8-13s8 5 8 13" stroke="currentColor" stroke-width="1.7" fill="var(--card)"/><circle cx="94" cy="37" r="5.5" stroke="currentColor" stroke-width="1.6" fill="var(--card)"/><path d="M86 64c0-9 3.5-15 8-15s8 6 8 15" stroke="currentColor" stroke-width="1.6" fill="var(--card)"/>`,
    };
    return `<svg viewBox="0 0 120 76" style="width:100%; height:70px; color:var(--foreground);" fill="none" stroke-linecap="round" stroke-linejoin="round">${body[icon] || ''}</svg>`;
  }

  function renderSugarInfographic(info) {
    const flagSvg = (code) => {
      if (code === 'cn') {
        return `<svg viewBox="0 0 36 24" style="width:30px;height:20px;flex-shrink:0;border:1px solid var(--border);border-radius:2px;color:var(--foreground);"><rect width="36" height="24" fill="currentColor" opacity="0.88"/><polygon points="7,4 8,7 11,7 8.5,8.8 9.4,11.8 7,10 4.6,11.8 5.5,8.8 3,7 6,7" fill="var(--card)"/><circle cx="13.5" cy="4.5" r="1" fill="var(--card)"/><circle cx="15" cy="7" r="1" fill="var(--card)"/><circle cx="15" cy="10" r="1" fill="var(--card)"/><circle cx="13.5" cy="12.5" r="1" fill="var(--card)"/></svg>`;
      }
      if (code === 'us') {
        return `<svg viewBox="0 0 36 24" style="width:30px;height:20px;flex-shrink:0;border:1px solid var(--border);border-radius:2px;color:var(--foreground);"><rect width="36" height="24" fill="var(--card)"/><path d="M0 2h36M0 6h36M0 10h36M0 14h36M0 18h36M0 22h36" stroke="currentColor" stroke-width="2" opacity="0.85"/><rect width="16" height="12" fill="currentColor" opacity="0.9"/><circle cx="4" cy="3.5" r="0.9" fill="var(--card)"/><circle cx="8" cy="3.5" r="0.9" fill="var(--card)"/><circle cx="12" cy="3.5" r="0.9" fill="var(--card)"/><circle cx="6" cy="6.5" r="0.9" fill="var(--card)"/><circle cx="10" cy="6.5" r="0.9" fill="var(--card)"/></svg>`;
      }
      return `<svg viewBox="0 0 36 24" style="width:30px;height:20px;flex-shrink:0;border:1px solid var(--border);border-radius:2px;color:var(--foreground);"><rect width="36" height="24" fill="var(--card)"/><path d="M0 0l36 24M36 0L0 24" stroke="currentColor" stroke-width="2.2" opacity="0.75"/><path d="M18 0v24M0 12h36" stroke="var(--card)" stroke-width="5.5"/><path d="M18 0v24M0 12h36" stroke="currentColor" stroke-width="3.2"/></svg>`;
    };
    const personSvg = (kind) => {
      const inner = kind === 'man'
        ? `<circle cx="14" cy="12" r="7" stroke="currentColor" stroke-width="1.6"/><path d="M7 10c2-4 12-4 14 0M11 12h.1M17 12h.1M11 16c2 1.2 4 1.2 6 0M6 25c1-4 4-6 8-6s7 2 8 6" stroke="currentColor" stroke-width="1.5"/>`
        : kind === 'woman'
          ? `<circle cx="14" cy="12" r="6.5" stroke="currentColor" stroke-width="1.6"/><path d="M7 14c-1-7 3-11 7-11s8 4 7 11M6 21c1-3 2-5 2-7M22 21c-1-3-2-5-2-7M11.5 12h.1M16.5 12h.1M12 15.5c1.5 1 2.5 1 4 0" stroke="currentColor" stroke-width="1.5"/>`
          : `<circle cx="14" cy="14" r="7.5" stroke="currentColor" stroke-width="1.6"/><path d="M8 10c3-3 9-3 12 0M11.5 13.5h.1M16.5 13.5h.1M11 17c2 1.6 4 1.6 6 0" stroke="currentColor" stroke-width="1.5"/>`;
      return `<svg viewBox="0 0 28 28" style="width:24px;height:24px;flex-shrink:0;color:var(--foreground);" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
    };
    const foodSvg = (kind) => {
      const inner = kind === 'ice_cream'
        ? `<path d="M9 14l5 12 5-12z" stroke="currentColor" stroke-width="1.5"/><path d="M8 14c-1-3 1-6 4-6 1-2.5 5-2.5 6 0 3 0 4 3 3 6z" stroke="currentColor" stroke-width="1.5"/>`
        : kind === 'cheese_cake'
          ? `<path d="M5 18l16-8 2 5v7H5zM5 18h18M5 21h18" stroke="currentColor" stroke-width="1.5"/><circle cx="15" cy="10" r="1.5" fill="currentColor"/>`
          : kind === 'cola'
            ? `<rect x="8" y="6" width="12" height="18" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M8 10h12M8 20h12" stroke="currentColor" stroke-width="1.2"/>`
            : `<path d="M8 11h12l-1.5 13h-9zM7 11c1-3.5 13-3.5 14 0M14 8V4l4-1" stroke="currentColor" stroke-width="1.5"/><circle cx="11.5" cy="20" r="1.1" fill="currentColor"/><circle cx="14.5" cy="21" r="1.1" fill="currentColor"/><circle cx="16.5" cy="19" r="1.1" fill="currentColor"/>`;
      return `<svg viewBox="0 0 28 28" style="width:24px;height:24px;flex-shrink:0;color:var(--foreground);" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
    };
    const spoonMini = `<svg viewBox="0 0 24 14" style="width:18px;height:11px;color:var(--foreground);" fill="none"><ellipse cx="6" cy="9.5" rx="3.4" ry="2.2" fill="currentColor"/><path d="M9 8.5L21 2.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    const renderSpoons = (count) => {
      const perRow = count >= 10 ? 4 : count >= 7 ? 3 : count === 5 ? 3 : 2;
      const rows = [];
      for (let i = 0; i < count; i += perRow) {
        rows.push(`<div style="display:flex;align-items:center;gap:2px;">${spoonMini.repeat(Math.min(perRow, count - i))}</div>`);
      }
      return `<div style="display:flex;flex-direction:column;gap:2px;">${rows.join('')}</div>`;
    };

    return `
      <div class="hd-serif" style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
        <div class="hd-box">
          <div class="hd-box-head">${esc(info.title)}</div>
          <div class="hd-grid-2" style="gap:0;">
            <div style="border-right:1px solid var(--border);">
              <div style="text-align:center;font-weight:700;padding:5px;border-bottom:1px solid var(--border);">How much sugar <u>do</u> we have a day?</div>
              <div style="padding:10px;display:flex;flex-direction:column;gap:8px;">
                ${info.dailyActual.map((i) => `<div style="display:flex;align-items:center;gap:8px;">${flagSvg(i.flag)}<span><strong>${esc(i.label)}:</strong> ${esc(i.value)}</span></div>`).join('')}
              </div>
            </div>
            <div>
              <div style="text-align:center;font-weight:700;padding:5px;border-bottom:1px solid var(--border);">How much sugar <u>can</u> we have a day?</div>
              <div style="padding:10px;display:flex;flex-direction:column;gap:8px;">
                ${info.dailyLimit.map((i) => `<div style="display:flex;align-items:center;gap:8px;">${personSvg(i.icon)}<span><strong>${esc(i.label)}:</strong> ${esc(i.value)}</span></div>`).join('')}
              </div>
            </div>
          </div>
        </div>

        <div class="hd-box">
          <div class="hd-grid-2" style="gap:0;">
            <div style="border-right:1px solid var(--border);display:flex;flex-direction:column;">
              <div style="text-align:center;font-weight:700;padding:6px;border-bottom:1px solid var(--border);"><span style="display:inline-block;width:150px;border-bottom:1.5px solid var(--foreground);">&nbsp;</span></div>
              <div style="padding:8px;flex:1;display:flex;align-items:center;justify-content:center;">
                <svg viewBox="0 0 265 186" style="width:100%;max-width:265px;color:var(--foreground);" fill="none" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="132" cy="34" r="13" stroke="currentColor" stroke-width="1.6" fill="var(--content)"/>
                  <path d="M110 56c3-7 10-9 22-9s19 2 22 9l10 46-7 2-7-34v62h-36V70l-7 34-7-2z" stroke="currentColor" stroke-width="1.6" fill="var(--content)"/>
                  <path d="M124 72c0-5 8-5 8 0s8-5 8 0c0 6-8 10-8 10s-8-4-8-10z" fill="currentColor" opacity="0.75"/>
                  <ellipse cx="132" cy="102" rx="11" ry="9" stroke="currentColor" stroke-width="1.2" opacity="0.6"/>
                  <path d="M123 28H74M124 41H86v24H74M120 105H84M142 32h44M141 76h44M146 118h36M132 135v10" stroke="currentColor" stroke-width="1.2"/>
                  <text x="6" y="25" font-size="9.5" font-weight="700" fill="currentColor" font-family="sans-serif">remembering</text>
                  <text x="6" y="36" font-size="9.5" font-weight="700" fill="currentColor" font-family="sans-serif">less well</text>
                  <text x="16" y="69" font-size="9.5" font-weight="700" fill="currentColor" font-family="sans-serif">bad teeth</text>
                  <text x="4" y="106" font-size="9" font-weight="700" fill="currentColor" font-family="sans-serif">spending long</text>
                  <text x="4" y="117" font-size="9" font-weight="700" fill="currentColor" font-family="sans-serif">time in the</text>
                  <text x="4" y="128" font-size="9" font-weight="700" fill="currentColor" font-family="sans-serif">bathroom</text>
                  <text x="190" y="35" font-size="9.5" font-weight="700" fill="currentColor" font-family="sans-serif">looking older</text>
                  <text x="188" y="75" font-size="9.5" font-weight="700" fill="currentColor" font-family="sans-serif">health</text>
                  <text x="188" y="86" font-size="9.5" font-weight="700" fill="currentColor" font-family="sans-serif">problem</text>
                  <text x="186" y="117" font-size="9.5" font-weight="700" fill="currentColor" font-family="sans-serif">sleeping</text>
                  <text x="186" y="128" font-size="9.5" font-weight="700" fill="currentColor" font-family="sans-serif">less well</text>
                  <text x="132" y="156" text-anchor="middle" font-size="10" font-weight="700" fill="currentColor" font-family="sans-serif">getting fat</text>
                </svg>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;">
              <div style="text-align:center;font-weight:700;padding:6px;border-bottom:1px solid var(--border);">How much sugar is there in food and drinks?</div>
              <div style="padding:10px;display:flex;align-items:center;gap:10px;flex:1;">
                <div style="width:74px;flex-shrink:0;text-align:center;border-right:1px dashed var(--border);padding-right:8px;">
                  <svg viewBox="0 0 40 24" style="width:36px;height:22px;color:var(--foreground);" fill="none"><ellipse cx="10" cy="16" rx="6" ry="4" fill="currentColor"/><path d="M15 14L35 4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>
                  <div style="font-family:var(--font-sans);font-weight:700;font-size:10px;">1 teaspoon</div>
                  <div style="font-size:16px;font-weight:700;line-height:1.1;">≈</div>
                  <div style="font-family:var(--font-sans);font-weight:700;font-size:10px;line-height:1.25;">4 grams (克)<br/>of sugar</div>
                </div>
                <div style="flex:1;display:flex;flex-direction:column;gap:7px;">
                  ${info.foods.map((f) => `<div><div style="font-family:var(--font-sans);font-weight:700;font-size:10.5px;">${esc(f.name)}</div><div style="display:flex;align-items:center;gap:6px;margin-top:2px;">${foodSvg(f.icon)}${renderSpoons(f.spoons)}</div></div>`).join('')}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderHdSamplePaper(rs, showPoints) {
    const tpl = rs.template || 'cloze_options';
    const headerHtml = `
      <div class="hd-header">
        ${rs.superHeading ? `<div style="font-size:12px;font-weight:700;color:var(--muted-foreground);margin-bottom:2px;">${esc(rs.superHeading)}</div>` : ''}
        <div class="hd-heading-row">
          <div class="hd-heading">${esc(rs.heading)}</div>
          ${rs.audioMeta ? `<span class="hd-audio-pill">🔊 ${esc(rs.audioMeta)}</span>` : ''}
        </div>
        ${rs.instruction ? `<p class="hd-instruction">${esc(rs.instruction)}</p>` : ''}
      </div>`;

    let bodyHtml = '';

    if (tpl === 'cloze_options') {
      const singleCol = rs.optionColumns === 1;
      bodyHtml = `
        <div class="hd-serif">${(rs.paragraphs || []).map((p) => `<p class="hd-para">${formatHdExamText(p)}</p>`).join('')}</div>
        <div class="hd-divider hd-serif ${singleCol ? '' : 'hd-grid-2'}">
          ${(rs.options || []).map((opt) => singleCol
            ? `<div style="padding:3px 0;">
                 <div style="display:flex;align-items:baseline;gap:8px;font-size:12.5px;">
                   <span class="mono" style="width:24px;flex-shrink:0;color:var(--muted-foreground);font-weight:600;">${opt.num}.</span>
                   <div class="hd-grid-4" style="flex:1;">${opt.choices.map((c) => `<span>${esc(c)}</span>`).join('')}</div>
                 </div>
                 ${showPoints && opt.point ? `<div class="hd-point" style="padding-left:32px;">▸ ${esc(opt.point)}</div>` : ''}
               </div>`
            : `<div class="hd-opt-line">
                 <div style="display:flex;align-items:baseline;gap:8px;min-width:0;">
                   <span class="mono" style="width:22px;flex-shrink:0;color:var(--muted-foreground);font-weight:600;">${opt.num}.</span>
                   <span>${opt.choices.map((c) => esc(c)).join('&nbsp;&nbsp;&nbsp;')}</span>
                 </div>
                 ${showPoints && opt.point ? `<span class="hd-point">${esc(opt.point)}</span>` : ''}
               </div>`).join('')}
        </div>`;
    } else if (tpl === 'reading_mcq') {
      const secBadge = rs.sectionLabel ? `<div class="hd-serif" style="text-align:center;font-weight:700;font-size:14px;">${esc(rs.sectionLabel)}</div>` : '';
      const infoHtml = rs.infographic && rs.infographic.type === 'sugar_chart' ? renderSugarInfographic(rs.infographic) : '';
      const passHtml = (rs.paragraphs || []).length ? `<div class="hd-serif">${rs.paragraphs.map((p) => `<p class="hd-para">${formatHdExamText(p)}</p>`).join('')}</div>` : '';
      const qHtml = `
        <div class="hd-divider hd-serif" style="display:flex;flex-direction:column;gap:10px;font-size:13px;">
          ${(rs.questions || []).map((q) => {
            const gCls = q.layout === 'stack' ? '' : q.layout === 'row3' ? 'hd-grid-3' : 'hd-grid-2';
            return `
              <div>
                <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;">
                  <div><strong class="mono" style="margin-right:4px;">${q.num}.</strong>${formatHdExamText(q.stem)}</div>
                  ${showPoints && q.point ? `<span class="hd-point">${esc(q.point)}</span>` : ''}
                </div>
                <div class="${gCls}" style="padding-left:20px;margin-top:4px;font-size:12.5px;">
                  ${q.choices.map((c) => `<div>${formatHdExamText(c)}</div>`).join('')}
                </div>
              </div>`;
          }).join('')}
        </div>`;
      bodyHtml = `${secBadge}${infoHtml}${passHtml}${qHtml}`;
    } else if (tpl === 'sentence_restore') {
      bodyHtml = `
        ${rs.sectionLabel ? `<div class="hd-serif" style="text-align:center;font-weight:700;font-size:14px;">${esc(rs.sectionLabel)}</div>` : ''}
        <div class="hd-box hd-serif">
          <div style="padding:16px 18px;">
            ${rs.intro ? `<p class="hd-para">${formatHdExamText(rs.intro)}</p>` : ''}
            ${(rs.entries || []).map((e) => `
              <div style="margin-top:10px;">
                <div style="font-weight:700;font-size:13.5px;margin-bottom:2px;">${esc(e.title)}</div>
                <p class="hd-para" style="margin-bottom:4px;">${formatHdExamText(e.text)}</p>
              </div>`).join('')}
          </div>
          <div style="border-top:1px solid var(--border-strong);background:var(--content);padding:14px 18px;display:flex;flex-direction:column;gap:6px;font-size:13px;">
            ${(rs.choices || []).map((ch) => `
              <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;">
                <div><strong>${esc(ch.label)}.</strong> ${formatHdExamText(ch.text)}</div>
                ${showPoints && ch.point ? `<span class="tag-chip ${ch.match ? 'info' : 'muted'}">${esc(ch.point)}</span>` : ''}
              </div>`).join('')}
          </div>
        </div>`;
    } else if (tpl === 'word_bank_cloze') {
      const unusedSet = new Set(rs.unusedWords || []);
      bodyHtml = `
        <div class="hd-wordbank hd-serif">
          ${(rs.wordBank || []).map((w) => {
            const isUnused = showPoints && unusedSet.has(w);
            return `<span style="${isUnused ? 'text-decoration:line-through;opacity:0.55;' : 'font-weight:600;'}">${esc(w)}</span>`;
          }).join('')}
        </div>
        <div class="hd-serif">${(rs.paragraphs || []).map((p) => `<p class="hd-para">${formatHdExamText(p)}</p>`).join('')}</div>
        ${showPoints && rs.points ? `
          <div class="hd-divider">
            <div class="hd-point" style="font-weight:700;margin-bottom:6px;">10 空选词与变形考点（划去词为多余项）</div>
            <div class="hd-grid-2">
              ${rs.points.map((pt) => `<div style="display:flex;gap:8px;font-size:12px;"><span class="mono" style="width:24px;color:var(--muted-foreground);">${pt.num}.</span><strong class="hd-serif" style="width:72px;">${esc(pt.answer)}</strong><span class="hd-point">${esc(pt.point)}</span></div>`).join('')}
            </div>
          </div>` : ''}`;
    } else if (tpl === 'writing_prompt') {
      const mm = rs.mindmap ? `
        <div style="display:flex;flex-direction:column;align-items:center;padding:6px 0;">
          <div style="padding:6px 18px;border:1.5px solid var(--foreground);border-radius:6px;font-weight:700;background:var(--content);">${esc(rs.mindmap.root)}</div>
          <svg viewBox="0 0 600 32" style="width:100%;max-width:560px;height:28px;color:var(--foreground);" preserveAspectRatio="none" fill="none"><path d="M300 0V16M96 16H504M96 16V32M300 16V32M504 16V32" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>
          <div class="hd-grid-3" style="width:100%;max-width:560px;">
            ${rs.mindmap.branches.map((br) => `
              <div style="border:1.5px solid var(--foreground);border-radius:6px;padding:8px 10px;background:var(--card);font-size:12px;">
                <div style="font-weight:700;text-align:center;white-space:pre-line;">${esc(br.title)}</div>
                ${(br.items || []).length ? `<div style="margin-top:5px;font-size:11.5px;">${br.items.map((it) => `<div>${esc(it)}</div>`).join('')}</div>` : ''}
              </div>`).join('')}
          </div>
        </div>` : '';
      const st = rs.starter || {};
      const lines = Array.from({ length: st.lineCount || 6 }, (_, idx) => {
        const isLast = idx === (st.lineCount || 6) - 1;
        return `<div style="height:24px;border-bottom:1px solid var(--border-strong);width:${isLast && st.closing ? '36%' : '100%'};"></div>`;
      }).join('');
      bodyHtml = `
        <div style="display:flex;flex-direction:column;gap:10px;font-size:13px;">
          ${rs.scenario ? `<p style="margin:0;text-indent:2em;">${esc(rs.scenario)}</p>` : ''}
          ${(rs.bulletPoints || []).length ? `<div style="font-weight:500;">${rs.bulletPoints.map((b) => `<div style="margin-bottom:3px;">${esc(b)}</div>`).join('')}</div>` : ''}
          ${mm}
          ${(rs.requirements || []).length ? `<div style="font-size:12px;color:var(--muted-foreground);"><div style="font-weight:700;color:var(--foreground);margin-bottom:3px;">${esc(rs.requirementsTitle || '写作要求：')}</div>${rs.requirements.map((r) => `<div>${esc(r)}</div>`).join('')}</div>` : ''}
          <div class="hd-divider hd-serif">
            ${st.salutation ? `<div>${esc(st.salutation)}</div>` : ''}
            ${st.opening ? `<p style="margin:4px 0;text-indent:2em;">${esc(st.opening)}</p>` : ''}
            <div>${lines}</div>
            ${(st.closing || []).length ? `<div style="text-align:right;margin-top:8px;">${st.closing.map((c) => `<div>${esc(c)}</div>`).join('')}</div>` : ''}
          </div>
          ${showPoints && rs.rubricPoints ? `
            <div class="hd-divider" style="display:flex;flex-direction:column;gap:5px;">
              <div class="hd-point" style="font-weight:700;">审题立意与中考评分要点</div>
              ${rs.rubricPoints.map((rp) => `<div style="font-size:12px;padding:6px 10px;border-radius:6px;background:var(--content);border:1px solid var(--border);"><strong style="color:var(--primary);">${esc(rp.tag)}：</strong>${esc(rp.detail)}</div>`).join('')}
            </div>` : ''}
        </div>`;
    } else if (tpl === 'listening_info_form') {
      bodyHtml = `
        <div class="hd-box hd-serif">
          <div class="hd-box-head">${esc(rs.cardTitle)}</div>
          <div>
            ${(rs.rows || []).map((row, idx) => `
              <div style="display:grid;grid-template-columns:130px 1fr;${idx > 0 ? 'border-top:1px solid var(--border-strong);' : ''}">
                <div style="padding:9px 12px;font-weight:600;background:var(--content);border-right:1px solid var(--border-strong);">${esc(row.label)}</div>
                <div style="padding:9px 12px;">
                  <div>${formatHdExamText(row.text)}</div>
                  ${showPoints && row.point ? `<div class="hd-point" style="margin-top:3px;">▸ ${esc(row.point)}</div>` : ''}
                </div>
              </div>`).join('')}
          </div>
        </div>`;
    } else if (tpl === 'listening_pic_choice') {
      bodyHtml = `
        <div class="hd-serif" style="display:flex;flex-direction:column;gap:14px;font-size:13px;">
          ${(rs.questions || []).map((q) => `
            <div>
              <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:6px;">
                <div><strong class="mono" style="margin-right:4px;">${q.num}.</strong>${esc(q.stem)}</div>
                ${showPoints && q.point ? `<span class="hd-point">${esc(q.point)}</span>` : ''}
              </div>
              <div class="hd-grid-3" style="padding-left:10px;">
                ${(q.pictures || []).map((pic) => `
                  <div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
                    <div style="width:100%;border:1px solid var(--border-strong);border-radius:8px;padding:6px;background:var(--card);">${renderListeningPicSvg(pic.icon)}</div>
                    <div style="font-family:var(--font-sans);font-size:12px;font-weight:600;">${esc(pic.label)} ${showPoints && pic.caption ? `<span style="font-weight:400;color:var(--primary);font-size:11px;">(${esc(pic.caption)})</span>` : ''}</div>
                  </div>`).join('')}
              </div>
            </div>`).join('')}
        </div>`;
    } else if (tpl === 'listening_monologue') {
      bodyHtml = `
        <div style="display:flex;flex-direction:column;gap:14px;font-size:13px;">
          ${(rs.sections || []).map((sec) => `
            <div style="display:flex;flex-direction:column;gap:8px;">
              <div style="font-weight:600;font-size:12px;background:var(--content);border:1px solid var(--border);border-radius:7px;padding:5px 10px;">${esc(sec.lead)}</div>
              <div class="hd-serif" style="display:flex;flex-direction:column;gap:8px;">
                ${(sec.questions || []).map((q) => `
                  <div>
                    <div style="display:flex;justify-content:space-between;gap:8px;">
                      <div><strong class="mono" style="margin-right:4px;">${q.num}.</strong>${formatHdExamText(q.stem)}</div>
                      ${showPoints && q.point ? `<span class="hd-point">${esc(q.point)}</span>` : ''}
                    </div>
                    <div class="hd-grid-3" style="padding-left:20px;margin-top:3px;font-size:12.5px;">${q.choices.map((c) => `<div>${esc(c)}</div>`).join('')}</div>
                  </div>`).join('')}
              </div>
            </div>`).join('')}
        </div>`;
    } else if (tpl === 'ls_imitation') {
      bodyHtml = `
        <div class="hd-serif" style="padding:14px 16px;border:1px solid var(--border-strong);border-radius:8px;background:var(--content);">
          <p class="hd-para" style="margin:0;font-size:14px;line-height:1.85;">${formatHdExamText(rs.passage || '')}</p>
        </div>
        ${showPoints && rs.rubricPoints ? `
          <div class="hd-divider" style="display:flex;flex-direction:column;gap:6px;">
            <div class="hd-point" style="font-weight:700;">佛山听说 · 模仿朗读 6 分评分要点</div>
            ${rs.rubricPoints.map((rp) => `<div style="font-size:12px;padding:6px 10px;border-radius:6px;background:var(--content);border:1px solid var(--border);"><strong style="color:var(--primary);">${esc(rp.tag)}：</strong>${esc(rp.detail)}</div>`).join('')}
          </div>` : ''}`;
    } else if (tpl === 'ls_info_get') {
      const partA = rs.partA || {};
      const partB = rs.partB || {};
      bodyHtml = `
        <div style="display:flex;flex-direction:column;gap:14px;">
          <div class="hd-box">
            <div class="hd-box-head" style="text-align:left;">${esc(partA.title || '')}</div>
            <div style="padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
              <div style="font-size:12px;color:var(--muted-foreground);">${esc(partA.lead || '')}</div>
              ${(partA.questions || []).map((q) => `
                <div class="hd-serif" style="font-size:13px;">
                  <div><strong class="mono">${q.num}.</strong> ${esc(q.stem)}</div>
                  <div style="padding-left:18px;margin-top:3px;color:var(--muted-foreground);font-size:12.5px;">(${q.options.map((o) => esc(o)).join(' / ')})</div>
                  ${showPoints && q.point ? `<div class="hd-point" style="padding-left:18px;margin-top:2px;">▸ ${esc(q.point)}</div>` : ''}
                </div>`).join('')}
            </div>
          </div>
          <div class="hd-box">
            <div class="hd-box-head" style="text-align:left;">${esc(partB.title || '')}</div>
            <div style="padding:12px 14px;display:flex;flex-direction:column;gap:8px;">
              <div style="font-size:12px;color:var(--muted-foreground);">${esc(partB.lead || '')}</div>
              ${(partB.questions || []).map((q) => `
                <div class="hd-serif" style="font-size:13px;">
                  <div><strong class="mono">${q.num}.</strong> ${esc(q.stem)}</div>
                  ${showPoints && q.point ? `<div class="hd-point" style="padding-left:18px;margin-top:2px;">▸ ${esc(q.point)}</div>` : ''}
                </div>`).join('')}
            </div>
          </div>
        </div>`;
    } else if (tpl === 'ls_retell_ask') {
      const mm = rs.mindmap ? `
        <div style="display:flex;flex-direction:column;align-items:center;padding:4px 0;">
          <div style="padding:6px 18px;border:1.5px solid var(--foreground);border-radius:6px;font-weight:700;background:var(--content);">${esc(rs.mindmap.root)}</div>
          <svg viewBox="0 0 600 32" style="width:100%;max-width:560px;height:28px;color:var(--foreground);" preserveAspectRatio="none" fill="none"><path d="M300 0V16M96 16H504M96 16V32M300 16V32M504 16V32" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>
          <div class="hd-grid-3" style="width:100%;max-width:560px;">
            ${rs.mindmap.branches.map((br) => `
              <div style="border:1.5px solid var(--foreground);border-radius:6px;padding:8px 10px;background:var(--card);font-size:12px;">
                <div style="font-weight:700;text-align:center;">${esc(br.title)}</div>
                <div style="margin-top:5px;font-size:11.5px;">${(br.items || []).map((it) => `<div>${esc(it)}</div>`).join('')}</div>
              </div>`).join('')}
          </div>
        </div>` : '';
      bodyHtml = `
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${mm}
          ${rs.retellStarter ? `<div class="hd-serif" style="padding:8px 12px;border-radius:7px;background:var(--content);border:1px solid var(--border);font-size:12.5px;">${esc(rs.retellStarter)}</div>` : ''}
          <div class="hd-divider" style="display:flex;flex-direction:column;gap:8px;">
            <div style="font-weight:700;font-size:12.5px;">第二节 询问信息（1.5 分 × 2 = 3 分）</div>
            ${(rs.askPrompts || []).map((ap) => `
              <div style="font-size:12.5px;">
                <div><strong class="mono">${ap.num}.</strong> ${esc(ap.cn)}</div>
                ${showPoints && ap.point ? `<div class="hd-point" style="padding-left:18px;margin-top:2px;">▸ ${esc(ap.point)}</div>` : ''}
              </div>`).join('')}
          </div>
        </div>`;
    } else if (tpl === 'info_matching') {
      bodyHtml = `
        <div class="hd-box hd-serif">
          <div class="hd-grid-2" style="gap:0;">
            <div style="border-right:1px solid var(--border-strong);padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
              <div style="font-family:var(--font-sans);font-size:11.5px;font-weight:700;color:var(--muted-foreground);">左栏 · 5 位同学需求</div>
              ${(rs.leftItems || []).map((li) => `
                <div style="font-size:12.5px;line-height:1.6;">
                  <div><strong class="mono">${li.num}.</strong> ${esc(li.text)}</div>
                  ${showPoints && li.point ? `<div class="hd-point" style="margin-top:2px;">▸ 匹配 ${esc(li.match)} · ${esc(li.point)}</div>` : ''}
                </div>`).join('')}
            </div>
            <div style="padding:12px 14px;background:var(--content);display:flex;flex-direction:column;gap:8px;">
              <div style="font-family:var(--font-sans);font-size:11.5px;font-weight:700;color:var(--muted-foreground);">右栏 · 7 项场馆简介（A–G，2项多余）</div>
              ${(rs.rightItems || []).map((ri) => `
                <div style="font-size:12px;line-height:1.55;">
                  <strong>${esc(ri.label)}. ${esc(ri.title)}:</strong> ${esc(ri.text)}
                </div>`).join('')}
            </div>
          </div>
        </div>`;
    } else if (tpl === 'answer_questions') {
      bodyHtml = `
        <div class="hd-serif">${(rs.paragraphs || []).map((p) => `<p class="hd-para">${formatHdExamText(p)}</p>`).join('')}</div>
        <div class="hd-divider hd-serif" style="display:flex;flex-direction:column;gap:10px;font-size:13px;">
          ${(rs.questions || []).map((q) => `
            <div>
              <div><strong class="mono" style="margin-right:4px;">${q.num}.</strong>${esc(q.stem)}</div>
              <div style="height:20px;border-bottom:1px solid var(--border-strong);margin:2px 0 0 20px;"></div>
              ${showPoints ? `<div class="hd-point" style="padding-left:20px;margin-top:4px;">参考答案：${esc(q.answer)} &nbsp;|&nbsp; ${esc(q.point)}</div>` : ''}
            </div>`).join('')}
        </div>`;
    }

    return `<div class="hd-paper">${headerHtml}${bodyHtml}</div>`;
  }

  // ==================== VIEW 1: 中考全卷题型（无目录栏 · 完整 120 分一套卷） ====================
  function renderQtypesView() {
    const all = getAllQtypes();
    let current = all.find((q) => q.id === state.qtypeSelectedId) || all[0];
    if (current) state.qtypeSelectedId = current.id;

    const upperEl = document.getElementById('qtypeUpperStage');
    if (!current) {
      upperEl.innerHTML = `<div style="padding:40px;color:var(--muted-foreground);">暂无题型数据</div>`;
      document.getElementById('qtypeFilmstrip').innerHTML = '';
      return;
    }

    const curIdx = all.findIndex((q) => q.id === current.id) + 1;
    const hasRendered = !!current.rendered_sample;
    const hasImg = !!current.sample_image;
    const effMode = state.qtypeViewMode === 'rendered' && hasRendered ? 'rendered' : hasImg ? 'original' : 'rendered';
    const pointBtnLabel = (hasRendered && current.rendered_sample.pointToggleLabel) || '显示考点标注';

    const isLs = current.exam_part === 'listening_speaking';
    const rightStageHtml = effMode === 'rendered'
      ? renderHdSamplePaper(current.rendered_sample, state.qtypeShowPoints)
      : `<img id="qtypeOrigImg" class="hd-orig-img" src="${esc(current.sample_image)}" alt="${esc(current.display_name)}" />`;

    const scoring = current.scoring_standard || { mode: '', rules: [] };
    const rubricHtml = (scoring.rules || []).length
      ? `
        <div class="rubric-box">
          <div class="rubric-head">
            <span class="rubric-title">评分标准</span>
            ${scoring.mode ? `<span class="rubric-mode">${esc(scoring.mode)}</span>` : ''}
          </div>
          <div class="rubric-list">
            ${scoring.rules.map((r) => `
              <div class="rubric-item">
                <strong>${esc(r.label)}</strong>
                <span>${esc(r.detail)}</span>
              </div>`).join('')}
          </div>
        </div>`
      : '';

    upperEl.innerHTML = `
      <div class="spec-col">
        <div>
          <div class="spec-breadcrumb">
            <span>${esc(current.part_label || '')} · ${esc(current.section_no || '')}</span>
            <span class="mono">${curIdx} / ${all.length}</span>
          </div>
          <h2 class="spec-title">${esc(current.display_name)}${current._edited ? ' *' : ''}</h2>

          <dl class="spec-dl">
            ${current.format_spec ? `
              <div class="spec-dl-row"><dt>分值</dt><dd class="primary">${esc(current.format_spec.itemCount)}</dd></div>
              <div class="spec-dl-row"><dt>作答</dt><dd>${esc(current.format_spec.response)}</dd></div>` : ''}
          </dl>

          ${rubricHtml}
        </div>

        <div class="spec-controls">
          ${hasRendered && hasImg ? `
            <div class="seg-2">
              <button data-qview="rendered" class="${effMode === 'rendered' ? 'active' : ''}">高清渲染</button>
              <button data-qview="original" class="${effMode === 'original' ? 'active' : ''}">真题原图</button>
            </div>` : ''}
          ${effMode === 'rendered' ? `
            <button id="btnTogglePoints" class="ctrl-btn ${state.qtypeShowPoints ? 'active' : ''}">
              ${state.qtypeShowPoints ? '✓ 已显示考点标注' : esc(pointBtnLabel)}
            </button>` : `
            <button id="btnZoomOrig" class="ctrl-btn">放大查看原图</button>`}
          <button id="btnEditQtypeDrawer" class="ctrl-btn">✎ 编辑评分与备注</button>
        </div>
      </div>

      <div class="paper-stage ${effMode !== 'rendered' ? 'center-v' : ''}">
        ${rightStageHtml}
      </div>`;

    upperEl.querySelectorAll('[data-qview]').forEach((b) => {
      b.addEventListener('click', () => {
        state.qtypeViewMode = b.dataset.qview;
        renderQtypesView();
      });
    });
    const ptBtn = document.getElementById('btnTogglePoints');
    if (ptBtn) ptBtn.addEventListener('click', () => { state.qtypeShowPoints = !state.qtypeShowPoints; renderQtypesView(); });
    const origImg = document.getElementById('qtypeOrigImg');
    if (origImg) origImg.addEventListener('click', () => openLightbox(origImg.src));
    const zoomBtn = document.getElementById('btnZoomOrig');
    if (zoomBtn) zoomBtn.addEventListener('click', () => openLightbox(current.sample_image));
    document.getElementById('btnEditQtypeDrawer').addEventListener('click', () => openQtypeDrawer(current.id));

    // Bottom Full-Exam Filmstrip: ALL 10 types (3 LS + divider + 7 Written = 120 pts)
    const lsScore = all.filter((q) => q.exam_part === 'listening_speaking').reduce((s, q) => s + (q.score || 0), 0);
    const wScore = all.filter((q) => q.exam_part === 'written').reduce((s, q) => s + (q.score || 0), 0);
    document.getElementById('qtypeStripLabel').textContent =
      `2025–2026 佛山 / 广东中考完整一套卷 · 共 ${all.length} 个题型（听说 ${lsScore} 分 + 笔试 ${wScore} 分 = ${lsScore + wScore} 分）`;

    const stripEl = document.getElementById('qtypeFilmstrip');
    const cardsHtml = [];
    all.forEach((item, idx) => {
      // Visual divider between Part I (Listening/Speaking) and Part II (Written)
      if (idx > 0 && all[idx - 1].exam_part !== item.exam_part) {
        cardsHtml.push(`<div class="filmstrip-divider" title="Part I 佛山听说 (30分) | Part II 广东笔试 (90分)"></div>`);
      }
      const active = item.id === current.id;
      const isItemLs = item.exam_part === 'listening_speaking';
      cardsHtml.push(`
        <button class="thumb-card ${active ? 'active' : ''}" data-qthumb="${esc(item.id)}" title="${esc(item.section_no)} · ${esc(item.display_name)}（${item.score}分）">
          <div class="thumb-img-box">
            ${item.sample_image
              ? `<img src="${esc(item.sample_image)}" alt="${esc(item.display_name)}" loading="lazy" />`
              : `<div class="thumb-mini-sheet"><span></span><span></span><span></span></div>`}
            ${item.sample_image ? `<span class="thumb-hd-badge">高清</span>` : `<span class="thumb-std-badge">标模</span>`}
            <span class="thumb-score-pill ${isItemLs ? 'ls' : ''}">${item.score}分</span>
          </div>
          <div>
            <div class="thumb-meta">${esc(item.section_no)}</div>
            <div class="thumb-name">${esc(item.short_name || item.display_name)}</div>
          </div>
        </button>`);
    });
    stripEl.innerHTML = cardsHtml.join('');

    const activeCard = stripEl.querySelector('.thumb-card.active');
    if (activeCard) activeCard.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  }

  function openQtypeDrawer(qtypeId) {
    const base = state.qtypesBase.find((q) => q.id === qtypeId);
    if (!base) return;
    const q = getMergedQtype(base);
    const sc = q.scoring_standard || { mode: '', rules: [] };
    const rulesText = (sc.rules || []).map((r) => `${r.label}：${r.detail}`).join('\n');

    document.getElementById('drawerTitle').textContent = `编辑评分与备注 · ${q.display_name}`;
    document.getElementById('drawerSub').textContent = `${q.section_no} · ${q.score}分 · id: ${q.id}`;
    document.getElementById('drawerBody').innerHTML = `
      <div class="field-2">
        <div class="field">
          <label for="dqName">题型名称</label>
          <input id="dqName" class="input" type="text" value="${esc(q.display_name)}" />
        </div>
        <div class="field">
          <label for="dqMode">阅卷 / 评分方式</label>
          <input id="dqMode" class="input" type="text" value="${esc(sc.mode || '')}" placeholder="如：主观题 · 人工网阅" />
        </div>
      </div>
      <div class="field">
        <label for="dqRules">评分标准细则（每行一条，格式：标题：细则说明）</label>
        <textarea id="dqRules" class="textarea" style="min-height:110px;">${esc(rulesText)}</textarea>
      </div>
      <div class="field">
        <label for="dqNotes">教研 / 工作流备注</label>
        <textarea id="dqNotes" class="textarea" style="min-height:64px;">${esc(q.audit_notes || '')}</textarea>
      </div>
      <div class="field">
        <label>规范 JSON 预览（含评分标准字段）</label>
        <pre class="code-viewer" style="max-height:220px;">${esc(JSON.stringify({ id: q.id, section_no: q.section_no, score: q.score, display_name: q.display_name, format_spec: q.format_spec, scoring_standard: sc }, null, 2))}</pre>
      </div>
    `;
    document.getElementById('drawerFoot').innerHTML = `
      <div>${q._edited ? `<button id="btnDqRevert" class="btn btn-sm">恢复默认</button>` : ''}</div>
      <div style="display:flex;gap:8px;">
        <button id="btnDqSave" class="btn btn-primary btn-sm">保存修订</button>
      </div>
    `;
    document.getElementById('drawerBackdrop').classList.add('open');

    document.getElementById('btnDqSave').addEventListener('click', () => {
      const nextName = document.getElementById('dqName').value.trim() || base.display_name;
      const nextMode = document.getElementById('dqMode').value.trim();
      const nextRules = document
        .getElementById('dqRules')
        .value.split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const idx = line.search(/[：:]/);
          if (idx > 0) return { label: line.slice(0, idx).trim(), detail: line.slice(idx + 1).trim() };
          return { label: '评分要点', detail: line };
        });
      const nextNotes = document.getElementById('dqNotes').value.trim();

      state.edits.qtypes[q.id] = {
        display_name: nextName,
        scoring_standard: { mode: nextMode, rules: nextRules },
        audit_notes: nextNotes,
      };
      pushLog('修订评分标准', 1, `${q.section_no} ${nextName}`);
      saveEdits();
      closeDrawer();
      renderQtypesView();
      showToast(`已保存「${nextName}」的评分标准`);
    });
    const rev = document.getElementById('btnDqRevert');
    if (rev) {
      rev.addEventListener('click', () => {
        delete state.edits.qtypes[q.id];
        pushLog('恢复题型默认', 1, q.id);
        saveEdits();
        closeDrawer();
        renderQtypesView();
        showToast('已恢复默认评分标准');
      });
    }
  }

  // ==================== VIEW 2: 书库 (可扩展教材数据库 & 单屏仿真阅读) ====================
  function getBookProgressMap() {
    try {
      return JSON.parse(localStorage.getItem(BOOK_PROGRESS_KEY) || '{}') || {};
    } catch (_) {
      return {};
    }
  }

  function saveBookProgress(bookId, filePage) {
    try {
      const map = getBookProgressMap();
      map[bookId] = { filePage, updatedAt: Date.now() };
      localStorage.setItem(BOOK_PROGRESS_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function formatBookFileNum(n) {
    return String(n).padStart(3, '0');
  }

  function getBookPageUrl(book, filePage, isThumb = false) {
    if (!book || !book.assets) return '';
    const pat = isThumb ? book.assets.thumb_url_pattern : book.assets.page_url_pattern;
    return pat.replace('{NNN}', formatBookFileNum(filePage));
  }

  function getBookPageLabel(book, filePage) {
    if (!book || !filePage) return '';
    const pn = book.page_numbering || {};
    if (pn.special_labels && pn.special_labels[String(filePage)]) {
      return pn.special_labels[String(filePage)];
    }
    if (
      typeof pn.printed_page_offset === 'number' &&
      filePage >= (pn.printed_page_min_file || 1) &&
      filePage <= (pn.printed_page_max_file || book.total_pages)
    ) {
      return `p.${filePage - pn.printed_page_offset}`;
    }
    return `第 ${filePage} 页`;
  }

  function buildBookSpreads(book) {
    const spreads = [];
    const pn = book.page_numbering || {};
    const frontSingles = new Set(pn.front_single_pages || [1]);
    const backSingles = new Set(pn.back_single_pages || [book.total_pages]);
    let p = 1;
    while (p <= book.total_pages) {
      if (frontSingles.has(p) || backSingles.has(p)) {
        spreads.push([p]);
        p += 1;
      } else if (p + 1 <= book.total_pages && !backSingles.has(p + 1)) {
        spreads.push([p, p + 1]);
        p += 2;
      } else {
        spreads.push([p]);
        p += 1;
      }
    }
    return spreads;
  }

  function findBookTocContext(book, filePage) {
    if (!book || !book.toc) return { group: null, item: null, child: null };
    for (const grp of book.toc) {
      for (const item of grp.items || []) {
        const end = item.end_file || item.start_file;
        if (filePage >= item.start_file && filePage <= end) {
          let activeChild = null;
          for (const c of item.children || []) {
            if (filePage >= c.start_file && filePage <= (c.end_file || c.start_file)) {
              activeChild = c;
              break;
            }
          }
          return { group: grp, item, child: activeChild };
        }
      }
    }
    return { group: null, item: null, child: null };
  }

  function getActiveBook() {
    if (!state.booksCatalog || !state.bookActiveId) return null;
    return (state.booksCatalog.books || []).find((b) => b.book_id === state.bookActiveId) || null;
  }

  function jumpToVocabFromBook(volumeCode, unitKey = 'all') {
    if (!volumeCode) return;
    state.vocabNode = `vol:${volumeCode}`;
    state.vocabUnit = unitKey || 'all';
    state.vocabSearch = '';
    const sEl = document.getElementById('vocabSearch');
    if (sEl) sEl.value = '';
    state.vocabPage = 1;
    state.vocabSelected.clear();
    switchView('vocab');
  }

  function parseBookPageJumpInput(book, rawVal) {
    const val = String(rawVal || '').trim();
    if (!val || !book) return null;
    const pn = book.page_numbering || {};
    const special = pn.special_labels || {};
    for (const [fp, lbl] of Object.entries(special)) {
      if (lbl === val || lbl.includes(val)) return Number(fp);
    }
    if (val.startsWith('#')) {
      const n = Number(val.slice(1));
      if (Number.isFinite(n) && n >= 1 && n <= book.total_pages) return Math.round(n);
    }
    const cleanNum = Number(val.replace(/^p\.?\s*/i, ''));
    if (Number.isFinite(cleanNum)) {
      if (typeof pn.printed_page_offset === 'number') {
        const mapped = Math.round(cleanNum) + pn.printed_page_offset;
        if (mapped >= (pn.printed_page_min_file || 1) && mapped <= (pn.printed_page_max_file || book.total_pages)) {
          return mapped;
        }
      }
      if (cleanNum >= 1 && cleanNum <= book.total_pages) return Math.round(cleanNum);
    }
    return null;
  }

  function preloadBookNeighbors(book, currentPages) {
    const minP = Math.min(...currentPages);
    const maxP = Math.max(...currentPages);
    const candidates = [maxP + 1, maxP + 2, maxP + 3, maxP + 4, minP - 1, minP - 2];
    candidates.forEach((p) => {
      if (p < 1 || p > book.total_pages) return;
      const url = getBookPageUrl(book, p, false);
      if (!url || state.bookPreloadCache.has(url)) return;
      state.bookPreloadCache.add(url);
      const im = new Image();
      im.src = url;
    });
  }

  function renderBooksView() {
    const shelfEl = document.getElementById('bookShelfView');
    const readerEl = document.getElementById('bookReaderView');
    const examEl = document.getElementById('bookExamView');
    if (!shelfEl || !readerEl || !examEl) return;

    if (state.activeExamId) {
      shelfEl.classList.add('hidden');
      readerEl.classList.add('hidden');
      examEl.classList.remove('hidden');
      loadAndRenderMockExam(state.activeExamId);
    } else if (state.bookActiveId && getActiveBook()) {
      shelfEl.classList.add('hidden');
      examEl.classList.add('hidden');
      readerEl.classList.remove('hidden');
      renderBookReader();
    } else {
      state.bookActiveId = null;
      state.activeExamId = null;
      readerEl.classList.add('hidden');
      examEl.classList.add('hidden');
      shelfEl.classList.remove('hidden');
      renderBookShelf();
    }
  }

  function renderBookShelf() {
    const shelfEl = document.getElementById('bookShelfView');
    const catalog = state.booksCatalog;
    if (!shelfEl || !catalog) return;

    const books = catalog.books || [];
    const sum = catalog.summary || {};
    const publishers = sum.publishers || [];
    const progMap = getBookProgressMap();
    const exams = (state.examsRegistry && state.examsRegistry.exams) || [];
    const isExamsTab = state.bookShelfTab === 'exams';

    const filtered = books.filter((b) => {
      if (state.bookFilterPublisher !== 'all' && b.publisher !== state.bookFilterPublisher) return false;
      if (state.bookFilterStatus !== 'all' && b.status !== state.bookFilterStatus) return false;
      return true;
    });

    const pubPills = publishers.length > 1
      ? [
          `<button class="unit-pill ${state.bookFilterPublisher === 'all' ? 'active' : ''}" data-bpub="all">全部出版社 (${books.length})</button>`,
          ...publishers.map((p) => `<button class="unit-pill ${state.bookFilterPublisher === p ? 'active' : ''}" data-bpub="${esc(p)}">${esc(p)}</button>`),
        ].join('')
      : '';

    const cardsHtml = filtered.map((book) => {
      const isAvail = book.status === 'available';
      const saved = progMap[book.book_id];
      const savedLabel = saved && isAvail ? getBookPageLabel(book, saved.filePage) : '';
      const unitsGrp = (book.toc || []).find((g) => g.group === 'units');
      const unitChips = unitsGrp ? unitsGrp.items || [] : [];
      const scopeItem = ((book.toc || []).find((g) => g.group === 'front')?.items || []).find((i) => i.section_id.includes('scope'));
      const appItem = ((book.toc || []).find((g) => g.group === 'appendices')?.items || [])[0];
      const decodedUnits = book.decoded_units || [];
      const firstDecoded = decodedUnits[0] || null;
      const bookExams = book.mock_exams || [];
      const firstExam = bookExams[0] || null;

      if (isAvail) {
        return `
          <article class="book-card available">
            <div class="book-card-body">
              <button class="book-cover-btn" data-open-book="${esc(book.book_id)}" data-start-page="${saved ? saved.filePage : 1}" title="打开 ${esc(book.grade)}">
                <img src="${esc(book.assets.cover_image)}" alt="${esc(book.grade)} 封面" />
              </button>
              <div class="book-info">
                <div class="book-badges">
                  <span class="book-code-pill" style="background:${esc(book.accent || 'var(--primary)')};">${esc(book.code)}</span>
                  <span class="tag-chip ok">已上架 · ${book.total_pages}页</span>
                  ${decodedUnits.length ? `<span class="tag-chip ok">✨ 已解码 ${decodedUnits.length} 单元</span>` : ''}
                  ${bookExams.length ? `<button class="tag-chip info" style="cursor:pointer;" data-open-exam="${esc(firstExam.paper_id)}" title="打开配套模拟卷">📝 ${bookExams.length} 套模拟卷</button>` : ''}
                  ${book.linked_vocab_count ? `<button class="tag-chip info" style="cursor:pointer;" data-book-vocab-vol="${esc(book.linked_vocab_volume)}" title="查看本册规范词库">关联 ${book.linked_vocab_count} 词</button>` : ''}
                </div>
                <div>
                  <h3 class="book-card-title">${esc(book.publisher.includes('外语教学与研究') ? '外研社' : book.publisher)} · ${esc(book.grade)}</h3>
                  <div class="book-card-stage">${esc(book.stage || '')}</div>
                </div>
                <p class="book-card-summary">${esc(book.summary || '')}</p>
              </div>
            </div>

            ${unitChips.length ? `
              <div class="book-quick-units">
                <div class="book-quick-label">快速直达单元 / 目录：</div>
                <div class="book-quick-chips">
                  ${scopeItem ? `<button class="book-chip" data-open-book="${esc(book.book_id)}" data-start-page="${scopeItem.start_file}">目录</button>` : ''}
                  ${unitChips.map((u) => `
                    <button class="book-chip" ${u.decoded_unit_id ? `data-open-decoded-book="${esc(book.book_id)}" data-open-decoded-unit="${esc(u.decoded_unit_id)}"` : `data-open-book="${esc(book.book_id)}" data-start-page="${u.start_file}"`} title="${esc(u.title)} (${esc(u.page_label || '')}) · ${u.linked_vocab_count} 词${u.decoded_unit_id ? ' · 已解码重组' : ''}">${u.decoded_unit_id ? '✨ ' : ''}${esc(u.code || u.title)}</button>
                  `).join('')}
                  ${appItem ? `<button class="book-chip" data-open-book="${esc(book.book_id)}" data-start-page="${appItem.start_file}">附录</button>` : ''}
                </div>
              </div>` : ''}

            <div class="book-card-foot">
              <button class="book-link-muted" data-open-book="${esc(book.book_id)}" data-start-page="1">从封面开始</button>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                ${firstExam ? `<button class="btn btn-sm" data-open-exam="${esc(firstExam.paper_id)}">📝 Unit 1 模拟卷 A</button>` : ''}
                ${firstDecoded ? `<button class="btn btn-ok btn-sm" data-open-decoded-book="${esc(book.book_id)}" data-open-decoded-unit="${esc(firstDecoded.unit_id)}">✨ ${esc(firstDecoded.code)} 解码</button>` : ''}
                <button class="btn btn-primary btn-sm" data-open-book="${esc(book.book_id)}" data-start-page="${saved ? saved.filePage : 1}">
                  ${savedLabel ? `继续阅读 (${esc(savedLabel)}) →` : '📖 打开课本 →'}
                </button>
              </div>
            </div>
          </article>`;
      }

      return `
        <article class="book-card planned">
          <div class="book-card-body">
            <div class="book-spine-placeholder" style="background:linear-gradient(155deg, ${esc(book.accent || '#64748b')}cc 0%, ${esc(book.accent || '#64748b')}88 100%);">
              <div class="mono" style="font-size:9.5px;opacity:0.9;">FLTRP 2024</div>
              <div>
                <div style="font-size:15px;font-weight:800;letter-spacing:0.06em;">英 语</div>
                <div style="font-size:11px;font-weight:600;opacity:0.95;margin-top:2px;">${esc(book.grade)}</div>
              </div>
              <div class="mono" style="font-size:10px;background:rgba(0,0,0,0.2);border-radius:4px;padding:2px 0;">${esc(book.code)}</div>
            </div>
            <div class="book-info">
              <div class="book-badges">
                <span class="tag-chip muted mono">${esc(book.code)}</span>
                <span class="tag-chip muted">待上架</span>
                ${book.linked_vocab_count ? `<button class="tag-chip info" style="cursor:pointer;" data-book-vocab-vol="${esc(book.linked_vocab_volume)}" title="词库已就绪，点击查看">词库 ${book.linked_vocab_count} 词 →</button>` : ''}
              </div>
              <div>
                <h3 class="book-card-title">${esc(book.publisher.includes('外语教学与研究') ? '外研社' : book.publisher)} · ${esc(book.grade)}</h3>
                <div class="book-card-stage">${esc(book.stage || '')}</div>
              </div>
              <p class="book-card-summary">${esc(book.summary || '')}</p>
            </div>
          </div>
          <div class="book-card-foot">
            <span style="font-size:11.5px;color:var(--muted-foreground);">新增书目后接入 registry.json 自动上架</span>
            <span class="mono" style="font-size:11px;color:var(--muted-foreground);">规划书目</span>
          </div>
        </article>`;
    }).join('');

    const examsGridHtml = exams.length
      ? `
        <div class="exam-shelf-grid">
          ${exams.map((ex) => `
            <article class="exam-shelf-card">
              <div>
                <div class="exam-card-banner" data-open-exam="${esc(ex.paper_id)}">
                  <img src="${esc(ex.cover_image)}" alt="${esc(ex.title)}" />
                  <div class="exam-card-banner-overlay">
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                      <span class="book-code-pill" style="background:#2563eb;">${esc(ex.unit_label)}</span>
                      <span class="book-code-pill" style="background:#059669;">${esc(ex.paper_code)}</span>
                      <span class="book-code-pill" style="background:rgba(15,23,42,0.75);">${ex.total_score} 分全卷</span>
                    </div>
                    <div>
                      <div style="font-size:16px;font-weight:800;line-height:1.3;">${esc(ex.title)}</div>
                      <div style="font-size:11.5px;opacity:0.9;margin-top:2px;">${esc(ex.subtitle)}</div>
                    </div>
                  </div>
                </div>
                <div class="exam-card-content">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span class="tag-chip ok">词汇覆盖 ${ex.vocab_coverage_pct}% (${ex.vocab_hit_count}/${ex.vocab_unit_total}词)</span>
                    <span class="tag-chip info">🎧 含英式 TTS 朗读</span>
                    <span class="tag-chip muted">${esc(ex.difficulty_label)}</span>
                  </div>
                  <div style="font-size:12px;color:var(--muted-foreground);line-height:1.6;">
                    <strong>时事热点：</strong>${(ex.hot_topics || []).map((t) => esc(t)).join(' · ')}
                  </div>
                  <div style="font-size:11.5px;color:var(--muted-foreground);">
                    标准结构：${esc(ex.region_standard)} · 含 4 张定制插图 + 答案四库解析 + 双层单词表
                  </div>
                </div>
              </div>
              <div class="book-card-foot">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <button class="btn btn-sm" data-open-exam="${esc(ex.paper_id)}" data-exam-init-tab="tts">🎧 听力 & TTS</button>
                  <button class="btn btn-sm" data-open-exam="${esc(ex.paper_id)}" data-exam-init-tab="vocab">📚 试卷词表</button>
                  <button class="btn btn-sm" data-open-exam="${esc(ex.paper_id)}" data-exam-init-tab="knowledge">🧭 考点总览</button>
                </div>
                <button class="btn btn-primary btn-sm" data-open-exam="${esc(ex.paper_id)}" data-exam-init-tab="paper">📄 打开界面化试卷 →</button>
              </div>
            </article>
          `).join('')}

          <article class="book-card planned" style="min-height:260px;">
            <div class="book-card-body" style="flex-direction:column;justify-content:center;align-items:flex-start;height:100%;padding:24px;">
              <span class="tag-chip muted">即将生成 · 配套进阶卷</span>
              <h3 class="book-card-title" style="margin-top:6px;">八年级上册 Unit 1 中考仿真模拟卷（B卷 · 拔高思辨卷）</h3>
              <p class="book-card-summary" style="margin-top:4px;-webkit-line-clamp:4;">与 A 卷形成双卷闭环：120 分完整佛山/广东中考结构，重点补齐 A 卷未覆盖的 3 个 Unit 1 词（anyway / Olympics / superman）并提升短文填空词形变换与阅读推理梯度。</p>
            </div>
            <div class="book-card-foot">
              <span style="font-size:11.5px;color:var(--muted-foreground);">确认 A 卷满意后随时生成入库</span>
              <span class="mono" style="font-size:11px;color:var(--muted-foreground);">Paper B 预留位</span>
            </div>
          </article>
        </div>`
      : `<div style="padding:32px;color:var(--muted-foreground);">暂无归档模拟卷</div>`;

    shelfEl.innerHTML = `
      <div class="books-shelf-head">
        <div>
          <div class="books-shelf-title-wrap">
            <h2 class="books-shelf-title">📖 书库 · 电子课本与模拟卷存档</h2>
            <span class="tag-chip ok">课本 ${sum.available_books || 0}/${sum.total_books || 0} 册</span>
            ${sum.decoded_units_total ? `<span class="tag-chip info">✨ 已解码 ${sum.decoded_units_total} 单元</span>` : ''}
            <span class="tag-chip info">📝 模拟卷 ${exams.length} 套</span>
          </div>
          <div class="books-shelf-sub">统一书库数据库底座（电子课本原书画册 + 单元解码重组 + 中考全卷仿真模拟卷存档）· 全链路联动语法库与规范词库</div>
        </div>
        <div class="books-filter-bar">
          <div class="seg-2" style="width:214px;padding:2px;">
            <button data-bshelf-tab="books" class="${!isExamsTab ? 'active' : ''}" style="padding:4px 8px;font-size:12px;">📚 电子课本 (${books.length})</button>
            <button data-bshelf-tab="exams" class="${isExamsTab ? 'active' : ''}" style="padding:4px 8px;font-size:12px;">📝 模拟卷 (${exams.length})</button>
          </div>
          ${!isExamsTab ? `
            ${pubPills}
            <button class="unit-pill ${state.bookFilterStatus === 'all' ? 'active' : ''}" data-bstat="all">全部</button>
            <button class="unit-pill ${state.bookFilterStatus === 'available' ? 'active' : ''}" data-bstat="available">已上架</button>
            <button class="unit-pill ${state.bookFilterStatus === 'planned' ? 'active' : ''}" data-bstat="planned">待上架</button>` : ''}
          <button class="btn btn-sm" id="btnOpenBookSchema">Schema / 导出 →</button>
        </div>
      </div>

      ${isExamsTab
        ? examsGridHtml
        : `<div class="books-grid">${cardsHtml || '<div style="padding:32px;color:var(--muted-foreground);">当前筛选下暂无书目</div>'}</div>`}
    `;

    const schemaBtn = document.getElementById('btnOpenBookSchema');
    if (schemaBtn) {
      schemaBtn.addEventListener('click', () => {
        state.opsNode = 'sqlite_schema';
        state.activeSchema = isExamsTab ? 'mock-exam.schema.json' : 'book-unit.schema.json';
        switchView('ops');
      });
    }
  }

  function openBookReader(bookId, startFilePage = null, mode = 'scan', unitId = null, sectionId = null) {
    if (!state.booksCatalog) return;
    const book = (state.booksCatalog.books || []).find((b) => b.book_id === bookId && b.status === 'available');
    if (!book) return;

    closeDecodePopover();
    state.bookActiveId = book.book_id;
    state.bookSpreads = buildBookSpreads(book);
    state.bookZoom = 100;
    state.bookTocSearch = '';
    state.bookThumbsBuiltFor = null;

    const saved = getBookProgressMap()[book.book_id];
    const targetPage = Math.max(1, Math.min(book.total_pages, Number(startFilePage || (saved && saved.filePage) || 1)));
    state.bookSinglePage = targetPage;
    state.bookSpreadIndex = Math.max(0, state.bookSpreads.findIndex((sp) => sp.includes(targetPage)));
    state.bookTargetFilePage = targetPage;

    const decodedUnits = book.decoded_units || [];
    if (mode === 'decoded' && decodedUnits.length) {
      const chosen = decodedUnits.find((d) => d.unit_id === unitId) || decodedUnits[0];
      state.bookReaderMode = 'decoded';
      state.activeDecodedUnitId = chosen.unit_id;
      if (startFilePage && chosen.file_pages && startFilePage >= chosen.file_pages[0] && startFilePage <= chosen.file_pages[1]) {
        state.activeDecodedPageFile = Number(startFilePage);
      } else if (!state.activeDecodedPageFile || (chosen.file_pages && (state.activeDecodedPageFile < chosen.file_pages[0] || state.activeDecodedPageFile > chosen.file_pages[1]))) {
        // Default to signature reading page p.5 (file 10) for Unit 1, or first page of unit
        state.activeDecodedPageFile = chosen.unit_id === 'fltrp-8a-u1' ? 10 : (chosen.file_pages ? chosen.file_pages[0] : 7);
      }
      if (sectionId) state.activeDecodedSectionId = sectionId;
      state.bookExpandedSections[chosen.section_id] = true;
    } else {
      state.bookReaderMode = 'scan';
      const ctx = findBookTocContext(book, targetPage);
      if (ctx.item && ctx.item.children && ctx.item.children.length) {
        state.bookExpandedSections[ctx.item.section_id] = true;
      }
    }

    renderBooksView();
  }

  function openBookDecodedUnit(bookId, unitId, sectionId = null) {
    openBookReader(bookId, null, 'decoded', unitId, sectionId);
  }

  function jumpToBookFilePage(filePage, highlight = true) {
    const book = getActiveBook();
    if (!book) return;
    closeDecodePopover();
    const p = Math.max(1, Math.min(book.total_pages, Number(filePage) || 1));
    state.bookSinglePage = p;
    const idx = state.bookSpreads.findIndex((sp) => sp.includes(p));
    if (idx >= 0) state.bookSpreadIndex = idx;
    state.bookTargetFilePage = highlight ? p : null;

    const ctx = findBookTocContext(book, p);
    if (ctx.item && ctx.item.children && ctx.item.children.length) {
      state.bookExpandedSections[ctx.item.section_id] = true;
    }
    renderBookReader();
  }

  function stepBookPage(delta) {
    const book = getActiveBook();
    if (!book) return;
    if (state.bookReaderMode === 'decoded') {
      stepDecodedUnitPage(delta);
      return;
    }
    if (state.bookViewMode === 'dual') {
      const nextIdx = state.bookSpreadIndex + delta;
      if (nextIdx < 0 || nextIdx >= state.bookSpreads.length) return;
      state.bookSpreadIndex = nextIdx;
      state.bookSinglePage = state.bookSpreads[nextIdx][0];
    } else {
      const nextPage = state.bookSinglePage + delta;
      if (nextPage < 1 || nextPage > book.total_pages) return;
      state.bookSinglePage = nextPage;
      const idx = state.bookSpreads.findIndex((sp) => sp.includes(nextPage));
      if (idx >= 0) state.bookSpreadIndex = idx;
    }
    state.bookTargetFilePage = null;

    const ctx = findBookTocContext(book, state.bookSinglePage);
    if (ctx.item && ctx.item.children && ctx.item.children.length) {
      state.bookExpandedSections[ctx.item.section_id] = true;
    }
    renderBookReader();
  }

  function renderBookTocTree(book, activePages) {
    const q = (state.bookTocSearch || '').trim().toLowerCase();
    const isDecoded = state.bookReaderMode === 'decoded';
    return (book.toc || []).map((grp) => {
      const itemsHtml = (grp.items || []).map((item) => {
        const end = item.end_file || item.start_file;
        const isDecodedParent = isDecoded && item.decoded_unit_id && item.decoded_unit_id === state.activeDecodedUnitId;
        const isCurrent = isDecoded
          ? isDecodedParent
          : activePages.some((p) => p >= item.start_file && p <= end);
        const children = item.children || [];
        const matchParent = !q || `${item.code || ''} ${item.title || ''} ${item.subtitle || ''} ${item.page_label || ''}`.toLowerCase().includes(q);
        const matchingChildren = children.filter((c) => !q || `${c.title || ''} ${c.page_label || ''}`.toLowerCase().includes(q));
        if (!matchParent && !matchingChildren.length) return '';

        const isExpanded = !!q || !!state.bookExpandedSections[item.section_id] || isCurrent;
        const displayChildren = q && !matchParent ? matchingChildren : children;

        return `
          <div class="book-toc-item ${isCurrent ? 'active' : ''}">
            <div class="book-toc-row">
              ${children.length
                ? `<button class="book-toc-toggle" data-btoc-toggle="${esc(item.section_id)}" title="展开/收起小节">${isExpanded ? '▾' : '▸'}</button>`
                : `<span class="book-toc-toggle" style="pointer-events:none;">•</span>`}
              <button class="book-toc-jump" data-btoc-jump="${item.start_file}" ${item.decoded_unit_id ? `data-btoc-du="${esc(item.decoded_unit_id)}"` : ''}>
                <div class="book-toc-jump-top">
                  <span class="book-toc-label">${item.code ? `<span class="mono" style="margin-right:4px;">${esc(item.code)}</span>` : ''}${esc(item.title)}</span>
                  <span class="book-toc-pg">${esc(item.page_label || '')}</span>
                </div>
                ${item.subtitle ? `<div class="book-toc-sub">${esc(item.subtitle)}</div>` : ''}
              </button>
              ${item.decoded_unit_id
                ? `<button class="book-toc-decoded-pill" data-toc-open-decoded="${esc(item.decoded_unit_id)}" title="进入 ${esc(item.code || item.title)} 解码重组视图">✨解码</button>`
                : ''}
              ${item.vocab_unit_key && item.linked_vocab_count
                ? `<button class="book-toc-vocab-btn" data-book-vocab-vol="${esc(book.code)}" data-book-vocab-unit="${esc(item.vocab_unit_key)}" title="查看 ${esc(item.vocab_unit_key)} 关联词库">${item.linked_vocab_count}词</button>`
                : ''}
            </div>
            ${children.length && isExpanded ? `
              <div class="book-toc-children">
                ${displayChildren.map((c) => {
                  const cActive = isDecoded && item.decoded_unit_id === state.activeDecodedUnitId
                    ? state.activeDecodedSectionId === c.section_id
                    : (!isDecoded && activePages.some((p) => p >= c.start_file && p <= (c.end_file || c.start_file)));
                  return `
                    <button class="book-toc-child-btn ${cActive ? 'active' : ''}" data-btoc-jump="${c.start_file}" ${item.decoded_unit_id ? `data-btoc-du="${esc(item.decoded_unit_id)}" data-btoc-sec="${esc(c.section_id)}"` : ''}>
                      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.title)}</span>
                      <span class="book-toc-pg">${esc(c.page_label || '')}</span>
                    </button>`;
                }).join('')}
              </div>` : ''}
          </div>`;
      }).filter(Boolean).join('');

      if (!itemsHtml) return '';
      return `
        <div>
          <div class="book-toc-grp-title">${esc(grp.group_label)}</div>
          <div style="display:flex;flex-direction:column;gap:2px;">${itemsHtml}</div>
        </div>`;
    }).filter(Boolean).join('') || `<div style="padding:24px;text-align:center;color:var(--muted-foreground);font-size:12px;">未找到匹配章节</div>`;
  }

  function renderBookReader() {
    const book = getActiveBook();
    const shell = document.getElementById('bookReaderView');
    if (!book || !shell) return;

    const decodedUnits = book.decoded_units || [];
    const hasDecoded = decodedUnits.length > 0;
    if (state.bookReaderMode === 'decoded' && !hasDecoded) {
      state.bookReaderMode = 'scan';
    }
    const isDecoded = state.bookReaderMode === 'decoded';

    const pagesToShow = state.bookViewMode === 'dual'
      ? (state.bookSpreads[state.bookSpreadIndex] || [1])
      : [state.bookSinglePage];
    const primaryPage = pagesToShow[0];
    if (!isDecoded) saveBookProgress(book.book_id, primaryPage);

    const activeDuMeta = isDecoded
      ? (decodedUnits.find((d) => d.unit_id === state.activeDecodedUnitId) || decodedUnits[0])
      : null;

    const ctx = findBookTocContext(book, primaryPage);
    const chapText = isDecoded && activeDuMeta
      ? `✨ ${activeDuMeta.code} ${activeDuMeta.title} (${activeDuMeta.printed_pages})`
      : (ctx.item
        ? (ctx.item.code ? `${ctx.item.code} ${ctx.item.title}` : ctx.item.title) + (ctx.child ? ` · ${ctx.child.title}` : '')
        : getBookPageLabel(book, primaryPage));

    const labelRange = pagesToShow.length === 2
      ? `${getBookPageLabel(book, pagesToShow[0])} – ${getBookPageLabel(book, pagesToShow[1])}`
      : getBookPageLabel(book, pagesToShow[0]);
    const fileRange = pagesToShow.length === 2
      ? `第 ${pagesToShow[0]}–${pagesToShow[1]} / ${book.total_pages} 页`
      : `第 ${pagesToShow[0]} / ${book.total_pages} 页`;

    const pct = Math.round((primaryPage / book.total_pages) * 100);
    const atStart = state.bookViewMode === 'dual' ? state.bookSpreadIndex <= 0 : state.bookSinglePage <= 1;
    const atEnd = state.bookViewMode === 'dual' ? state.bookSpreadIndex >= state.bookSpreads.length - 1 : state.bookSinglePage >= book.total_pages;

    const unitVocabKey = isDecoded && activeDuMeta
      ? `${book.code} ${activeDuMeta.code}`
      : (ctx.item && ctx.item.vocab_unit_key ? ctx.item.vocab_unit_key : null);
    const unitVocabBtn = unitVocabKey
      ? `<button class="btn btn-ok btn-sm" data-book-vocab-vol="${esc(book.code)}" data-book-vocab-unit="${esc(unitVocabKey)}">📚 ${esc(isDecoded && activeDuMeta ? activeDuMeta.code : ctx.item.code)} 词库</button>`
      : (book.linked_vocab_count
        ? `<button class="btn btn-sm" data-book-vocab-vol="${esc(book.code)}">📚 本册词库 (${book.linked_vocab_count}词)</button>`
        : '');

    const needsShellInit = shell.dataset.bookId !== book.book_id;
    if (needsShellInit) {
      shell.dataset.bookId = book.book_id;
      shell.innerHTML = `
        <aside id="bookTocSidebar" class="book-toc-sidebar">
          <div class="book-toc-head">
            <div class="book-toc-head-top">
              <button id="btnBookBackShelf" class="btn btn-sm">← 返回书库</button>
              <span id="bookTocProgress" class="mono" style="font-size:11px;color:var(--muted-foreground);"></span>
            </div>
            <input id="bookTocSearch" class="input" type="search" placeholder="筛选目录 / Unit / 附录..." style="width:100%;padding:5px 8px;font-size:12px;" />
          </div>
          <div id="bookTocTree" class="book-toc-tree"></div>
        </aside>

        <div class="book-reader-main">
          <div class="book-reader-toolbar">
            <div class="book-reader-tb-left">
              <button id="btnBookToggleToc" class="btn btn-sm" title="显示/隐藏目录">目录</button>
              <strong id="bookReaderTitle" style="font-size:13px;"></strong>
              <span id="bookReaderChapter" class="book-chapter-pill"></span>
            </div>
            <div class="book-reader-tb-right">
              <div id="bookModeSwitch" class="seg-2 ${hasDecoded ? '' : 'hidden'}" style="width:196px;padding:2px;">
                <button id="btnBookModeScan" style="padding:3px 7px;font-size:11.5px;">📖 原书画册</button>
                <button id="btnBookModeDecoded" style="padding:3px 7px;font-size:11.5px;">✨ 解码重组</button>
              </div>
              <span id="bookUnitVocabMount"></span>
              <div id="bookScanControls" style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
                <div class="seg-2" style="width:128px;padding:2px;">
                  <button id="btnBookDual" style="padding:3px 6px;font-size:11.5px;">双页对开</button>
                  <button id="btnBookSingle" style="padding:3px 6px;font-size:11.5px;">单页</button>
                </div>
                <div style="display:flex;align-items:center;gap:4px;">
                  <button id="btnBookZoomOut" class="btn btn-sm" title="缩小">−</button>
                  <button id="btnBookZoomReset" class="btn btn-sm mono" title="重置适配">适配</button>
                  <button id="btnBookZoomIn" class="btn btn-sm" title="放大">+</button>
                </div>
                <input id="bookPageJumpInput" class="input book-page-jump" type="text" title="输入印刷页码(如 12 或 p.12)或文件页(#18)回车跳转" />
                <button id="btnBookToggleThumbs" class="btn btn-sm">缩略图</button>
              </div>
            </div>
          </div>

          <div class="book-stage-wrap">
            <button id="btnStagePrev" class="book-stage-nav-btn prev" title="上一页 (←)">‹</button>
            <button id="btnStageNext" class="book-stage-nav-btn next" title="下一页 (→)">›</button>
            <div id="bookStageViewport" class="book-stage-viewport"></div>
            <div id="bookDecodedStage" class="book-decoded-stage hidden"></div>
          </div>

          <div id="bookThumbStripWrap" class="book-thumb-strip-wrap hidden">
            <div id="bookThumbStrip" class="book-thumb-strip"></div>
          </div>

          <div id="bookReaderFoot" class="book-reader-foot">
            <span id="bookFootLeft"></span>
            <div style="display:flex;align-items:center;gap:8px;">
              <button id="btnBookPrev" class="btn btn-sm">← 上一页</button>
              <span id="bookFootCounter" class="mono"></span>
              <button id="btnBookNext" class="btn btn-sm">下一页 →</button>
            </div>
          </div>
        </div>
      `;

      document.getElementById('btnBookBackShelf').addEventListener('click', () => {
        closeDecodePopover();
        state.bookActiveId = null;
        state.bookReaderMode = 'scan';
        shell.dataset.bookId = '';
        renderBooksView();
      });
      document.getElementById('btnBookToggleToc').addEventListener('click', () => {
        state.bookShowToc = !state.bookShowToc;
        renderBookReader();
      });
      document.getElementById('btnBookModeScan').addEventListener('click', () => {
        closeDecodePopover();
        state.bookReaderMode = 'scan';
        if (state.activeDecodedPageFile) {
          jumpToBookFilePage(state.activeDecodedPageFile, true);
          return;
        }
        renderBookReader();
      });
      document.getElementById('btnBookModeDecoded').addEventListener('click', () => {
        closeDecodePopover();
        const activeBook = getActiveBook();
        if (!activeBook || !(activeBook.decoded_units || []).length) return;
        const dus = activeBook.decoded_units;
        const curPage = state.bookSinglePage || 1;
        const matchedDu = dus.find((d) => d.file_pages && curPage >= d.file_pages[0] && curPage <= d.file_pages[1]) || dus[0];
        state.bookReaderMode = 'decoded';
        state.activeDecodedUnitId = matchedDu.unit_id;
        state.bookExpandedSections[matchedDu.section_id] = true;
        if (matchedDu.file_pages && curPage >= matchedDu.file_pages[0] && curPage <= matchedDu.file_pages[1]) {
          state.activeDecodedPageFile = curPage;
        } else if (!state.activeDecodedPageFile) {
          state.activeDecodedPageFile = matchedDu.unit_id === 'fltrp-8a-u1' ? 10 : (matchedDu.file_pages ? matchedDu.file_pages[0] : 7);
        }
        renderBookReader();
      });
      document.getElementById('btnBookDual').addEventListener('click', () => {
        state.bookViewMode = 'dual';
        const idx = state.bookSpreads.findIndex((sp) => sp.includes(state.bookSinglePage));
        if (idx >= 0) state.bookSpreadIndex = idx;
        renderBookReader();
      });
      document.getElementById('btnBookSingle').addEventListener('click', () => {
        state.bookViewMode = 'single';
        state.bookSinglePage = (state.bookSpreads[state.bookSpreadIndex] || [1])[0];
        renderBookReader();
      });
      document.getElementById('btnBookZoomOut').addEventListener('click', () => {
        state.bookZoom = Math.max(70, state.bookZoom - 20);
        renderBookReader();
      });
      document.getElementById('btnBookZoomReset').addEventListener('click', () => {
        state.bookZoom = 100;
        renderBookReader();
      });
      document.getElementById('btnBookZoomIn').addEventListener('click', () => {
        state.bookZoom = Math.min(200, state.bookZoom + 20);
        renderBookReader();
      });
      document.getElementById('btnBookToggleThumbs').addEventListener('click', () => {
        state.bookShowThumbs = !state.bookShowThumbs;
        renderBookReader();
      });
      document.getElementById('btnBookPrev').addEventListener('click', () => stepBookPage(-1));
      document.getElementById('btnBookNext').addEventListener('click', () => stepBookPage(1));
      document.getElementById('btnStagePrev').addEventListener('click', () => stepBookPage(-1));
      document.getElementById('btnStageNext').addEventListener('click', () => stepBookPage(1));

      document.getElementById('bookTocSearch').addEventListener('input', (e) => {
        state.bookTocSearch = e.target.value;
        const activeBook = getActiveBook();
        if (!activeBook) return;
        const curPages = state.bookViewMode === 'dual' ? (state.bookSpreads[state.bookSpreadIndex] || [1]) : [state.bookSinglePage];
        document.getElementById('bookTocTree').innerHTML = renderBookTocTree(activeBook, curPages);
      });

      document.getElementById('bookPageJumpInput').addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const activeBook = getActiveBook();
        const fp = parseBookPageJumpInput(activeBook, e.target.value);
        if (fp) {
          jumpToBookFilePage(fp, true);
          e.target.blur();
        } else {
          showToast('未识别页码，请输入如 12、p.12、#18 或 封面/目录');
        }
      });
    }

    // Update dynamic toolbar & visibility states
    document.getElementById('bookTocSidebar').classList.toggle('hidden', !state.bookShowToc);
    document.getElementById('btnBookToggleToc').classList.toggle('btn-primary', state.bookShowToc);
    document.getElementById('bookModeSwitch').classList.toggle('hidden', !hasDecoded);
    document.getElementById('btnBookModeScan').classList.toggle('active', !isDecoded);
    document.getElementById('btnBookModeDecoded').classList.toggle('active', isDecoded);
    document.getElementById('bookScanControls').classList.toggle('hidden', isDecoded);

    document.getElementById('btnStagePrev').classList.toggle('hidden', isDecoded);
    document.getElementById('btnStageNext').classList.toggle('hidden', isDecoded);
    document.getElementById('bookStageViewport').classList.toggle('hidden', isDecoded);
    document.getElementById('bookDecodedStage').classList.toggle('hidden', !isDecoded);
    document.getElementById('bookReaderFoot').classList.toggle('hidden', isDecoded);
    document.getElementById('bookThumbStripWrap').classList.toggle('hidden', isDecoded || !state.bookShowThumbs);

    document.getElementById('bookReaderTitle').textContent = `${book.code} · ${book.grade}`;
    document.getElementById('bookReaderChapter').textContent = chapText;
    document.getElementById('bookUnitVocabMount').innerHTML = unitVocabBtn;
    document.getElementById('bookTocProgress').textContent = isDecoded && activeDuMeta
      ? `${activeDuMeta.code} · 6板块`
      : `${primaryPage}/${book.total_pages} (${pct}%)`;
    document.getElementById('bookTocTree').innerHTML = renderBookTocTree(book, pagesToShow);

    if (isDecoded && activeDuMeta) {
      loadAndRenderDecodedUnit(book, activeDuMeta);
      return;
    }

    // Scan Mode updates
    document.getElementById('btnBookToggleThumbs').classList.toggle('btn-primary', state.bookShowThumbs);
    document.getElementById('btnBookDual').classList.toggle('active', state.bookViewMode === 'dual');
    document.getElementById('btnBookSingle').classList.toggle('active', state.bookViewMode === 'single');
    document.getElementById('btnBookZoomReset').textContent = state.bookZoom === 100 ? '适配' : `${state.bookZoom}%`;
    document.getElementById('bookFootLeft').textContent = `${chapText} · 支持键盘 ← / → 翻页 · 点击书页放大`;
    document.getElementById('bookFootCounter').textContent = `${labelRange} · ${fileRange}`;

    const jumpEl = document.getElementById('bookPageJumpInput');
    if (document.activeElement !== jumpEl) {
      jumpEl.value = getBookPageLabel(book, primaryPage);
    }

    ['btnBookPrev', 'btnStagePrev'].forEach((id) => { const el = document.getElementById(id); if (el) el.disabled = atStart; });
    ['btnBookNext', 'btnStageNext'].forEach((id) => { const el = document.getElementById(id); if (el) el.disabled = atEnd; });

    // Thumbnail strip
    const thumbStrip = document.getElementById('bookThumbStrip');
    if (state.bookShowThumbs) {
      if (state.bookThumbsBuiltFor !== book.book_id) {
        const parts = [];
        for (let p = 1; p <= book.total_pages; p++) {
          const lbl = getBookPageLabel(book, p);
          parts.push(`
            <button class="book-thumb-btn" data-bthumb="${p}" title="第 ${p} 页 (${esc(lbl)})">
              <img src="${esc(getBookPageUrl(book, p, true))}" alt="${esc(lbl)}" loading="lazy" />
              <div class="book-thumb-lbl">${esc(lbl)}</div>
            </button>`);
        }
        thumbStrip.innerHTML = parts.join('');
        state.bookThumbsBuiltFor = book.book_id;
      }
      const activeSet = new Set(pagesToShow);
      let firstActive = null;
      thumbStrip.querySelectorAll('[data-bthumb]').forEach((btn) => {
        const on = activeSet.has(Number(btn.dataset.bthumb));
        btn.classList.toggle('active', on);
        if (on && !firstActive) firstActive = btn;
      });
      if (firstActive) firstActive.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }

    // Render pages with crisp aspect-ratio fit inside viewport
    const paintSpread = () => {
      const viewport = document.getElementById('bookStageViewport');
      if (!viewport || state.bookReaderMode === 'decoded') return;
      const availH = Math.max(260, viewport.clientHeight - 52);
      const availW = Math.max(260, viewport.clientWidth - 96);
      const ratio = 1093 / 1536;
      const isDual = pagesToShow.length === 2;
      const maxHByW = (isDual ? availW / 2 : availW) / ratio;
      const baseH = Math.floor(Math.min(availH, maxHByW));
      const finalH = Math.round(baseH * (state.bookZoom / 100));
      const finalW = Math.round(finalH * ratio);

      viewport.classList.toggle('zoomed', state.bookZoom > 105);
      viewport.innerHTML = `
        <div class="book-spread-frame ${isDual ? 'dual' : ''}">
          ${pagesToShow.map((fp) => {
            const isTarget = state.bookTargetFilePage === fp && isDual;
            const sideTitle = getBookPageLabel(book, fp);
            return `
              <div class="book-page-slot ${isTarget ? 'is-target' : ''}" style="width:${finalW}px;height:${finalH}px;" title="${esc(sideTitle)} · 点击放大">
                <img data-book-lightbox="${esc(getBookPageUrl(book, fp, false))}" src="${esc(getBookPageUrl(book, fp, false))}" alt="${esc(book.grade)} ${esc(sideTitle)}" />
              </div>`;
          }).join('')}
        </div>
        <div class="book-page-captions">
          ${pagesToShow.map((fp, idx) => `
            <span>${isDual ? (idx === 0 ? '左页 · ' : '右页 · ') : ''}<strong style="color:var(--foreground);">${esc(getBookPageLabel(book, fp))}</strong> <span style="opacity:0.65;">(#${fp})</span></span>
          `).join('')}
        </div>`;
    };

    paintSpread();
    if (needsShellInit) {
      requestAnimationFrame(paintSpread);
    }
    preloadBookNeighbors(book, pagesToShow);
  }

  // ==================== DECODED TEXTBOOK STUDIO (左 2/3 原样书页 + 轻弹窗 + 右 1/3 双向定位栏) ====================
  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function getUnitVocabMatcher(vocabUnitKey) {
    if (!vocabUnitKey) return null;
    if (state.unitVocabMatchers[vocabUnitKey]) return state.unitVocabMatchers[vocabUnitKey];

    const words = getAllVocab().filter((w) => (w.units_clean || []).includes(vocabUnitKey));
    if (!words.length) return null;

    const formMap = new Map();
    const forms = [];
    const addForm = (surface, wordObj) => {
      const k = surface.toLowerCase();
      if (!k || k.length < 2 || formMap.has(k)) return;
      formMap.set(k, wordObj);
      forms.push(surface);
    };

    const sorted = [...words].sort((a, b) => (b.display_word || '').length - (a.display_word || '').length);
    for (const w of sorted) {
      const base = (w.display_word || w.lemma || '').trim();
      if (!base) continue;
      addForm(base, w);
      if (base.includes(' ')) {
        if (base.toLowerCase().startsWith('the ')) addForm(base.slice(4), w);
        continue;
      }
      const lower = base.toLowerCase();
      if (lower === 'superman') addForm('Su-perman', w);
      if (lower === 'stick') {
        addForm('sticks', w);
        addForm('stuck', w);
        addForm('sticking', w);
      }
      addForm(`${base}s`, w);
      if (/(s|x|z|ch|sh)$/i.test(base)) addForm(`${base}es`, w);
      if (base.endsWith('y') && !/[aeiou]y$/i.test(base)) {
        addForm(`${base.slice(0, -1)}ies`, w);
        addForm(`${base.slice(0, -1)}ied`, w);
      }
      if (base.endsWith('e')) {
        addForm(`${base}d`, w);
        if (!base.endsWith('ee')) addForm(`${base.slice(0, -1)}ing`, w);
      } else {
        addForm(`${base}ed`, w);
        addForm(`${base}ing`, w);
      }
    }

    forms.sort((a, b) => b.length - a.length);
    const regex = new RegExp(`\\b(${forms.map(escapeRegExp).join('|')})\\b`, 'gi');
    const matcher = { regex, formMap, count: words.length };
    state.unitVocabMatchers[vocabUnitKey] = matcher;
    return matcher;
  }

  function highlightVocabSegment(rawText, vocabUnitKey) {
    const str = String(rawText ?? '');
    if (!state.unitOpts.highlightVocab || !vocabUnitKey) return esc(str);
    const matcher = getUnitVocabMatcher(vocabUnitKey);
    if (!matcher) return esc(str);

    matcher.regex.lastIndex = 0;
    let out = '';
    let last = 0;
    let m;
    while ((m = matcher.regex.exec(str)) !== null) {
      if (m.index > last) out += esc(str.slice(last, m.index));
      const matched = m[0];
      const w = matcher.formMap.get(matched.toLowerCase());
      if (w) {
        out += `<span class="tx-vocab" data-tx-word="${esc(w.word_id)}" title="${esc(w.display_word)} ${esc(w.phonetic_uk || '')} · ${esc(w.primary_meaning_zh || '')}">${esc(matched)}</span>`;
      } else {
        out += esc(matched);
      }
      last = m.index + matched.length;
    }
    if (last < str.length) out += esc(str.slice(last));
    return out;
  }

  function parseNumberedAnswers(answers) {
    const map = {};
    const joined = (answers || []).join('  ');
    const re = /(?:^|\s)(\d+)\.\s*([^]+?)(?=(?:\s{2,}\d+\.|$))/g;
    let m;
    while ((m = re.exec(joined)) !== null) {
      map[m[1]] = m[2].trim();
    }
    return map;
  }

  function renderTextbookInline(rawText, vocabUnitKey, answerMap = null) {
    const str = String(rawText ?? '');
    const blankRe = /___(\d+)___/g;
    if (!blankRe.test(str)) return highlightVocabSegment(str, vocabUnitKey);
    blankRe.lastIndex = 0;
    let out = '';
    let last = 0;
    let m;
    while ((m = blankRe.exec(str)) !== null) {
      if (m.index > last) out += highlightVocabSegment(str.slice(last, m.index), vocabUnitKey);
      const num = m[1];
      const ans = state.unitOpts.fillAnswers && answerMap && answerMap[num] ? answerMap[num] : '';
      out += ans
        ? `<span class="tx-blank filled" title="第 ${num} 空参考答案">${esc(ans)}</span>`
        : `<span class="tx-blank" title="第 ${num} 空">${num}</span>`;
      last = m.index + m[0].length;
    }
    if (last < str.length) out += highlightVocabSegment(str.slice(last), vocabUnitKey);
    return out;
  }

  function buildUnitPages(unit) {
    const pages = [];
    const byKey = new Map();
    const ribbonNames = {
      so: 'Starting out',
      ur: 'Understanding ideas',
      ug: 'Grammar',
      dl: 'Developing ideas',
      dr: 'Reading for writing',
      pr: 'Presenting ideas & Reflection',
    };
    for (const sec of unit.sections || []) {
      const rKey = (sec.section_id || '').split('-').pop() || 'ur';
      for (const blk of sec.blocks || []) {
        const fp = Number(blk.file_page || sec.start_file || 1);
        const key = `${sec.section_id}::${fp}`;
        let pg = byKey.get(key);
        if (!pg) {
          pg = {
            file_page: fp,
            printed_label: blk.printed_page || `p.${fp}`,
            section_id: sec.section_id,
            section_title: sec.title,
            section_badge: sec.badge || '',
            ribbon_key: rKey,
            ribbon_title: ribbonNames[rKey] || sec.title,
            has_passage: false,
            scan_pages: [fp],
            blocks: [],
          };
          byKey.set(key, pg);
          pages.push(pg);
        }
        if (blk.printed_page && blk.printed_page.includes('–') && !pg.printed_label.includes('–')) {
          pg.printed_label = blk.printed_page;
        }
        if (blk.type === 'passage') {
          pg.has_passage = true;
          if (Array.isArray(blk.source_pages) && blk.source_pages.length > 1) {
            pg.scan_pages = blk.source_pages.map((_, idx) => fp + idx);
          }
        }
        pg.blocks.push(blk);
      }
    }
    return pages;
  }

  function analyzeUnitPage(page, unit) {
    const notesByNo = {};
    (unit.language_notes || []).forEach((n) => { notesByNo[n.note_no] = n; });

    const sentences = [];
    const sentMap = {};
    const blockMap = {};
    const gramItems = [];
    const noteFirstSent = {};
    const pageNotes = [];
    const answersList = [];
    const tips = [];
    const rawTexts = [];

    const addSent = (sentId, blockId, label, en, zh, extra = {}) => {
      const obj = { sentId, blockId, label, en, zh: zh || '', ...extra };
      sentences.push(obj);
      sentMap[sentId] = obj;
      rawTexts.push(en || '');
      if (obj.grammar_id) gramItems.push(obj);
      (obj.note_ids || []).forEach((nid) => {
        if (!noteFirstSent[nid]) {
          noteFirstSent[nid] = sentId;
          if (notesByNo[nid]) {
            pageNotes.push({ ...notesByNo[nid], targetSentId: sentId });
          }
        }
      });
    };

    for (const blk of page.blocks) {
      blockMap[blk.block_id] = blk;
      if (blk.instruction) rawTexts.push(blk.instruction);
      if (blk.word_bank) rawTexts.push(blk.word_bank.join(' '));
      if (blk.cloze_text) rawTexts.push(blk.cloze_text);
      if (blk.groups) blk.groups.forEach((g) => (g.lines || []).forEach((l) => rawTexts.push(l)));
      if (blk.timeline) blk.timeline.forEach((t) => rawTexts.push(t.text || ''));
      if (blk.options) blk.options.forEach((o) => rawTexts.push(o.text || ''));

      if (blk.type === 'opener') {
        if (blk.intro_en) addSent(`${blk.block_id}_intro`, blk.block_id, '单元导语', blk.intro_en, blk.intro_zh);
        (blk.goals || []).forEach((g, idx) => {
          addSent(`${blk.block_id}_g${idx + 1}`, blk.block_id, `学习目标 ${idx + 1}`, g.en, g.zh);
        });
      } else if (blk.type === 'passage') {
        rawTexts.push(blk.title || '');
        (blk.paragraphs || []).forEach((p) => {
          (p.sentences || []).forEach((s, idx) => {
            addSent(
              `${blk.block_id}_p${p.num}_s${idx + 1}`,
              blk.block_id,
              `第 ${p.num} 段 · 句 ${idx + 1}`,
              s.en,
              s.zh,
              {
                grammar_id: s.grammar_id || null,
                grammar_tag: s.grammar_tag || null,
                note_ids: s.note_ids || [],
              }
            );
          });
        });
      } else if (blk.type === 'callout') {
        if (blk.text_en) addSent(`${blk.block_id}_text`, blk.block_id, blk.title || 'DID YOU KNOW?', blk.text_en, blk.text_zh);
      } else {
        if (blk.items) {
          blk.items.forEach((it, idx) => {
            addSent(`${blk.block_id}_i${idx + 1}`, blk.block_id, `Activity ${blk.activity_no || ''} · 第 ${it.num} 题`, it.en, it.zh);
          });
        }
        if (blk.cloze_text && blk.cloze_zh) {
          addSent(`${blk.block_id}_cloze`, blk.block_id, `Activity ${blk.activity_no || ''} 短文译文`, blk.cloze_text, blk.cloze_zh);
        }
        if (blk.grammar_ref_id) {
          gramItems.push({
            sentId: null,
            blockId: blk.block_id,
            label: `Activity ${blk.activity_no || ''} · 语法核心任务`,
            en: blk.instruction || '',
            zh: blk.instruction_zh || '',
            grammar_id: blk.grammar_ref_id,
            grammar_tag: '现在完成时 (1) 单元语法',
          });
        }
      }

      if (blk.learning_tip) tips.push({ blockId: blk.block_id, activity_no: blk.activity_no, tip: blk.learning_tip });
      if (blk.answers && blk.answers.length) {
        answersList.push({
          blockId: blk.block_id,
          activity_no: blk.activity_no || '任务',
          answers: blk.answers,
          answerMap: parseNumberedAnswers(blk.answers),
        });
      }
    }

    // Collect deduplicated canonical Unit 1 vocab words appearing on THIS page
    const pageWords = [];
    const wordSeen = new Map();
    const matcher = getUnitVocabMatcher(unit.vocab_unit_key);
    if (matcher) {
      const combined = rawTexts.join(' ');
      matcher.regex.lastIndex = 0;
      let m;
      while ((m = matcher.regex.exec(combined)) !== null) {
        const w = matcher.formMap.get(m[0].toLowerCase());
        if (!w) continue;
        if (!wordSeen.has(w.word_id)) {
          const entry = { word: w, count: 1 };
          wordSeen.set(w.word_id, entry);
          pageWords.push(entry);
        } else {
          wordSeen.get(w.word_id).count += 1;
        }
      }
    }

    pageNotes.sort((a, b) => a.note_no - b.note_no);
    return { sentences, sentMap, blockMap, gramItems, notes: pageNotes, notesByNo, words: pageWords, answers: answersList, tips };
  }

  function closeDecodePopover() {
    const pop = document.getElementById('unitDecodePopover');
    if (!pop) return;
    pop.classList.remove('open');
    pop.setAttribute('aria-hidden', 'true');
  }

  function openDecodePopover(anchorEl, html) {
    const pop = document.getElementById('unitDecodePopover');
    if (!pop || !anchorEl) return;
    pop.innerHTML = html;
    pop.classList.add('open');
    pop.setAttribute('aria-hidden', 'false');

    const rect = anchorEl.getBoundingClientRect();
    const popW = pop.offsetWidth || 360;
    const popH = pop.offsetHeight || 180;
    const pad = 12;

    let left = rect.left + rect.width / 2 - popW / 2;
    left = Math.max(pad, Math.min(window.innerWidth - popW - pad, left));

    let top = rect.bottom + 8;
    if (top + popH > window.innerHeight - pad) {
      top = Math.max(pad, rect.top - popH - 8);
    }

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function locateOnTextbookPage(selector, activeSentId = null) {
    const canvas = document.getElementById('unitPageCanvas');
    if (!canvas) return;
    const targets = canvas.querySelectorAll(selector);
    if (!targets.length) {
      showToast('当前页未找到对应锚点');
      return;
    }
    const first = targets[0];
    first.scrollIntoView({ behavior: 'smooth', block: 'center' });

    canvas.querySelectorAll('.tx-locate-pulse').forEach((el) => el.classList.remove('tx-locate-pulse'));
    targets.forEach((el) => {
      void el.offsetWidth;
      el.classList.add('tx-locate-pulse');
    });

    if (activeSentId) {
      state.decodedSelectedSentId = activeSentId;
      canvas.querySelectorAll('.tx-sent.is-selected').forEach((el) => el.classList.remove('is-selected'));
      const sentEl = canvas.querySelector(`[data-tx-sent="${CSS.escape(activeSentId)}"]`);
      if (sentEl) sentEl.classList.add('is-selected');
    }
  }

  function stepDecodedUnitPage(delta) {
    const unit = state.unitCache[state.activeDecodedUnitId];
    if (!unit) return;
    const pages = buildUnitPages(unit);
    if (!pages.length) return;
    const curIdx = Math.max(0, pages.findIndex((p) => p.file_page === state.activeDecodedPageFile));
    const nextIdx = curIdx + delta;
    if (nextIdx < 0 || nextIdx >= pages.length) return;
    closeDecodePopover();
    state.activeDecodedPageFile = pages[nextIdx].file_page;
    state.activeDecodedSectionId = pages[nextIdx].section_id;
    state.decodedSelectedSentId = null;
    renderBookReader();
  }

  async function loadAndRenderDecodedUnit(book, duMeta) {
    const stage = document.getElementById('bookDecodedStage');
    if (!stage || !duMeta) return;

    const unitId = duMeta.unit_id;
    if (!state.unitCache[unitId]) {
      stage.innerHTML = `<div style="padding:48px;text-align:center;color:var(--muted-foreground);font-size:13px;">正在加载 ${esc(duMeta.code)} 书页解码数据...</div>`;
      try {
        const data = await fetch(duMeta.url).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        });
        state.unitCache[unitId] = data;
      } catch (err) {
        stage.innerHTML = `<div style="padding:48px;text-align:center;color:var(--danger);font-size:13px;">解码单元加载失败：${esc(err.message)}</div>`;
        return;
      }
    }

    if (state.bookReaderMode !== 'decoded' || state.activeDecodedUnitId !== unitId) return;
    renderDecodedUnitStage(book, state.unitCache[unitId]);
  }

  function renderTextbookBlock(blk, unit, analysis) {
    const vk = unit.vocab_unit_key;
    const opts = state.unitOpts;
    const ansEntry = analysis.answers.find((a) => a.blockId === blk.block_id);
    const ansMap = ansEntry ? ansEntry.answerMap : null;

    const renderFig = (compact = false) => blk.figure
      ? `
        <figure class="tx-figure ${compact ? 'compact' : ''}">
          <img src="${esc(blk.figure)}" alt="${esc(blk.figure_caption || '课本原图')}" data-book-lightbox="${esc(blk.figure)}" loading="lazy" title="点击高清放大插图" />
        </figure>`
      : '';

    const wrapSent = (sentId, enText, extra = {}) => {
      const hasGram = opts.highlightGrammar && extra.grammar_id;
      const isSel = state.decodedSelectedSentId === sentId;
      const noteBadges = opts.showNotes && (extra.note_ids || []).length
        ? extra.note_ids.map((nid) => `<button class="tx-note-badge" data-tx-note="${nid}" title="点击查看原书官方注释 #${nid}">${nid}</button>`).join('')
        : '';
      const gramDot = hasGram
        ? `<button class="tx-gram-dot" data-tx-gram="${esc(extra.grammar_id)}" data-tx-gram-sent="${esc(sentId)}" title="点击查看现在完成时语法弹窗">📐</button>`
        : '';
      return `<span class="tx-sent ${hasGram ? 'is-gram' : ''} ${isSel ? 'is-selected' : ''}" data-tx-sent="${esc(sentId)}">${renderTextbookInline(enText, vk, ansMap)}${noteBadges}${gramDot}</span>`;
    };

    if (blk.type === 'opener') {
      return `
        <section class="tx-block" data-tx-blk="${esc(blk.block_id)}">
          <div class="tx-opener-head">
            <div>
              <div class="tx-opener-unit">${esc(unit.code)}</div>
              <h2 class="tx-opener-title">${esc(unit.title)}</h2>
            </div>
            <span style="font-size:12px;color:#64748b;font-weight:600;">${esc(unit.subtitle || '')}</span>
          </div>
          ${renderFig(false)}
          <div class="tx-opener-intro">${wrapSent(`${blk.block_id}_intro`, blk.intro_en)}</div>
          ${blk.goals && blk.goals.length ? `
            <div class="tx-opener-goals">
              <div class="tx-opener-goals-lead">${esc(blk.goals_lead || 'By the end of this unit, you will be able to:')}</div>
              <ol>
                ${blk.goals.map((g, i) => `<li>${wrapSent(`${blk.block_id}_g${i + 1}`, g.en)}</li>`).join('')}
              </ol>
            </div>` : ''}
        </section>`;
    }

    if (blk.type === 'passage') {
      const parasHtml = (blk.paragraphs || []).map((p) => {
        const sentsHtml = (p.sentences || []).map((s, idx) =>
          wrapSent(`${blk.block_id}_p${p.num}_s${idx + 1}`, s.en, {
            grammar_id: s.grammar_id,
            note_ids: s.note_ids,
          })
        ).join(' ');
        return `
          <div class="tx-para">
            <span class="tx-para-no">${p.num}</span>
            <div class="tx-para-text">${sentsHtml}</div>
          </div>`;
      }).join('');

      return `
        <article class="tx-block" data-tx-blk="${esc(blk.block_id)}">
          <h2 class="tx-passage-title">${highlightVocabSegment(blk.title, vk)}</h2>
          ${blk.figure ? `<div style="margin-bottom:14px;">${renderFig(true)}</div>` : ''}
          <div class="tx-passage-paras">${parasHtml}</div>
        </article>`;
    }

    if (blk.type === 'callout') {
      const pb = blk.phonetics_box;
      return `
        <section class="tx-block tx-callout-box" data-tx-blk="${esc(blk.block_id)}">
          <div class="tx-callout-title">${esc(blk.title || 'DID YOU KNOW?')}</div>
          ${blk.figure ? `<div style="margin-bottom:10px;">${renderFig(true)}</div>` : ''}
          <div style="font-family:var(--font-serif);font-size:14.5px;line-height:1.75;color:#1e293b;">
            ${wrapSent(`${blk.block_id}_text`, blk.text_en)}
          </div>
          ${pb ? `
            <div class="tx-phonetics-strip">
              <div style="font-size:12px;font-weight:800;color:#0f172a;">🔊 ${esc(pb.title)}</div>
              ${(pb.rows || []).map((r) => `
                <div class="tx-ipa-row">
                  <span class="tx-ipa-tag">${esc(r.ipa)}</span>
                  <span style="font-family:var(--font-serif);">${esc(r.words)}</span>
                </div>`).join('')}
            </div>` : ''}
        </section>`;
    }

    if (blk.type === 'outline') {
      return `
        <section class="tx-block" data-tx-blk="${esc(blk.block_id)}">
          <div class="tx-act-row">
            <span class="tx-act-circle">${esc(blk.activity_no || '•')}</span>
            <div class="tx-act-instr" data-tx-instr="${esc(blk.block_id)}" title="点击查看中文题干">${highlightVocabSegment(blk.instruction, vk)}</div>
          </div>
          <div class="tx-outline-box">
            ${blk.center ? `<div class="tx-outline-hub">${esc(blk.center)}</div>` : ''}
            ${blk.branches && blk.branches.length ? `
              <div class="tx-outline-branches">
                ${blk.branches.map((br) => `
                  <div class="tx-outline-node">
                    <div class="tx-outline-node-title">${esc(br.label)}</div>
                    ${br.hint ? `<div class="tx-outline-node-hint">${esc(br.hint)}</div>` : ''}
                  </div>`).join('')}
              </div>` : ''}
          </div>
          ${blk.useful_expressions && blk.useful_expressions.length ? `
            <div class="tx-useful-strip" style="margin-top:10px;">
              <div class="tx-useful-strip-title">Useful expressions</div>
              <div class="tx-useful-items">
                ${blk.useful_expressions.map((ue) => `<span class="tx-useful-item">${esc(ue)}</span>`).join('')}
              </div>
            </div>` : ''}
        </section>`;
    }

    // Print-style Task Block (with faithful side-by-side layouts for p.10 Wizard of Oz & p.14 Su Bingtian)
    const isSideLeft = blk.block_id === 'u1_dl_act2' && blk.figure;
    const isSideRight = blk.block_id === 'u1_dr_act3' && blk.figure;

    const coreBody = `
      ${blk.word_bank && blk.word_bank.length ? `
        <div class="tx-wordbank-cloud">
          ${blk.word_bank.map((wb) => `<span class="tx-wb-pill">${highlightVocabSegment(wb, vk)}</span>`).join('')}
        </div>` : ''}
      ${blk.items && blk.items.length ? `
        <ol class="tx-q-list">
          ${blk.items.map((it, idx) => `
            <li>
              <span class="tx-q-num">${esc(it.num)}.</span>
              <span>${wrapSent(`${blk.block_id}_i${idx + 1}`, it.en)}</span>
            </li>`).join('')}
        </ol>` : ''}
      ${blk.options && blk.options.length ? `
        <div class="tx-choice-list">
          ${blk.options.map((op) => `
            <div class="tx-choice-opt">
              <span class="tx-choice-lbl">${esc(op.label)}</span>
              <span>${highlightVocabSegment(op.text, vk)}</span>
            </div>`).join('')}
        </div>` : ''}
      ${blk.groups && blk.groups.length ? `
        <div class="tx-notes-diagram">
          ${blk.groups.map((grp) => `
            <div class="tx-notes-box">
              <div class="tx-notes-box-title">${esc(grp.stage)}</div>
              <ul>
                ${(grp.lines || []).map((ln) => `<li>${renderTextbookInline(ln, vk, ansMap)}</li>`).join('')}
              </ul>
            </div>`).join('')}
        </div>` : ''}
      ${blk.cloze_text ? `<div class="tx-cloze-paper" style="${isSideLeft ? 'margin-left:0;' : ''}">${renderTextbookInline(blk.cloze_text, vk, ansMap)}</div>` : ''}
      ${blk.timeline && blk.timeline.length ? `
        <div class="tx-timeline">
          ${blk.timeline.map((row) => `
            <div class="tx-tl-item">
              <span class="tx-tl-year">${esc(row.year)}</span>
              <span style="font-family:var(--font-serif);font-size:13.5px;line-height:1.65;">${renderTextbookInline(row.text, vk, ansMap)}</span>
            </div>`).join('')}
        </div>` : ''}
    `;

    let arrangedBody = coreBody;
    if (isSideLeft) {
      arrangedBody = `<div class="tx-side-layout" style="margin-left:34px;">${renderFig(false)}<div>${coreBody}</div></div>`;
    } else if (isSideRight) {
      arrangedBody = `<div class="tx-side-layout right-fig" style="margin-left:34px;"><div>${coreBody}</div>${renderFig(false)}</div>`;
    } else if (blk.figure) {
      arrangedBody = `<div style="margin:6px 0 10px;">${renderFig(blk.block_id === 'u1_ug_act7' || blk.block_id === 'u1_so_act1')}</div>${coreBody}`;
    }

    return `
      <section class="tx-block" data-tx-blk="${esc(blk.block_id)}">
        <div class="tx-act-row">
          <span class="tx-act-circle">${esc(blk.activity_no === 'Reflection' ? 'R' : (blk.activity_no || '•'))}</span>
          <div class="tx-act-instr" data-tx-instr="${esc(blk.block_id)}" title="点击查看中文题干">${highlightVocabSegment(blk.instruction, vk)}</div>
        </div>
        ${arrangedBody}
        ${blk.learning_tip ? `<div class="tx-tip-note"><strong>Learning to learn ·</strong> ${esc(blk.learning_tip)}</div>` : ''}
      </section>`;
  }

  function renderUnitInspectorBody(book, unit, page, analysis) {
    const tab = state.decodedInspectorTab || 'overview';

    if (tab === 'overview') {
      const blocksGuide = page.blocks
        .filter((b) => b.instruction_zh || b.title_zh)
        .map((b) => `
          <div class="u-insp-card" data-locate-blk="${esc(b.block_id)}">
            <div class="u-insp-card-top">
              <strong style="font-size:12px;">${b.type === 'passage' ? `📖 课文：${esc(b.title_zh)}` : `Activity ${esc(b.activity_no || '')}`}</strong>
              <span class="u-locate-chip">🎯 定位</span>
            </div>
            <div style="font-size:11.5px;color:var(--muted-foreground);line-height:1.55;">${esc(b.instruction_zh || `${b.title}（点击左页任意英文句即可弹窗看精译）`)}</div>
          </div>`).join('');

      const gramHtml = analysis.gramItems.length
        ? `
          <div class="u-insp-section">
            <div class="u-insp-sec-title">
              <span>📐 本页语法锚点 (${analysis.gramItems.length})</span>
              <button class="unit-toggle-pill active" style="padding:1px 7px;font-size:10.5px;" data-jump-grammar="gram_47_tense_present_perfect">进入语法库 #47 →</button>
            </div>
            ${analysis.gramItems.map((g) => `
              <div class="u-insp-card" ${g.sentId ? `data-locate-sent="${esc(g.sentId)}"` : `data-locate-blk="${esc(g.blockId)}"`}>
                <div class="u-insp-card-top">
                  <span class="tag-chip info" style="font-size:10px;">${esc(g.grammar_tag || '现在完成时')}</span>
                  <span class="u-locate-chip">🎯 定位回原文</span>
                </div>
                <div style="font-family:var(--font-serif);font-size:12.5px;line-height:1.55;">${esc(g.en)}</div>
                ${g.zh ? `<div style="font-size:11.5px;color:var(--muted-foreground);">${esc(g.zh)}</div>` : ''}
              </div>`).join('')}
          </div>`
        : '';

      const notesHtml = analysis.notes.length
        ? `
          <div class="u-insp-section">
            <div class="u-insp-sec-title">
              <span>📌 本页官方课文注释 (${analysis.notes.length})</span>
              <span class="mono" style="font-size:10px;">p.105–107</span>
            </div>
            ${analysis.notes.map((n) => `
              <div class="u-insp-card" data-locate-sent="${esc(n.targetSentId)}">
                <div class="u-insp-card-top">
                  <strong style="font-size:11.5px;color:var(--warning);">注 #${n.note_no} · ${esc(n.printed_page)}</strong>
                  <div style="display:flex;align-items:center;gap:4px;">
                    ${n.file_page ? `<button class="btn btn-sm" style="padding:1px 6px;font-size:10px;" data-book-lightbox="${esc(getBookPageUrl(book, n.file_page, false))}">原图</button>` : ''}
                    <span class="u-locate-chip">🎯 定位</span>
                  </div>
                </div>
                <div style="font-family:var(--font-serif);font-size:12px;font-style:italic;color:var(--foreground);">${esc(n.quote_en)}</div>
                <div style="font-size:11.5px;color:var(--muted-foreground);line-height:1.6;">${esc(n.explanation)}</div>
              </div>`).join('')}
          </div>`
        : '';

      const vocabSummaryHtml = analysis.words.length
        ? `
          <div class="u-insp-section">
            <div class="u-insp-sec-title">
              <span>📚 本页核心词 (${analysis.words.length} 词 · 点击定位)</span>
              <button class="book-link-muted" style="font-size:11px;" data-uinspect-tab="vocab">展开释义 →</button>
            </div>
            <div class="u-insp-vocab-grid">
              ${analysis.words.map(({ word }) => `
                <button class="u-insp-vocab-pill" data-locate-word="${esc(word.word_id)}" title="${esc(word.phonetic_uk || '')} · ${esc(word.primary_meaning_zh || '')}（点击在左页高亮定位）">
                  <span>${esc(word.display_word)}</span>
                  <span style="font-size:10px;color:var(--muted-foreground);font-weight:400;">${esc((word.primary_meaning_zh || '').split(/[；;，,]/)[0])}</span>
                </button>`).join('')}
            </div>
          </div>`
        : '';

      return `
        ${gramHtml}
        ${notesHtml}
        ${vocabSummaryHtml}
        ${blocksGuide ? `
          <div class="u-insp-section">
            <div class="u-insp-sec-title"><span>🧭 本页板块与中文任务导读</span></div>
            ${blocksGuide}
          </div>` : ''}
      `;
    }

    if (tab === 'bilingual') {
      if (!analysis.sentences.length) {
        return `<div style="padding:28px 12px;text-align:center;color:var(--muted-foreground);font-size:12px;">本页为结构化练习页，点击左页英文题干即可弹出中文导读。</div>`;
      }
      return `
        <div class="u-insp-section">
          <div class="u-insp-sec-title"><span>🌐 本页逐句对照 (${analysis.sentences.length} 句 · 点击定位回书页)</span></div>
          ${analysis.sentences.map((s) => `
            <div class="u-insp-card ${state.decodedSelectedSentId === s.sentId ? 'active' : ''}" data-locate-sent="${esc(s.sentId)}">
              <div class="u-insp-card-top">
                <span class="mono" style="font-size:10.5px;color:var(--muted-foreground);">${esc(s.label)}</span>
                <span class="u-locate-chip">🎯 定位</span>
              </div>
              <div style="font-family:var(--font-serif);font-size:12.5px;line-height:1.55;">${esc(s.en)}</div>
              ${s.zh ? `<div style="font-size:12px;color:var(--muted-foreground);line-height:1.55;">${esc(s.zh)}</div>` : ''}
            </div>`).join('')}
        </div>`;
    }

    if (tab === 'vocab') {
      if (!analysis.words.length) {
        return `<div style="padding:28px 12px;text-align:center;color:var(--muted-foreground);font-size:12px;">本页暂未命中本单元规范词表词条。</div>`;
      }
      return `
        <div class="u-insp-section">
          <div class="u-insp-sec-title">
            <span>📚 本页命中规范词 (${analysis.words.length} 词)</span>
            <button class="book-link-muted" style="font-size:11px;" data-book-vocab-vol="${esc(book.code)}" data-book-vocab-unit="${esc(unit.vocab_unit_key)}">全单元50词 →</button>
          </div>
          ${analysis.words.map(({ word, count }) => `
            <div class="u-insp-vocab-row">
              <div style="min-width:0;flex:1;">
                <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
                  <strong style="font-size:13.5px;">${esc(word.display_word)}</strong>
                  <span class="mono" style="font-size:11px;color:var(--muted-foreground);">${esc(word.phonetic_uk || '')}</span>
                  <span class="tag-chip muted" style="font-size:10px;">${esc((word.pos_canonical || []).join('/'))}</span>
                  ${count > 1 ? `<span class="mono" style="font-size:10px;color:var(--primary);">×${count}</span>` : ''}
                </div>
                <div style="font-size:12px;color:var(--muted-foreground);margin-top:2px;">${esc(word.primary_meaning_zh || '')}</div>
              </div>
              <div style="display:flex;flex-direction:column;gap:4px;flex-shrink:0;">
                <button class="btn btn-sm" style="padding:2px 7px;font-size:10.5px;" data-locate-word="${esc(word.word_id)}">🎯 定位</button>
                <button class="btn btn-sm" style="padding:2px 7px;font-size:10.5px;" data-open-word="${esc(word.word_id)}">词库 →</button>
              </div>
            </div>`).join('')}
        </div>`;
    }

    // tab === 'answers'
    const fillSwitch = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:10px;border:1px solid var(--border);background:var(--background);">
        <span style="font-size:12px;font-weight:700;">✍️ 在左页横线上直接填入答案</span>
        <button class="unit-toggle-pill ${state.unitOpts.fillAnswers ? 'active' : ''}" data-uopt="fillAnswers">${state.unitOpts.fillAnswers ? '已填入 ✓' : '点击填入'}</button>
      </div>`;

    if (!analysis.answers.length) {
      return `${fillSwitch}<div style="padding:24px 12px;text-align:center;color:var(--muted-foreground);font-size:12px;">本页为课文精读/开放展示页，无固定填空答案。</div>`;
    }

    return `
      ${fillSwitch}
      <div class="u-insp-section">
        <div class="u-insp-sec-title"><span>✅ 本页参考答案 (${analysis.answers.length} 组)</span></div>
        ${analysis.answers.map((a) => `
          <div class="u-insp-card" data-locate-blk="${esc(a.blockId)}">
            <div class="u-insp-card-top">
              <strong style="font-size:12px;color:var(--success);">Activity ${esc(a.activity_no)}</strong>
              <span class="u-locate-chip">🎯 定位题目</span>
            </div>
            <div style="font-size:12px;line-height:1.65;display:flex;flex-direction:column;gap:3px;">
              ${a.answers.map((line) => `<div>${esc(line)}</div>`).join('')}
            </div>
          </div>`).join('')}
      </div>`;
  }

  function renderDecodedUnitStage(book, unit) {
    const stage = document.getElementById('bookDecodedStage');
    if (!stage || !unit) return;

    const pages = buildUnitPages(unit);
    if (!pages.length) return;

    let activePage = pages.find((p) => p.file_page === state.activeDecodedPageFile);
    if (!activePage) {
      activePage = pages.find((p) => p.section_id === state.activeDecodedSectionId) || pages[0];
      state.activeDecodedPageFile = activePage.file_page;
    }
    state.activeDecodedSectionId = activePage.section_id;

    const pgIdx = pages.findIndex((p) => p.file_page === activePage.file_page);
    const prevPage = pgIdx > 0 ? pages[pgIdx - 1] : null;
    const nextPage = pgIdx < pages.length - 1 ? pages[pgIdx + 1] : null;

    const analysis = analyzeUnitPage(activePage, unit);
    state._activeUnitPage = activePage;
    state._activePageAnalysis = analysis;

    // Sync TOC active highlight cleanly
    const tocEl = document.getElementById('bookTocTree');
    if (tocEl) tocEl.innerHTML = renderBookTocTree(book, [activePage.file_page]);
    const progEl = document.getElementById('bookTocProgress');
    if (progEl) progEl.textContent = `${unit.code} · ${activePage.printed_label}`;

    const opts = state.unitOpts;
    const printedNum = Number((activePage.printed_label.match(/\d+/) || [0])[0]);
    const isEvenPage = printedNum % 2 === 0;

    const scanBtns = activePage.scan_pages.map((sfp, idx) => {
      const lbl = activePage.scan_pages.length > 1 ? `👁️ ${getBookPageLabel(book, sfp)}原图` : `👁️ 看本页原图`;
      return `<button class="tx-scan-mini-btn" data-book-lightbox="${esc(getBookPageUrl(book, sfp, false))}" title="弹窗查看原书高清扫描页对照">${esc(lbl)}</button>`;
    }).join('');

    stage.innerHTML = `
      <div class="u-studio-topbar">
        <div class="u-page-stepper">
          <button class="btn btn-sm" style="padding:3px 7px;" data-udec-step="-1" ${!prevPage ? 'disabled' : ''} title="上一页 (←)">‹</button>
          <div class="u-page-pills-track">
            ${pages.map((p) => `
              <button class="u-pg-pill ${p.file_page === activePage.file_page ? 'active' : ''} ${p.has_passage ? 'has-passage' : ''}" data-udec-page="${p.file_page}" title="${esc(p.printed_label)} · ${esc(p.section_title)}">${esc(p.printed_label)}</button>`).join('')}
          </div>
          <button class="btn btn-sm" style="padding:3px 7px;" data-udec-step="1" ${!nextPage ? 'disabled' : ''} title="下一页 (→)">›</button>
        </div>

        <div class="u-studio-actions">
          <button class="unit-toggle-pill ${opts.highlightVocab ? 'active' : ''}" data-uopt="highlightVocab" title="显示/隐藏本单元核心词虚线标记">📚 标词</button>
          <button class="unit-toggle-pill ${opts.highlightGrammar ? 'active' : ''}" data-uopt="highlightGrammar" title="显示/隐藏现在完成时语法标记">📐 语法</button>
          <button class="unit-toggle-pill ${opts.showNotes ? 'active' : ''}" data-uopt="showNotes" title="显示/隐藏官方注释角标">📌 注释</button>
          <button class="btn btn-sm" data-book-lightbox="${esc(getBookPageUrl(book, activePage.file_page, false))}" title="一键弹出本页原书高清扫描图对照">👁️ 原页对照</button>
          <button class="btn btn-sm" data-uexport="copy_en" title="复制本页纯英文">📋 复制</button>
          <button class="btn btn-sm" data-uexport="md" title="导出完整 Unit 1 Markdown 讲义">📝 MD</button>
        </div>
      </div>

      <div class="u-studio-split">
        <!-- LEFT 2/3: RESTORED PRINTED TEXTBOOK PAGE SHEET -->
        <div id="unitPageCanvas" class="u-page-canvas">
          <article class="tx-page-sheet">
            <header class="tx-sheet-ribbon">
              <span class="tx-ribbon-pill ${esc(activePage.ribbon_key)}">${esc(activePage.ribbon_title)}</span>
              <div class="tx-ribbon-meta">
                <span>点击词 / 句 / 角标出轻弹窗</span>
                ${scanBtns}
              </div>
            </header>

            <div class="tx-sheet-body">
              ${activePage.blocks.map((blk) => renderTextbookBlock(blk, unit, analysis)).join('')}
            </div>

            <footer class="tx-sheet-folio">
              ${isEvenPage
                ? `<span><span class="folio-num">${esc(activePage.printed_label.replace(/^p\./, ''))}</span> &nbsp;&nbsp; ${esc(unit.title)}</span><span class="mono" style="font-size:10.5px;">FLTRP 2024 · 8-A ${esc(unit.code)}</span>`
                : `<span class="mono" style="font-size:10.5px;">FLTRP 2024 · 8-A ${esc(unit.code)}</span><span>${esc(unit.title)} &nbsp;&nbsp; <span class="folio-num">${esc(activePage.printed_label.replace(/^p\./, ''))}</span></span>`}
            </footer>
          </article>

          <div class="tx-canvas-pager">
            ${prevPage
              ? `<button class="btn btn-sm" data-udec-page="${prevPage.file_page}">← 上一页 ${esc(prevPage.printed_label)}</button>`
              : '<span></span>'}
            <span class="mono" style="font-size:11px;color:var(--muted-foreground);">${pgIdx + 1} / ${pages.length} 页 · 支持 ← / → 翻页</span>
            ${nextPage
              ? `<button class="btn btn-primary btn-sm" data-udec-page="${nextPage.file_page}">下一页 ${esc(nextPage.printed_label)} →</button>`
              : `<button class="btn btn-sm" data-jump-scan-page="${activePage.file_page}">📖 切回原书画册</button>`}
          </div>
        </div>

        <!-- RIGHT 1/3: CONSISTENT PAGE DECODER & BIDIRECTIONAL LOCATOR PANEL -->
        <aside class="u-inspector-col" aria-label="右侧本页核心解码定位栏">
          <div class="u-insp-head">
            <div class="u-insp-title-row">
              <div>
                <div class="u-insp-title">📌 ${esc(activePage.printed_label)} · 本页核心解码</div>
                <div class="u-insp-sub">${analysis.words.length} 核心词 · ${analysis.notes.length} 官方注释 · ${analysis.gramItems.length} 语法锚点</div>
              </div>
              <button class="btn btn-sm" style="padding:3px 8px;font-size:11px;" data-jump-scan-page="${activePage.file_page}">原书双页 →</button>
            </div>

            <div class="u-insp-tabs">
              <button class="u-insp-tab ${state.decodedInspectorTab === 'overview' ? 'active' : ''}" data-uinspect-tab="overview">📌 总览</button>
              <button class="u-insp-tab ${state.decodedInspectorTab === 'bilingual' ? 'active' : ''}" data-uinspect-tab="bilingual">🌐 译文</button>
              <button class="u-insp-tab ${state.decodedInspectorTab === 'vocab' ? 'active' : ''}" data-uinspect-tab="vocab">📚 词汇(${analysis.words.length})</button>
              <button class="u-insp-tab ${state.decodedInspectorTab === 'answers' ? 'active' : ''}" data-uinspect-tab="answers">✅ 答案</button>
            </div>
          </div>

          <div id="unitInspectorBody" class="u-insp-body">
            ${renderUnitInspectorBody(book, unit, activePage, analysis)}
          </div>
        </aside>
      </div>
    `;
  }

  function extractPageEnglishText(page) {
    const lines = [`=== ${page.printed_label} · ${page.section_title} ===`];
    for (const blk of page.blocks || []) {
      if (blk.type === 'opener') {
        if (blk.intro_en) lines.push('', blk.intro_en);
        if (blk.goals) lines.push('', blk.goals_lead || 'Goals:', ...blk.goals.map((g, i) => `${i + 1}. ${g.en}`));
      } else if (blk.type === 'passage') {
        lines.push('', `# ${blk.title}`);
        for (const p of blk.paragraphs || []) {
          lines.push((p.sentences || []).map((s) => s.en).join(' '));
        }
      } else if (blk.type === 'callout') {
        lines.push('', `[${blk.title}]`, blk.text_en || '');
      } else {
        if (blk.instruction) lines.push('', `[Activity ${blk.activity_no || ''}] ${blk.instruction}`);
        if (blk.word_bank) lines.push('Word Bank: ' + blk.word_bank.join(' | '));
        if (blk.items) blk.items.forEach((it) => lines.push(`${it.num}. ${it.en}`));
        if (blk.options) blk.options.forEach((op) => lines.push(`${op.label}. ${op.text}`));
        if (blk.groups) blk.groups.forEach((g) => { lines.push(g.stage); (g.lines || []).forEach((l) => lines.push(`- ${l}`)); });
        if (blk.cloze_text) lines.push(blk.cloze_text);
        if (blk.timeline) blk.timeline.forEach((t) => lines.push(`${t.year}: ${t.text}`));
        if (blk.useful_expressions) lines.push('Useful expressions: ' + blk.useful_expressions.join(' / '));
      }
    }
    return lines.join('\n').trim();
  }

  function exportDecodedUnitMarkdown(unit) {
    const out = [
      `# ${unit.code} · ${unit.title} (${unit.printed_pages})`,
      `> ${unit.subtitle || ''} · 关联词库：${unit.vocab_unit_key || ''} · 语法锚点：${(unit.grammar_ids || []).join(', ')}`,
      '',
    ];
    for (const sec of unit.sections || []) {
      out.push(`## ${sec.badge || ''} ${sec.title} (${sec.printed_pages})`, '');
      for (const blk of sec.blocks || []) {
        if (blk.type === 'opener') {
          out.push(`> ${blk.intro_en}`, `> ${blk.intro_zh || ''}`, '');
          if (blk.goals) {
            out.push(`**${blk.goals_lead || 'Learning goals'}**`);
            blk.goals.forEach((g, i) => out.push(`${i + 1}. ${g.en}（${g.zh || ''}）`));
            out.push('');
          }
        } else if (blk.type === 'passage') {
          out.push(`### ${blk.title}（${blk.title_zh || ''}）`, '');
          for (const p of blk.paragraphs || []) {
            out.push(`**¶${p.num}** ` + (p.sentences || []).map((s) => s.en).join(' '));
            out.push('> ' + (p.sentences || []).map((s) => s.zh).join(''));
            out.push('');
          }
        } else if (blk.type === 'callout') {
          out.push(`### ${blk.title}`, blk.text_en || '', `> ${blk.text_zh || ''}`, '');
        } else {
          out.push(`### Activity ${blk.activity_no || ''} (${blk.printed_page || ''})`, blk.instruction || '');
          if (blk.instruction_zh) out.push(`> ${blk.instruction_zh}`);
          if (blk.word_bank) out.push('**Word Bank**: ' + blk.word_bank.join(', '));
          if (blk.items) blk.items.forEach((it) => out.push(`- ${it.num}. ${it.en}${it.zh ? `（${it.zh}）` : ''}`));
          if (blk.options) blk.options.forEach((op) => out.push(`- ${op.label}. ${op.text}`));
          if (blk.groups) blk.groups.forEach((g) => { out.push(`**${g.stage}**`); (g.lines || []).forEach((l) => out.push(`- ${l}`)); });
          if (blk.cloze_text) out.push('', blk.cloze_text);
          if (blk.timeline) blk.timeline.forEach((t) => out.push(`- **${t.year}**: ${t.text}`));
          if (blk.branches) blk.branches.forEach((b) => out.push(`- **${b.label}** (${b.zh || ''}): ${b.hint || ''}`));
          if (blk.useful_expressions) out.push('**Useful expressions**: ' + blk.useful_expressions.join(' | '));
          if (blk.answers && blk.answers.length) out.push('', '**参考答案**：', ...blk.answers.map((a) => `- ${a}`));
          out.push('');
        }
      }
    }
    if ((unit.language_notes || []).length) {
      out.push('## Language notes（原书官方课文注释 p.105–107）', '');
      unit.language_notes.forEach((n) => {
        out.push(`- **#${n.note_no} (${n.printed_page})** *${n.quote_en}* — ${n.quote_zh}\n  ${n.explanation}`);
      });
    }
    downloadBlob(out.join('\n'), `${unit.unit_id}-decoded.md`, 'text/markdown;charset=utf-8');
    showToast(`已导出 ${unit.code} 完整备课讲义 Markdown`);
  }

  function jumpToGrammarFromUnit(grammarId) {
    if (!grammarId) return;
    closeDecodePopover();
    state.grammarNode = 'all';
    state.grammarSearch = '';
    const searchEl = document.getElementById('grammarSearch');
    if (searchEl) searchEl.value = '';
    state.grammarSelectedId = grammarId;
    state.grammarExpandedIds.add(grammarId);
    switchView('grammar');
    requestAnimationFrame(() => {
      const targetRow = document.querySelector(`[data-gtoggle="${grammarId}"]`);
      if (targetRow) targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    showToast('已跳转至语法库对应知识点并展开详情');
  }

  // ==================== MOCK EXAM ARCHIVE & INTERACTIVE STUDIO (书库 · 模拟卷与英式 TTS) ====================
  function openMockExam(paperId, initialTab = 'paper') {
    if (!paperId) return;
    stopExamTts();
    closeDecodePopover();
    state.bookActiveId = null;
    state.activeExamId = paperId;
    state.examStudioTab = initialTab || 'paper';
    state.bookShelfTab = 'exams';
    renderBooksView();
  }

  function stopExamTts() {
    state.ttsPlayingTrackId = null;
    state.ttsActiveLineIdx = -1;
    state._ttsSessionToken = (state._ttsSessionToken || 0) + 1;
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    document.querySelectorAll('.tts-line-row.speaking').forEach((el) => el.classList.remove('speaking'));
    document.querySelectorAll('[data-tts-play]').forEach((btn) => {
      btn.textContent = '▶ 播放 TTS';
      btn.classList.remove('btn-danger');
    });
  }

  function pickEnglishVoice(role) {
    if (!window.speechSynthesis) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const gb = voices.filter((v) => /^en[-_]GB/i.test(v.lang));
    const en = voices.filter((v) => /^en/i.test(v.lang));
    const pool = gb.length ? gb : en;
    if (!pool.length) return null;
    if (role === 'male') {
      return pool.find((v) => /male|daniel|ryan|george|arthur|oliver|guy/i.test(v.name)) || pool[pool.length - 1] || pool[0];
    }
    return pool.find((v) => /female|libby|sonia|serena|martha|samantha|victoria|kate/i.test(v.name)) || pool[0];
  }

  function collectExamTtsTracks(exam) {
    const tracks = [];
    const lsSecs = (exam.parts && exam.parts.listening_speaking && exam.parts.listening_speaking.sections) || [];
    for (const sec of lsSecs) {
      if (sec.tts_lines && sec.tts_lines.length) {
        tracks.push({
          track_id: sec.tts_track_id,
          section_no: sec.section_no,
          title: sec.title,
          repeat_default: sec.tts_repeat_default || 1,
          lines: sec.tts_lines,
        });
      }
      if (sec.part_a_dialogues) {
        for (const dlg of sec.part_a_dialogues) {
          tracks.push({
            track_id: dlg.tts_track_id,
            section_no: '听说二·A',
            title: dlg.title,
            repeat_default: dlg.tts_repeat_default || 2,
            lines: dlg.tts_lines || [],
          });
        }
      }
      if (sec.part_b_monologue) {
        const m = sec.part_b_monologue;
        tracks.push({
          track_id: m.tts_track_id,
          section_no: '听说二·B',
          title: m.title,
          repeat_default: m.tts_repeat_default || 2,
          lines: m.tts_lines || [],
        });
      }
    }
    return tracks;
  }

  function playExamTtsTrack(trackId) {
    const exam = state.examCache[state.activeExamId];
    if (!exam) return;
    if (!window.speechSynthesis) {
      showToast('当前浏览器不支持内置语音朗读（Web Speech API），请使用「复制完整 TTS 文本」');
      return;
    }
    if (state.ttsPlayingTrackId === trackId) {
      stopExamTts();
      return;
    }
    stopExamTts();
    const track = collectExamTtsTracks(exam).find((t) => t.track_id === trackId);
    if (!track || !track.lines.length) return;

    const token = (state._ttsSessionToken || 0) + 1;
    state._ttsSessionToken = token;
    state.ttsPlayingTrackId = trackId;

    const repeatCount = state.ttsRepeat2x ? 2 : 1;
    const queue = [];
    for (let r = 0; r < repeatCount; r++) {
      track.lines.forEach((ln, idx) => queue.push({ ...ln, lineIdx: idx, pass: r + 1 }));
    }

    document.querySelectorAll(`[data-tts-play="${CSS.escape(trackId)}"]`).forEach((btn) => {
      btn.textContent = '⏹ 停止朗读';
      btn.classList.add('btn-danger');
    });

    let qIdx = 0;
    const speakNext = () => {
      if (state._ttsSessionToken !== token) return;
      if (qIdx >= queue.length) {
        stopExamTts();
        showToast(`朗读完成：${track.title}`);
        return;
      }
      const item = queue[qIdx++];
      state.ttsActiveLineIdx = item.lineIdx;
      document.querySelectorAll('.tts-line-row.speaking').forEach((el) => el.classList.remove('speaking'));
      const rowEl = document.querySelector(`[data-tts-row="${CSS.escape(trackId)}::${item.lineIdx}"]`);
      if (rowEl) {
        rowEl.classList.add('speaking');
        rowEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }

      const utt = new SpeechSynthesisUtterance(item.text);
      const v = pickEnglishVoice(item.role);
      if (v) utt.voice = v;
      utt.lang = (v && v.lang) || 'en-GB';
      utt.rate = state.ttsRate || 0.95;
      utt.pitch = item.role === 'male' ? 0.92 : 1.06;
      utt.onend = () => {
        if (state._ttsSessionToken !== token) return;
        setTimeout(speakNext, 260);
      };
      utt.onerror = () => {
        if (state._ttsSessionToken === token) stopExamTts();
      };
      window.speechSynthesis.speak(utt);
    };

    speakNext();
  }

  async function loadAndRenderMockExam(paperId) {
    const shell = document.getElementById('bookExamView');
    if (!shell) return;
    if (!state.examCache[paperId]) {
      const regEntry = ((state.examsRegistry && state.examsRegistry.exams) || []).find((x) => x.paper_id === paperId);
      const url = (regEntry && regEntry.url) || `./data/db/exams/${paperId}.json`;
      shell.innerHTML = `<div style="padding:48px;text-align:center;color:var(--muted-foreground);font-size:13px;">正在加载模拟卷数据...</div>`;
      try {
        const data = await fetch(url).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        });
        state.examCache[paperId] = data;
      } catch (err) {
        shell.innerHTML = `<div style="padding:48px;text-align:center;color:var(--danger);font-size:13px;">模拟卷加载失败：${esc(err.message)}</div>`;
        return;
      }
    }
    if (state.activeExamId !== paperId) return;
    renderMockExamStudio(state.examCache[paperId]);
  }

  function renderExamBlanks(text, questions, showAns) {
    const ansMap = {};
    (questions || []).forEach((q) => { ansMap[String(q.num)] = q.answer; });
    return esc(text).replace(/___(\d+)___/g, (_, num) => {
      if (showAns && ansMap[num]) {
        return `<span class="tx-blank filled">${num}. ${esc(ansMap[num])}</span>`;
      }
      return `<span class="tx-blank">${num}</span>`;
    });
  }

  function renderExamPaperTab(exam) {
    const ls = exam.parts.listening_speaking;
    const wr = exam.parts.written;
    const showAns = state.examShowInlineAnswers;
    const ls01 = ls.sections[0];
    const ls02 = ls.sections[1];
    const ls03 = ls.sections[2];
    const wGram = wr.sections[0];
    const wCloze = wr.sections[1];
    const wReadA = wr.sections[2];
    const wReadB = wr.sections[3];
    const wReadC = wr.sections[4];
    const wWordCloze = wr.sections[5];
    const wAnsQ = wr.sections[6];
    const wEssay = wr.sections[7];

    const renderOptsGrid = (qs) => `
      <div class="exam-opts-table">
        ${qs.map((q) => `
          <div class="exam-opt-row">
            <span class="qno">${q.num}.</span>
            <span>${Object.entries(q.options || {}).map(([k, v]) => `<strong>${esc(k)}.</strong> ${esc(v)}`).join('&nbsp;&nbsp;&nbsp;')}</span>
            ${showAns ? `<span class="exam-ans-reveal">${esc(q.answer)}</span>` : ''}
          </div>`).join('')}
      </div>`;

    const renderReadingQs = (qs) => `
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">
        ${qs.map((q) => `
          <div style="padding:7px 10px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;">
            <div style="font-family:var(--font-serif);font-size:14px;font-weight:700;color:#0f172a;">
              ${q.num}. ${esc(q.stem)}
              ${showAns ? `<span class="exam-ans-reveal">答案：${esc(q.answer)}</span>` : ''}
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 12px;margin-top:4px;font-family:var(--font-serif);font-size:13.5px;color:#334155;">
              ${Object.entries(q.options || {}).map(([k, v]) => `<div><strong>${esc(k)}.</strong> ${esc(v)}</div>`).join('')}
            </div>
          </div>`).join('')}
      </div>`;

    return `
      <article class="exam-paper-sheet">
        <header class="exam-paper-masthead">
          <div class="mono" style="font-size:11.5px;color:#2563eb;font-weight:700;">${esc(exam.unit_label)} · ${esc(exam.paper_code)} · ${esc(exam.difficulty_label)}</div>
          <h1>${esc(exam.title)}</h1>
          <div style="font-size:13px;color:#475569;">${esc(exam.subtitle)}</div>
          <div class="exam-paper-meta-bar">
            <span>考试标准：<strong>${esc(exam.region_standard)}</strong></span>
            <span>建议用时：<strong>${exam.duration_minutes} 分钟</strong></span>
            <span>姓名：____________</span>
            <span>班级：________</span>
            <span>得分：________ / 120</span>
          </div>
        </header>

        <!-- PART I: 佛山听说 30 分 -->
        <div class="exam-part-banner">${esc(ls.title)}</div>

        <!-- 听说一：模仿朗读 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title">
            <span>${esc(ls01.section_no)}、${esc(ls01.title)}</span>
            <button class="btn btn-sm no-print" data-tts-play="${esc(ls01.tts_track_id)}">▶ 播放 TTS</button>
          </h2>
          <p class="exam-sec-instr">${esc(ls01.instruction)}（${esc(ls01.audio_meta)}）</p>
          ${ls01.figure ? `<figure class="exam-inline-fig"><img src="${esc(ls01.figure)}" alt="${esc(ls01.figure_caption)}" data-book-lightbox="${esc(ls01.figure)}" /><figcaption>${esc(ls01.figure_caption)}</figcaption></figure>` : ''}
          <div class="exam-passage-box" style="padding:12px 16px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;">
            <p style="text-indent:0;">${esc(ls01.passage_display)}</p>
          </div>
        </section>

        <!-- 听说二：信息获取 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title"><span>${esc(ls02.section_no)}、${esc(ls02.title)}</span></h2>
          <p class="exam-sec-instr">${esc(ls02.instruction)}</p>
          <div style="font-size:13px;font-weight:800;color:#1e3a8a;">第一节 听选信息（6 × 1.5 分 = 9 分）</div>
          ${ls02.part_a_dialogues.map((dlg) => `
            <div style="padding:10px 12px;border-radius:8px;border:1px solid #e2e8f0;background:#f8fafc;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
                <strong style="font-size:12.5px;color:#0f172a;">${esc(dlg.title)}</strong>
                <button class="btn btn-sm no-print" style="padding:2px 8px;font-size:11px;" data-tts-play="${esc(dlg.tts_track_id)}">▶ 播放 TTS</button>
              </div>
              ${dlg.questions.map((q) => `
                <div style="margin-bottom:6px;font-family:var(--font-serif);font-size:13.5px;">
                  <div><strong>${q.num}. ${esc(q.stem)}</strong> ${showAns ? `<span class="exam-ans-reveal">${esc(q.answer)}</span>` : ''}</div>
                  <div style="color:#475569;margin-left:16px;">(${q.options.map((o) => esc(o)).join(' / ')})</div>
                </div>`).join('')}
            </div>`).join('')}

          <div style="font-size:13px;font-weight:800;color:#1e3a8a;margin-top:4px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span>${esc(ls02.part_b_monologue.title)}</span>
            <button class="btn btn-sm no-print" style="padding:2px 8px;font-size:11px;" data-tts-play="${esc(ls02.part_b_monologue.tts_track_id)}">▶ 播放 TTS</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;font-family:var(--font-serif);font-size:14px;">
            ${ls02.part_b_monologue.questions.map((q) => `
              <div><strong>${q.num}.</strong> ${esc(q.stem)} ${showAns ? `<span class="exam-ans-reveal">${esc(q.answer)}</span>` : ''}</div>`).join('')}
          </div>
        </section>

        <!-- 听说三：信息转述及询问 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title">
            <span>${esc(ls03.section_no)}、${esc(ls03.title)}</span>
            <button class="btn btn-sm no-print" data-tts-play="${esc(ls03.tts_track_id)}">▶ 播放 TTS</button>
          </h2>
          <p class="exam-sec-instr">${esc(ls03.instruction)}</p>
          <div class="exam-mindmap-box">
            <div class="exam-mm-root">${esc(ls03.mindmap.root)}</div>
            <div class="exam-mm-branches">
              ${ls03.mindmap.branches.map((b) => `
                <div class="exam-mm-branch">
                  <strong style="color:#1d4ed8;">${esc(b.title)}</strong>
                  ${b.items.map((it) => `<div>${esc(it)}</div>`).join('')}
                </div>`).join('')}
            </div>
            <div style="font-family:var(--font-serif);font-size:13px;color:#334155;"><em>${esc(ls03.retell_starter)}</em></div>
          </div>
          <div style="font-size:13px;font-weight:800;color:#1e3a8a;margin-top:4px;">第二节 询问信息（2 × 1.5 分 = 3 分）</div>
          ${ls03.ask_prompts.map((ap) => `
            <div style="font-size:13.5px;">
              <strong>${ap.num}.</strong> ${esc(ap.cn)}
              ${showAns ? `<div style="margin-top:2px;"><span class="exam-ans-reveal">参考：${esc(ap.answers[0])}</span></div>` : ''}
            </div>`).join('')}
        </section>

        <!-- PART II: 广东笔试 90 分 -->
        <div class="exam-part-banner written">${esc(wr.title)}</div>

        <!-- 一、语法选择 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title"><span>${esc(wGram.section_no)}、${esc(wGram.title)}</span><span class="tag-chip info">${esc(wGram.topic_badge)}</span></h2>
          <p class="exam-sec-instr">${esc(wGram.instruction)}</p>
          <div class="exam-passage-heading">${esc(wGram.passage_title)}</div>
          <div class="exam-passage-box">
            ${wGram.passage_paragraphs.map((p) => `<p>${renderExamBlanks(p, wGram.questions.map((q) => ({ num: q.num, answer: q.options[q.answer] })), showAns)}</p>`).join('')}
          </div>
          ${renderOptsGrid(wGram.questions)}
        </section>

        <!-- 二、完形填空 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title"><span>${esc(wCloze.section_no)}、${esc(wCloze.title)}</span><span class="tag-chip info">${esc(wCloze.topic_badge)}</span></h2>
          <p class="exam-sec-instr">${esc(wCloze.instruction)}</p>
          ${wCloze.figure ? `<figure class="exam-inline-fig"><img src="${esc(wCloze.figure)}" alt="${esc(wCloze.figure_caption)}" data-book-lightbox="${esc(wCloze.figure)}" /><figcaption>${esc(wCloze.figure_caption)}</figcaption></figure>` : ''}
          <div class="exam-passage-heading">${esc(wCloze.passage_title)}</div>
          <div class="exam-passage-box">
            ${wCloze.passage_paragraphs.map((p) => `<p>${renderExamBlanks(p, wCloze.questions.map((q) => ({ num: q.num, answer: q.options[q.answer] })), showAns)}</p>`).join('')}
          </div>
          ${renderOptsGrid(wCloze.questions)}
        </section>

        <!-- 三、阅读理解 A 篇 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title"><span>${esc(wReadA.section_no)}、${esc(wReadA.title)}</span><span class="tag-chip info">${esc(wReadA.topic_badge)}</span></h2>
          <p class="exam-sec-instr">${esc(wReadA.instruction)}</p>
          ${wReadA.figure ? `<figure class="exam-inline-fig"><img src="${esc(wReadA.figure)}" alt="${esc(wReadA.figure_caption)}" data-book-lightbox="${esc(wReadA.figure)}" /><figcaption>${esc(wReadA.figure_caption)}</figcaption></figure>` : ''}
          <div style="border:2px solid #0f766e;border-radius:12px;padding:14px 16px;background:#f0fdfa;">
            <div style="text-align:center;font-weight:800;font-size:16px;color:#0f766e;">${esc(wReadA.poster.heading)}</div>
            <div style="text-align:center;font-size:12.5px;color:#334155;margin:4px 0 12px;">${esc(wReadA.poster.date_place)}</div>
            <div class="exam-poster-grid">
              ${wReadA.poster.cards.map((c) => `
                <div class="exam-poster-card">
                  <strong>${esc(c.name)}</strong>
                  <div style="font-size:11.5px;color:#475569;">🕒 ${esc(c.time)} · 📍 ${esc(c.place)} · 👥 ${esc(c.seats)}</div>
                  <div>${esc(c.detail)}</div>
                </div>`).join('')}
            </div>
            <div style="text-align:center;font-size:11.5px;color:#475569;margin-top:10px;">${esc(wReadA.poster.footer_note)}</div>
          </div>
          ${renderReadingQs(wReadA.questions)}
        </section>

        <!-- 三、阅读理解 B 篇 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title"><span>${esc(wReadB.section_no)}、${esc(wReadB.title)}</span><span class="tag-chip info">${esc(wReadB.topic_badge)}</span></h2>
          <p class="exam-sec-instr">${esc(wReadB.instruction)}</p>
          ${wReadB.figure ? `<figure class="exam-inline-fig"><img src="${esc(wReadB.figure)}" alt="${esc(wReadB.figure_caption)}" data-book-lightbox="${esc(wReadB.figure)}" /><figcaption>${esc(wReadB.figure_caption)}</figcaption></figure>` : ''}
          <div class="exam-passage-heading">${esc(wReadB.passage_title)}</div>
          <div class="exam-passage-box">
            ${wReadB.passage_paragraphs.map((p) => `<p>${esc(p).replace('hold him back', '<u style="text-decoration-thickness:2px;font-weight:700;">hold him back</u>')}</p>`).join('')}
          </div>
          ${renderReadingQs(wReadB.questions)}
        </section>

        <!-- 三、阅读理解 C 篇 · 配对阅读 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title"><span>${esc(wReadC.section_no)}、${esc(wReadC.title)}</span><span class="tag-chip info">${esc(wReadC.topic_badge)}</span></h2>
          <p class="exam-sec-instr">${esc(wReadC.instruction)}</p>
          <div class="exam-match-grid">
            <div class="exam-match-col">
              <div style="font-size:12px;font-weight:800;color:#2563eb;">左栏 · 5 位同学需求</div>
              ${wReadC.left_items.map((l) => `
                <div class="exam-match-card">
                  <strong>${l.num}.</strong> ${esc(l.text)}
                  ${showAns ? `<span class="exam-ans-reveal">匹配：${esc(l.answer)}</span>` : '<span class="mono" style="float:right;color:#64748b;">( &nbsp;&nbsp; )</span>'}
                </div>`).join('')}
            </div>
            <div class="exam-match-col">
              <div style="font-size:12px;font-weight:800;color:#059669;">右栏 · 7 个成长项目（A–G）</div>
              ${wReadC.right_items.map((r) => `
                <div class="exam-match-card">
                  <strong style="color:#059669;">${esc(r.label)}. ${esc(r.title)}</strong><br/>${esc(r.text)}
                </div>`).join('')}
            </div>
          </div>
        </section>

        <!-- 四、短文填空 12选10 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title"><span>${esc(wWordCloze.section_no)}、${esc(wWordCloze.title)}</span><span class="tag-chip info">${esc(wWordCloze.topic_badge)}</span></h2>
          <p class="exam-sec-instr">${esc(wWordCloze.instruction)}</p>
          <div class="exam-wordbox">${wWordCloze.word_box.map((w) => `<span>${esc(w)}</span>`).join('')}</div>
          <div class="exam-passage-heading">${esc(wWordCloze.passage_title)}</div>
          <div class="exam-passage-box" style="white-space:pre-line;">
            ${renderExamBlanks(wWordCloze.passage_text, wWordCloze.questions, showAns)}
          </div>
        </section>

        <!-- 五、读写综合 · A 回答问题 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title"><span>${esc(wAnsQ.section_no)}、${esc(wAnsQ.title)}</span><span class="tag-chip info">${esc(wAnsQ.topic_badge)}</span></h2>
          <p class="exam-sec-instr">${esc(wAnsQ.instruction)}</p>
          <div class="exam-passage-heading">${esc(wAnsQ.passage_title)}</div>
          <div class="exam-passage-box">
            ${wAnsQ.passage_paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;font-family:var(--font-serif);font-size:14px;margin-top:4px;">
            ${wAnsQ.questions.map((q) => `
              <div>
                <strong>${q.num}.</strong> ${esc(q.stem)}
                ${showAns ? `<div style="margin-top:2px;"><span class="exam-ans-reveal">${esc(q.answer)}</span></div>` : '<div style="border-bottom:1px solid #cbd5e1;height:20px;margin-top:2px;"></div>'}
              </div>`).join('')}
          </div>
        </section>

        <!-- 五、读写综合 · B 书面表达 -->
        <section class="exam-sec-block">
          <h2 class="exam-sec-title"><span>${esc(wEssay.section_no)}、${esc(wEssay.title)}</span><span class="tag-chip info">${esc(wEssay.topic_badge)}</span></h2>
          <p class="exam-sec-instr">${esc(wEssay.instruction)}</p>
          <div class="exam-mindmap-box">
            <div class="exam-mm-root">${esc(wEssay.mindmap.root)}</div>
            <div class="exam-mm-branches">
              ${wEssay.mindmap.branches.map((b) => `
                <div class="exam-mm-branch">
                  <strong style="color:#1d4ed8;">${esc(b.title)}</strong>
                  ${b.items.map((it) => `<div>${esc(it)}</div>`).join('')}
                </div>`).join('')}
            </div>
          </div>
          <ul style="margin:0;padding-left:18px;font-size:12.5px;color:#475569;line-height:1.65;">
            ${wEssay.requirements.map((r) => `<li>${esc(r)}</li>`).join('')}
          </ul>
          <div style="font-family:var(--font-serif);font-size:14.5px;margin-top:6px;">
            <strong>A Moment That Changed Me</strong><br/>
            <span>${esc(wEssay.starter)}</span>
          </div>
          ${showAns
            ? `<div style="padding:12px 14px;border-radius:10px;background:#f0fdf4;border:1px solid #86efac;font-family:var(--font-serif);font-size:14px;line-height:1.8;white-space:pre-line;"><strong style="font-family:var(--font-sans);color:#15803d;">✅ 一档范文（${wEssay.model_word_count} 词）：</strong>\n${esc(wEssay.model_essay)}</div>`
            : `<div class="exam-writing-lines">${'<span></span>'.repeat(8)}</div>`}
        </section>
      </article>
    `;
  }

  function renderExamTtsTab(exam) {
    const tracks = collectExamTtsTracks(exam);
    const ls01 = exam.parts.listening_speaking.sections[0];
    const ls03 = exam.parts.listening_speaking.sections[2];

    return `
      <div class="exam-inner-col">
        <div class="tts-console-bar">
          <div>
            <strong style="font-size:14px;">🎧 英式英语 TTS 听力实验室（共 ${tracks.length} 段录音脚本）</strong>
            <div style="font-size:12px;color:var(--muted-foreground);margin-top:2px;">自动区分男女双声线角色 · 实时逐句高亮同步 · 支持模拟佛山机考连播 2 遍</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span style="font-size:11.5px;color:var(--muted-foreground);">语速：</span>
            <button class="unit-toggle-pill ${state.ttsRate === 0.8 ? 'active' : ''}" data-tts-rate="0.8">0.8x 慢速</button>
            <button class="unit-toggle-pill ${state.ttsRate === 0.95 ? 'active' : ''}" data-tts-rate="0.95">0.95x 标准</button>
            <button class="unit-toggle-pill ${state.ttsRate === 1.1 ? 'active' : ''}" data-tts-rate="1.1">1.1x 加速</button>
            <button class="unit-toggle-pill ${state.ttsRepeat2x ? 'active' : ''}" data-tts-repeat="1">🔁 连播 2 遍</button>
            <button class="btn btn-danger btn-sm" data-tts-stop="1">⏹ 停止</button>
            <button class="btn btn-sm" data-tts-copy-all="1">📋 复制全部脚本</button>
          </div>
        </div>

        ${tracks.map((tr) => `
          <article class="tts-track-card">
            <div class="tts-track-head">
              <div>
                <span class="tag-chip info" style="margin-right:6px;">${esc(tr.section_no)}</span>
                <strong style="font-size:13.5px;">${esc(tr.title)}</strong>
              </div>
              <button class="btn btn-primary btn-sm ${state.ttsPlayingTrackId === tr.track_id ? 'btn-danger' : ''}" data-tts-play="${esc(tr.track_id)}">
                ${state.ttsPlayingTrackId === tr.track_id ? '⏹ 停止朗读' : '▶ 播放 TTS'}
              </button>
            </div>
            <div class="tts-lines-list">
              ${tr.lines.map((ln, idx) => `
                <div class="tts-line-row" data-tts-row="${esc(tr.track_id)}::${idx}">
                  <span class="tts-spk-badge ${esc(ln.role || '')}">${esc(ln.speaker)}</span>
                  <span>${esc(ln.text)}</span>
                </div>`).join('')}
            </div>
            ${tr.track_id === ls01.tts_track_id ? `
              <div style="padding:10px 16px;border-top:1px dashed var(--border);background:var(--background);font-size:12px;color:var(--muted-foreground);">
                <div><strong>参考译文：</strong>${esc(ls01.passage_zh)}</div>
                <div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap;">
                  ${ls01.phonetics_focus.map((pf) => `<span class="tag-chip muted"><strong>${esc(pf.ipa)}</strong> ${esc(pf.words)}（${esc(pf.tip)}）</span>`).join('')}
                </div>
              </div>` : ''}
            ${tr.track_id === ls03.tts_track_id ? `
              <div style="padding:10px 16px;border-top:1px dashed var(--border);background:var(--background);font-size:12.5px;line-height:1.65;">
                <strong style="color:var(--success);">✅ 信息转述一档范例（6 分）：</strong>
                <div style="font-family:var(--font-serif);margin-top:3px;">${esc(ls03.model_retell)}</div>
              </div>` : ''}
          </article>
        `).join('')}
      </div>
    `;
  }

  function renderExamAnswersTab(exam) {
    const ls = exam.parts.listening_speaking;
    const wr = exam.parts.written;
    const wGram = wr.sections[0];
    const wCloze = wr.sections[1];
    const wReadA = wr.sections[2];
    const wReadB = wr.sections[3];
    const wReadC = wr.sections[4];
    const wWordCloze = wr.sections[5];
    const wAnsQ = wr.sections[6];
    const wEssay = wr.sections[7];

    const quickKeys = [
      ...wGram.questions.map((q) => ({ num: q.num, ans: q.answer })),
      ...wCloze.questions.map((q) => ({ num: q.num, ans: q.answer })),
      ...wReadA.questions.map((q) => ({ num: q.num, ans: q.answer })),
      ...wReadB.questions.map((q) => ({ num: q.num, ans: q.answer })),
      ...wReadC.left_items.map((l) => ({ num: l.num, ans: l.answer })),
      ...wWordCloze.questions.map((q) => ({ num: q.num, ans: q.answer })),
    ];

    const gramBtn = (gid, lbl) => gid
      ? `<button class="u-gram-pill" style="margin-left:0;" data-jump-grammar="${esc(gid)}">📐 ${esc(lbl || '跳转语法库')} →</button>`
      : '';

    return `
      <div class="exam-inner-col">
        <div class="ops-card">
          <h3 style="margin-bottom:10px;">⚡ 笔试第 1–45 题速查答案表</h3>
          <div class="exam-key-grid">
            ${quickKeys.map((k) => `<div class="exam-key-cell">${k.num}. <strong>${esc(k.ans)}</strong></div>`).join('')}
          </div>
          <div style="font-size:12px;color:var(--muted-foreground);margin-top:8px;">短文填空 2 个多余干扰项：<span class="mono">${wWordCloze.unused_words.map((u) => esc(u)).join(' / ')}</span></div>
        </div>

        <!-- Part I Answers -->
        <div class="ops-card">
          <h3 style="margin-bottom:10px;">🎧 Part I · 佛山听说参考答案与评分要点（30 分）</h3>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div class="exam-exp-row">
              <strong>听说一 · 模仿朗读（6 分评分标准）</strong>
              ${ls.sections[0].rubric.map((r) => `<div>• <strong>${esc(r.label)}</strong>：${esc(r.detail)}</div>`).join('')}
            </div>
            ${ls.sections[1].part_a_dialogues.flatMap((d) => d.questions).map((q) => `
              <div class="exam-exp-row">
                <div><strong>听说二 Q${q.num}</strong> · 答案：<span class="tag-chip ok">${esc(q.answer)}</span> ${gramBtn(q.grammar_id, '关联语法')}</div>
                <div style="color:var(--muted-foreground);">${esc(q.analysis)}</div>
              </div>`).join('')}
            ${ls.sections[1].part_b_monologue.questions.map((q) => `
              <div class="exam-exp-row">
                <div><strong>听说二 Q${q.num}</strong> · 答案：<span class="tag-chip ok">${esc(q.answer)}</span> ${gramBtn(q.grammar_id, '关联语法')}</div>
                <div style="color:var(--muted-foreground);">扣分红线：${esc(q.scoring_tip)}</div>
              </div>`).join('')}
            <div class="exam-exp-row">
              <strong>听说三 · 信息转述一档范例（6 分）</strong>
              <div style="font-family:var(--font-serif);">${esc(ls.sections[2].model_retell)}</div>
            </div>
            ${ls.sections[2].ask_prompts.map((ap) => `
              <div class="exam-exp-row">
                <div><strong>听说三询问 Q${ap.num}</strong> · ${esc(ap.cn)} ${gramBtn(ap.grammar_id, '关联语法')}</div>
                <div>参考提问：<span class="tag-chip ok">${esc(ap.answers.join(' / '))}</span></div>
                <div style="color:var(--muted-foreground);">${esc(ap.scoring_tip)}</div>
              </div>`).join('')}
          </div>
        </div>

        <!-- 一、语法选择 -->
        <div class="ops-card">
          <h3 style="margin-bottom:10px;">一、语法选择逐题四库解析（Q1–Q10）</h3>
          <div style="display:flex;flex-direction:column;gap:7px;">
            ${wGram.questions.map((q) => `
              <div class="exam-exp-row">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>Q${q.num}</strong>
                  <span class="tag-chip ok">${esc(q.answer)}. ${esc(q.options[q.answer])}</span>
                  ${gramBtn(q.grammar_id, q.grammar_label)}
                  ${q.unit_note ? `<span class="tag-chip warn">${esc(q.unit_note)}</span>` : ''}
                </div>
                <div>${esc(q.explanation)}</div>
              </div>`).join('')}
          </div>
        </div>

        <!-- 二、完形填空 -->
        <div class="ops-card">
          <h3 style="margin-bottom:10px;">二、完形填空逐题解析（Q11–Q20）</h3>
          <div style="display:flex;flex-direction:column;gap:7px;">
            ${wCloze.questions.map((q) => `
              <div class="exam-exp-row">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>Q${q.num}</strong>
                  <span class="tag-chip ok">${esc(q.answer)}. ${esc(q.options[q.answer])}</span>
                  ${(q.vocab_tags || []).map((t) => `<span class="tag-chip info">Unit 1: ${esc(t)}</span>`).join('')}
                </div>
                <div>${esc(q.explanation)}</div>
              </div>`).join('')}
          </div>
        </div>

        <!-- 三、阅读 A / B / C -->
        <div class="ops-card">
          <h3 style="margin-bottom:10px;">三、阅读理解 A / B / C 篇解析（Q21–Q35）</h3>
          <div style="display:flex;flex-direction:column;gap:7px;">
            ${[...wReadA.questions, ...wReadB.questions].map((q) => `
              <div class="exam-exp-row">
                <div><strong>Q${q.num}</strong> · <span class="tag-chip ok">${esc(q.answer)}</span> · ${esc(q.explanation)}</div>
              </div>`).join('')}
            ${wReadC.left_items.map((l) => `
              <div class="exam-exp-row">
                <div><strong>配对 Q${l.num}</strong> · <span class="tag-chip ok">${esc(l.answer)}</span> · ${esc(l.clue)}</div>
              </div>`).join('')}
          </div>
        </div>

        <!-- 四、短文填空 -->
        <div class="ops-card">
          <h3 style="margin-bottom:10px;">四、短文填空 12 选 10 变形解析（Q36–Q45）</h3>
          <div style="display:flex;flex-direction:column;gap:7px;">
            ${wWordCloze.questions.map((q) => `
              <div class="exam-exp-row">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>Q${q.num}</strong>
                  <span class="mono">${esc(q.base_word)} →</span>
                  <span class="tag-chip ok">${esc(q.answer)}</span>
                  <span class="tag-chip warn">${esc(q.change_type)}</span>
                  ${gramBtn(q.grammar_id, '关联语法')}
                </div>
                <div>${esc(q.explanation)}</div>
              </div>`).join('')}
          </div>
        </div>

        <!-- 五、读写综合 A + B -->
        <div class="ops-card">
          <h3 style="margin-bottom:10px;">五、读写综合 · A 回答问题 & B 书面表达范文（25 分）</h3>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${wAnsQ.questions.map((q) => `
              <div class="exam-exp-row">
                <div><strong>Q${q.num}</strong> · <span class="tag-chip ok">${esc(q.answer)}</span> ${gramBtn(q.grammar_id, '关联语法')}</div>
                <div style="color:var(--muted-foreground);">评分红线：${esc(q.scoring_tip)}</div>
              </div>`).join('')}
            <div class="exam-exp-row" style="border-color:rgba(16,185,129,0.45);background:rgba(16,185,129,0.06);">
              <strong style="color:var(--success);">B. 书面表达 · 一档高分范文（${wEssay.model_word_count} 词 · 满分 15 分示范）</strong>
              <div style="font-family:var(--font-serif);font-size:14.5px;line-height:1.85;white-space:pre-line;margin:4px 0;">${esc(wEssay.model_essay)}</div>
              <div style="border-top:1px dashed var(--border);padding-top:6px;">
                ${wEssay.rubric.map((r) => `<div>• <strong>${esc(r.label)}</strong>：${esc(r.detail)}</div>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderExamKnowledgeTab(exam) {
    const ko = exam.knowledge_overview;
    const cov = ko.vocab_coverage || {};
    return `
      <div class="exam-inner-col">
        <div class="kpi-strip">
          <div class="kpi-mini"><div class="kpi-mini-label">全卷标准分值</div><div class="kpi-mini-val">120 <span style="font-size:12px;">分</span></div><div class="kpi-mini-sub">佛山听说 30 分 + 广东笔试 90 分</div></div>
          <div class="kpi-mini"><div class="kpi-mini-label">Unit 1 词库覆盖率</div><div class="kpi-mini-val">${cov.coverage_pct || 0}%</div><div class="kpi-mini-sub">命中 ${cov.hit_count || 0} / ${cov.unit_total || 50} 个课内规范词</div></div>
          <div class="kpi-mini"><div class="kpi-mini-label">原书课文注释覆盖</div><div class="kpi-mini-val">10 / 10</div><div class="kpi-mini-sub">8-A p.105–107 官方注释全织入</div></div>
          <div class="kpi-mini"><div class="kpi-mini-label">语法库锚点</div><div class="kpi-mini-val">${(ko.grammar_distribution || []).length} <span style="font-size:12px;">项</span></div><div class="kpi-mini-sub">主核 #47 现在完成时 + 滚动复现</div></div>
        </div>

        <div class="ops-card">
          <h3 style="margin-bottom:8px;">📐 语法库考点分布矩阵（点击直跳语法库精讲）</h3>
          <table class="clean-table">
            <thead><tr><th style="width:60px;">序号</th><th style="width:140px;">语法知识点</th><th style="width:105px;">命题定位</th><th>本卷考查题号</th><th>核心考法与红线</th></tr></thead>
            <tbody>
              ${(ko.grammar_distribution || []).map((g) => `
                <tr>
                  <td class="mono">#${String(g.seq_no).padStart(2, '0')}</td>
                  <td><button class="book-link-muted" style="font-weight:700;color:var(--primary);" data-jump-grammar="${esc(g.grammar_id)}">${esc(g.name)} →</button></td>
                  <td><span class="tag-chip ${g.role === '单元主核' ? 'ok' : 'info'}">${esc(g.role)}</span></td>
                  <td style="font-size:12px;">${esc(g.items)}</td>
                  <td style="font-size:12px;color:var(--muted-foreground);">${esc(g.weight_note)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>

        <div class="ops-card">
          <h3 style="margin-bottom:8px;">📌 8-A Unit 1 原书 10 条官方 Language notes 全覆盖映射</h3>
          <table class="clean-table">
            <thead><tr><th style="width:64px;">注释号</th><th style="width:220px;">原书核心表达 / 知识点</th><th style="width:90px;">原书页码</th><th>本卷落地位置</th></tr></thead>
            <tbody>
              ${(ko.unit_notes_coverage || []).map((n) => `
                <tr>
                  <td class="mono">#${n.note_no}</td>
                  <td style="font-weight:600;">${esc(n.expr)}</td>
                  <td class="mono">${esc(n.printed_page)}</td>
                  <td style="font-size:12px;">${esc(n.exam_locations)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>

        <div class="ops-card">
          <h3 style="margin-bottom:6px;">📚 Unit 1 规范词覆盖审计（为 B 卷补缺留痕）</h3>
          <p style="font-size:12.5px;color:var(--muted-foreground);">本套 A 卷已自然复现 Unit 1 规范词 <strong>${cov.hit_count} / ${cov.unit_total}</strong> 词（覆盖率 <strong>${cov.coverage_pct}%</strong>），另在语境中拓展 <strong>${cov.layer2_count}</strong> 个高频迁移词与热点短语。</p>
          ${(cov.missed_words || []).length ? `<div style="margin-top:8px;font-size:12px;">本卷暂未出现的 3 词（将在 <strong>B 卷</strong> 中重点覆盖）：${cov.missed_words.map((w) => `<span class="tag-chip warn" style="margin-right:4px;">${esc(w)}</span>`).join('')}</div>` : ''}
        </div>
      </div>
    `;
  }

  function renderExamVocabTab(exam) {
    const vs = exam.vocab_sheet || {};
    const l1 = vs.layer1_unit_core || [];
    const l2 = vs.layer2_context_extract || [];
    return `
      <div class="exam-inner-col">
        <div class="ops-card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-color:rgba(37,99,235,0.35);background:var(--primary-soft);">
          <div style="flex:1;min-width:260px;">
            <strong style="font-size:13.5px;color:var(--primary);">💡 为什么设计「双层试卷单词表」？</strong>
            <div style="font-size:12px;color:var(--foreground);margin-top:3px;line-height:1.6;">${esc(vs.pedagogical_note || '')}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" data-exam-export="vocab_csv">⬇️ 导出背诵词单 CSV</button>
            <button class="btn btn-sm" data-exam-export="vocab_md">📝 导出背诵 MD</button>
          </div>
        </div>

        <!-- Layer 1: Unit 1 课内复现必背词 -->
        <div class="ops-card">
          <h3 style="margin-bottom:8px;">第一层：本卷复现 8-A Unit 1 课内必背词（${l1.length} 词 · 拿分基本盘）</h3>
          <div style="overflow-x:auto;">
            <table class="clean-table">
              <thead><tr><th>单词 / 短语</th><th>UK 音标</th><th>词性</th><th>中文释义</th><th>本卷出题位置</th><th style="width:68px;">操作</th></tr></thead>
              <tbody>
                ${l1.map((w) => `
                  <tr>
                    <td><strong>${esc(w.display_word)}</strong> <span class="mono" style="font-size:10.5px;color:var(--primary);">×${w.hit_count}</span></td>
                    <td class="mono" style="font-size:11.5px;">${esc(w.phonetic_uk || '')}</td>
                    <td><span class="tag-chip muted">${esc((w.pos_canonical || []).join('/'))}</span></td>
                    <td style="font-size:12.5px;">${esc(w.primary_meaning_zh || '')}</td>
                    <td style="font-size:11.5px;color:var(--muted-foreground);">${esc((w.locations || []).join(' · '))}</td>
                    <td><button class="btn btn-sm" style="padding:2px 7px;font-size:11px;" data-open-word="${esc(w.word_id)}">词库</button></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Layer 2: 从本卷热点语境抽出的高频迁移词与短语 -->
        <div class="ops-card">
          <h3 style="margin-bottom:8px;">第二层：从本卷语境抽取的高频迁移词与热点短语（${l2.length} 词 · 考后语境精背）</h3>
          <div style="overflow-x:auto;">
            <table class="clean-table">
              <thead><tr><th>词汇 / 短语</th><th>分层</th><th>音标</th><th>中文释义</th><th>原卷语境例句与位置</th></tr></thead>
              <tbody>
                ${l2.map((w) => `
                  <tr>
                    <td>
                      <strong>${esc(w.word)}</strong>
                      ${w.word_id ? `<button class="book-link-muted" style="margin-left:4px;font-size:10.5px;color:var(--primary);" data-open-word="${esc(w.word_id)}">[词库]</button>` : ''}
                    </td>
                    <td><span class="tag-chip ${w.tier.includes('核心') ? 'ok' : w.tier.includes('热点') ? 'warn' : 'info'}">${esc(w.tier)}</span></td>
                    <td class="mono" style="font-size:11px;">${esc(w.phonetic || '')}</td>
                    <td style="font-size:12.5px;">${esc(w.meaning_zh || '')}</td>
                    <td style="font-size:12px;">
                      <div style="font-family:var(--font-serif);">${esc(w.example || '')}</div>
                      <div style="font-size:11px;color:var(--muted-foreground);">${esc(w.locations || '')}</div>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function renderMockExamStudio(exam) {
    const shell = document.getElementById('bookExamView');
    if (!shell || !exam) return;
    const tab = state.examStudioTab || 'paper';

    let bodyHtml = '';
    if (tab === 'paper') bodyHtml = renderExamPaperTab(exam);
    else if (tab === 'tts') bodyHtml = renderExamTtsTab(exam);
    else if (tab === 'answers') bodyHtml = renderExamAnswersTab(exam);
    else if (tab === 'knowledge') bodyHtml = renderExamKnowledgeTab(exam);
    else bodyHtml = renderExamVocabTab(exam);

    shell.innerHTML = `
      <div class="exam-studio-topbar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;">
          <button class="btn btn-sm" id="btnExamBackShelf">← 返回书库 · 模拟卷</button>
          <strong style="font-size:13.5px;">${esc(exam.title)}</strong>
          <span class="tag-chip ok">${exam.total_score} 分</span>
          <span class="tag-chip info">${esc(exam.unit_label)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          ${tab === 'paper' ? `<button class="unit-toggle-pill ${state.examShowInlineAnswers ? 'active' : ''}" data-exam-toggle-ans="1">👁️ ${state.examShowInlineAnswers ? '隐藏卷内答案' : '卷内显示答案'}</button>` : ''}
          <button class="btn btn-sm" data-exam-print="1">🖨️ 打印试卷</button>
          <button class="btn btn-sm" data-exam-export="full_md">📝 导出全套 MD</button>
          <a class="btn btn-sm" href="./data/db/exams/${esc(exam.paper_id)}.json" download>⬇️ JSON</a>
        </div>
      </div>

      <div class="exam-tab-bar">
        <div class="exam-tabs">
          <button class="exam-tab-btn ${tab === 'paper' ? 'active' : ''}" data-exam-tab="paper">📄 试卷正文 (120分)</button>
          <button class="exam-tab-btn ${tab === 'tts' ? 'active' : ''}" data-exam-tab="tts">🎧 听力原文 & TTS</button>
          <button class="exam-tab-btn ${tab === 'answers' ? 'active' : ''}" data-exam-tab="answers">✅ 答案与四库解析</button>
          <button class="exam-tab-btn ${tab === 'knowledge' ? 'active' : ''}" data-exam-tab="knowledge">🧭 知识点总览</button>
          <button class="exam-tab-btn ${tab === 'vocab' ? 'active' : ''}" data-exam-tab="vocab">📚 双层试卷单词表</button>
        </div>
        <div style="font-size:11.5px;color:var(--muted-foreground);">归档位置：书库 → 模拟卷 · 已写入 SQLite <code>exam_papers</code></div>
      </div>

      <div class="exam-studio-body">${bodyHtml}</div>
    `;

    const backBtn = document.getElementById('btnExamBackShelf');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        stopExamTts();
        state.activeExamId = null;
        state.bookShelfTab = 'exams';
        renderBooksView();
      });
    }
  }

  function exportMockExamMarkdown(exam) {
    const out = [
      `# ${exam.title}`,
      `> ${exam.subtitle} | ${exam.region_standard} | ${exam.difficulty_label}`,
      '',
      `## Part I · 佛山市中考英语听说考试（30 分）`,
      '',
    ];
    const tracks = collectExamTtsTracks(exam);
    for (const tr of tracks) {
      out.push(`### ${tr.section_no} · ${tr.title}`, '');
      tr.lines.forEach((ln) => out.push(`- **${ln.speaker}**: ${ln.text}`));
      out.push('');
    }
    const wr = exam.parts.written;
    out.push(`## ${wr.title}`, '');
    const wGram = wr.sections[0];
    out.push(`### 一、${wGram.title}`, `**${wGram.passage_title}**`, '', ...wGram.passage_paragraphs, '');
    wGram.questions.forEach((q) => out.push(`${q.num}. A. ${q.options.A}  B. ${q.options.B}  C. ${q.options.C}  *(答案: ${q.answer} · ${q.grammar_label})*`));
    out.push('');

    const wCloze = wr.sections[1];
    out.push(`### 二、${wCloze.title}`, `**${wCloze.passage_title}**`, '', ...wCloze.passage_paragraphs, '');
    wCloze.questions.forEach((q) => out.push(`${q.num}. A. ${q.options.A}  B. ${q.options.B}  C. ${q.options.C}  D. ${q.options.D}  *(答案: ${q.answer})*`));
    out.push('');

    const wReadA = wr.sections[2];
    out.push(`### 三、A 篇 · ${wReadA.poster.heading}`, wReadA.poster.date_place, '');
    wReadA.poster.cards.forEach((c) => out.push(`- **${c.name}** (${c.time}, ${c.place}, ${c.seats}): ${c.detail}`));
    out.push('');
    wReadA.questions.forEach((q) => out.push(`${q.num}. ${q.stem} *(答案: ${q.answer})*`));
    out.push('');

    const wReadB = wr.sections[3];
    out.push(`### 三、B 篇 · ${wReadB.passage_title}`, '', ...wReadB.passage_paragraphs, '');
    wReadB.questions.forEach((q) => out.push(`${q.num}. ${q.stem} *(答案: ${q.answer})*`));
    out.push('');

    const wReadC = wr.sections[4];
    out.push(`### 三、C 篇 · 配对阅读`, '');
    wReadC.left_items.forEach((l) => out.push(`- **${l.num}**. ${l.text} *(匹配: ${l.answer})*`));
    wReadC.right_items.forEach((r) => out.push(`- **${r.label}. ${r.title}**: ${r.text}`));
    out.push('');

    const wWC = wr.sections[5];
    out.push(`### 四、短文填空（12选10）`, `方框词：${wWC.word_box.join(' | ')}`, '', wWC.passage_text, '');
    wWC.questions.forEach((q) => out.push(`- ${q.num}. **${q.answer}** (${q.base_word} · ${q.change_type}) — ${q.explanation}`));
    out.push('');

    const wAQ = wr.sections[6];
    out.push(`### 五、A. 回答问题 · ${wAQ.passage_title}`, '', ...wAQ.passage_paragraphs, '');
    wAQ.questions.forEach((q) => out.push(`${q.num}. ${q.stem}\n   - 参考答案：${q.answer}`));
    out.push('');

    const wEs = wr.sections[7];
    out.push(`### 五、B. 书面表达`, wEs.instruction, '', '**一档范文：**', '', wEs.model_essay, '');

    out.push(`## 双层试卷单词表`, '');
    out.push(`### 第一层：8-A Unit 1 课内复现词 (${(exam.vocab_sheet.layer1_unit_core || []).length}词)`);
    (exam.vocab_sheet.layer1_unit_core || []).forEach((w) => {
      out.push(`- **${w.display_word}** ${w.phonetic_uk || ''} (${(w.pos_canonical || []).join('/')}) ${w.primary_meaning_zh} — *${(w.locations || []).join(' / ')}*`);
    });
    out.push('', `### 第二层：本卷语境抽词与热点短语 (${(exam.vocab_sheet.layer2_context_extract || []).length}词)`);
    (exam.vocab_sheet.layer2_context_extract || []).forEach((w) => {
      out.push(`- **${w.word}** ${w.phonetic || ''} [${w.tier}] ${w.meaning_zh} — *${w.example}*`);
    });

    downloadBlob(out.join('\n'), `${exam.paper_id}-full.md`, 'text/markdown;charset=utf-8');
    showToast('已导出完整 120 分试卷 + TTS 脚本 + 解析 + 单词表 Markdown');
  }

  function exportExamVocabSheet(exam, fmt) {
    const l1 = exam.vocab_sheet.layer1_unit_core || [];
    const l2 = exam.vocab_sheet.layer2_context_extract || [];
    if (fmt === 'csv') {
      const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [['分层', '单词/短语', 'UK音标', '词性', '中文释义', '本卷出题位置', '原卷例句'].join(',')];
      l1.forEach((w) => lines.push(['第一层·Unit1必背复现', w.display_word, w.phonetic_uk || '', (w.pos_canonical || []).join('/'), w.primary_meaning_zh || '', (w.locations || []).join(' / '), ''].map(cell).join(',')));
      l2.forEach((w) => lines.push([`第二层·${w.tier}`, w.word, w.phonetic || '', w.pos || '', w.meaning_zh || '', w.locations || '', w.example || ''].map(cell).join(',')));
      downloadBlob('\uFEFF' + lines.join('\n'), `${exam.paper_id}-vocab.csv`, 'text/csv;charset=utf-8');
      showToast(`已导出双层背诵词单 CSV（共 ${l1.length + l2.length} 词）`);
    } else {
      const out = [
        `# ${exam.title} · 双层背诵单词表`,
        '',
        `## 第一层：8-A Unit 1 课内复现词（${l1.length} 词）`,
        ...l1.map((w, i) => `${i + 1}. **${w.display_word}** \`${w.phonetic_uk || ''}\` (${(w.pos_canonical || []).join('/')}) ${w.primary_meaning_zh} · [${(w.locations || []).join(' / ')}]`),
        '',
        `## 第二层：本卷高频迁移词与热点短语（${l2.length} 词）`,
        ...l2.map((w, i) => `${i + 1}. **${w.word}** \`${w.phonetic || ''}\` [${w.tier}] ${w.meaning_zh}\n   > ${w.example}`),
      ];
      downloadBlob(out.join('\n'), `${exam.paper_id}-vocab.md`, 'text/markdown;charset=utf-8');
      showToast(`已导出双层背诵词单 Markdown（共 ${l1.length + l2.length} 词）`);
    }
  }

  // ==================== VIEW 3: 中考语法库 (60条课标骨架 + 8-A原书精提取 + 备课精修) ====================
  function getGrammarByNode(all, node) {
    if (node === 'all') return all;
    if (node === 'tier:textbook_extracted') return all.filter((g) => g.source_tier === 'textbook_extracted');
    if (node === 'has_book_ref') return all.filter((g) => (g.textbook_refs || []).length > 0);
    if (node === 'edited') return all.filter((g) => g._edited);
    if (node.startsWith('cat:')) {
      const c = node.slice(4);
      return all.filter((g) => g.major_category === c);
    }
    if (node.startsWith('lvl:')) {
      const l = node.slice(4);
      return all.filter((g) => g.curriculum_level === l);
    }
    return all;
  }

  function getGrammarFilteredList() {
    const all = getAllGrammar();
    let list = getGrammarByNode(all, state.grammarNode);
    const q = (state.grammarSearch || '').trim().toLowerCase();
    if (q) {
      list = list.filter((g) => {
        const hay = [
          `#${g.seq_no}`,
          g.grammar_id,
          g.major_category,
          g.sub_category,
          g.name,
          g.structure_formula,
          g.textbook_units_label,
          (g.signal_words || []).join(' '),
          (g.core_rules || []).join(' '),
          g.prep_notes || '',
        ].join(' ').toLowerCase();
        return hay.includes(q);
      });
    }
    return list;
  }

  function jumpToBookFromGrammar(bookId, filePage) {
    if (!bookId) return;
    switchView('books');
    openBookReader(bookId, Number(filePage || 1));
  }

  function exportGrammar(fmt) {
    const list = getAllGrammar().map(({ _edited, ...rest }) => rest);
    if (fmt === 'json') {
      downloadBlob(
        JSON.stringify(
          { schema_version: '1.0.0', exported_at: new Date().toISOString(), count: list.length, grammar_points: list },
          null,
          2
        ),
        `zhongkao_grammar_${list.length}.json`,
        'application/json;charset=utf-8'
      );
      showToast(`已导出 ${list.length} 条语法 JSON`);
      return;
    }

    // 3-band Excel/Feishu layout: Index/Progress -> Quick Formula/Signals -> Deep Teaching Content -> Provenance
    const headers = [
      '序号', '大类', '分类', '知识点', '课标要求', '教材对应课次', '内容来源等级',
      '结构公式', '标志词与高频搭配', '中考高频题型',
      '核心讲解', '句型与变形对照表', '例句与中文', '易错提醒', '备课精修笔记',
      '备注', '课标印刷页', '适用学段', '来源', '来源链接', 'grammar_id'
    ];
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.map(cell).join(',')];
    list.forEach((g) => {
      const rulesTxt = (g.core_rules || []).map((r, i) => `${i + 1}. ${r}`).join('\n');
      let tableTxt = '';
      if (g.rule_table && g.rule_table.rows) {
        const headerLine = (g.rule_table.headers || []).join(' | ');
        const rowsFmt = g.rule_table.rows.map((r) => r.join(' | ').replace(/\n/g, ' / ')).join('\n');
        tableTxt = `【${g.rule_table.caption || '对照表'}】\n${headerLine}\n${rowsFmt}`;
      }
      const exTxt = (g.examples || [])
        .map((ex, i) => `${i + 1}. ${ex.en} ${ex.zh}${ex.origin ? `（${ex.origin}）` : ''}`)
        .join('\n');
      const trapTxt = (g.exam_traps || []).map((t, i) => `${i + 1}. ${t}`).join('\n');
      lines.push(
        [
          `#${String(g.seq_no).padStart(2, '0')}`,
          g.major_category,
          g.sub_category,
          g.name,
          g.curriculum_level,
          g.textbook_units_label,
          g.source_tier_label,
          g.structure_formula,
          (g.signal_words || []).join('；'),
          (g.exam_qtypes || []).join('、'),
          rulesTxt,
          tableTxt,
          exTxt,
          trapTxt,
          g.prep_notes || '',
          g.remarks,
          g.curriculum_page,
          g.grade_band,
          g.source_name,
          g.source_url,
          g.grammar_id,
        ].map(cell).join(',')
      );
    });
    downloadBlob('\uFEFF' + lines.join('\n'), `zhongkao_grammar_60_complete.csv`, 'text/csv;charset=utf-8');
    showToast(`已导出完整 ${list.length} 条中考语法 CSV（三段式排版）`);
  }

  function renderGrammarRuleTableHtml(g) {
    if (!g.rule_table || !g.rule_table.rows || !g.rule_table.rows.length) return '';
    return `
      <div style="font-size:11.5px;font-weight:600;color:var(--muted-foreground);margin-top:2px;">${esc(g.rule_table.caption || '')}</div>
      <div class="gram-table-wrap">
        <table class="clean-table" style="font-size:12px;">
          <thead><tr>${g.rule_table.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>
            ${g.rule_table.rows.map((row) => `<tr>${row.map((c) => `<td style="white-space:pre-line;">${esc(c)}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function renderGrammarExpandPanelHtml(g) {
    const bookBtns = (g.textbook_refs || []).length
      ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
           <span style="font-size:11.5px;font-weight:600;color:var(--muted-foreground);">📖 书库原页直达：</span>
           ${g.textbook_refs.map((r) => `
             <button class="btn btn-ok btn-sm" data-gbook-jump="${esc(r.book_id)}" data-gbook-page="${r.file_page}">
               ${esc(r.unit_label)} (${esc(r.printed_pages)}) →
             </button>`).join('')}
         </div>`
      : '';

    return `
      <div class="gram-expand-panel">
        ${bookBtns}
        <div class="gram-expand-grid">
          <div class="gram-expand-col">
            <div class="gram-card">
              <h4 class="gram-card-title">1. 核心规则拆解 <span class="mono" style="font-size:10.5px;font-weight:500;color:var(--muted-foreground);">${esc(g.grammar_id)}</span></h4>
              <ol class="gram-rule-list">
                ${(g.core_rules || []).map((r) => `<li>${esc(r)}</li>`).join('')}
              </ol>
            </div>
            <div class="gram-card">
              <h4 class="gram-card-title">2. 结构公式与句型 / 变形对照</h4>
              <div class="gram-formula-bar">${esc(g.structure_formula || '')}</div>
              ${renderGrammarRuleTableHtml(g)}
            </div>
          </div>

          <div class="gram-expand-col">
            <div class="gram-card">
              <h4 class="gram-card-title">3. 典型例句（中英对照）</h4>
              <div class="gram-example-list">
                ${(g.examples || []).map((ex) => `
                  <div class="gram-example-item">
                    <div class="gram-example-en">${esc(ex.en)}</div>
                    <div class="gram-example-zh">
                      <span>${esc(ex.zh)}</span>
                      ${ex.origin ? `<span class="tag-chip ${ex.origin.includes('8-A') ? 'ok' : 'muted'}">${esc(ex.origin)}</span>` : ''}
                    </div>
                  </div>`).join('')}
              </div>
            </div>

            <div class="gram-trap-box">
              <h4 class="gram-card-title">
                <span>4. 广东中考高频考点 & 易错避坑</span>
                <span style="display:flex;gap:4px;flex-wrap:wrap;">
                  ${(g.exam_qtypes || []).map((qt) => `<span class="tag-chip muted">${esc(qt)}</span>`).join('')}
                </span>
              </h4>
              <ol class="gram-trap-list">
                ${(g.exam_traps || []).map((t) => `<li>${esc(t)}</li>`).join('')}
              </ol>
            </div>

            <div class="gram-card">
              <h4 class="gram-card-title">5. 标志词 · 备课笔记 · 课标溯源</h4>
              ${(g.signal_words || []).length ? `<div class="gram-signal-wrap">${g.signal_words.map((s) => `<span class="gram-signal-chip">${esc(s)}</span>`).join('')}</div>` : ''}
              ${g.prep_notes ? `<div style="padding:7px 10px;border-radius:8px;background:var(--primary-soft);border:1px solid rgba(37,99,235,0.2);font-size:12px;white-space:pre-line;"><strong>我的备课精修笔记：</strong>\n${esc(g.prep_notes)}</div>` : ''}
              <div style="font-size:11.5px;color:var(--muted-foreground);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span>${esc(g.source_name)}（p.${esc(g.curriculum_page)}）${g.source_url ? ` · <a href="${esc(g.source_url)}" target="_blank" rel="noopener">查看课标 PDF →</a>` : ''}</span>
                <button class="btn btn-sm" data-gedit="${esc(g.grammar_id)}">✏️ 备课精修</button>
              </div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderGrammarView() {
    const all = getAllGrammar();
    if (!all.length) return;

    const treeGroups = [
      {
        title: '教材与备课视图',
        items: [
          { id: 'all', label: '全部中考语法', cnt: all.length },
          { id: 'tier:textbook_extracted', label: '8-A 原书精提取', dot: 'ok', cnt: getGrammarByNode(all, 'tier:textbook_extracted').length },
          { id: 'has_book_ref', label: '已挂接 8-A 页码', cnt: getGrammarByNode(all, 'has_book_ref').length },
          { id: 'edited', label: '已备课精修', cnt: getGrammarByNode(all, 'edited').length },
        ],
      },
      {
        title: '按课标大类',
        items: [
          { id: 'cat:词类', label: '词类', cnt: getGrammarByNode(all, 'cat:词类').length },
          { id: 'cat:构词法', label: '构词法', cnt: getGrammarByNode(all, 'cat:构词法').length },
          { id: 'cat:句法', label: '句法', cnt: getGrammarByNode(all, 'cat:句法').length },
        ],
      },
      {
        title: '按课标要求',
        items: [
          { id: 'lvl:掌握', label: '掌握（必考核心）', cnt: getGrammarByNode(all, 'lvl:掌握').length },
          { id: 'lvl:仅理解', label: '仅理解', cnt: getGrammarByNode(all, 'lvl:仅理解').length },
          { id: 'lvl:辨认理解', label: '辨认理解', cnt: getGrammarByNode(all, 'lvl:辨认理解').length },
        ],
      },
    ];

    document.getElementById('grammarDirSidebar').innerHTML = treeGroups.map((grp) => `
      <div class="dir-group">
        <div class="dir-group-head"><span>${esc(grp.title)}</span></div>
        <div class="dir-items">
          ${grp.items.map((it) => `
            <button class="dir-btn ${state.grammarNode === it.id ? 'active' : ''}" data-gnode="${esc(it.id)}">
              <span style="display:flex;align-items:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${it.dot && it.cnt > 0 && state.grammarNode !== it.id ? `<span class="${it.dot}-dot"></span>` : ''}
                ${esc(it.label)}
              </span>
              <span class="cnt">${it.cnt}</span>
            </button>`).join('')}
        </div>
      </div>`).join('');

    const filtered = getGrammarFilteredList();
    const isTable = state.grammarViewMode === 'table';

    document.getElementById('btnGramModeTable').classList.toggle('active', isTable);
    document.getElementById('btnGramModeCard').classList.toggle('active', !isTable);
    document.getElementById('grammarTablePane').classList.toggle('hidden', !isTable);
    document.getElementById('grammarCardPane').classList.toggle('hidden', isTable);

    const collapseBtn = document.getElementById('btnGramCollapseAll');
    if (collapseBtn) {
      collapseBtn.classList.toggle('hidden', !isTable || state.grammarExpandedIds.size === 0);
      collapseBtn.textContent = `收起已展开 (${state.grammarExpandedIds.size})`;
    }

    if (isTable) {
      const tbody = document.getElementById('grammarTableBody');
      if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:36px;color:var(--muted-foreground);">当前筛选或搜索条件下无匹配知识点</td></tr>`;
      } else {
        tbody.innerHTML = filtered.map((g) => {
          const isExp = state.grammarExpandedIds.has(g.grammar_id);
          const sigs = g.signal_words || [];
          const sigPreview = sigs.slice(0, 2).map((s) => `<span class="gram-sig-mini" title="${esc(s)}">${esc(s)}</span>`).join('') +
            (sigs.length > 2 ? `<span class="gram-sig-mini">+${sigs.length - 2}</span>` : '');

          let badge = '';
          if (g.source_tier === 'textbook_extracted') badge = `<span class="gram-mini-badge">8-A精提</span>`;
          else if ((g.textbook_refs || []).length) badge = `<span class="gram-mini-badge xref">8-A关联</span>`;

          const primaryRef = (g.textbook_refs || []).find((r) => r.ref_role === 'grammar_guide') || (g.textbook_refs || [])[0];
          const refCell = primaryRef
            ? `<button class="tag-chip ${g.source_tier === 'textbook_extracted' ? 'ok' : 'info'}" style="cursor:pointer;" data-gbook-jump="${esc(primaryRef.book_id)}" data-gbook-page="${primaryRef.file_page}" title="直跳书库 ${esc(primaryRef.unit_label)}">📖 ${esc(primaryRef.volume_code)} ${esc(primaryRef.printed_pages)} ↗</button>`
            : `<span style="font-size:11.5px;color:var(--muted-foreground);">${esc(g.textbook_units_label || '待回填')}</span>`;

          const mainRow = `
            <tr class="gram-row ${isExp ? 'expanded' : ''}" data-gtoggle="${esc(g.grammar_id)}">
              <td class="mono" style="white-space:nowrap;">
                <span class="gram-caret">▸</span>#${String(g.seq_no).padStart(2, '0')}
              </td>
              <td style="font-size:12px;color:var(--muted-foreground);">
                <div>${esc(g.major_category)} · ${esc(g.sub_category)}</div>
                <div style="font-size:10.5px;opacity:0.8;">${esc(g.curriculum_level)}</div>
              </td>
              <td>
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                  <strong style="font-size:12.5px;">${esc(g.name)}</strong>
                  ${badge}
                  ${g._edited ? '<span style="color:var(--primary);font-size:11px;" title="已备课精修">●</span>' : ''}
                </div>
              </td>
              <td><div class="gram-formula-cell" title="${esc(g.structure_formula || '')}">${esc(g.structure_formula || '')}</div></td>
              <td><div class="gram-sig-cell">${sigPreview}</div></td>
              <td>${refCell}</td>
              <td style="white-space:nowrap;">
                <button class="btn btn-sm" data-gtoggle="${esc(g.grammar_id)}">${isExp ? '收起' : '展开'}</button>
                <button class="btn btn-sm" data-gedit="${esc(g.grammar_id)}" title="备课精修">✏️</button>
              </td>
            </tr>`;

          if (!isExp) return mainRow;
          return mainRow + `<tr class="gram-expand-row"><td colspan="7">${renderGrammarExpandPanelHtml(g)}</td></tr>`;
        }).join('');
      }
      document.getElementById('grammarTableFooterLeft').textContent = `当前显示 ${filtered.length} / ${all.length} 条中考语法（1 知识点 1 行）`;
      return;
    }

    // Mode B: Card Reading Mode
    if (filtered.length && !filtered.some((g) => g.grammar_id === state.grammarSelectedId)) {
      state.grammarSelectedId = filtered[0].grammar_id;
    }

    const listBody = document.getElementById('grammarListBody');
    if (!filtered.length) {
      listBody.innerHTML = `<div style="padding:28px 12px;text-align:center;color:var(--muted-foreground);font-size:12px;">当前筛选下无匹配知识点</div>`;
      document.getElementById('grammarDetailStage').innerHTML = `<div style="padding:40px;text-align:center;color:var(--muted-foreground);">请调整左侧分类或搜索关键词</div>`;
      return;
    }

    listBody.innerHTML = filtered.map((g) => {
      const isAct = g.grammar_id === state.grammarSelectedId;
      let badge = '';
      if (g.source_tier === 'textbook_extracted') badge = `<span class="gram-mini-badge">8-A精提</span>`;
      else if ((g.textbook_refs || []).length) badge = `<span class="gram-mini-badge xref">8-A关联</span>`;
      return `
        <button class="gram-item-btn ${isAct ? 'active' : ''}" data-gsel="${esc(g.grammar_id)}">
          <div class="gram-item-top">
            <span class="gram-item-name"><span class="mono" style="opacity:0.6;margin-right:4px;">#${String(g.seq_no).padStart(2, '0')}</span>${esc(g.name)}${g._edited ? ' <span style="color:var(--primary);">●</span>' : ''}</span>
            ${badge}
          </div>
          <div class="gram-item-sub">
            <span>${esc(g.major_category)} · ${esc(g.sub_category)}</span>
            <span>${esc(g.curriculum_level)}</span>
          </div>
        </button>`;
    }).join('');

    const g = filtered.find((x) => x.grammar_id === state.grammarSelectedId) || filtered[0];
    const tierChipCls = g.source_tier === 'textbook_extracted' ? 'ok' : (g.source_tier === 'textbook_crossref' ? 'info' : 'muted');
    const lvlChipCls = g.curriculum_level === '掌握' ? 'info' : 'muted';

    const bookRefsHtml = (g.textbook_refs || []).length
      ? `<div class="gram-book-bar">
           <span style="font-size:11.5px;font-weight:600;color:var(--muted-foreground);">📖 书库原页直达：</span>
           ${g.textbook_refs.map((r) => `
             <button class="btn btn-ok btn-sm" data-gbook-jump="${esc(r.book_id)}" data-gbook-page="${r.file_page}">
               ${esc(r.unit_label)} (${esc(r.printed_pages)}) →
             </button>`).join('')}
         </div>`
      : `<div class="gram-book-bar">
           <span style="font-size:11.5px;color:var(--muted-foreground);">📚 教材对应课次：<strong>${esc(g.textbook_units_label || '待对应册次上架后自动回填')}</strong></span>
         </div>`;

    document.getElementById('grammarDetailStage').innerHTML = `
      <div class="gram-detail-inner">
        <div class="gram-header-card">
          <div class="gram-header-top">
            <div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="mono" style="font-size:11.5px;color:var(--muted-foreground);">#${String(g.seq_no).padStart(2, '0')} / 60 · ${esc(g.major_category)} / ${esc(g.sub_category)}</span>
                <span class="tag-chip ${lvlChipCls}">${esc(g.curriculum_level)}</span>
                <span class="tag-chip ${tierChipCls}">${esc(g.source_tier_label)}</span>
                ${g._edited ? `<span class="tag-chip warn">已备课精修</span>` : ''}
              </div>
              <h2 class="gram-title">${esc(g.name)}</h2>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <button class="btn btn-sm" data-gedit="${esc(g.grammar_id)}">✏️ 备课精修</button>
            </div>
          </div>
          ${bookRefsHtml}
        </div>

        <div class="gram-card">
          <h3 class="gram-card-title">1. 核心规则拆解 <span class="mono" style="font-size:11px;font-weight:500;color:var(--muted-foreground);">${esc(g.grammar_id)}</span></h3>
          <ol class="gram-rule-list">
            ${(g.core_rules || []).map((r) => `<li>${esc(r)}</li>`).join('')}
          </ol>
        </div>

        <div class="gram-card">
          <h3 class="gram-card-title">2. 结构公式与句型 / 变形对照</h3>
          <div class="gram-formula-bar">${esc(g.structure_formula || '')}</div>
          ${renderGrammarRuleTableHtml(g)}
        </div>

        ${(g.signal_words || []).length ? `
          <div class="gram-card">
            <h3 class="gram-card-title">3. 标志词与高频搭配清单</h3>
            <div class="gram-signal-wrap">
              ${g.signal_words.map((s) => `<span class="gram-signal-chip">${esc(s)}</span>`).join('')}
            </div>
          </div>` : ''}

        <div class="gram-card">
          <h3 class="gram-card-title">4. 典型例句（中英对照）</h3>
          <div class="gram-example-list">
            ${(g.examples || []).map((ex) => `
              <div class="gram-example-item">
                <div class="gram-example-en">${esc(ex.en)}</div>
                <div class="gram-example-zh">
                  <span>${esc(ex.zh)}</span>
                  ${ex.origin ? `<span class="tag-chip ${ex.origin.includes('8-A') ? 'ok' : 'muted'}">${esc(ex.origin)}</span>` : ''}
                </div>
              </div>`).join('')}
          </div>
        </div>

        <div class="gram-trap-box">
          <h3 class="gram-card-title">
            <span>5. 广东中考高频考点 & 易错避坑</span>
            <span style="display:flex;gap:4px;flex-wrap:wrap;">
              ${(g.exam_qtypes || []).map((qt) => `<span class="tag-chip muted">${esc(qt)}</span>`).join('')}
            </span>
          </h3>
          <ol class="gram-trap-list">
            ${(g.exam_traps || []).map((t) => `<li>${esc(t)}</li>`).join('')}
          </ol>
        </div>

        <div class="gram-card">
          <h3 class="gram-card-title">6. 备课备注与课标溯源</h3>
          ${g.prep_notes ? `<div style="padding:8px 11px;border-radius:8px;background:var(--primary-soft);border:1px solid rgba(37,99,235,0.2);font-size:12.5px;white-space:pre-line;"><strong>我的备课精修笔记：</strong>\n${esc(g.prep_notes)}</div>` : ''}
          <div style="font-size:12px;color:var(--muted-foreground);display:flex;flex-direction:column;gap:4px;">
            <div><strong>教材定位：</strong>${esc(g.textbook_units_label || '—')}</div>
            <div><strong>说明备注：</strong>${esc(g.remarks || '—')}</div>
            <div>
              <strong>课标依据：</strong>${esc(g.source_name)}（印刷页 p.${esc(g.curriculum_page)} · ${esc(g.grade_band)}）
              ${g.source_url ? ` · <a href="${esc(g.source_url)}" target="_blank" rel="noopener">查看 2022 课标 PDF 原页 →</a>` : ''}
            </div>
          </div>
        </div>
      </div>`;
  }

  function openGrammarDrawer(grammarId) {
    const base = state.grammarBase.find((x) => x.grammar_id === grammarId);
    if (!base) return;
    const g = getMergedGrammar(base);

    document.getElementById('drawerTitle').textContent = `备课精修 · #${String(g.seq_no).padStart(2, '0')} ${g.name}`;
    document.getElementById('drawerSub').textContent = `${g.grammar_id} · ${g.major_category} / ${g.sub_category}`;
    document.getElementById('drawerBody').innerHTML = `
      <div class="field">
        <label for="dgUnits">教材对应课次（可随 7A/7B/8B/9A 进度随时补充）</label>
        <input id="dgUnits" class="input" type="text" value="${esc(g.textbook_units_label || '')}" />
      </div>
      <div class="field">
        <label for="dgFormula">结构公式</label>
        <input id="dgFormula" class="input mono" type="text" value="${esc(g.structure_formula || '')}" />
      </div>
      <div class="field">
        <label for="dgRules">核心规则拆解（每行一条）</label>
        <textarea id="dgRules" class="textarea" style="min-height:110px;">${esc((g.core_rules || []).join('\n'))}</textarea>
      </div>
      <div class="field">
        <label for="dgSignals">标志词与高频搭配（用中文分号 ； 或逗号分隔）</label>
        <input id="dgSignals" class="input" type="text" value="${esc((g.signal_words || []).join('；'))}" />
      </div>
      <div class="field">
        <label for="dgTraps">广东中考易错避坑（每行一条）</label>
        <textarea id="dgTraps" class="textarea" style="min-height:86px;">${esc((g.exam_traps || []).join('\n'))}</textarea>
      </div>
      <div class="field">
        <label for="dgPrepNotes">我的备课精修笔记（课堂导入/板书/真题补充）</label>
        <textarea id="dgPrepNotes" class="textarea" style="min-height:80px;" placeholder="按你的备课进度随时记录补充例题、易错变式或板书设计...">${esc(g.prep_notes || '')}</textarea>
      </div>
    `;
    document.getElementById('drawerFoot').innerHTML = `
      ${g._edited ? `<button id="btnDgRevert" class="btn btn-sm">恢复默认</button>` : '<span></span>'}
      <button id="btnDgSave" class="btn btn-primary btn-sm">保存备课修订</button>
    `;
    document.getElementById('drawerBackdrop').classList.add('open');

    document.getElementById('btnDgSave').addEventListener('click', () => {
      const nextRules = document.getElementById('dgRules').value.split('\n').map((s) => s.trim()).filter(Boolean);
      const nextSignals = document.getElementById('dgSignals').value.split(/[；;,，]+/).map((s) => s.trim()).filter(Boolean);
      const nextTraps = document.getElementById('dgTraps').value.split('\n').map((s) => s.trim()).filter(Boolean);
      state.edits.grammar[g.grammar_id] = {
        textbook_units_label: document.getElementById('dgUnits').value.trim(),
        structure_formula: document.getElementById('dgFormula').value.trim() || base.structure_formula,
        core_rules: nextRules.length ? nextRules : base.core_rules,
        signal_words: nextSignals,
        exam_traps: nextTraps.length ? nextTraps : base.exam_traps,
        prep_notes: document.getElementById('dgPrepNotes').value.trim(),
      };
      pushLog('语法备课精修', 1, `#${g.seq_no} ${g.name}`);
      saveEdits();
      closeDrawer();
      renderGrammarView();
      showToast(`已保存「${g.name}」的备课精修`);
    });
    const rev = document.getElementById('btnDgRevert');
    if (rev) {
      rev.addEventListener('click', () => {
        delete state.edits.grammar[g.grammar_id];
        pushLog('恢复语法默认', 1, g.grammar_id);
        saveEdits();
        closeDrawer();
        renderGrammarView();
        showToast('已恢复默认语法内容');
      });
    }
  }

  // ==================== VIEW 4: 中考规范词库 ====================
  function getVocabBaseByNode(all, node) {
    if (node === 'junior_core') return all.filter((w) => w.in_junior_core && w.qa_status !== 'excluded');
    if (node === 'all') return all;
    if (node.startsWith('vol:')) {
      const v = node.slice(4);
      return all.filter((w) => (w.volumes || []).includes(v));
    }
    if (node.startsWith('flag:')) {
      const f = node.slice(5);
      return all.filter((w) => (w.qa_flags || []).includes(f));
    }
    if (node.startsWith('qa:')) {
      const s = node.slice(3);
      return all.filter((w) => w.qa_status === s);
    }
    return all;
  }

  function renderVocabView() {
    const all = getAllVocab();

    const treeGroups = [
      {
        title: '词库范围',
        items: [
          { id: 'junior_core', label: '初中核心词', cnt: getVocabBaseByNode(all, 'junior_core').length },
          { id: 'all', label: '全部义务教育', cnt: all.length },
        ],
      },
      {
        title: '按教材册次',
        items: [
          { id: 'vol:7-A', label: '7-A 七上', cnt: getVocabBaseByNode(all, 'vol:7-A').length },
          { id: 'vol:7-B', label: '7-B 七下', cnt: getVocabBaseByNode(all, 'vol:7-B').length },
          { id: 'vol:8-A', label: '8-A 八上', cnt: getVocabBaseByNode(all, 'vol:8-A').length },
          { id: 'vol:义务教育主词表', label: '义务教育主词表', cnt: getVocabBaseByNode(all, 'vol:义务教育主词表').length },
        ],
      },
      {
        title: '数据清洗筛查',
        items: [
          { id: 'flag:ocr_unit_anomaly', label: '单元 OCR 异常', dot: 'err', cnt: getVocabBaseByNode(all, 'flag:ocr_unit_anomaly').length },
          { id: 'flag:missing_stage', label: '待补学段标签', dot: 'warn', cnt: getVocabBaseByNode(all, 'flag:missing_stage').length },
          { id: 'flag:phonetic_backfilled_cambridge', label: 'Cambridge 补全音标', cnt: getVocabBaseByNode(all, 'flag:phonetic_backfilled_cambridge').length },
          { id: 'qa:auto_fixed', label: '已自动清洗', cnt: getVocabBaseByNode(all, 'qa:auto_fixed').length },
          { id: 'qa:verified', label: '已人工核验', cnt: getVocabBaseByNode(all, 'qa:verified').length },
          { id: 'qa:excluded', label: '已排除出库', cnt: getVocabBaseByNode(all, 'qa:excluded').length },
        ],
      },
    ];

    document.getElementById('vocabDirSidebar').innerHTML = treeGroups.map((g) => `
      <div class="dir-group">
        <div class="dir-group-head"><span>${esc(g.title)}</span></div>
        <div class="dir-items">
          ${g.items.map((it) => `
            <button class="dir-btn ${state.vocabNode === it.id ? 'active' : ''}" data-vnode="${esc(it.id)}">
              <span style="display:flex;align-items:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${it.dot && it.cnt > 0 && state.vocabNode !== it.id ? `<span class="${it.dot}-dot"></span>` : ''}
                ${esc(it.label)}
              </span>
              <span class="cnt">${it.cnt}</span>
            </button>`).join('')}
        </div>
      </div>`).join('');

    // Unit strip when viewing 7-A / 7-B / 8-A
    const unitStrip = document.getElementById('vocabUnitStrip');
    const isTextbookVol = ['vol:7-A', 'vol:7-B', 'vol:8-A'].includes(state.vocabNode);
    let nodeList = getVocabBaseByNode(all, state.vocabNode);

    if (isTextbookVol) {
      const volName = state.vocabNode.slice(4);
      const unitsSet = new Set();
      nodeList.forEach((w) => (w.units_clean || []).forEach((u) => { if (u.startsWith(volName + ' ')) unitsSet.add(u); }));
      const units = Array.from(unitsSet).sort();
      unitStrip.classList.remove('hidden');
      unitStrip.innerHTML = [
        `<button class="unit-pill ${state.vocabUnit === 'all' ? 'active' : ''}" data-vunit="all">全部单元 (${nodeList.length})</button>`,
        ...units.map((u) => {
          const short = u.replace(volName + ' ', '');
          const c = nodeList.filter((w) => (w.units_clean || []).includes(u)).length;
          return `<button class="unit-pill ${state.vocabUnit === u ? 'active' : ''}" data-vunit="${esc(u)}">${esc(short)} (${c})</button>`;
        }),
      ].join('');
      if (state.vocabUnit !== 'all') {
        nodeList = nodeList.filter((w) => (w.units_clean || []).includes(state.vocabUnit));
      }
    } else {
      unitStrip.classList.add('hidden');
    }

    // Contextual 1-click cleaning button
    const ctxEl = document.getElementById('vocabContextActions');
    if (state.vocabNode === 'flag:ocr_unit_anomaly' && nodeList.length > 0) {
      ctxEl.innerHTML = `<button class="btn btn-ok btn-sm" data-batch-rule="confirm_starter_fix">一键确认 ${nodeList.length} 条归正为 Starter</button>`;
    } else if (state.vocabNode === 'flag:missing_stage' && nodeList.length > 0) {
      ctxEl.innerHTML = `<button class="btn btn-ok btn-sm" data-batch-rule="tag_untagged_as_junior">一键归类为「初中新增」(${nodeList.length})</button>`;
    } else if (state.vocabNode === 'qa:auto_fixed' && nodeList.length > 0) {
      ctxEl.innerHTML = `<button class="btn btn-ok btn-sm" data-batch-rule="approve_auto_fixed">一键核验全部自动清洗词 (${nodeList.length})</button>`;
    } else {
      ctxEl.innerHTML = `<span class="mono" style="font-size:11.5px;color:var(--muted-foreground);">点击词条查看原始 Excel 溯源与编辑</span>`;
    }

    // Search & POS filter
    const q = state.vocabSearch.trim().toLowerCase();
    const filtered = nodeList.filter((w) => {
      if (state.vocabPos !== 'all' && !(w.pos_canonical || []).includes(state.vocabPos)) return false;
      if (q) {
        const hay = `${w.display_word} ${w.lemma} ${w.word_id} ${w.primary_meaning_zh} ${(w.units_clean || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.vocabPage > totalPages) state.vocabPage = totalPages;
    const start = (state.vocabPage - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);

    const tbody = document.getElementById('vocabTableBody');
    if (!slice.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:36px;color:var(--muted-foreground);">当前分组或搜索条件下无匹配词条</td></tr>`;
    } else {
      tbody.innerHTML = slice.map((w) => {
        const checked = state.vocabSelected.has(w.word_id);
        const qa = QA_META[w.qa_status] || { label: w.qa_status, chipCls: 'muted' };
        const st = STAGE_META[w.stage] || { label: w.stage, chipCls: 'muted' };
        const unitsText = (w.units_clean || []).length ? w.units_clean.slice(0, 2).join(' · ') : (w.volumes || []).join(', ');
        return `
          <tr class="${checked ? 'selected' : ''}">
            <td><input type="checkbox" class="v-check" data-wid="${esc(w.word_id)}" ${checked ? 'checked' : ''} /></td>
            <td>
              <div class="word-link" data-open-word="${esc(w.word_id)}">${esc(w.display_word)}${w._edited ? ' <span style="color:var(--primary);">●</span>' : ''}</div>
              <div class="mono" style="font-size:10.5px;color:var(--muted-foreground);">${esc(w.word_id)} · ${w.occurrence_count}行</div>
            </td>
            <td>${(w.pos_canonical || []).map((p) => `<span class="pos-mini">${esc(p)}</span>`).join('')}</td>
            <td class="mono" style="font-size:12px;color:var(--muted-foreground);">${w.phonetic_uk ? esc(w.phonetic_uk) : '<span style="color:var(--warning);">缺失</span>'}</td>
            <td style="max-width:250px;">${esc(w.primary_meaning_zh)}</td>
            <td style="font-size:12px;color:var(--muted-foreground);">${esc(unitsText)}</td>
            <td>
              <span class="tag-chip ${qa.chipCls}">${qa.label}</span>
              <span class="tag-chip ${st.chipCls}" style="margin-left:3px;">${st.label}</span>
            </td>
          </tr>`;
      }).join('');
    }

    document.getElementById('vocabCheckAll').checked = slice.length > 0 && slice.every((w) => state.vocabSelected.has(w.word_id));
    document.getElementById('vocabFooterLeft').textContent = `共 ${filtered.length.toLocaleString()} 个唯一主键（第 ${filtered.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, filtered.length)} 条）`;
    document.getElementById('vocabPageNum').textContent = `${state.vocabPage} / ${totalPages}`;
    document.getElementById('btnVocabPrev').disabled = state.vocabPage <= 1;
    document.getElementById('btnVocabNext').disabled = state.vocabPage >= totalPages;

    const selBox = document.getElementById('vocabSelectionActions');
    selBox.classList.toggle('hidden', state.vocabSelected.size === 0);
  }

  async function ensureOccLoaded() {
    if (state.occMap) return state.occMap;
    if (state.occLoading) return null;
    state.occLoading = true;
    try {
      const arr = await fetch('./data/db/vocab_occurrences.json').then((r) => r.json());
      const map = new Map();
      for (const row of arr) {
        if (!map.has(row.word_id)) map.set(row.word_id, []);
        map.get(row.word_id).push(row);
      }
      state.occMap = map;
      return map;
    } finally {
      state.occLoading = false;
    }
  }

  async function openWordDrawer(wordId) {
    const base = state.vocabBase.find((w) => w.word_id === wordId);
    if (!base) return;
    const w = getMergedVocab(base);
    state._drawerWordId = wordId;

    document.getElementById('drawerTitle').textContent = w.display_word;
    document.getElementById('drawerSub').textContent = `${w.word_id} · 原始 Excel 出现 ${w.occurrence_count} 行`;
    document.getElementById('drawerBackdrop').classList.add('open');

    renderWordDrawerInner(w, null);
    const map = await ensureOccLoaded();
    if (state._drawerWordId === wordId && map) {
      renderWordDrawerInner(getMergedVocab(base), map.get(wordId) || []);
    }
  }

  function renderWordDrawerInner(w, occs) {
    const diffs = [];
    if ((w.pos_raw_list || []).join(', ') !== (w.pos_canonical || []).join(', ')) {
      diffs.push(`<div><strong>词性规范化：</strong><span class="diff-old">${esc((w.pos_raw_list || []).join(' / '))}</span> → <span class="diff-new">${esc((w.pos_canonical || []).join(', '))}</span></div>`);
    }
    if ((w.qa_flags || []).includes('phonetic_space_fixed')) {
      diffs.push(`<div><strong>音标上标空格修复：</strong><span class="diff-old">${esc((w.phonetic_raw_list || []).join(' / '))}</span> → <span class="diff-new">${esc(w.phonetic_uk)}</span></div>`);
    }
    if ((w.qa_flags || []).includes('phonetic_backfilled_cambridge')) {
      const srcTag = (w.phonetic_sources || []).join(' / ') || 'Cambridge UK';
      const oldDisp = (w.phonetic_raw_list || []).length ? w.phonetic_raw_list.join(' / ') : '（原表缺失）';
      diffs.push(`<div><strong>音标补全（${esc(srcTag)}）：</strong><span class="diff-old">${esc(oldDisp)}</span> → <span class="diff-new">${esc(w.phonetic_uk)}</span></div>`);
    }
    (w.unit_anomalies || []).forEach((a) => {
      diffs.push(`<div><strong>OCR 单元异常：</strong><span class="diff-old">${esc(a.volume)} ${esc(a.unit_raw)} (p.${esc(a.page)})</span> → 建议 <span class="diff-new">${esc(a.volume)} ${esc(a.unit_suggested)}</span></div>`);
    });

    const posChecks = ALL_POS.map((p) => `<label style="display:inline-flex;align-items:center;gap:3px;margin:2px 8px 2px 0;font-size:11.5px;font-family:var(--font-mono);cursor:pointer;"><input type="checkbox" class="dw-pos" value="${esc(p)}" ${(w.pos_canonical || []).includes(p) ? 'checked' : ''} /> ${esc(p)}</label>`).join('');

    const occHtml = Array.isArray(occs)
      ? `<div style="border:1px solid var(--border);border-radius:8px;overflow:auto;">
           <table class="clean-table" style="font-size:11.5px;">
             <thead><tr><th>行号</th><th>册次 / 单元</th><th>页码</th><th>原词性</th><th>归并说明</th></tr></thead>
             <tbody>
               ${occs.map((o) => `
                 <tr>
                   <td class="mono">#${o.row_num}</td>
                   <td>${esc(o.volume)} · ${o.unit_anomaly ? `<span class="diff-old">${esc(o.unit_raw)}</span> → <strong>${esc(o.unit_cleaned)}</strong>` : esc(o.unit_raw || '空')}</td>
                   <td class="mono">${esc(o.page || '-')}</td>
                   <td>${esc(o.pos_raw)}</td>
                   <td>${esc(o.dedup_status)}</td>
                 </tr>`).join('')}
             </tbody>
           </table>
         </div>`
      : `<div style="font-size:12px;color:var(--muted-foreground);">加载原始 Excel 溯源明细中...</div>`;

    document.getElementById('drawerBody').innerHTML = `
      ${diffs.length ? `<div class="diff-strip">${diffs.join('')}</div>` : ''}
      <div class="field-2">
        <div class="field"><label for="dwWord">规范词形</label><input id="dwWord" class="input" type="text" value="${esc(w.display_word)}" /></div>
        <div class="field"><label for="dwPhon">UK 音标</label><input id="dwPhon" class="input mono" type="text" value="${esc(w.phonetic_uk || '')}" /></div>
      </div>
      <div class="field">
        <label>规范词性</label>
        <div style="border:1px solid var(--border);border-radius:8px;padding:7px 9px;background:var(--content);">${posChecks}</div>
      </div>
      <div class="field"><label for="dwMean">中文释义</label><input id="dwMean" class="input" type="text" value="${esc(w.primary_meaning_zh)}" /></div>
      <div class="field-2">
        <div class="field">
          <label for="dwStage">学段归属</label>
          <select id="dwStage" class="select">
            <option value="junior_new" ${w.stage === 'junior_new' ? 'selected' : ''}>初中新增</option>
            <option value="textbook_untagged" ${w.stage === 'textbook_untagged' ? 'selected' : ''}>教材实出·待补学段</option>
            <option value="primary_base" ${w.stage === 'primary_base' ? 'selected' : ''}>小学基础</option>
          </select>
        </div>
        <div class="field">
          <label for="dwQa">质检状态</label>
          <select id="dwQa" class="select">
            <option value="verified" ${w.qa_status === 'verified' ? 'selected' : ''}>已人工核验</option>
            <option value="needs_review" ${w.qa_status === 'needs_review' ? 'selected' : ''}>待人工复核</option>
            <option value="auto_fixed" ${w.qa_status === 'auto_fixed' ? 'selected' : ''}>已自动清洗</option>
            <option value="excluded" ${w.qa_status === 'excluded' ? 'selected' : ''}>已排除出库</option>
          </select>
        </div>
      </div>
      <div class="field-2">
        <div class="field"><label for="dwUnits">规范单元（逗号分隔）</label><input id="dwUnits" class="input" type="text" value="${esc((w.units_clean || []).join(', '))}" /></div>
        <div class="field"><label for="dwTags">自定义标签（逗号分隔）</label><input id="dwTags" class="input" type="text" value="${esc((w.custom_tags || []).join(', '))}" /></div>
      </div>
      <div class="field"><label for="dwNotes">备注</label><textarea id="dwNotes" class="textarea" style="min-height:54px;">${esc(w.notes || '')}</textarea></div>
      <div class="field">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <label>原始 Excel 溯源明细（共 ${w.occurrence_count} 行）</label>
          ${w.cambridge_url ? `<a href="${esc(w.cambridge_url)}" target="_blank" rel="noopener" style="font-size:11.5px;">Cambridge 核音 →</a>` : ''}
        </div>
        ${occHtml}
      </div>
    `;

    document.getElementById('drawerFoot').innerHTML = `
      <button id="btnDwRevert" class="btn btn-sm">恢复默认</button>
      <div style="display:flex;gap:8px;">
        <button id="btnDwVerify" class="btn btn-ok btn-sm">保存并核验</button>
        <button id="btnDwSave" class="btn btn-primary btn-sm">保存</button>
      </div>
    `;

    const doSave = (forceVerified) => {
      const base = state.vocabBase.find((x) => x.word_id === w.word_id);
      const posChecked = Array.from(document.querySelectorAll('.dw-pos:checked')).map((el) => el.value);
      const nextStage = document.getElementById('dwStage').value;
      const nextPhon = document.getElementById('dwPhon').value.trim();
      const nextFlags = (base.qa_flags || []).filter((f) => {
        if (f === 'missing_phonetic' && nextPhon) return false;
        if (f === 'missing_stage' && nextStage !== 'textbook_untagged') return false;
        if (f === 'ocr_unit_anomaly' && forceVerified) return false;
        return true;
      });
      state.edits.vocab[w.word_id] = {
        display_word: document.getElementById('dwWord').value.trim() || base.display_word,
        phonetic_uk: nextPhon,
        pos_canonical: posChecked.length ? posChecked : base.pos_canonical,
        primary_meaning_zh: document.getElementById('dwMean').value.trim() || base.primary_meaning_zh,
        stage: nextStage,
        qa_status: forceVerified ? 'verified' : document.getElementById('dwQa').value,
        units_clean: document.getElementById('dwUnits').value.split(/[,，]+/).map((s) => s.trim()).filter(Boolean),
        custom_tags: document.getElementById('dwTags').value.split(/[,，]+/).map((s) => s.trim()).filter(Boolean),
        notes: document.getElementById('dwNotes').value.trim(),
        qa_flags: nextFlags,
      };
      pushLog(forceVerified ? '词条核验' : '词条修订', 1, w.display_word);
      saveEdits();
      closeDrawer();
      renderVocabView();
      showToast(`已保存「${state.edits.vocab[w.word_id].display_word}」`);
    };

    document.getElementById('btnDwSave').addEventListener('click', () => doSave(false));
    document.getElementById('btnDwVerify').addEventListener('click', () => doSave(true));
    document.getElementById('btnDwRevert').addEventListener('click', () => {
      delete state.edits.vocab[w.word_id];
      pushLog('恢复词条默认', 1, w.display_word);
      saveEdits();
      closeDrawer();
      renderVocabView();
      showToast('已恢复默认 ETL 值');
    });
  }

  function closeDrawer() {
    state._drawerWordId = null;
    document.getElementById('drawerBackdrop').classList.remove('open');
  }

  // ==================== VIEW 3: 清洗与工作流导出 ====================
  function renderOpsView() {
    const opsTree = [
      {
        title: '数据底座',
        items: [
          { id: 'audit_summary', label: '清洗诊断总览' },
          { id: 'blueprint_120', label: '120 分考纲蓝图' },
        ],
      },
      {
        title: '工作流与导出',
        items: [
          { id: 'export_data', label: '导出干净 JSON / CSV' },
          { id: 'sqlite_schema', label: 'SQLite 与 Schema 契约' },
          { id: 'snapshot_log', label: '修订快照与审计日志' },
        ],
      },
    ];

    document.getElementById('opsDirSidebar').innerHTML = opsTree.map((g) => `
      <div class="dir-group">
        <div class="dir-group-head"><span>${esc(g.title)}</span></div>
        <div class="dir-items">
          ${g.items.map((it) => `<button class="dir-btn ${state.opsNode === it.id ? 'active' : ''}" data-onode="${esc(it.id)}">${esc(it.label)}</button>`).join('')}
        </div>
      </div>`).join('');

    const stage = document.getElementById('opsStage');
    const vocab = getAllVocab();
    const qtypes = getAllQtypes();

    if (state.opsNode === 'audit_summary') {
      const coreCnt = vocab.filter((w) => w.in_junior_core && w.qa_status !== 'excluded').length;
      const verifiedCnt = vocab.filter((w) => w.qa_status === 'verified' || w.qa_status === 'clean').length;
      const reviewCnt = vocab.filter((w) => w.qa_status === 'needs_review').length;
      const bSum = (state.booksCatalog && state.booksCatalog.summary) || { available_books: 0, total_books: 0, total_pages_indexed: 0, total_sections_indexed: 0 };

      stage.innerHTML = `
        <div class="ops-inner">
          <div class="kpi-strip">
            <div class="kpi-mini"><div class="kpi-mini-label">规范词库主键</div><div class="kpi-mini-val">${vocab.length}</div><div class="kpi-mini-sub">原 2,674 行归并 · 初中核心 ${coreCnt}</div></div>
            <div class="kpi-mini"><div class="kpi-mini-label">书库资源（可扩展）</div><div class="kpi-mini-val">${bSum.available_books} <span style="font-size:12px;font-weight:500;">/ ${bSum.total_books} 册</span></div><div class="kpi-mini-sub">${bSum.total_pages_indexed} 页 · ${bSum.total_sections_indexed} 章节已入库</div></div>
            <div class="kpi-mini"><div class="kpi-mini-label">中考全卷题型（120分）</div><div class="kpi-mini-val">${qtypes.length} <span style="font-size:12px;font-weight:500;">题型</span></div><div class="kpi-mini-sub">佛山听说 3（30分）· 广东笔试 7（90分）</div></div>
            <div class="kpi-mini"><div class="kpi-mini-label">词库已核验 / 待复核</div><div class="kpi-mini-val">${verifiedCnt} / ${reviewCnt}</div><div class="kpi-mini-sub">支持工作台一键批量清洗</div></div>
          </div>

          <div class="ops-card">
            <h3>${state.qaIssues.rules.length} 项数据清洗与核验队列</h3>
            <p style="margin-bottom:10px;">点右侧按钮可直接批处理，或一键跳转对应筛查列表</p>
            ${state.qaIssues.rules.map((r) => {
              const sevCls = r.severity === 'critical' ? 'err' : r.severity === 'needs_review' ? 'warn' : 'info';
              const sevTxt = r.severity === 'critical' ? '核心缺口' : r.severity === 'needs_review' ? '待人工复核' : '已自动清洗';
              let batchBtn = '';
              if (r.batch_action === 'confirm_starter_fix') batchBtn = `<button class="btn btn-ok btn-sm" data-batch-rule="confirm_starter_fix">一键归正 Starter</button>`;
              if (r.batch_action === 'tag_untagged_as_junior') batchBtn = `<button class="btn btn-ok btn-sm" data-batch-rule="tag_untagged_as_junior">一键归类初中新增</button>`;
              if (r.batch_action === 'approve_auto_fixed') batchBtn = `<button class="btn btn-ok btn-sm" data-batch-rule="approve_auto_fixed">一键核验自动清洗词</button>`;
              return `
                <div class="rule-row">
                  <div style="flex:1 1 360px;">
                    <div style="font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
                      <span class="tag-chip ${sevCls}">${sevTxt}</span><span>${esc(r.title)}</span>
                    </div>
                    <div style="font-size:12px;color:var(--muted-foreground);">${esc(r.description)}</div>
                  </div>
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                    ${batchBtn}
                    <button class="btn btn-sm" data-jump-domain="${esc(r.domain)}" data-jump-flag="${esc(r.filter_flag)}">定位查看 →</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    } else if (state.opsNode === 'blueprint_120') {
      stage.innerHTML = `
        <div class="ops-inner">
          ${state.blueprint.parts.map((part) => `
            <div class="ops-card">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <h3>${esc(part.title)}</h3>
                <span class="tag-chip info">${part.score} 分（${part.weight_pct}%）</span>
              </div>
              <p style="margin-bottom:12px;">${esc(part.note)}</p>
              <table class="clean-table">
                <thead><tr><th>大题</th><th>题型名称</th><th>分值</th><th>题型库覆盖状态</th><th>操作</th></tr></thead>
                <tbody>
                  ${part.slots.map((s) => {
                    const covMap = {
                      ready: { t: '真题原图 + 高清渲染', c: 'ok' },
                      ready_template: { t: '官方最新标模 + 高清渲染', c: 'info' },
                    };
                    const cov = covMap[s.coverage_status] || { t: s.coverage_status, c: 'muted' };
                    return `
                      <tr>
                        <td class="mono">${esc(s.section_no)}</td>
                        <td style="font-weight:600;">${esc(s.name)}</td>
                        <td class="mono">${s.score} 分</td>
                        <td><span class="tag-chip ${cov.c}">${cov.t}</span></td>
                        <td><button class="btn btn-sm" data-goto-qtype="${esc(s.question_type_ids[0])}">打开题型 →</button></td>
                      </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>`).join('')}
        </div>`;
    } else if (state.opsNode === 'export_data') {
      const bSum = (state.booksCatalog && state.booksCatalog.summary) || { available_books: 0, total_books: 0, total_pages_indexed: 0, total_sections_indexed: 0 };
      const gCnt = state.grammarBase.length;
      stage.innerHTML = `
        <div class="ops-inner">
          <div class="ops-card">
            <h3>1. 导出清洗后的规范词库（自动合并你在工作台的全部修订）</h3>
            <p style="margin-bottom:12px;">1 词 1 稳定主键（<code>word_id</code>），可直接作为工作流或业务引擎的数据底座。</p>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
              <select id="expVocabScope" class="select">
                <option value="junior_core_active">仅初中核心词（初中新增 + 教材实出，排除已剔除）</option>
                <option value="all_active">全量义务教育词（含小学基础，排除已剔除）</option>
                <option value="verified_only">仅「已人工核验」词条</option>
              </select>
              <button id="btnExpVocabJson" class="btn btn-primary">下载标准 JSON</button>
              <button id="btnExpVocabCsv" class="btn">下载 Excel CSV</button>
            </div>
          </div>

          <div class="ops-card">
            <h3>2. 导出中考语法知识库（60 条 · 1 知识点 1 行 · 含备课精修）</h3>
            <p style="margin-bottom:12px;">覆盖 2022 课标附录 4 全部 ${gCnt} 条语法（含外研社 8-A Unit 1–6 原书语法指南精提取 + 其余 54 条广东中考标准补全），CSV 自动合并你的本地备课精修笔记。</p>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
              <button id="btnExpGrammarCsv" class="btn btn-primary">下载完整 60 条 Excel CSV</button>
              <button id="btnExpGrammarJson" class="btn">下载标准 JSON</button>
              <a class="btn" href="./data/db/zhongkao_grammar_60_complete.csv" download>下载仓库原版 CSV</a>
            </div>
          </div>

          <div class="ops-card">
            <h3>3. 导出核验后的完整 120 分中考题型库与蓝图</h3>
            <p style="margin-bottom:12px;">已按 2025–2026 官方最新考纲核准：佛山人机听说 3 大题（30分）+ 广东统一笔试 7 题型（90分）= 120 分。</p>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
              <select id="expQtypeScope" class="select">
                <option value="all">完整 120 分一套卷（10 题型）</option>
                <option value="gd_written_only">仅广东统一笔试 90 分（7 题型）</option>
              </select>
              <button id="btnExpQtypesJson" class="btn btn-primary">下载题型 JSON</button>
              <a class="btn" href="./data/db/exam_blueprint.json" download>下载 120 分蓝图 JSON</a>
            </div>
          </div>

          <div class="ops-card">
            <h3>4. 导出书库结构化目录、解码单元与模拟卷（books / units / exams）</h3>
            <p style="margin-bottom:12px;">当前已注册 ${bSum.total_books} 册（已上架 ${bSum.available_books} 册，含 ${bSum.total_sections_indexed} 章节、${bSum.total_pages_indexed} 页、<strong>${bSum.decoded_units_total || 0} 个解码重组单元</strong>及 <strong>${bSum.mock_exams_total || 0} 套完整 120 分仿真模拟卷</strong>），按标准契约即可持续扩展。</p>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
              <a class="btn btn-primary" href="./data/db/books.json" download>下载书库 JSON</a>
              <a class="btn btn-ok" href="./data/db/units/fltrp-8a-u1.json" download>下载 8-A Unit 1 解码 JSON</a>
              <a class="btn btn-ok" href="./data/db/exams/fltrp-8a-u1-mock-a.json" download>下载 Unit 1 模拟卷 A JSON</a>
              <a class="btn" href="./schema/mock-exam.schema.json" download>下载模拟卷 Schema</a>
            </div>
          </div>
        </div>`;

      document.getElementById('btnExpVocabJson').addEventListener('click', () => exportVocab('json'));
      document.getElementById('btnExpVocabCsv').addEventListener('click', () => exportVocab('csv'));
      document.getElementById('btnExpGrammarCsv').addEventListener('click', () => exportGrammar('csv'));
      document.getElementById('btnExpGrammarJson').addEventListener('click', () => exportGrammar('json'));
      document.getElementById('btnExpQtypesJson').addEventListener('click', exportQtypes);
    } else if (state.opsNode === 'sqlite_schema') {
      stage.innerHTML = `
        <div class="ops-inner">
          <div class="ops-card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <div>
              <h3>SQLite 单文件关系数据库（15 张规范化实表全激活！）</h3>
              <p>题型 + 词库 + 书库 + 解码单元 + 语法库 + <strong>模拟卷实表（exam_papers / exam_items / item_vocab_links 已正式入库）</strong></p>
            </div>
            <a class="btn btn-primary" href="./data/db/zhongkao_resources.sqlite" download>下载 zhongkao_resources.sqlite</a>
          </div>
          <div class="ops-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
              <h3>JSON Schema 契约协议</h3>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="unit-pill ${state.activeSchema === 'mock-exam.schema.json' ? 'active' : ''}" data-schema="mock-exam.schema.json">mock-exam (模拟卷)</button>
                <button class="unit-pill ${state.activeSchema === 'book-unit.schema.json' ? 'active' : ''}" data-schema="book-unit.schema.json">book-unit (解码单元)</button>
                <button class="unit-pill ${state.activeSchema === 'grammar.schema.json' ? 'active' : ''}" data-schema="grammar.schema.json">grammar (语法库)</button>
                <button class="unit-pill ${state.activeSchema === 'book.schema.json' ? 'active' : ''}" data-schema="book.schema.json">book (书库)</button>
                <button class="unit-pill ${state.activeSchema === 'vocab-canonical.schema.json' ? 'active' : ''}" data-schema="vocab-canonical.schema.json">vocab-canonical</button>
                <button class="unit-pill ${state.activeSchema === 'question-type.schema.json' ? 'active' : ''}" data-schema="question-type.schema.json">question-type</button>
              </div>
            </div>
            <pre id="schemaPre" class="code-viewer">加载中...</pre>
          </div>
        </div>`;
      loadSchemaIntoPre(state.activeSchema);
    } else if (state.opsNode === 'snapshot_log') {
      stage.innerHTML = `
        <div class="ops-inner">
          <div class="ops-card">
            <h3>工作台修订快照（跨设备同步 / 回写仓库）</h3>
            <p style="margin-bottom:12px;">你在工作台做的全部题型评分、语法备课精修与词条清洗修订保存在浏览器本地，可随时导出快照备份或发给我一键回写至仓库 SQLite。</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button id="btnExpSnap" class="btn btn-primary">导出修订快照 JSON</button>
              <label class="btn" style="cursor:pointer;">导入快照<input id="inpImpSnap" type="file" accept="application/json" class="hidden" /></label>
              <button id="btnClearEdits" class="btn btn-danger">清空全部本地修订</button>
            </div>
          </div>
          <div class="ops-card">
            <h3 style="margin-bottom:8px;">操作审计日志</h3>
            ${state.edits.log.length
              ? state.edits.log.map((l) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:12px;"><span><strong>${esc(l.action)}</strong>（${l.count} 条）· ${esc(l.detail)}</span><span class="mono" style="color:var(--muted-foreground);">${esc(l.ts)}</span></div>`).join('')
              : `<p>暂无人工修订记录</p>`}
          </div>
        </div>`;

      document.getElementById('btnExpSnap').addEventListener('click', () => {
        downloadBlob(JSON.stringify({ exported_at: new Date().toISOString(), edits: state.edits }, null, 2), 'zhongkao_datahub_snapshot.json', 'application/json;charset=utf-8');
        showToast('已导出修订快照');
      });
      document.getElementById('inpImpSnap').addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          try {
            const p = JSON.parse(String(r.result));
            const inc = p.edits || p;
            state.edits.vocab = inc.vocab || {};
            state.edits.qtypes = inc.qtypes || {};
            state.edits.grammar = inc.grammar || {};
            state.edits.log = Array.isArray(inc.log) ? inc.log : [];
            saveEdits();
            renderOpsView();
            showToast('修订快照已导入');
          } catch (_) {
            showToast('快照格式无效');
          }
        };
        r.readAsText(f, 'utf-8');
      });
      document.getElementById('btnClearEdits').addEventListener('click', () => {
        if (!window.confirm('确定清空全部本地修订吗？')) return;
        state.edits = { vocab: {}, qtypes: {}, grammar: {}, log: [] };
        saveEdits();
        renderOpsView();
        showToast('已清空本地修订');
      });
    }
  }

  async function loadSchemaIntoPre(filename) {
    state.activeSchema = filename;
    const pre = document.getElementById('schemaPre');
    if (!pre) return;
    if (state.schemaCache[filename]) {
      pre.textContent = state.schemaCache[filename];
      return;
    }
    const text = await fetch(`./schema/${filename}`).then((r) => r.text());
    state.schemaCache[filename] = text;
    if (document.getElementById('schemaPre')) document.getElementById('schemaPre').textContent = text;
  }

  function exportVocab(fmt) {
    const scope = document.getElementById('expVocabScope').value;
    const list = getAllVocab()
      .filter((w) => {
        if (scope === 'junior_core_active') return w.in_junior_core && w.qa_status !== 'excluded';
        if (scope === 'all_active') return w.qa_status !== 'excluded';
        return w.qa_status === 'verified' || w.qa_status === 'clean';
      })
      .map(({ _edited, ...rest }) => rest);

    if (fmt === 'json') {
      downloadBlob(JSON.stringify({ schema_version: '1.0.0', exported_at: new Date().toISOString(), scope, count: list.length, entries: list }, null, 2), `zhongkao_vocab_${list.length}.json`, 'application/json;charset=utf-8');
    } else {
      const cols = ['word_id', 'lemma', 'display_word', 'is_phrase', 'pos_canonical', 'phonetic_uk', 'primary_meaning_zh', 'stage', 'volumes', 'units_clean', 'qa_status', 'custom_tags', 'notes'];
      const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [cols.join(',')];
      list.forEach((w) => lines.push([w.word_id, w.lemma, w.display_word, w.is_phrase, (w.pos_canonical || []).join(';'), w.phonetic_uk || '', w.primary_meaning_zh || '', w.stage, (w.volumes || []).join(';'), (w.units_clean || []).join(';'), w.qa_status, (w.custom_tags || []).join(';'), w.notes || ''].map(cell).join(',')));
      downloadBlob('\uFEFF' + lines.join('\n'), `zhongkao_vocab_${list.length}.csv`, 'text/csv;charset=utf-8');
    }
    showToast(`已导出 ${list.length} 条规范词库 (${fmt.toUpperCase()})`);
  }

  function exportQtypes() {
    const scope = document.getElementById('expQtypeScope').value;
    const list = getAllQtypes()
      .filter((q) => {
        if (scope === 'gd_fs_core') return q.zhongkao_tier === 'gd_written_core' || q.zhongkao_tier === 'fs_listening_speaking_core';
        if (scope === 'gd_written_only') return q.zhongkao_tier === 'gd_written_core';
        return true;
      })
      .map(({ _edited, ...rest }) => rest);
    downloadBlob(JSON.stringify({ schema_version: '1.0.0', exported_at: new Date().toISOString(), scope, count: list.length, blueprint: state.blueprint, question_types: list }, null, 2), `zhongkao_qtypes_${scope}.json`, 'application/json;charset=utf-8');
    showToast(`已导出 ${list.length} 个中考题型 JSON`);
  }

  // ==================== BATCH CLEANING ACTIONS ====================
  function runBatchRule(action) {
    const vocab = getAllVocab();
    let cnt = 0;
    if (action === 'confirm_starter_fix') {
      vocab.forEach((w) => {
        if ((w.qa_flags || []).includes('ocr_unit_anomaly')) {
          const nf = (w.qa_flags || []).filter((f) => f !== 'ocr_unit_anomaly');
          const still = nf.some((f) => ['missing_phonetic', 'missing_stage', 'missing_unit_in_textbook'].includes(f));
          state.edits.vocab[w.word_id] = { ...(state.edits.vocab[w.word_id] || {}), qa_flags: nf, qa_status: still ? 'needs_review' : 'verified', notes: '已核验：7-A OCR 异常归正为 Starter' };
          cnt++;
        }
      });
      pushLog('批量归正 7-A OCR 单元', cnt, 'Unit 8/9/10/13 → Starter');
    } else if (action === 'tag_untagged_as_junior') {
      vocab.forEach((w) => {
        if (w.stage === 'textbook_untagged') {
          const nf = (w.qa_flags || []).filter((f) => f !== 'missing_stage');
          const still = nf.some((f) => ['missing_phonetic', 'ocr_unit_anomaly', 'missing_unit_in_textbook'].includes(f));
          state.edits.vocab[w.word_id] = { ...(state.edits.vocab[w.word_id] || {}), stage: 'junior_new', custom_tags: Array.from(new Set([...(w.custom_tags || []), '教材实出拓展'])), qa_flags: nf, qa_status: still ? 'needs_review' : 'verified' };
          cnt++;
        }
      });
      pushLog('批量归类教材未标词', cnt, '归入 junior_new');
    } else if (action === 'approve_auto_fixed') {
      vocab.forEach((w) => {
        if (w.qa_status === 'auto_fixed') {
          state.edits.vocab[w.word_id] = { ...(state.edits.vocab[w.word_id] || {}), qa_status: 'verified' };
          cnt++;
        }
      });
      pushLog('批量核验自动清洗词', cnt, 'auto_fixed → verified');
    }
    if (cnt > 0) {
      saveEdits();
      if (state.activeView === 'vocab') renderVocabView();
      if (state.activeView === 'ops') renderOpsView();
      showToast(`批处理完成：已更新 ${cnt} 条`);
    } else {
      showToast('没有待处理条目');
    }
  }

  function switchView(v) {
    closeDecodePopover();
    stopExamTts();
    state.activeView = v;
    document.querySelectorAll('.nav-pill').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
    document.querySelectorAll('.view-panel').forEach((p) => p.classList.toggle('active', p.id === `view-${v}`));
    if (v === 'qtypes') renderQtypesView();
    if (v === 'books') renderBooksView();
    if (v === 'grammar') renderGrammarView();
    if (v === 'vocab') renderVocabView();
    if (v === 'ops') renderOpsView();
  }

  function openLightbox(src) {
    document.getElementById('lightboxImg').src = src;
    document.getElementById('imageLightbox').classList.add('open');
  }

  // ==================== EVENTS ====================
  function bindEvents() {
    document.querySelectorAll('.nav-pill').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));

    document.getElementById('btnToggleTheme').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', cur);
      localStorage.setItem(THEME_KEY, cur);
      document.getElementById('btnToggleTheme').textContent = cur === 'dark' ? '☀️' : '🌙';
    });

    document.addEventListener('click', (e) => {
      const qt = e.target.closest('[data-qthumb]');
      if (qt) {
        state.qtypeSelectedId = qt.dataset.qthumb;
        renderQtypesView();
        return;
      }

      // Mock Exam Archive & Interactive Studio delegated clicks
      const bsTab = e.target.closest('[data-bshelf-tab]');
      if (bsTab) {
        state.bookShelfTab = bsTab.dataset.bshelfTab;
        renderBookShelf();
        return;
      }
      const openEx = e.target.closest('[data-open-exam]');
      if (openEx) {
        e.stopPropagation();
        openMockExam(openEx.dataset.openExam, openEx.dataset.examInitTab || 'paper');
        return;
      }
      const exTab = e.target.closest('[data-exam-tab]');
      if (exTab) {
        stopExamTts();
        state.examStudioTab = exTab.dataset.examTab;
        const ex = state.examCache[state.activeExamId];
        if (ex) renderMockExamStudio(ex);
        return;
      }
      const exAns = e.target.closest('[data-exam-toggle-ans]');
      if (exAns) {
        state.examShowInlineAnswers = !state.examShowInlineAnswers;
        const ex = state.examCache[state.activeExamId];
        if (ex) renderMockExamStudio(ex);
        return;
      }
      const exPr = e.target.closest('[data-exam-print]');
      if (exPr) {
        if (state.examStudioTab !== 'paper') {
          state.examStudioTab = 'paper';
          const ex = state.examCache[state.activeExamId];
          if (ex) renderMockExamStudio(ex);
          setTimeout(() => window.print(), 120);
        } else {
          window.print();
        }
        return;
      }
      const exExp = e.target.closest('[data-exam-export]');
      if (exExp) {
        const ex = state.examCache[state.activeExamId];
        if (!ex) return;
        const kind = exExp.dataset.examExport;
        if (kind === 'full_md') exportMockExamMarkdown(ex);
        else if (kind === 'vocab_csv') exportExamVocabSheet(ex, 'csv');
        else if (kind === 'vocab_md') exportExamVocabSheet(ex, 'md');
        return;
      }
      const ttsPlay = e.target.closest('[data-tts-play]');
      if (ttsPlay) {
        playExamTtsTrack(ttsPlay.dataset.ttsPlay);
        return;
      }
      if (e.target.closest('[data-tts-stop]')) {
        stopExamTts();
        return;
      }
      const ttsRateBtn = e.target.closest('[data-tts-rate]');
      if (ttsRateBtn) {
        state.ttsRate = Number(ttsRateBtn.dataset.ttsRate) || 0.95;
        const ex = state.examCache[state.activeExamId];
        if (ex && state.examStudioTab === 'tts') renderMockExamStudio(ex);
        showToast(`TTS 语速已切换为 ${state.ttsRate}x`);
        return;
      }
      if (e.target.closest('[data-tts-repeat]')) {
        state.ttsRepeat2x = !state.ttsRepeat2x;
        const ex = state.examCache[state.activeExamId];
        if (ex && state.examStudioTab === 'tts') renderMockExamStudio(ex);
        showToast(state.ttsRepeat2x ? '已开启模拟机考连播 2 遍' : '已切换为单遍播放');
        return;
      }
      if (e.target.closest('[data-tts-copy-all]')) {
        const ex = state.examCache[state.activeExamId];
        if (!ex) return;
        const tracks = collectExamTtsTracks(ex);
        const txt = tracks.map((tr) => `=== ${tr.section_no} ${tr.title} ===\n` + tr.lines.map((l) => `${l.speaker}: ${l.text}`).join('\n')).join('\n\n');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(() => showToast('已复制全部 6 段英文听力脚本')).catch(() => showToast('复制失败，请使用导出全套 MD'));
        }
        return;
      }

      // Books Shelf & Reader delegated clicks
      const odb = e.target.closest('[data-open-decoded-book]');
      if (odb) {
        openBookDecodedUnit(odb.dataset.openDecodedBook, odb.dataset.openDecodedUnit);
        return;
      }
      const ob = e.target.closest('[data-open-book]');
      if (ob) {
        openBookReader(ob.dataset.openBook, Number(ob.dataset.startPage || 1));
        return;
      }
      const bpub = e.target.closest('[data-bpub]');
      if (bpub) {
        state.bookFilterPublisher = bpub.dataset.bpub;
        renderBookShelf();
        return;
      }
      const bstat = e.target.closest('[data-bstat]');
      if (bstat) {
        state.bookFilterStatus = bstat.dataset.bstat;
        renderBookShelf();
        return;
      }
      const bvv = e.target.closest('[data-book-vocab-vol]');
      if (bvv) {
        e.stopPropagation();
        jumpToVocabFromBook(bvv.dataset.bookVocabVol, bvv.dataset.bookVocabUnit || 'all');
        return;
      }
      const tod = e.target.closest('[data-toc-open-decoded]');
      if (tod) {
        e.stopPropagation();
        closeDecodePopover();
        state.bookReaderMode = 'decoded';
        state.activeDecodedUnitId = tod.dataset.tocOpenDecoded;
        if (!state.activeDecodedPageFile) state.activeDecodedPageFile = 10;
        renderBookReader();
        return;
      }
      const btog = e.target.closest('[data-btoc-toggle]');
      if (btog) {
        e.stopPropagation();
        const sid = btog.dataset.btocToggle;
        state.bookExpandedSections[sid] = !state.bookExpandedSections[sid];
        renderBookReader();
        return;
      }
      const bjump = e.target.closest('[data-btoc-jump]');
      if (bjump) {
        closeDecodePopover();
        const duId = bjump.dataset.btocDu;
        const secId = bjump.dataset.btocSec;
        const targetFp = Number(bjump.dataset.btocJump);
        if (state.bookReaderMode === 'decoded' && duId && duId === state.activeDecodedUnitId) {
          state.activeDecodedPageFile = targetFp;
          if (secId) state.activeDecodedSectionId = secId;
          state.decodedSelectedSentId = null;
          renderBookReader();
          const canvas = document.getElementById('unitPageCanvas');
          if (canvas) canvas.scrollTop = 0;
        } else {
          state.bookReaderMode = 'scan';
          jumpToBookFilePage(targetFp, true);
        }
        return;
      }

      // Close floating decode popover button (allow compound action buttons to continue executing)
      const closePopBtn = e.target.closest('[data-close-popover]');
      if (closePopBtn) {
        closeDecodePopover();
        if (!closePopBtn.dataset.uinspectTab && !closePopBtn.dataset.openWord && !closePopBtn.dataset.bookLightbox && !closePopBtn.dataset.jumpGrammar) {
          return;
        }
      }

      // Decoded Unit Page Stepper & Pills
      const udecPg = e.target.closest('[data-udec-page]');
      if (udecPg) {
        closeDecodePopover();
        state.activeDecodedPageFile = Number(udecPg.dataset.udecPage);
        state.decodedSelectedSentId = null;
        renderBookReader();
        const canvas = document.getElementById('unitPageCanvas');
        if (canvas) canvas.scrollTop = 0;
        return;
      }
      const udecStep = e.target.closest('[data-udec-step]');
      if (udecStep) {
        stepDecodedUnitPage(Number(udecStep.dataset.udecStep));
        return;
      }

      // Right 1/3 Inspector Tab Switch (without losing left page scroll!)
      const uTab = e.target.closest('[data-uinspect-tab]');
      if (uTab) {
        state.decodedInspectorTab = uTab.dataset.uinspectTab;
        const activeBook = getActiveBook();
        const unit = state.unitCache[state.activeDecodedUnitId];
        if (activeBook && unit && state._activeUnitPage && state._activePageAnalysis) {
          document.querySelectorAll('.u-insp-tab').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.uinspectTab === state.decodedInspectorTab);
          });
          const inspBody = document.getElementById('unitInspectorBody');
          if (inspBody) {
            inspBody.innerHTML = renderUnitInspectorBody(activeBook, unit, state._activeUnitPage, state._activePageAnalysis);
            inspBody.scrollTop = 0;
          }
        }
        return;
      }

      // Right 1/3 -> Left 2/3 Bidirectional Locator Handlers
      const locSent = e.target.closest('[data-locate-sent]');
      if (locSent && !e.target.closest('[data-book-lightbox]')) {
        const sid = locSent.dataset.locateSent;
        closeDecodePopover();
        locateOnTextbookPage(`[data-tx-sent="${CSS.escape(sid)}"]`, sid);
        document.querySelectorAll('#unitInspectorBody .u-insp-card.active').forEach((c) => c.classList.remove('active'));
        locSent.classList.add('active');
        return;
      }
      const locBlk = e.target.closest('[data-locate-blk]');
      if (locBlk) {
        closeDecodePopover();
        locateOnTextbookPage(`[data-tx-blk="${CSS.escape(locBlk.dataset.locateBlk)}"]`);
        return;
      }
      const locWord = e.target.closest('[data-locate-word]');
      if (locWord) {
        closeDecodePopover();
        if (!state.unitOpts.highlightVocab) {
          state.unitOpts.highlightVocab = true;
          const activeBook = getActiveBook();
          const unit = state.unitCache[state.activeDecodedUnitId];
          if (activeBook && unit) renderDecodedUnitStage(activeBook, unit);
        }
        locateOnTextbookPage(`[data-tx-word="${CSS.escape(locWord.dataset.locateWord)}"]`);
        return;
      }

      // Left 2/3 Textbook Page Interactive Decode Popovers (Word / Note / Grammar / Instruction / Sentence)
      const txWord = e.target.closest('[data-tx-word]');
      if (txWord) {
        e.stopPropagation();
        const wid = txWord.dataset.txWord;
        const base = state.vocabBase.find((x) => x.word_id === wid);
        const w = base ? getMergedVocab(base) : null;
        if (w) {
          openDecodePopover(txWord, `
            <div class="u-pop-head">
              <div style="display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;">
                <strong style="font-size:15px;">${esc(w.display_word)}</strong>
                <span class="mono" style="font-size:11.5px;color:var(--muted-foreground);">${esc(w.phonetic_uk || '')}</span>
                <span class="tag-chip muted" style="font-size:10px;">${esc((w.pos_canonical || []).join('/'))}</span>
              </div>
              <button class="btn btn-sm" style="padding:1px 6px;" data-close-popover="1">✕</button>
            </div>
            <div class="u-pop-body">
              <div style="font-size:13.5px;font-weight:600;">${esc(w.primary_meaning_zh || '')}</div>
              <div style="font-size:11px;color:var(--muted-foreground);">教材出现：${esc((w.units_clean || []).join(' · '))}</div>
            </div>
            <div class="u-pop-foot">
              <button class="btn btn-sm" data-uinspect-tab="vocab" data-close-popover="1">📚 右侧本页词汇</button>
              <button class="btn btn-primary btn-sm" data-open-word="${esc(w.word_id)}" data-close-popover="1">打开词库完整溯源 →</button>
            </div>
          `);
        }
        return;
      }

      const txNote = e.target.closest('[data-tx-note]');
      if (txNote) {
        e.stopPropagation();
        const nid = Number(txNote.dataset.txNote);
        const nt = state._activePageAnalysis && state._activePageAnalysis.notesByNo[nid];
        const activeBook = getActiveBook();
        if (nt) {
          openDecodePopover(txNote, `
            <div class="u-pop-head">
              <strong style="font-size:12.5px;color:var(--warning);">📌 原书官方课文注释 #${nt.note_no} (${esc(nt.printed_page)})</strong>
              <button class="btn btn-sm" style="padding:1px 6px;" data-close-popover="1">✕</button>
            </div>
            <div class="u-pop-body">
              <div style="font-family:var(--font-serif);font-style:italic;font-size:12.5px;color:var(--foreground);">${esc(nt.quote_en)}</div>
              <div style="font-size:11.5px;color:var(--muted-foreground);">${esc(nt.quote_zh)}</div>
              <div style="border-top:1px dashed var(--border);padding-top:6px;">${esc(nt.explanation)}</div>
            </div>
            <div class="u-pop-foot">
              ${activeBook && nt.file_page ? `<button class="btn btn-sm" data-book-lightbox="${esc(getBookPageUrl(activeBook, nt.file_page, false))}" data-close-popover="1">👁️ 看注释原图 ${esc(nt.printed_page)}</button>` : '<span></span>'}
              <button class="btn btn-primary btn-sm" data-uinspect-tab="overview" data-close-popover="1">右侧总览查看</button>
            </div>
          `);
        }
        return;
      }

      const txGram = e.target.closest('[data-tx-gram]');
      if (txGram) {
        e.stopPropagation();
        const gid = txGram.dataset.txGram;
        const sentId = txGram.dataset.txGramSent;
        const sent = state._activePageAnalysis && state._activePageAnalysis.sentMap[sentId];
        const gBase = state.grammarBase.find((x) => x.grammar_id === gid);
        const g = gBase ? getMergedGrammar(gBase) : null;
        openDecodePopover(txGram, `
          <div class="u-pop-head">
            <strong style="font-size:12.5px;color:#7c3aed;">📐 ${esc(g ? `#${g.seq_no} ${g.name}` : '单元语法锚点')}</strong>
            <button class="btn btn-sm" style="padding:1px 6px;" data-close-popover="1">✕</button>
          </div>
          <div class="u-pop-body">
            ${sent && sent.grammar_tag ? `<div><span class="tag-chip info">${esc(sent.grammar_tag)}</span></div>` : ''}
            ${g ? `<div class="mono" style="font-size:12px;padding:5px 8px;border-radius:6px;background:var(--background);border:1px solid var(--border);">${esc(g.structure_formula)}</div>` : ''}
            ${g && g.core_rules && g.core_rules[0] ? `<div style="font-size:12px;color:var(--muted-foreground);">${esc(g.core_rules[0])}</div>` : ''}
          </div>
          <div class="u-pop-foot">
            <span style="font-size:11px;color:var(--muted-foreground);">8-A Unit 1 核心语法</span>
            <button class="btn btn-primary btn-sm" data-jump-grammar="${esc(gid)}">进入语法库精讲 →</button>
          </div>
        `);
        return;
      }

      const txInstr = e.target.closest('[data-tx-instr]');
      if (txInstr) {
        e.stopPropagation();
        const bid = txInstr.dataset.txInstr;
        const blk = state._activePageAnalysis && state._activePageAnalysis.blockMap[bid];
        if (blk && blk.instruction_zh) {
          openDecodePopover(txInstr, `
            <div class="u-pop-head">
              <strong style="font-size:12.5px;">🧭 Activity ${esc(blk.activity_no || '')} · 中文题干</strong>
              <button class="btn btn-sm" style="padding:1px 6px;" data-close-popover="1">✕</button>
            </div>
            <div class="u-pop-body">
              <div style="font-size:13px;font-weight:600;">${esc(blk.instruction_zh)}</div>
            </div>
            <div class="u-pop-foot">
              <span style="font-size:11px;color:var(--muted-foreground);">${esc(blk.printed_page || '')}</span>
              ${blk.answers && blk.answers.length ? `<button class="btn btn-ok btn-sm" data-uinspect-tab="answers" data-close-popover="1">✅ 查看右侧参考答案</button>` : '<span></span>'}
            </div>
          `);
        }
        return;
      }

      const txSent = e.target.closest('[data-tx-sent]');
      if (txSent) {
        const sid = txSent.dataset.txSent;
        const sent = state._activePageAnalysis && state._activePageAnalysis.sentMap[sid];
        if (sent) {
          state.decodedSelectedSentId = sid;
          document.querySelectorAll('#unitPageCanvas .tx-sent.is-selected').forEach((el) => el.classList.remove('is-selected'));
          txSent.classList.add('is-selected');
          openDecodePopover(txSent, `
            <div class="u-pop-head">
              <span class="mono" style="font-size:11px;font-weight:700;color:var(--primary);">🌐 ${esc(sent.label)}</span>
              <button class="btn btn-sm" style="padding:1px 6px;" data-close-popover="1">✕</button>
            </div>
            <div class="u-pop-body">
              <div style="font-family:var(--font-serif);font-size:13px;color:var(--muted-foreground);">${esc(sent.en)}</div>
              <div style="font-size:13.5px;font-weight:600;color:var(--foreground);">${esc(sent.zh || '（点击右侧查看详情）')}</div>
              ${sent.grammar_id ? `<div><button class="btn btn-sm" data-jump-grammar="${esc(sent.grammar_id)}">📐 ${esc(sent.grammar_tag || '现在完成时')} → 语法库</button></div>` : ''}
            </div>
            <div class="u-pop-foot">
              <span style="font-size:11px;color:var(--muted-foreground);">点击右侧任意句可定位回书页</span>
              <button class="btn btn-sm" data-uinspect-tab="bilingual" data-close-popover="1">同步右侧译文</button>
            </div>
          `);
        }
        return;
      }

      // Dismiss open decode popover if clicking outside it
      const popEl = document.getElementById('unitDecodePopover');
      if (popEl && popEl.classList.contains('open') && !e.target.closest('#unitDecodePopover')) {
        closeDecodePopover();
      }

      const uopt = e.target.closest('[data-uopt]');
      if (uopt) {
        const k = uopt.dataset.uopt;
        if (Object.prototype.hasOwnProperty.call(state.unitOpts, k)) {
          closeDecodePopover();
          state.unitOpts[k] = !state.unitOpts[k];
          const activeBook = getActiveBook();
          const unit = state.unitCache[state.activeDecodedUnitId];
          if (activeBook && unit) renderDecodedUnitStage(activeBook, unit);
        }
        return;
      }
      const uexp = e.target.closest('[data-uexport]');
      if (uexp) {
        const unit = state.unitCache[state.activeDecodedUnitId];
        if (!unit) return;
        const kind = uexp.dataset.uexport;
        if (kind === 'copy_en') {
          const txt = state._activeUnitPage ? extractPageEnglishText(state._activeUnitPage) : '';
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).then(() => showToast('已复制本页纯英文内容')).catch(() => showToast('复制失败，请使用导出 MD'));
          } else {
            showToast('当前环境不支持剪贴板直写，请使用导出 MD');
          }
        } else if (kind === 'md') {
          exportDecodedUnitMarkdown(unit);
        }
        return;
      }
      const jsp = e.target.closest('[data-jump-scan-page]');
      if (jsp) {
        closeDecodePopover();
        state.bookReaderMode = 'scan';
        jumpToBookFilePage(Number(jsp.dataset.jumpScanPage), true);
        return;
      }
      const jgr = e.target.closest('[data-jump-grammar]');
      if (jgr) {
        e.stopPropagation();
        jumpToGrammarFromUnit(jgr.dataset.jumpGrammar);
        return;
      }
      const bth = e.target.closest('[data-bthumb]');
      if (bth) {
        jumpToBookFilePage(Number(bth.dataset.bthumb), true);
        return;
      }
      const blb = e.target.closest('[data-book-lightbox]');
      if (blb) {
        e.stopPropagation();
        openLightbox(blb.dataset.bookLightbox);
        return;
      }

      // Grammar Library delegated clicks (book-jump & edit BEFORE row toggle!)
      const gn = e.target.closest('[data-gnode]');
      if (gn) {
        state.grammarNode = gn.dataset.gnode;
        renderGrammarView();
        return;
      }
      const gs = e.target.closest('[data-gsel]');
      if (gs) {
        state.grammarSelectedId = gs.dataset.gsel;
        renderGrammarView();
        return;
      }
      const gbj = e.target.closest('[data-gbook-jump]');
      if (gbj) {
        e.stopPropagation();
        jumpToBookFromGrammar(gbj.dataset.gbookJump, Number(gbj.dataset.gbookPage || 1));
        return;
      }
      const ge = e.target.closest('[data-gedit]');
      if (ge) {
        e.stopPropagation();
        openGrammarDrawer(ge.dataset.gedit);
        return;
      }
      const gexp = e.target.closest('[data-gexp-csv]');
      if (gexp) {
        exportGrammar('csv');
        return;
      }
      const gtog = e.target.closest('[data-gtoggle]');
      if (gtog) {
        const gid = gtog.dataset.gtoggle;
        if (state.grammarExpandedIds.has(gid)) state.grammarExpandedIds.delete(gid);
        else state.grammarExpandedIds.add(gid);
        renderGrammarView();
        return;
      }

      const vn = e.target.closest('[data-vnode]');
      if (vn) {
        state.vocabNode = vn.dataset.vnode;
        state.vocabUnit = 'all';
        state.vocabPage = 1;
        state.vocabSelected.clear();
        renderVocabView();
        return;
      }
      const vu = e.target.closest('[data-vunit]');
      if (vu) {
        state.vocabUnit = vu.dataset.vunit;
        state.vocabPage = 1;
        renderVocabView();
        return;
      }
      const ow = e.target.closest('[data-open-word]');
      if (ow) {
        closeDecodePopover();
        openWordDrawer(ow.dataset.openWord);
        return;
      }
      const on = e.target.closest('[data-onode]');
      if (on) {
        state.opsNode = on.dataset.onode;
        renderOpsView();
        return;
      }
      const br = e.target.closest('[data-batch-rule]');
      if (br) {
        runBatchRule(br.dataset.batchRule);
        return;
      }
      const sc = e.target.closest('[data-schema]');
      if (sc) {
        state.activeSchema = sc.dataset.schema;
        renderOpsView();
        return;
      }
      const jd = e.target.closest('[data-jump-domain]');
      if (jd) {
        if (jd.dataset.jumpDomain === 'vocab') {
          const fl = jd.dataset.jumpFlag;
          state.vocabNode = ['ocr_unit_anomaly', 'missing_stage', 'phonetic_backfilled_cambridge'].includes(fl) ? `flag:${fl}` : 'qa:auto_fixed';
          state.vocabUnit = 'all';
          state.vocabPage = 1;
          switchView('vocab');
        } else {
          switchView('qtypes');
        }
        return;
      }
      const gq = e.target.closest('[data-goto-qtype]');
      if (gq) {
        state.qtypeSelectedId = gq.dataset.gotoQtype;
        switchView('qtypes');
        return;
      }
    });

    // Keyboard ← / → switching in Qtypes, Book Reader, and Grammar Card Mode
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeDecodePopover();
        closeDrawer();
        document.getElementById('imageLightbox').classList.remove('open');
        return;
      }
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;

      if (state.activeView === 'qtypes') {
        const items = getAllQtypes();
        if (!items.length) return;
        const idx = items.findIndex((x) => x.id === state.qtypeSelectedId);
        const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
        state.qtypeSelectedId = items[nextIdx].id;
        renderQtypesView();
      } else if (state.activeView === 'books' && state.bookActiveId) {
        e.preventDefault();
        stepBookPage(e.key === 'ArrowRight' ? 1 : -1);
      } else if (state.activeView === 'grammar' && state.grammarViewMode === 'card') {
        const items = getGrammarFilteredList();
        if (!items.length) return;
        const idx = items.findIndex((x) => x.grammar_id === state.grammarSelectedId);
        const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
        state.grammarSelectedId = items[nextIdx].grammar_id;
        renderGrammarView();
      }
    });

    // Refit book spread smoothly on viewport resize
    let resizeTmr = null;
    window.addEventListener('resize', () => {
      if (state.activeView === 'books' && state.bookActiveId) {
        clearTimeout(resizeTmr);
        resizeTmr = setTimeout(() => renderBookReader(), 100);
      }
    });

    // Grammar search & mode toggle
    let gtmr = null;
    const gSearch = document.getElementById('grammarSearch');
    if (gSearch) {
      gSearch.addEventListener('input', (e) => {
        clearTimeout(gtmr);
        gtmr = setTimeout(() => { state.grammarSearch = e.target.value; renderGrammarView(); }, 100);
      });
    }
    const btnGmTable = document.getElementById('btnGramModeTable');
    const btnGmCard = document.getElementById('btnGramModeCard');
    const btnGmCollapse = document.getElementById('btnGramCollapseAll');
    if (btnGmTable) btnGmTable.addEventListener('click', () => { state.grammarViewMode = 'table'; renderGrammarView(); });
    if (btnGmCard) btnGmCard.addEventListener('click', () => { state.grammarViewMode = 'card'; renderGrammarView(); });
    if (btnGmCollapse) btnGmCollapse.addEventListener('click', () => { state.grammarExpandedIds.clear(); renderGrammarView(); });

    // Vocab search & filters
    let tmr = null;
    document.getElementById('vocabSearch').addEventListener('input', (e) => {
      clearTimeout(tmr);
      tmr = setTimeout(() => { state.vocabSearch = e.target.value; state.vocabPage = 1; renderVocabView(); }, 120);
    });
    document.getElementById('vocabPosFilter').addEventListener('change', (e) => { state.vocabPos = e.target.value; state.vocabPage = 1; renderVocabView(); });
    document.getElementById('btnVocabPrev').addEventListener('click', () => { if (state.vocabPage > 1) { state.vocabPage--; renderVocabView(); } });
    document.getElementById('btnVocabNext').addEventListener('click', () => { state.vocabPage++; renderVocabView(); });

    document.getElementById('vocabTableBody').addEventListener('change', (e) => {
      if (e.target.classList.contains('v-check')) {
        if (e.target.checked) state.vocabSelected.add(e.target.dataset.wid);
        else state.vocabSelected.delete(e.target.dataset.wid);
        renderVocabView();
      }
    });
    document.getElementById('vocabCheckAll').addEventListener('change', (e) => {
      document.querySelectorAll('.v-check').forEach((chk) => {
        if (e.target.checked) state.vocabSelected.add(chk.dataset.wid);
        else state.vocabSelected.delete(chk.dataset.wid);
      });
      renderVocabView();
    });

    function applySelBatch(fn, label) {
      const ids = Array.from(state.vocabSelected);
      if (!ids.length) return;
      ids.forEach((wid) => {
        const b = state.vocabBase.find((x) => x.word_id === wid);
        if (!b) return;
        state.edits.vocab[wid] = { ...(state.edits.vocab[wid] || {}), ...fn(getMergedVocab(b)) };
      });
      pushLog(label, ids.length, ids.slice(0, 4).join(', '));
      state.vocabSelected.clear();
      saveEdits();
      renderVocabView();
      showToast(`${label}：${ids.length} 条`);
    }

    document.getElementById('btnBatchVerify').addEventListener('click', () => applySelBatch(() => ({ qa_status: 'verified' }), '批量核验'));
    document.getElementById('btnBatchJunior').addEventListener('click', () => applySelBatch((c) => ({ stage: 'junior_new', qa_flags: (c.qa_flags || []).filter((f) => f !== 'missing_stage') }), '批量归为初中新增'));
    document.getElementById('btnBatchTag').addEventListener('click', () => {
      const tag = window.prompt('输入要添加的标签：');
      if (!tag || !tag.trim()) return;
      applySelBatch((c) => ({ custom_tags: Array.from(new Set([...(c.custom_tags || []), tag.trim()])) }), `批量打标签「${tag.trim()}」`);
    });
    document.getElementById('btnBatchExclude').addEventListener('click', () => applySelBatch(() => ({ qa_status: 'excluded' }), '批量排除'));
    document.getElementById('btnBatchClear').addEventListener('click', () => { state.vocabSelected.clear(); renderVocabView(); });

    document.getElementById('btnCloseDrawer').addEventListener('click', closeDrawer);
    document.getElementById('drawerBackdrop').addEventListener('click', (e) => { if (e.target.id === 'drawerBackdrop') closeDrawer(); });
    document.getElementById('imageLightbox').addEventListener('click', () => document.getElementById('imageLightbox').classList.remove('open'));
  }

  async function init() {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.getElementById('btnToggleTheme').textContent = '☀️';
    }
    loadEdits();
    bindEvents();

    try {
      const [meta, blueprint, qtypes, booksCatalog, grammarPoints, vocab, qaIssues, examsRegistry] = await Promise.all([
        fetch('./data/db/meta.json').then((r) => r.json()),
        fetch('./data/db/exam_blueprint.json').then((r) => r.json()),
        fetch('./data/db/question_types.json').then((r) => r.json()),
        fetch('./data/db/books.json').then((r) => r.json()),
        fetch('./data/db/grammar_points.json').then((r) => r.json()),
        fetch('./data/db/vocab_canonical.json').then((r) => r.json()),
        fetch('./data/db/qa_issues.json').then((r) => r.json()),
        fetch('./data/db/exams/registry.json').then((r) => (r.ok ? r.json() : { exams: [] })).catch(() => ({ exams: [] })),
      ]);
      state.meta = meta;
      state.blueprint = blueprint;
      state.qtypesBase = qtypes;
      state.booksCatalog = booksCatalog;
      state.grammarBase = grammarPoints;
      state.vocabBase = vocab;
      state.qaIssues = qaIssues;
      state.examsRegistry = examsRegistry;

      const posSel = document.getElementById('vocabPosFilter');
      Object.entries(meta.summary.vocab_pos_distribution).forEach(([p, c]) => {
        const o = document.createElement('option');
        o.value = p;
        o.textContent = `${p} (${c})`;
        posSel.appendChild(o);
      });

      updateTopIndicators();
      renderQtypesView();
    } catch (err) {
      document.getElementById('qtypeUpperStage').innerHTML = `<div style="padding:32px;color:var(--error);">加载数据库失败：${esc(err.message)}</div>`;
    }
  }

  init();
})();
