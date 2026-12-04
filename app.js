(() => {
  'use strict';

  const STORAGE_KEY = 'zk_datahub_v1_state';
  const PAGE_SIZE = 50;

  const TIER_LABELS = {
    gd_written_core: { label: '广东笔试核心', cls: 'badge-ok' },
    fs_listening_speaking_core: { label: '佛山听说核心', cls: 'badge-info' },
    gd_paper_listening: { label: '广东纸笔听力', cls: 'badge-warn' },
    extension_or_non_core: { label: '扩展 / 非中考', cls: 'badge-neutral' },
  };

  const Q_AUDIT_LABELS = {
    verified: { label: '已核验通过', cls: 'badge-ok', callout: 'ok' },
    needs_review: { label: '待人工复核', cls: 'badge-warn', callout: 'warn' },
    mismatch: { label: '口径冲突 / 非中考', cls: 'badge-err', callout: 'err' },
    missing_sample: { label: '缺口占位 · 待补样题', cls: 'badge-err', callout: 'err' },
  };

  const STAGE_LABELS = {
    junior_new: { label: '初中新增', cls: 'badge-ok' },
    textbook_untagged: { label: '教材实出·待补学段', cls: 'badge-warn' },
    primary_base: { label: '小学基础', cls: 'badge-neutral' },
  };

  const QA_STATUS_LABELS = {
    verified: { label: '已人工核验', cls: 'badge-ok' },
    clean: { label: '无问题', cls: 'badge-ok' },
    auto_fixed: { label: '已自动清洗', cls: 'badge-info' },
    needs_review: { label: '待人工复核', cls: 'badge-warn' },
    excluded: { label: '已排除出库', cls: 'badge-err' },
  };

  const FLAG_LABELS = {
    ocr_unit_anomaly: { label: '单元OCR异常', cls: 'err' },
    missing_stage: { label: '缺学段', cls: 'warn' },
    missing_phonetic: { label: '缺音标', cls: 'warn' },
    missing_unit_in_textbook: { label: '缺单元', cls: 'warn' },
    phonetic_space_fixed: { label: '音标已修', cls: 'info' },
    duplicate_merged: { label: '重复已并', cls: 'info' },
    pos_normalized: { label: '词性已规范', cls: 'info' },
  };

  const ALL_CANONICAL_POS = [
    'n.', 'v.', 'adj.', 'adv.', 'prep.', 'conj.', 'pron.',
    'det.', 'art.', 'num.', 'int.', 'modal', 'title',
    'phrase', 'phrasal_v.', 'prep_phrase'
  ];

  // Runtime state
  const state = {
    meta: null,
    blueprint: null,
    qtypesBase: [],
    vocabBase: [],
    qaIssues: null,
    occurrencesByWord: null,
    occurrencesLoading: false,
    schemasCache: {},

    // User persisted edits
    edits: {
      vocab: {},
      qtypes: {},
      log: [],
    },

    // UI state
    activeView: 'overview',
    selectedQtypeId: null,
    qtypeTierFilter: 'all',
    qtypeAuditFilter: 'all',
    qtypePreviewTab: 'rendered',

    vocabScope: 'junior_core',
    vocabSearch: '',
    vocabVol: 'all',
    vocabPos: 'all',
    vocabQaStatus: 'all',
    vocabFlag: 'all',
    vocabPage: 1,
    vocabSelectedIds: new Set(),
    drawerWordId: null,
    activeSchemaFile: 'vocab-canonical.schema.json',
  };

  // Utilities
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
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function loadPersistedEdits() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state.edits.vocab = parsed.vocab || {};
        state.edits.qtypes = parsed.qtypes || {};
        state.edits.log = Array.isArray(parsed.log) ? parsed.log : [];
      }
    } catch (err) {
      console.warn('Failed to parse persisted edits:', err);
    }
  }

  function savePersistedEdits() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.edits));
    } catch (err) {
      console.warn('Failed to save edits:', err);
    }
    updateEditIndicator();
  }

  function pushAuditLog(action, count, detail) {
    state.edits.log.unshift({
      ts: new Date().toLocaleString('zh-CN', { hour12: false }),
      action,
      count,
      detail,
    });
    if (state.edits.log.length > 80) state.edits.log.length = 80;
  }

  function updateEditIndicator() {
    const vCount = Object.keys(state.edits.vocab).length;
    const qCount = Object.keys(state.edits.qtypes).length;
    const total = vCount + qCount;
    const el = document.getElementById('editIndicator');
    if (total > 0) {
      el.textContent = `本地修订: ${total} (词 ${vCount} / 题型 ${qCount})`;
      el.classList.add('visible');
    } else {
      el.classList.remove('visible');
    }
  }

  // Merged getters (base + user edits)
  function getMergedQtype(base) {
    const patch = state.edits.qtypes[base.id];
    return patch ? { ...base, ...patch, _edited: true } : { ...base, _edited: false };
  }

  function getAllQtypes() {
    return state.qtypesBase.map(getMergedQtype);
  }

  function getMergedVocab(base) {
    const patch = state.edits.vocab[base.word_id];
    if (!patch) return { ...base, _edited: false };
    const merged = { ...base, ...patch, _edited: true };
    merged.stage_label = (STAGE_LABELS[merged.stage] || {}).label || merged.stage;
    merged.in_junior_core = merged.stage === 'junior_new' || merged.stage === 'textbook_untagged';
    return merged;
  }

  function getAllVocab() {
    return state.vocabBase.map(getMergedVocab);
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

  // View switching
  function switchView(viewName) {
    state.activeView = viewName;
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });
    if (viewName === 'overview') renderOverview();
    if (viewName === 'qtypes') renderQtypesView();
    if (viewName === 'vocab') renderVocabView();
    if (viewName === 'cleaning') renderCleaningQueue();
    if (viewName === 'export') renderExportView();
  }

  // ==================== VIEW 1: OVERVIEW ====================
  function renderOverview() {
    const vocab = getAllVocab();
    const qtypes = getAllQtypes();

    const juniorCore = vocab.filter((w) => w.in_junior_core && w.qa_status !== 'excluded').length;
    const verifiedCount = vocab.filter((w) => w.qa_status === 'verified' || w.qa_status === 'clean').length;
    const needsReviewVocab = vocab.filter((w) => w.qa_status === 'needs_review').length;

    const gdWrittenReady = qtypes.filter((q) => q.zhongkao_tier === 'gd_written_core' && q.rendered_sample).length;
    const gdWrittenTotal = qtypes.filter((q) => q.zhongkao_tier === 'gd_written_core').length;
    const missingPlaceholders = qtypes.filter((q) => q.audit_status === 'missing_sample').length;

    const kpiHtml = `
      <div class="kpi-card">
        <div class="kpi-label">规范词库主键（原始 2,674 行归并）</div>
        <div class="kpi-value">${vocab.length.toLocaleString()}</div>
        <div class="kpi-meta">初中核心 <strong>${juniorCore.toLocaleString()}</strong> · 小学基础 ${vocab.filter(w => w.stage === 'primary_base').length}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">词库质检进度</div>
        <div class="kpi-value">${needsReviewVocab} <span style="font-size:13px; font-weight:500; color:var(--ink-muted);">待复核</span></div>
        <div class="kpi-meta">已核验/无问题 <strong>${verifiedCount}</strong> · 自动清洗 ${vocab.filter(w => w.qa_status === 'auto_fixed').length}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">中考题型双检（原 41 题型过滤）</div>
        <div class="kpi-value">${gdWrittenReady}/${gdWrittenTotal} <span style="font-size:13px; font-weight:500; color:var(--ink-muted);">广东笔试有样题</span></div>
        <div class="kpi-meta">缺口占位 <strong>${missingPlaceholders}</strong>（回答问题 + 佛山听说3大题）</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">ETL 自动修复条目累计</div>
        <div class="kpi-value">${(
          (state.meta.summary.etl_fixes.rows_pos_normalized || 0) +
          (state.meta.summary.etl_fixes.rows_phonetic_fixed || 0) +
          (state.meta.summary.etl_fixes.rows_empty_unit_shadow_dup || 0) +
          (state.meta.summary.etl_fixes.rows_same_unit_dup || 0)
        ).toLocaleString()}</div>
        <div class="kpi-meta">词性规范 + 音标修空格 + 重复行归并</div>
      </div>
    `;
    document.getElementById('overviewKpis').innerHTML = kpiHtml;

    // Rules summary list
    const rulesHtml = state.qaIssues.rules
      .map((r) => {
        const sevMap = {
          auto_fixed: { label: '已自动清洗', cls: 'badge-info' },
          needs_review: { label: '待人工复核', cls: 'badge-warn' },
          critical: { label: '核心缺口', cls: 'badge-err' },
        };
        const sev = sevMap[r.severity] || { label: r.severity, cls: 'badge-neutral' };
        return `
          <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:10px 0; border-bottom:1px solid var(--border);">
            <div style="min-width:0;">
              <div style="font-weight:600; font-size:13px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span class="badge ${sev.cls}">${sev.label}</span>
                <span>${esc(r.title)}</span>
              </div>
              <div style="font-size:12px; color:var(--ink-muted); margin-top:3px;">
                涉及 <strong class="mono">${r.affected_words}</strong> 个条目 / <span class="mono">${r.affected_rows}</span> 条原始记录
              </div>
            </div>
            <button class="btn btn-sm" data-overview-jump="${esc(r.domain)}" data-overview-flag="${esc(r.filter_flag)}">查看 →</button>
          </div>
        `;
      })
      .join('');
    document.getElementById('overviewRulesSummary').innerHTML = rulesHtml;

    // Distributions
    const stageCounts = {
      junior_new: vocab.filter((w) => w.stage === 'junior_new').length,
      textbook_untagged: vocab.filter((w) => w.stage === 'textbook_untagged').length,
      primary_base: vocab.filter((w) => w.stage === 'primary_base').length,
    };
    const posEntries = Object.entries(state.meta.summary.vocab_pos_distribution).slice(0, 10);
    document.getElementById('overviewDistributions').innerHTML = `
      <div style="margin-bottom:14px;">
        <div style="font-size:12px; font-weight:600; color:var(--ink-secondary); margin-bottom:8px;">按学段分布（1,873 唯一主键）</div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <span class="badge badge-ok">初中新增：${stageCounts.junior_new}</span>
          <span class="badge badge-warn">教材实出·待补学段：${stageCounts.textbook_untagged}</span>
          <span class="badge badge-neutral">小学基础（义务教育底词）：${stageCounts.primary_base}</span>
        </div>
      </div>
      <div>
        <div style="font-size:12px; font-weight:600; color:var(--ink-secondary); margin-bottom:8px;">Top 10 规范词性（已从 36 种混写统一）</div>
        <div style="display:flex; flex-wrap:wrap; gap:6px;">
          ${posEntries.map(([pos, cnt]) => `<span class="pos-tag">${esc(pos)} <strong>${cnt}</strong></span>`).join('')}
        </div>
      </div>
    `;
  }

  // ==================== VIEW 2: QUESTION TYPES AUDIT ====================
  function renderBlueprintStrip() {
    const qtypes = getAllQtypes();
    const qById = new Map(qtypes.map((q) => [q.id, q]));

    const html = state.blueprint.parts
      .map((part) => {
        const chips = part.slots
          .map((slot) => {
            const linked = slot.question_type_ids.map((id) => qById.get(id)).filter(Boolean);
            const firstId = slot.question_type_ids[0];
            const isSelected = state.selectedQtypeId && slot.question_type_ids.includes(state.selectedQtypeId);

            let dotCls = 'dot-ready';
            let statusText = '已就绪';
            if (slot.coverage_status === 'missing_in_source_taxonomy') {
              dotCls = 'dot-missing';
              statusText = '缺样题占位';
            } else if (slot.coverage_status.includes('partial') || slot.coverage_status.includes('easy')) {
              dotCls = 'dot-partial';
              statusText = slot.coverage_status.includes('partial') ? '仅含A篇' : '样题偏易';
            }

            return `
              <button class="slot-chip ${isSelected ? 'active' : ''}" data-select-qtype="${esc(firstId)}">
                <div class="slot-chip-top">
                  <span class="slot-dot ${dotCls}"></span>
                  <span>${esc(slot.section_no)}. ${esc(slot.name)}</span>
                </div>
                <div style="display:flex; justify-content:space-between; gap:10px; font-size:11px; color:var(--ink-muted);">
                  <span class="mono">${slot.score}分</span>
                  <span>${statusText} (${linked.length})</span>
                </div>
              </button>
            `;
          })
          .join('');

        return `
          <div class="blueprint-part">
            <div class="blueprint-part-head">
              <div class="blueprint-part-title">${esc(part.title)}</div>
              <div class="blueprint-score">${part.score} 分（${part.weight_pct}%）</div>
            </div>
            <div class="slot-chips">${chips}</div>
          </div>
        `;
      })
      .join('');

    document.getElementById('blueprintStrip').innerHTML = html;
  }

  function renderQtypesView() {
    renderBlueprintStrip();
    const all = getAllQtypes();

    // Update tier counts on segmented buttons
    document.querySelectorAll('#qtypeTierFilter .seg-btn').forEach((btn) => {
      const t = btn.dataset.tier;
      btn.classList.toggle('active', t === state.qtypeTierFilter);
      const cnt = t === 'all' ? all.length : all.filter((q) => q.zhongkao_tier === t).length;
      const baseLabel = btn.textContent.replace(/\s*\(\d+\)$/, '');
      btn.textContent = `${baseLabel} (${cnt})`;
    });
    document.getElementById('qtypeAuditFilter').value = state.qtypeAuditFilter;

    const filtered = all.filter((q) => {
      if (state.qtypeTierFilter !== 'all' && q.zhongkao_tier !== state.qtypeTierFilter) return false;
      if (state.qtypeAuditFilter !== 'all' && q.audit_status !== state.qtypeAuditFilter) return false;
      return true;
    });

    document.getElementById('qtypeFilterMeta').textContent = `显示 ${filtered.length} / ${all.length} 项`;

    if (!state.selectedQtypeId || !filtered.some((q) => q.id === state.selectedQtypeId)) {
      state.selectedQtypeId = filtered[0] ? filtered[0].id : null;
    }

    const listHtml = filtered.length
      ? filtered
          .map((q) => {
            const tier = TIER_LABELS[q.zhongkao_tier] || { label: q.zhongkao_tier, cls: 'badge-neutral' };
            const aud = Q_AUDIT_LABELS[q.audit_status] || { label: q.audit_status, cls: 'badge-neutral' };
            const activeCls = q.id === state.selectedQtypeId ? 'active' : '';
            return `
              <button class="qtype-item ${activeCls}" data-select-qtype="${esc(q.id)}">
                <div class="qtype-item-title">
                  <span>${esc(q.display_name)}${q._edited ? ' *' : ''}</span>
                  <span class="badge ${aud.cls}">${aud.label}</span>
                </div>
                <div class="qtype-item-meta">
                  <span class="badge ${tier.cls}">${tier.label}</span>
                  <span class="mono">${esc(q.id)}</span>
                  ${q.format_spec && q.format_spec.itemCount ? `<span>· ${esc(q.format_spec.itemCount)}</span>` : ''}
                </div>
                <div style="font-size:11.5px; color:var(--ink-secondary); margin-top:5px;">
                  ${esc(q.audit_verdict)}
                </div>
              </button>
            `;
          })
          .join('')
      : `<div class="card"><div class="card-body" style="color:var(--ink-muted);">当前筛选条件下无题型记录</div></div>`;

    document.getElementById('qtypeList').innerHTML = listHtml;
    renderQtypeDetail(filtered.find((q) => q.id === state.selectedQtypeId) || null);
  }

  function renderRenderedSampleHtml(q) {
    const rs = q.rendered_sample;
    if (!rs) {
      return `
        <div class="sample-paper" style="text-align:center; padding:32px 20px; color:var(--ink-muted);">
          <div style="font-weight:600; color:var(--ink); margin-bottom:6px;">当前无结构化渲染样题</div>
          <div>${q.source_origin === 'blueprint_gap_placeholder' ? '该条目为按广东/佛山中考 120 分标准自动补建的缺口占位，待后续录入真题语料。' : '原题型库该条目仅附带扫描样图，未构建结构化样题 JSON。'}</div>
        </div>
      `;
    }

    const parts = [];
    if (rs.heading) parts.push(`<h4 class="sample-heading">${esc(rs.heading)}</h4>`);
    if (rs.instruction) parts.push(`<p class="sample-instruction">${esc(rs.instruction)}</p>`);

    if (Array.isArray(rs.wordBank) && rs.wordBank.length) {
      parts.push(`<div class="word-bank-box">${rs.wordBank.map((w) => `<span class="word-bank-item">${esc(w)}</span>`).join('')}</div>`);
    }

    if (rs.poster && typeof rs.poster === 'object') {
      parts.push(`
        <div style="border:1px solid var(--border-strong); border-radius:8px; padding:12px 14px; background:#fff; margin-bottom:12px;">
          <div style="font-weight:700; margin-bottom:4px;">${esc(rs.poster.title || '应用文图表')}</div>
          ${rs.poster.subtitle ? `<div style="font-size:12px; color:var(--ink-muted); margin-bottom:6px;">${esc(rs.poster.subtitle)}</div>` : ''}
          ${rs.poster.body ? `<div style="font-size:12.5px; white-space:pre-line;">${esc(rs.poster.body)}</div>` : ''}
        </div>
      `);
    }

    if (Array.isArray(rs.paragraphs)) {
      rs.paragraphs.forEach((p) => {
        parts.push(`<p class="sample-para">${esc(p)}</p>`);
      });
    }

    if (Array.isArray(rs.options) && rs.options.length) {
      parts.push(
        `<div class="sample-options-grid">${rs.options
          .map(
            (o) => `
          <div class="sample-opt-row">
            <strong class="mono">${esc(o.num)}.</strong> ${esc((o.choices || []).join('   '))}
            ${o.point ? `<div style="font-size:11px; color:var(--accent); margin-top:2px;">考点：${esc(o.point)}</div>` : ''}
          </div>`
          )
          .join('')}</div>`
      );
    }

    if (Array.isArray(rs.questions) && rs.questions.length) {
      parts.push(
        `<div class="stack-16" style="gap:10px; margin-top:12px;">${rs.questions
          .map((item) => {
            const choices = Array.isArray(item.choices)
              ? `<div style="margin-top:4px; color:var(--ink-secondary); font-size:12.5px;">${item.choices.map((c) => `<div>${esc(c)}</div>`).join('')}</div>`
              : '';
            const pics = Array.isArray(item.pictures)
              ? `<div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:5px;">${item.pictures.map((p) => `<span class="pos-tag">${esc(p.label)}. ${esc(p.caption || p.icon)}</span>`).join('')}</div>`
              : '';
            return `
              <div class="sample-opt-row">
                <div><strong class="mono">${esc(item.num)}.</strong> ${esc(item.stem || '')}</div>
                ${choices}${pics}
                ${item.point ? `<div style="font-size:11px; color:var(--accent); margin-top:3px;">考点：${esc(item.point)}</div>` : ''}
              </div>
            `;
          })
          .join('')}</div>`
      );
    }

    if (Array.isArray(rs.sentencePool) && rs.sentencePool.length) {
      parts.push(
        `<div style="margin-top:12px; padding:10px 12px; border:1px solid var(--border); border-radius:6px; background:#fff;">
          <div style="font-size:12px; font-weight:700; margin-bottom:6px;">备选句子池</div>
          ${rs.sentencePool.map((s) => `<div style="font-size:12.5px; margin-bottom:4px;"><strong>${esc(s.label || '')}</strong> ${esc(s.text || s)}</div>`).join('')}
        </div>`
      );
    }

    if (Array.isArray(rs.formRows) && rs.formRows.length) {
      parts.push(
        `<table class="data-table" style="margin-top:10px; border:1px solid var(--border);"><tbody>${rs.formRows
          .map((row) => `<tr><th style="width:32%;">${esc(row.label || row.field || '')}</th><td>${esc(row.value || row.blank || '')}</td></tr>`)
          .join('')}</tbody></table>`
      );
    }

    if (rs.mindmap && typeof rs.mindmap === 'object') {
      const branches = rs.mindmap.branches || [];
      parts.push(`
        <div style="margin-top:10px; padding:12px; border:1px solid var(--border); border-radius:8px; background:#fff;">
          <div style="font-weight:700; margin-bottom:8px;">思维导图中心：${esc(rs.mindmap.center || '')}</div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:8px;">
            ${branches
              .map(
                (b) => `
              <div style="border:1px solid var(--border); border-radius:6px; padding:8px; background:var(--surface-subtle);">
                <div style="font-weight:600; font-size:12.5px;">${esc(b.title || b.label || '')}</div>
                <div style="font-size:12px; color:var(--ink-secondary); margin-top:4px;">${esc((b.points || b.items || []).join(' / '))}</div>
              </div>`
              )
              .join('')}
          </div>
        </div>
      `);
    }

    if (Array.isArray(rs.bulletPoints) && rs.bulletPoints.length) {
      parts.push(
        `<ul style="margin:8px 0; padding-left:20px; font-size:13px;">${rs.bulletPoints.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
      );
    }

    if (Array.isArray(rs.passages) && rs.passages.length) {
      rs.passages.forEach((p, idx) => {
        parts.push(`
          <div style="margin-top:10px; padding:10px 12px; border:1px solid var(--border); border-radius:6px; background:#fff;">
            <div style="font-weight:700; font-size:12.5px; margin-bottom:6px;">${esc(p.title || `独白/短文 ${idx + 1}`)}</div>
            ${(p.questions || []).map((qq) => `<div style="font-size:12.5px; margin-bottom:6px;"><strong class="mono">${esc(qq.num)}.</strong> ${esc(qq.stem)}<div style="color:var(--ink-secondary);">${esc((qq.choices || []).join('  '))}</div></div>`).join('')}
          </div>
        `);
      });
    }

    return `<div class="sample-paper">${parts.join('')}</div>`;
  }

  function renderQtypeDetail(q) {
    const container = document.getElementById('qtypeDetail');
    if (!q) {
      container.innerHTML = `<div class="card-body" style="color:var(--ink-muted);">请从左侧选择一个题型进行双检与配置</div>`;
      return;
    }

    const aud = Q_AUDIT_LABELS[q.audit_status] || { label: q.audit_status, cls: 'badge-neutral', callout: 'warn' };
    const tier = TIER_LABELS[q.zhongkao_tier] || { label: q.zhongkao_tier, cls: 'badge-neutral' };

    let previewContent = '';
    if (state.qtypePreviewTab === 'rendered') {
      previewContent = renderRenderedSampleHtml(q);
    } else if (state.qtypePreviewTab === 'image') {
      previewContent = q.sample_image
        ? `<div class="sample-img-wrap"><img id="qtypePreviewImg" src="${esc(q.sample_image)}" alt="${esc(q.display_name)} 样图" /><div style="font-size:12px; color:var(--ink-muted); margin-top:6px;">点击图片放大查看原图</div></div>`
        : `<div class="sample-paper" style="text-align:center; color:var(--ink-muted); padding:28px;">该缺口占位条目暂无样图</div>`;
    } else {
      previewContent = `<pre class="code-block">${esc(JSON.stringify(q, null, 2))}</pre>`;
    }

    container.innerHTML = `
      <div class="card-header">
        <div>
          <h2 class="card-title">${esc(q.display_name)}</h2>
          <p class="card-subtitle mono">${esc(q.id)} · ${esc(q.modality)} / ${esc(q.skill)} · 原标年级: [${(q.grades || []).join(', ')}]</p>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <span class="badge ${tier.cls}">${tier.label}</span>
          <span class="badge ${aud.cls}">${aud.label}</span>
        </div>
      </div>

      <div class="card-body">
        <div class="audit-callout ${aud.callout}">
          <div class="audit-callout-title">双检结论：${esc(q.audit_verdict)}</div>
          <div class="audit-callout-body">${esc(q.audit_notes)}</div>
          ${q.recommended_action ? `<div style="margin-top:8px; font-size:12px; font-weight:600;">建议动作：${esc(q.recommended_action)}</div>` : ''}
        </div>

        <div style="border:1px solid var(--border); border-radius:10px; padding:14px 16px; margin-bottom:18px; background:var(--surface-subtle);">
          <div style="font-size:13px; font-weight:700; margin-bottom:10px;">人工定级与口径修订（保存在本地工作台）</div>
          <div class="field-grid">
            <div class="field-group" style="margin:0;">
              <label class="field-label" for="editQtypeTier">中考归属层级</label>
              <select id="editQtypeTier" class="select">
                <option value="gd_written_core" ${q.zhongkao_tier === 'gd_written_core' ? 'selected' : ''}>广东中考笔试核心 (90分体系)</option>
                <option value="fs_listening_speaking_core" ${q.zhongkao_tier === 'fs_listening_speaking_core' ? 'selected' : ''}>佛山中考人机听说核心 (30分体系)</option>
                <option value="gd_paper_listening" ${q.zhongkao_tier === 'gd_paper_listening' ? 'selected' : ''}>广东统考纸笔听力（非佛山机考）</option>
                <option value="extension_or_non_core" ${q.zhongkao_tier === 'extension_or_non_core' ? 'selected' : ''}>扩展 / 变体 / 非广东现行中考</option>
              </select>
            </div>
            <div class="field-group" style="margin:0;">
              <label class="field-label" for="editQtypeAuditStatus">核验状态</label>
              <select id="editQtypeAuditStatus" class="select">
                <option value="verified" ${q.audit_status === 'verified' ? 'selected' : ''}>已核验通过</option>
                <option value="needs_review" ${q.audit_status === 'needs_review' ? 'selected' : ''}>待人工复核</option>
                <option value="mismatch" ${q.audit_status === 'mismatch' ? 'selected' : ''}>口径冲突 / 非中考</option>
                <option value="missing_sample" ${q.audit_status === 'missing_sample' ? 'selected' : ''}>缺口占位（待补样题）</option>
              </select>
            </div>
          </div>
          <div class="field-group" style="margin-top:10px;">
            <label class="field-label" for="editQtypeName">标准题型名称</label>
            <input id="editQtypeName" class="input" type="text" value="${esc(q.display_name)}" />
          </div>
          <div class="field-group" style="margin-bottom:10px;">
            <label class="field-label" for="editQtypeNotes">你的双检/清洗备注</label>
            <textarea id="editQtypeNotes" class="textarea">${esc(q.audit_notes || '')}</textarea>
          </div>
          <div style="display:flex; gap:8px; justify-content:flex-end;">
            ${q._edited ? `<button id="btnRevertQtype" class="btn btn-sm">恢复默认</button>` : ''}
            <button id="btnSaveQtype" class="btn btn-primary btn-sm">保存本题型定级</button>
          </div>
        </div>

        <div class="subtabs">
          <button class="subtab ${state.qtypePreviewTab === 'rendered' ? 'active' : ''}" data-qtab="rendered">结构化样题渲染</button>
          <button class="subtab ${state.qtypePreviewTab === 'image' ? 'active' : ''}" data-qtab="image">原始样图${q.sample_image ? '' : '（无）'}</button>
          <button class="subtab ${state.qtypePreviewTab === 'json' ? 'active' : ''}" data-qtab="json">规范 JSON 数据</button>
        </div>

        ${previewContent}
      </div>
    `;

    // Bind detail events
    document.querySelectorAll('[data-qtab]').forEach((b) => {
      b.addEventListener('click', () => {
        state.qtypePreviewTab = b.dataset.qtab;
        renderQtypeDetail(q);
      });
    });

    const imgEl = document.getElementById('qtypePreviewImg');
    if (imgEl) {
      imgEl.addEventListener('click', () => openLightbox(imgEl.src));
    }

    document.getElementById('btnSaveQtype').addEventListener('click', () => {
      const nextTier = document.getElementById('editQtypeTier').value;
      const nextStatus = document.getElementById('editQtypeAuditStatus').value;
      const nextName = document.getElementById('editQtypeName').value.trim() || q.display_name;
      const nextNotes = document.getElementById('editQtypeNotes').value.trim();

      state.edits.qtypes[q.id] = {
        zhongkao_tier: nextTier,
        audit_status: nextStatus,
        display_name: nextName,
        audit_notes: nextNotes,
      };
      pushAuditLog('修订题型定级', 1, `${q.id} → ${TIER_LABELS[nextTier].label} / ${Q_AUDIT_LABELS[nextStatus].label}`);
      savePersistedEdits();
      renderQtypesView();
      showToast(`已保存题型「${nextName}」的核验修订`);
    });

    const revertBtn = document.getElementById('btnRevertQtype');
    if (revertBtn) {
      revertBtn.addEventListener('click', () => {
        delete state.edits.qtypes[q.id];
        pushAuditLog('恢复题型默认', 1, q.id);
        savePersistedEdits();
        renderQtypesView();
        showToast('已恢复本题型默认审计值');
      });
    }
  }

  // ==================== VIEW 3: VOCABULARY CLEANING ====================
  function getFilteredVocab() {
    const all = getAllVocab();
    const q = state.vocabSearch.trim().toLowerCase();

    return all.filter((w) => {
      if (state.vocabScope === 'junior_core' && !w.in_junior_core) return false;
      if (state.vocabScope === 'junior_new' && w.stage !== 'junior_new') return false;
      if (state.vocabScope === 'textbook_untagged' && w.stage !== 'textbook_untagged') return false;
      if (state.vocabScope === 'primary_base' && w.stage !== 'primary_base') return false;

      if (state.vocabVol !== 'all' && !(w.volumes || []).includes(state.vocabVol)) return false;
      if (state.vocabPos !== 'all' && !(w.pos_canonical || []).includes(state.vocabPos)) return false;
      if (state.vocabQaStatus !== 'all' && w.qa_status !== state.vocabQaStatus) return false;
      if (state.vocabFlag !== 'all' && !(w.qa_flags || []).includes(state.vocabFlag)) return false;

      if (q) {
        const hay = `${w.display_word} ${w.lemma} ${w.word_id} ${w.primary_meaning_zh} ${(w.units_clean || []).join(' ')} ${(w.custom_tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderVocabView() {
    const all = getAllVocab();
    // Update scope counts
    const counts = {
      junior_core: all.filter((w) => w.in_junior_core).length,
      all: all.length,
      junior_new: all.filter((w) => w.stage === 'junior_new').length,
      textbook_untagged: all.filter((w) => w.stage === 'textbook_untagged').length,
      primary_base: all.filter((w) => w.stage === 'primary_base').length,
    };
    document.querySelectorAll('#vocabScopeGroup .seg-btn').forEach((btn) => {
      const sc = btn.dataset.scope;
      btn.classList.toggle('active', sc === state.vocabScope);
      const baseText = btn.textContent.replace(/\s*\([\d,]+\)$/, '');
      btn.textContent = `${baseText} (${counts[sc].toLocaleString()})`;
    });

    document.getElementById('vocabSearch').value = state.vocabSearch;
    document.getElementById('vocabVolFilter').value = state.vocabVol;
    document.getElementById('vocabPosFilter').value = state.vocabPos;
    document.getElementById('vocabQaStatusFilter').value = state.vocabQaStatus;
    document.getElementById('vocabFlagFilter').value = state.vocabFlag;

    const filtered = getFilteredVocab();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.vocabPage > totalPages) state.vocabPage = totalPages;
    const start = (state.vocabPage - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);

    const tbody = document.getElementById('vocabTableBody');
    if (!slice.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:32px; color:var(--ink-muted);">无匹配词条，可尝试重置筛选条件</td></tr>`;
    } else {
      tbody.innerHTML = slice
        .map((w) => {
          const checked = state.vocabSelectedIds.has(w.word_id);
          const stageBadge = STAGE_LABELS[w.stage] || { label: w.stage, cls: 'badge-neutral' };
          const qaBadge = QA_STATUS_LABELS[w.qa_status] || { label: w.qa_status, cls: 'badge-neutral' };
          const posHtml = (w.pos_canonical || []).map((p) => `<span class="pos-tag">${esc(p)}</span>`).join('');
          const unitsDisplay = (w.units_clean || []).length
            ? w.units_clean.slice(0, 2).join(' / ') + (w.units_clean.length > 2 ? ` +${w.units_clean.length - 2}` : '')
            : (w.volumes || []).join(', ');
          const flagsHtml = (w.qa_flags || [])
            .map((f) => {
              const info = FLAG_LABELS[f] || { label: f, cls: '' };
              return `<span class="flag-chip ${info.cls}">${info.label}</span>`;
            })
            .join('');

          return `
            <tr class="${checked ? 'row-selected' : ''}">
              <td><input type="checkbox" class="vocab-row-check" data-wid="${esc(w.word_id)}" ${checked ? 'checked' : ''} /></td>
              <td>
                <div class="word-cell-main" data-open-word="${esc(w.word_id)}">
                  ${esc(w.display_word)}${w._edited ? ' <span style="color:var(--accent);">●</span>' : ''}
                </div>
                <div class="mono" style="font-size:11px; color:var(--ink-muted);">${esc(w.word_id)} · ${w.occurrence_count}行</div>
              </td>
              <td>${posHtml}</td>
              <td class="phonetic-text">${w.phonetic_uk ? esc(w.phonetic_uk) : '<span style="color:var(--warn-ink);">缺失</span>'}</td>
              <td style="max-width:240px;">${esc(w.primary_meaning_zh)}</td>
              <td><span class="badge ${stageBadge.cls}">${stageBadge.label}</span></td>
              <td style="font-size:12px; color:var(--ink-secondary); max-width:170px;">${esc(unitsDisplay)}</td>
              <td style="min-width:170px;">
                <div style="margin-bottom:3px;"><span class="badge ${qaBadge.cls}">${qaBadge.label}</span></div>
                <div>${flagsHtml}</div>
              </td>
            </tr>
          `;
        })
        .join('');
    }

    // Batch bar state
    const selCount = state.vocabSelectedIds.size;
    const batchBar = document.getElementById('vocabBatchBar');
    batchBar.classList.toggle('visible', selCount > 0);
    document.getElementById('vocabSelectedCount').textContent = selCount;

    const allPageChecked = slice.length > 0 && slice.every((w) => state.vocabSelectedIds.has(w.word_id));
    document.getElementById('vocabCheckAll').checked = allPageChecked;

    document.getElementById('vocabPageSummary').textContent =
      `共匹配 ${filtered.length.toLocaleString()} 个唯一词条 · 当前显示第 ${filtered.length ? start + 1 : 0}–${Math.min(start + PAGE_SIZE, filtered.length)} 条`;
    document.getElementById('vocabPageNum').textContent = `${state.vocabPage} / ${totalPages}`;
    document.getElementById('btnVocabPrev').disabled = state.vocabPage <= 1;
    document.getElementById('btnVocabNext').disabled = state.vocabPage >= totalPages;
  }

  // Lazy load raw occurrences for drawer provenance
  async function ensureOccurrencesLoaded() {
    if (state.occurrencesByWord) return state.occurrencesByWord;
    if (state.occurrencesLoading) return null;
    state.occurrencesLoading = true;
    try {
      const resp = await fetch('./data/db/vocab_occurrences.json');
      const arr = await resp.json();
      const map = new Map();
      for (const row of arr) {
        if (!map.has(row.word_id)) map.set(row.word_id, []);
        map.get(row.word_id).push(row);
      }
      state.occurrencesByWord = map;
      return map;
    } finally {
      state.occurrencesLoading = false;
    }
  }

  async function openWordDrawer(wordId) {
    const base = state.vocabBase.find((w) => w.word_id === wordId);
    if (!base) return;
    const w = getMergedVocab(base);
    state.drawerWordId = wordId;

    document.getElementById('drawerWordTitle').textContent = w.display_word;
    document.getElementById('drawerWordSub').textContent = `${w.word_id} · lemma: ${w.lemma} · 原始出现 ${w.occurrence_count} 行`;
    document.getElementById('vocabDrawerBackdrop').classList.add('open');

    renderDrawerContent(w, null);
    const map = await ensureOccurrencesLoaded();
    if (state.drawerWordId === wordId && map) {
      renderDrawerContent(getMergedVocab(base), map.get(wordId) || []);
    }
  }

  function renderDrawerContent(w, occs) {
    const diffRows = [];
    if ((w.pos_raw_list || []).join(', ') !== (w.pos_canonical || []).join(', ')) {
      diffRows.push(`
        <div class="diff-row">
          <span style="font-weight:600;">词性规范化：</span>
          <span class="diff-old">${esc((w.pos_raw_list || []).join(' / '))}</span>
          <span>→</span>
          <span class="diff-new">${esc((w.pos_canonical || []).join(', '))}</span>
        </div>
      `);
    }
    if ((w.qa_flags || []).includes('phonetic_space_fixed')) {
      diffRows.push(`
        <div class="diff-row">
          <span style="font-weight:600;">音标空格修复：</span>
          <span class="diff-old">${esc((w.phonetic_raw_list || []).join(' / '))}</span>
          <span>→</span>
          <span class="diff-new">${esc(w.phonetic_uk)}</span>
        </div>
      `);
    }
    if ((w.unit_anomalies || []).length) {
      w.unit_anomalies.forEach((an) => {
        diffRows.push(`
          <div class="diff-row">
            <span style="font-weight:600; color:var(--err-ink);">单元OCR异常：</span>
            <span class="diff-old">${esc(an.volume)} ${esc(an.unit_raw)} (p.${esc(an.page)})</span>
            <span>→ 建议</span>
            <span class="diff-new">${esc(an.volume)} ${esc(an.unit_suggested)}</span>
          </div>
        `);
      });
    }

    const posChecks = ALL_CANONICAL_POS.map((p) => {
      const active = (w.pos_canonical || []).includes(p);
      return `<label style="display:inline-flex; align-items:center; gap:4px; margin:2px 8px 2px 0; font-size:12px; font-family:var(--font-mono); cursor:pointer;">
        <input type="checkbox" class="drawer-pos-check" value="${esc(p)}" ${active ? 'checked' : ''} /> ${esc(p)}
      </label>`;
    }).join('');

    let occHtml = `<div style="font-size:12.5px; color:var(--ink-muted);">正在加载原始 Excel 溯源行...</div>`;
    if (Array.isArray(occs)) {
      const dedupLabel = {
        primary: { text: '主记录', cls: 'badge-ok' },
        curriculum_master: { text: '主词表', cls: 'badge-info' },
        empty_unit_shadow_dup: { text: '空单元影子重复', cls: 'badge-warn' },
        same_unit_dup_merged: { text: '同单元重复已并', cls: 'badge-warn' },
      };
      occHtml = `
        <div class="table-scroll" style="border:1px solid var(--border); border-radius:8px;">
          <table class="data-table" style="font-size:12px;">
            <thead>
              <tr>
                <th>行号</th>
                <th>册次 / 单元(原→清)</th>
                <th>页码</th>
                <th>词性(原)</th>
                <th>归并状态</th>
              </tr>
            </thead>
            <tbody>
              ${occs
                .map((o) => {
                  const dl = dedupLabel[o.dedup_status] || { text: o.dedup_status, cls: 'badge-neutral' };
                  const unitStr = o.unit_anomaly
                    ? `<span style="color:var(--err-ink); text-decoration:line-through;">${esc(o.unit_raw)}</span> → <strong>${esc(o.unit_cleaned)}</strong>`
                    : esc(o.unit_raw || '（空）');
                  return `
                    <tr>
                      <td class="mono">#${o.row_num}</td>
                      <td>${esc(o.volume)} · ${unitStr}</td>
                      <td class="mono">${esc(o.page || '-')}</td>
                      <td>${esc(o.pos_raw)}</td>
                      <td><span class="badge ${dl.cls}">${dl.text}</span></td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    document.getElementById('drawerBody').innerHTML = `
      ${diffRows.length ? `<div class="diff-box"><div style="font-weight:700; margin-bottom:4px;">ETL 清洗对比（Before → After）</div>${diffRows.join('')}</div>` : ''}

      <div class="field-grid">
        <div class="field-group" style="margin:0;">
          <label class="field-label" for="dwDisplayWord">规范词形 (display_word)</label>
          <input id="dwDisplayWord" class="input" type="text" value="${esc(w.display_word)}" />
        </div>
        <div class="field-group" style="margin:0;">
          <label class="field-label" for="dwPhonetic">UK 音标 (phonetic_uk)</label>
          <input id="dwPhonetic" class="input mono" type="text" value="${esc(w.phonetic_uk || '')}" placeholder="如 /ˈred.i/" />
        </div>
      </div>

      <div class="field-group" style="margin-top:12px;">
        <label class="field-label">规范词性 (pos_canonical)</label>
        <div style="border:1px solid var(--border); border-radius:6px; padding:8px 10px; background:var(--surface-subtle);">
          ${posChecks}
        </div>
      </div>

      <div class="field-group">
        <label class="field-label" for="dwMeaning">中文释义 (primary_meaning_zh)</label>
        <input id="dwMeaning" class="input" type="text" value="${esc(w.primary_meaning_zh)}" />
      </div>

      <div class="field-grid">
        <div class="field-group" style="margin:0;">
          <label class="field-label" for="dwStage">学段归属 (stage)</label>
          <select id="dwStage" class="select">
            <option value="junior_new" ${w.stage === 'junior_new' ? 'selected' : ''}>初中新增 (junior_new)</option>
            <option value="textbook_untagged" ${w.stage === 'textbook_untagged' ? 'selected' : ''}>教材实出·待补学段 (textbook_untagged)</option>
            <option value="primary_base" ${w.stage === 'primary_base' ? 'selected' : ''}>小学基础 (primary_base)</option>
          </select>
        </div>
        <div class="field-group" style="margin:0;">
          <label class="field-label" for="dwQaStatus">质检状态 (qa_status)</label>
          <select id="dwQaStatus" class="select">
            <option value="verified" ${w.qa_status === 'verified' ? 'selected' : ''}>已人工核验 (verified)</option>
            <option value="needs_review" ${w.qa_status === 'needs_review' ? 'selected' : ''}>待人工复核 (needs_review)</option>
            <option value="auto_fixed" ${w.qa_status === 'auto_fixed' ? 'selected' : ''}>已自动清洗 (auto_fixed)</option>
            <option value="clean" ${w.qa_status === 'clean' ? 'selected' : ''}>无问题 (clean)</option>
            <option value="excluded" ${w.qa_status === 'excluded' ? 'selected' : ''}>已排除出库 (excluded)</option>
          </select>
        </div>
      </div>

      <div class="field-grid" style="margin-top:12px;">
        <div class="field-group" style="margin:0;">
          <label class="field-label" for="dwUnits">规范单元（逗号分隔）</label>
          <input id="dwUnits" class="input" type="text" value="${esc((w.units_clean || []).join(', '))}" placeholder="如 7-A Starter, 7-A Unit 1" />
        </div>
        <div class="field-group" style="margin:0;">
          <label class="field-label" for="dwTags">自定义工作流标签（逗号分隔）</label>
          <input id="dwTags" class="input" type="text" value="${esc((w.custom_tags || []).join(', '))}" placeholder="如 高频核心, 易错拼写" />
        </div>
      </div>

      <div class="field-group" style="margin-top:12px;">
        <label class="field-label" for="dwNotes">清洗备注</label>
        <textarea id="dwNotes" class="textarea" style="min-height:60px;">${esc(w.notes || '')}</textarea>
      </div>

      <div style="margin-top:16px;">
        <div style="font-size:12.5px; font-weight:700; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center;">
          <span>原始 Excel 溯源明细（共 ${w.occurrence_count} 行）</span>
          ${w.cambridge_url ? `<a href="${esc(w.cambridge_url)}" target="_blank" rel="noopener" style="font-size:12px;">Cambridge 词典核音 →</a>` : ''}
        </div>
        ${occHtml}
      </div>
    `;
  }

  function closeWordDrawer() {
    state.drawerWordId = null;
    document.getElementById('vocabDrawerBackdrop').classList.remove('open');
  }

  function saveWordDrawer(forceVerified) {
    const wordId = state.drawerWordId;
    if (!wordId) return;
    const base = state.vocabBase.find((w) => w.word_id === wordId);
    if (!base) return;

    const posChecked = Array.from(document.querySelectorAll('.drawer-pos-check:checked')).map((el) => el.value);
    const units = document
      .getElementById('dwUnits')
      .value.split(/[,，]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const tags = document
      .getElementById('dwTags')
      .value.split(/[,，]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const nextStatus = forceVerified ? 'verified' : document.getElementById('dwQaStatus').value;
    const nextStage = document.getElementById('dwStage').value;
    const nextPhonetic = document.getElementById('dwPhonetic').value.trim();

    // Update QA flags dynamically if resolved
    const nextFlags = (base.qa_flags || []).filter((f) => {
      if (f === 'missing_phonetic' && nextPhonetic) return false;
      if (f === 'missing_stage' && nextStage !== 'textbook_untagged') return false;
      if (f === 'ocr_unit_anomaly' && forceVerified) return false;
      return true;
    });

    state.edits.vocab[wordId] = {
      display_word: document.getElementById('dwDisplayWord').value.trim() || base.display_word,
      phonetic_uk: nextPhonetic,
      pos_canonical: posChecked.length ? posChecked : base.pos_canonical,
      primary_meaning_zh: document.getElementById('dwMeaning').value.trim() || base.primary_meaning_zh,
      stage: nextStage,
      qa_status: nextStatus,
      units_clean: units,
      custom_tags: tags,
      notes: document.getElementById('dwNotes').value.trim(),
      qa_flags: nextFlags,
    };

    pushAuditLog(forceVerified ? '词条保存并核验' : '修订词条', 1, `${base.display_word} (${wordId})`);
    savePersistedEdits();
    closeWordDrawer();
    renderVocabView();
    showToast(`已保存词条「${state.edits.vocab[wordId].display_word}」`);
  }

  // ==================== VIEW 4: CLEANING QUEUE ====================
  function renderCleaningQueue() {
    const vocab = getAllVocab();
    const qtypes = getAllQtypes();

    const listHtml = state.qaIssues.rules
      .map((r) => {
        const sevMap = {
          auto_fixed: { label: 'ETL 已自动清洗', cls: 'badge-info' },
          needs_review: { label: '需人工复核', cls: 'badge-warn' },
          critical: { label: '关键缺口', cls: 'badge-err' },
        };
        const sev = sevMap[r.severity] || { label: r.severity, cls: 'badge-neutral' };

        // Live remaining count
        let liveCount = r.affected_words;
        if (r.domain === 'vocab') {
          liveCount = vocab.filter((w) => (w.qa_flags || []).includes(r.filter_flag) && w.qa_status !== 'verified').length;
        } else {
          liveCount = qtypes.filter((q) => q.audit_status === r.filter_flag).length;
        }

        let batchBtnHtml = '';
        if (r.batch_action === 'confirm_starter_fix') {
          batchBtnHtml = `<button class="btn btn-ok btn-sm" data-batch-rule="confirm_starter_fix">一键确认归正为 Starter (${liveCount})</button>`;
        } else if (r.batch_action === 'tag_untagged_as_junior') {
          batchBtnHtml = `<button class="btn btn-ok btn-sm" data-batch-rule="tag_untagged_as_junior">一键归类为「初中新增 + 教材拓展」(${liveCount})</button>`;
        } else if (r.batch_action === 'approve_auto_fixed') {
          const autoFixedLeft = vocab.filter((w) => w.qa_status === 'auto_fixed').length;
          batchBtnHtml = `<button class="btn btn-ok btn-sm" data-batch-rule="approve_auto_fixed">一键核验全部仅自动清洗词 (${autoFixedLeft})</button>`;
        }

        return `
          <div class="rule-card">
            <div class="rule-info">
              <h3 class="rule-title">
                <span class="badge ${sev.cls}">${sev.label}</span>
                <span>${esc(r.title)}</span>
              </h3>
              <p class="rule-desc">${esc(r.description)}</p>
              <div class="rule-stats">
                <span>初始涉及: ${r.affected_words} 条</span>
                <span>当前待处理: <strong style="color:var(--ink);">${liveCount}</strong> 条</span>
                <span>原始行: ${r.affected_rows}</span>
              </div>
            </div>
            <div class="rule-actions">
              ${batchBtnHtml}
              <button class="btn btn-sm" data-overview-jump="${esc(r.domain)}" data-overview-flag="${esc(r.filter_flag)}">定位到明细列表 →</button>
            </div>
          </div>
        `;
      })
      .join('');

    document.getElementById('cleaningQueueList').innerHTML = listHtml;

    const logBox = document.getElementById('auditLogBox');
    if (!state.edits.log.length) {
      logBox.innerHTML = `<div style="color:var(--ink-muted);">尚无人工修订操作记录。你在词库、题型库或清洗队列中的每一次修改都会自动记在这里。</div>`;
    } else {
      logBox.innerHTML = state.edits.log
        .map(
          (item) => `
          <div style="display:flex; justify-content:space-between; gap:12px; padding:7px 0; border-bottom:1px solid var(--border); flex-wrap:wrap;">
            <div><strong>${esc(item.action)}</strong>（影响 <span class="mono">${item.count}</span> 条）· ${esc(item.detail)}</div>
            <div class="mono" style="color:var(--ink-muted); font-size:11.5px;">${esc(item.ts)}</div>
          </div>
        `
        )
        .join('');
    }
  }

  function runRuleBatchAction(action) {
    const vocab = getAllVocab();
    let count = 0;

    if (action === 'confirm_starter_fix') {
      vocab.forEach((w) => {
        if ((w.qa_flags || []).includes('ocr_unit_anomaly')) {
          const nextFlags = (w.qa_flags || []).filter((f) => f !== 'ocr_unit_anomaly');
          const stillNeeds = nextFlags.some((f) => ['missing_phonetic', 'missing_stage', 'missing_unit_in_textbook'].includes(f));
          state.edits.vocab[w.word_id] = {
            ...(state.edits.vocab[w.word_id] || {}),
            qa_flags: nextFlags,
            qa_status: stillNeeds ? 'needs_review' : 'verified',
            notes: ((w.notes ? w.notes + '；' : '') + '已核验：7-A OCR 异常单元归正为 Starter').trim(),
          };
          count++;
        }
      });
      pushAuditLog('批量归正 7-A OCR 单元异常', count, '13条 Unit 8/9/10/13 确认归正为 Starter');
    } else if (action === 'tag_untagged_as_junior') {
      vocab.forEach((w) => {
        if (w.stage === 'textbook_untagged') {
          const nextFlags = (w.qa_flags || []).filter((f) => f !== 'missing_stage');
          const nextTags = Array.from(new Set([...(w.custom_tags || []), '教材实出拓展']));
          const stillNeeds = nextFlags.some((f) => ['missing_phonetic', 'ocr_unit_anomaly', 'missing_unit_in_textbook'].includes(f));
          state.edits.vocab[w.word_id] = {
            ...(state.edits.vocab[w.word_id] || {}),
            stage: 'junior_new',
            custom_tags: nextTags,
            qa_flags: nextFlags,
            qa_status: stillNeeds ? 'needs_review' : 'verified',
          };
          count++;
        }
      });
      pushAuditLog('批量归类教材未标词', count, '归入 junior_new 并打标签「教材实出拓展」');
    } else if (action === 'approve_auto_fixed') {
      vocab.forEach((w) => {
        if (w.qa_status === 'auto_fixed') {
          state.edits.vocab[w.word_id] = {
            ...(state.edits.vocab[w.word_id] || {}),
            qa_status: 'verified',
          };
          count++;
        }
      });
      pushAuditLog('批量核验自动清洗词条', count, '将所有无人工异常的 auto_fixed 词条设为 verified');
    }

    if (count > 0) {
      savePersistedEdits();
      renderCleaningQueue();
      showToast(`批处理完成：已更新 ${count} 个词条`);
    } else {
      showToast('当前没有待处理的对应词条');
    }
  }

  // ==================== VIEW 5: EXPORT & SCHEMA ====================
  async function loadSchemaFile(filename) {
    state.activeSchemaFile = filename;
    document.querySelectorAll('#schemaTabGroup .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.schema === filename);
    });
    const viewer = document.getElementById('schemaViewer');
    if (state.schemasCache[filename]) {
      viewer.textContent = state.schemasCache[filename];
      return;
    }
    viewer.textContent = '加载中...';
    const resp = await fetch(`./schema/${filename}`);
    const text = await resp.text();
    state.schemasCache[filename] = text;
    viewer.textContent = text;
  }

  function renderExportView() {
    loadSchemaFile(state.activeSchemaFile);
  }

  function getExportVocabList() {
    const scope = document.getElementById('exportVocabScope').value;
    const all = getAllVocab();
    return all
      .filter((w) => {
        if (scope === 'junior_core_active') return w.in_junior_core && w.qa_status !== 'excluded';
        if (scope === 'all_active') return w.qa_status !== 'excluded';
        if (scope === 'verified_only') return w.qa_status === 'verified' || w.qa_status === 'clean';
        return true;
      })
      .map(({ _edited, ...cleanObj }) => cleanObj);
  }

  function exportVocabJson() {
    const list = getExportVocabList();
    const payload = {
      schema_version: '1.0.0',
      exported_at: new Date().toISOString(),
      scope: document.getElementById('exportVocabScope').value,
      count: list.length,
      entries: list,
    };
    downloadBlob(JSON.stringify(payload, null, 2), `zhongkao_vocab_cleaned_${list.length}.json`, 'application/json;charset=utf-8');
    showToast(`已导出 ${list.length} 条规范词库 JSON`);
  }

  function exportVocabCsv() {
    const list = getExportVocabList();
    const headers = ['word_id', 'lemma', 'display_word', 'is_phrase', 'pos_canonical', 'phonetic_uk', 'primary_meaning_zh', 'stage', 'volumes', 'units_clean', 'qa_status', 'qa_flags', 'custom_tags', 'notes'];
    const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [headers.join(',')];
    list.forEach((w) => {
      rows.push(
        [
          w.word_id,
          w.lemma,
          w.display_word,
          w.is_phrase ? 'true' : 'false',
          (w.pos_canonical || []).join(';'),
          w.phonetic_uk || '',
          w.primary_meaning_zh || '',
          w.stage,
          (w.volumes || []).join(';'),
          (w.units_clean || []).join(';'),
          w.qa_status,
          (w.qa_flags || []).join(';'),
          (w.custom_tags || []).join(';'),
          w.notes || '',
        ]
          .map(csvCell)
          .join(',')
      );
    });
    downloadBlob('\uFEFF' + rows.join('\n'), `zhongkao_vocab_cleaned_${list.length}.csv`, 'text/csv;charset=utf-8');
    showToast(`已导出 ${list.length} 条规范词库 CSV`);
  }

  function exportQtypesJson() {
    const scope = document.getElementById('exportQtypeScope').value;
    const list = getAllQtypes()
      .filter((q) => {
        if (scope === 'gd_fs_core') return q.zhongkao_tier === 'gd_written_core' || q.zhongkao_tier === 'fs_listening_speaking_core';
        if (scope === 'gd_written_only') return q.zhongkao_tier === 'gd_written_core';
        return true;
      })
      .map(({ _edited, ...cleanObj }) => cleanObj);

    const payload = {
      schema_version: '1.0.0',
      exported_at: new Date().toISOString(),
      scope,
      count: list.length,
      blueprint: state.blueprint,
      question_types: list,
    };
    downloadBlob(JSON.stringify(payload, null, 2), `zhongkao_question_types_${scope}.json`, 'application/json;charset=utf-8');
    showToast(`已导出 ${list.length} 个核验后中考题型 JSON`);
  }

  // Lightbox
  function openLightbox(src) {
    document.getElementById('lightboxImg').src = src;
    document.getElementById('imageLightbox').classList.add('open');
  }

  function closeLightbox() {
    document.getElementById('imageLightbox').classList.remove('open');
  }

  // Global Event Wiring
  function bindEvents() {
    // Top nav
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    document.getElementById('btnQuickExport').addEventListener('click', () => switchView('export'));
    document.getElementById('btnGoCleaningFromOverview').addEventListener('click', () => switchView('cleaning'));

    // Delegated clicks across dynamic panels
    document.addEventListener('click', (e) => {
      const jumpBtn = e.target.closest('[data-overview-jump]');
      if (jumpBtn) {
        const domain = jumpBtn.dataset.overviewJump;
        const flag = jumpBtn.dataset.overviewFlag;
        if (domain === 'vocab') {
          state.vocabScope = 'all';
          state.vocabFlag = flag;
          state.vocabQaStatus = 'all';
          state.vocabSearch = '';
          state.vocabPage = 1;
          switchView('vocab');
        } else {
          state.qtypeTierFilter = 'all';
          state.qtypeAuditFilter = flag;
          switchView('qtypes');
        }
        return;
      }

      const selQ = e.target.closest('[data-select-qtype]');
      if (selQ) {
        state.selectedQtypeId = selQ.dataset.selectQtype;
        if (state.qtypeTierFilter !== 'all' || state.qtypeAuditFilter !== 'all') {
          const existsInFilter = getAllQtypes().some(
            (q) =>
              q.id === state.selectedQtypeId &&
              (state.qtypeTierFilter === 'all' || q.zhongkao_tier === state.qtypeTierFilter) &&
              (state.qtypeAuditFilter === 'all' || q.audit_status === state.qtypeAuditFilter)
          );
          if (!existsInFilter) {
            state.qtypeTierFilter = 'all';
            state.qtypeAuditFilter = 'all';
          }
        }
        renderQtypesView();
        return;
      }

      const openWord = e.target.closest('[data-open-word]');
      if (openWord) {
        openWordDrawer(openWord.dataset.openWord);
        return;
      }

      const batchRule = e.target.closest('[data-batch-rule]');
      if (batchRule) {
        runRuleBatchAction(batchRule.dataset.batchRule);
        return;
      }
    });

    // Qtypes filters
    document.querySelectorAll('#qtypeTierFilter .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.qtypeTierFilter = btn.dataset.tier;
        renderQtypesView();
      });
    });
    document.getElementById('qtypeAuditFilter').addEventListener('change', (e) => {
      state.qtypeAuditFilter = e.target.value;
      renderQtypesView();
    });

    // Vocab filters
    document.querySelectorAll('#vocabScopeGroup .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.vocabScope = btn.dataset.scope;
        state.vocabPage = 1;
        renderVocabView();
      });
    });

    let searchTimer = null;
    document.getElementById('vocabSearch').addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.vocabSearch = e.target.value;
        state.vocabPage = 1;
        renderVocabView();
      }, 140);
    });

    document.getElementById('vocabVolFilter').addEventListener('change', (e) => {
      state.vocabVol = e.target.value;
      state.vocabPage = 1;
      renderVocabView();
    });
    document.getElementById('vocabPosFilter').addEventListener('change', (e) => {
      state.vocabPos = e.target.value;
      state.vocabPage = 1;
      renderVocabView();
    });
    document.getElementById('vocabQaStatusFilter').addEventListener('change', (e) => {
      state.vocabQaStatus = e.target.value;
      state.vocabPage = 1;
      renderVocabView();
    });
    document.getElementById('vocabFlagFilter').addEventListener('change', (e) => {
      state.vocabFlag = e.target.value;
      state.vocabPage = 1;
      renderVocabView();
    });
    document.getElementById('btnResetVocabFilters').addEventListener('click', () => {
      state.vocabSearch = '';
      state.vocabVol = 'all';
      state.vocabPos = 'all';
      state.vocabQaStatus = 'all';
      state.vocabFlag = 'all';
      state.vocabPage = 1;
      renderVocabView();
    });

    // Pagination
    document.getElementById('btnVocabPrev').addEventListener('click', () => {
      if (state.vocabPage > 1) {
        state.vocabPage--;
        renderVocabView();
      }
    });
    document.getElementById('btnVocabNext').addEventListener('click', () => {
      state.vocabPage++;
      renderVocabView();
    });

    // Checkboxes & batch actions
    document.getElementById('vocabTableBody').addEventListener('change', (e) => {
      if (e.target.classList.contains('vocab-row-check')) {
        const wid = e.target.dataset.wid;
        if (e.target.checked) state.vocabSelectedIds.add(wid);
        else state.vocabSelectedIds.delete(wid);
        renderVocabView();
      }
    });

    document.getElementById('vocabCheckAll').addEventListener('change', (e) => {
      const filtered = getFilteredVocab();
      const start = (state.vocabPage - 1) * PAGE_SIZE;
      const slice = filtered.slice(start, start + PAGE_SIZE);
      slice.forEach((w) => {
        if (e.target.checked) state.vocabSelectedIds.add(w.word_id);
        else state.vocabSelectedIds.delete(w.word_id);
      });
      renderVocabView();
    });

    function applyBatchVocab(fn, logLabel) {
      const ids = Array.from(state.vocabSelectedIds);
      if (!ids.length) return;
      ids.forEach((wid) => {
        const base = state.vocabBase.find((x) => x.word_id === wid);
        if (!base) return;
        const cur = getMergedVocab(base);
        state.edits.vocab[wid] = { ...(state.edits.vocab[wid] || {}), ...fn(cur) };
      });
      pushAuditLog(logLabel, ids.length, ids.slice(0, 5).join(', ') + (ids.length > 5 ? '...' : ''));
      state.vocabSelectedIds.clear();
      savePersistedEdits();
      renderVocabView();
      showToast(`${logLabel}：已更新 ${ids.length} 个词条`);
    }

    document.getElementById('btnBatchVerify').addEventListener('click', () =>
      applyBatchVocab(() => ({ qa_status: 'verified' }), '批量标为已核验')
    );
    document.getElementById('btnBatchSetJunior').addEventListener('click', () =>
      applyBatchVocab(
        (cur) => ({
          stage: 'junior_new',
          qa_flags: (cur.qa_flags || []).filter((f) => f !== 'missing_stage'),
        }),
        '批量归类为初中新增'
      )
    );
    document.getElementById('btnBatchAddTag').addEventListener('click', () => {
      const tag = window.prompt('请输入要批量添加的自定义标签（例如：高频动词 / 易错拼写）：');
      if (!tag || !tag.trim()) return;
      const cleanTag = tag.trim();
      applyBatchVocab(
        (cur) => ({ custom_tags: Array.from(new Set([...(cur.custom_tags || []), cleanTag])) }),
        `批量打标签「${cleanTag}」`
      );
    });
    document.getElementById('btnBatchExclude').addEventListener('click', () =>
      applyBatchVocab(() => ({ qa_status: 'excluded' }), '批量排除出库')
    );
    document.getElementById('btnBatchClear').addEventListener('click', () => {
      state.vocabSelectedIds.clear();
      renderVocabView();
    });

    // Drawer controls
    document.getElementById('btnCloseDrawer').addEventListener('click', closeWordDrawer);
    document.getElementById('vocabDrawerBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'vocabDrawerBackdrop') closeWordDrawer();
    });
    document.getElementById('btnDrawerSave').addEventListener('click', () => saveWordDrawer(false));
    document.getElementById('btnDrawerSaveVerify').addEventListener('click', () => saveWordDrawer(true));
    document.getElementById('btnDrawerRevert').addEventListener('click', () => {
      if (!state.drawerWordId) return;
      delete state.edits.vocab[state.drawerWordId];
      pushAuditLog('恢复词条默认', 1, state.drawerWordId);
      savePersistedEdits();
      closeWordDrawer();
      renderVocabView();
      showToast('已恢复该词条的默认 ETL 值');
    });

    // Reset all edits
    document.getElementById('btnResetAllEdits').addEventListener('click', () => {
      if (!window.confirm('确定清空你在本浏览器中保存的全部本地清洗修订吗？（不会影响仓库底层基础库）')) return;
      state.edits = { vocab: {}, qtypes: {}, log: [] };
      savePersistedEdits();
      renderCleaningQueue();
      showToast('已清空全部本地修订');
    });

    // Export & Schema
    document.getElementById('btnExportVocabJson').addEventListener('click', exportVocabJson);
    document.getElementById('btnExportVocabCsv').addEventListener('click', exportVocabCsv);
    document.getElementById('btnExportQtypesJson').addEventListener('click', exportQtypesJson);
    document.getElementById('btnExportSnapshot').addEventListener('click', () => {
      downloadBlob(
        JSON.stringify({ exported_at: new Date().toISOString(), edits: state.edits }, null, 2),
        'zhongkao_datahub_workbench_snapshot.json',
        'application/json;charset=utf-8'
      );
      showToast('已导出工作台修订快照');
    });

    document.getElementById('inputImportSnapshot').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const incoming = parsed.edits || parsed;
          state.edits.vocab = incoming.vocab || {};
          state.edits.qtypes = incoming.qtypes || {};
          state.edits.log = Array.isArray(incoming.log) ? incoming.log : [];
          savePersistedEdits();
          switchView(state.activeView);
          showToast('修订快照已导入并生效');
        } catch (err) {
          showToast('快照 JSON 格式无效，导入失败');
        }
      };
      reader.readAsText(file, 'utf-8');
      e.target.value = '';
    });

    document.querySelectorAll('#schemaTabGroup .seg-btn').forEach((b) => {
      b.addEventListener('click', () => loadSchemaFile(b.dataset.schema));
    });

    // Lightbox close
    document.getElementById('imageLightbox').addEventListener('click', closeLightbox);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeLightbox();
        closeWordDrawer();
      }
    });
  }

  // Bootstrap
  async function init() {
    loadPersistedEdits();
    updateEditIndicator();
    bindEvents();

    try {
      const [meta, blueprint, qtypes, vocab, qaIssues] = await Promise.all([
        fetch('./data/db/meta.json').then((r) => r.json()),
        fetch('./data/db/exam_blueprint.json').then((r) => r.json()),
        fetch('./data/db/question_types.json').then((r) => r.json()),
        fetch('./data/db/vocab_canonical.json').then((r) => r.json()),
        fetch('./data/db/qa_issues.json').then((r) => r.json()),
      ]);

      state.meta = meta;
      state.blueprint = blueprint;
      state.qtypesBase = qtypes;
      state.vocabBase = vocab;
      state.qaIssues = qaIssues;

      document.getElementById('navQtypesCount').textContent = qtypes.length;
      document.getElementById('navVocabCount').textContent = vocab.length;
      document.getElementById('navQueueCount').textContent = qaIssues.rules.length;

      // Populate POS filter dropdown
      const posSel = document.getElementById('vocabPosFilter');
      Object.entries(meta.summary.vocab_pos_distribution).forEach(([pos, cnt]) => {
        const opt = document.createElement('option');
        opt.value = pos;
        opt.textContent = `${pos} (${cnt})`;
        posSel.appendChild(opt);
      });

      renderOverview();
    } catch (err) {
      console.error('Bootstrap error:', err);
      document.getElementById('overviewKpis').innerHTML = `
        <div class="kpi-card" style="grid-column:1/-1; border-color:var(--err-border); background:var(--err-bg);">
          <div class="kpi-label" style="color:var(--err-ink);">数据库加载失败</div>
          <div style="margin-top:6px; font-size:13px;">请通过 HTTP 服务或 GitHub Pages 打开本页面（本地直接双击 file:// 会受浏览器 CORS 限制）。错误信息：${esc(err.message)}</div>
        </div>
      `;
    }
  }

  init();
})();
