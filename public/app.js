/* 晋游记 · 山西旅行智能体（预览）
 * 语音、对话和知识卡片全部由同一套后端接口驱动。
 * 语音识别在桌面优先浏览器实时转写；手机/触屏默认使用后端录音识别。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const els = {
    app: $('app'),
    topbar: document.querySelector('.topbar'),
    enginePill: $('enginePill'),
    engineLabel: $('engineLabel'),
    apiConfigBtn: $('apiConfigBtn'),
    apiLayer: $('apiLayer'),
    apiSheet: $('apiSheet'),
    apiForm: $('apiForm'),
    apiProvider: $('apiProvider'),
    apiBaseUrl: $('apiBaseUrl'),
    apiModel: $('apiModel'),
    apiKey: $('apiKey'),
    apiCurrent: $('apiCurrent'),
    apiKeyHint: $('apiKeyHint'),
    apiFeedback: $('apiFeedback'),
    apiSubmitBtn: $('apiSubmitBtn'),
    apiClearBtn: $('apiClearBtn'),
    apiCloseBtn: $('apiCloseBtn'),
    autoReadBtn: $('autoReadBtn'),
    openKnowledgeBtn: $('openKnowledgeBtn'),
    newChatBtn: $('newChatBtn'),
    chatScroll: $('chatScroll'),
    welcome: $('welcome'),
    messageList: $('messageList'),
    starterGrid: $('starterGrid'),
    voiceCta: $('voiceCta'),
    voiceSupportHint: $('voiceSupportHint'),
    welcomeKbStat: $('welcomeKbStat'),
    voiceConsole: $('voiceConsole'),
    voiceLabel: $('voiceLabel'),
    voiceTranscript: $('voiceTranscript'),
    voiceStopBtn: $('voiceStopBtn'),
    micBtn: $('micBtn'),
    composer: $('composer'),
    userInput: $('userInput'),
    sendBtn: $('sendBtn'),
    knowledgePanel: $('knowledgePanel'),
    closeKnowledgeBtn: $('closeKnowledgeBtn'),
    kbSearch: $('kbSearch'),
    cityFilter: $('cityFilter'),
    kbList: $('kbList'),
    kbListStat: $('kbListStat'),
    kbSub: document.querySelector('.kb-sub'),
    drawerScrim: $('drawerScrim'),
    detailLayer: $('detailLayer'),
    detailContent: $('detailContent'),
    detailSheet: document.querySelector('.detail-sheet'),
    detailClose: document.querySelector('.detail-close'),
    toastStack: $('toastStack'),
  };

  const state = {
    status: null,
    knowledge: null,
    knowledgeById: new Map(),
    kbCity: 'all',
    kbQuery: '',
    kbFiltered: [],
    messages: new Map(),
    messageSeq: 0,
    conversation: [],
    activeChat: null,
    isGenerating: false,
    sessionId: createSessionId(),
    autoRead: true,
    ttsMode: 'browser',
    asrMode: 'none',
    browserSpeechAvailable: Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance),
    browserSRSupported: Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
    mediaRecordingAvailable: Boolean(
      navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function' &&
        window.MediaRecorder
    ),
    preferServerAsr: false,
    voiceMode: false,
    voicePhase: 'idle',
    turnSeq: 0,
    lastUserSpeech: '',
    autoScroll: true,
    kbOpen: false,
    detailOpen: false,
    detailRequestToken: 0,
    lastFocusBeforeDetail: null,
    apiOpen: false,
    apiConfig: { configured: false },
    apiRequestSeq: 0,
    apiFormDirty: false,
    apiLoading: false,
    lastFocusBeforeApi: null,
    lastFocusBeforeKb: null,
    coarsePointer: Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches),
    detailCache: new Map(),
    speechMode: 'browser',
    speechReady: false,
  };

  // ── 通用 ───────────────────────────────────────────────────────────────

  const ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  const PUNCT_RE = /[。！？!?；;]/;
  const SENTENCE_BOUNDARY_RE = /[。！？!?；;\n]/;

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
  }

  function createSessionId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
      }
    } catch (error) {
      // 使用下面的兜底
    }
    return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function nowTime() {
    try {
      return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    } catch (error) {
      return '';
    }
  }

  function formatCount(value) {
    return Number(value || 0).toLocaleString('zh-CN');
  }

  function ticketLabel(attr) {
    if (attr.ticket === 0) return '免费';
    if (attr.ticket == null) return '详见';
    return `¥${attr.ticket}`;
  }

  function ticketDetail(attr) {
    if (attr.ticket === 0) {
      if (!attr.ticketNote) return '免费';
      return attr.ticketNote.includes('免费') ? attr.ticketNote : `免费；${attr.ticketNote}`;
    }
    if (attr.ticket == null) return attr.ticketNote || '以景区官方公示为准';
    return `¥${attr.ticket}${attr.ticketNote ? `（${attr.ticketNote}）` : ''}`;
  }

  function truncate(value, length) {
    const text = String(value || '');
    return text.length > length ? `${text.slice(0, length).trim()}…` : text;
  }

  function readStored(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function writeStored(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      // 忽略隐私模式下的存储错误
    }
  }

  function toast(message, tone = 'info', duration = 4200) {
    if (!message) return;
    const node = document.createElement('div');
    node.className = `toast${tone === 'warn' ? ' is-warn' : ''}`;
    node.textContent = message;
    els.toastStack.appendChild(node);
    while (els.toastStack.children.length > 3) {
      els.toastStack.removeChild(els.toastStack.firstElementChild);
    }
    window.setTimeout(() => {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, duration);
  }

  function setAppHeight() {
    const height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    if (height > 0) document.documentElement.style.setProperty('--app-height', `${Math.round(height)}px`);
  }

  function isNearBottom() {
    const scroller = els.chatScroll;
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 90;
  }

  function scrollChatToBottom(force = false) {
    if (!force && !state.autoScroll) return;
    if (force) state.autoScroll = true;
    window.requestAnimationFrame(() => {
      if (state.autoScroll) els.chatScroll.scrollTop = els.chatScroll.scrollHeight;
    });
  }

  // ── Markdown 渲染（转义后再转换，不信任模型输出中的 HTML）────────────────

  function renderInline(source) {
    let text = escapeHtml(source);
    const codeTokens = [];

    text = text.replace(/`([^`\n]+)`/g, (match, code) => {
      codeTokens.push(code);
      return `\uE000${codeTokens.length - 1}\uE001`;
    });
    text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '$1');
    text = text.replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      (match, label, href) =>
        `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`
    );
    text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    text = text.replace(/\uE000(\d+)\uE001/g, (match, index) => `<code>${codeTokens[Number(index)]}</code>`);
    return text;
  }

  function isMarkdownBlockStart(lines, index) {
    const line = lines[index];
    if (!line || !line.trim()) return true;
    if (/^\s*```/.test(line)) return true;
    if (/^#{1,6}\s+/.test(line)) return true;
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return true;
    if (/^\s*>\s?/.test(line)) return true;
    if (/^\s*[-*+]\s+/.test(line)) return true;
    if (/^\s*\d+\.\s+/.test(line)) return true;
    if (
      line.includes('|') &&
      index + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}/.test(lines[index + 1])
    ) {
      return true;
    }
    return false;
  }

  function splitTableRow(line) {
    return line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
  }

  function renderMarkdown(source) {
    const text = String(source == null ? '' : source).replace(/\r\n?/g, '\n');
    const lines = text.split('\n');
    const output = [];
    let index = 0;

    while (index < lines.length) {
      const line = lines[index];

      if (!line.trim()) {
        index += 1;
        continue;
      }

      if (/^\s*```/.test(line)) {
        const code = [];
        index += 1;
        while (index < lines.length && !/^\s*```/.test(lines[index])) {
          code.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        output.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
        continue;
      }

      if (
        line.includes('|') &&
        index + 1 < lines.length &&
        /^\s*\|?\s*:?-{2,}/.test(lines[index + 1])
      ) {
        const header = splitTableRow(line);
        const rows = [];
        index += 2;
        while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
          rows.push(splitTableRow(lines[index]));
          index += 1;
        }
        const headHtml = header.map((cell) => `<th>${renderInline(cell)}</th>`).join('');
        const bodyHtml = rows
          .map((row) => {
            const cells = header.map((_, i) => `<td>${renderInline(row[i] == null ? '' : row[i])}</td>`);
            return `<tr>${cells.join('')}</tr>`;
          })
          .join('');
        output.push(
          `<div class="table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`
        );
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const level = Math.min(heading[1].length + 1, 5);
        output.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
        index += 1;
        continue;
      }

      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        output.push('<hr>');
        index += 1;
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        const quote = [];
        while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
          quote.push(lines[index].replace(/^\s*>\s?/, ''));
          index += 1;
        }
        output.push(`<blockquote>${quote.map(renderInline).join('<br>')}</blockquote>`);
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
          items.push(lines[index].replace(/^\s*[-*+]\s+/, ''));
          index += 1;
        }
        output.push(`<ul>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ul>`);
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) {
          items.push(lines[index].replace(/^\s*\d+\.\s+/, ''));
          index += 1;
        }
        output.push(`<ol>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ol>`);
        continue;
      }

      const paragraph = [line];
      index += 1;
      while (index < lines.length && !isMarkdownBlockStart(lines, index) && lines[index].trim()) {
        paragraph.push(lines[index]);
        index += 1;
      }
      output.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`);
    }

    return output.join('');
  }

  function markdownToSpeech(source) {
    let text = String(source == null ? '' : source);
    text = text.replace(/```[\s\S]*?```/g, ' ');
    text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
    text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    text = text.replace(/https?:\/\/\S+/g, ' ');
    text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
    text = text.replace(/^\s*>\s?/gm, '');
    text = text.replace(/^\s*[-*+]\s+/gm, '');
    text = text.replace(/^\s*\d+\.\s+/gm, '');
    text = text.replace(/^\s*\|?\s*:?-{2,}.*$/gm, ' ');
    text = text.replace(/\|/g, '，');
    text = text.replace(/^\s*[-_*]{3,}\s*$/gm, ' ');
    text = text.replace(/[*_`~]/g, '');
    text = text.replace(/\n+/g, '。');
    text = text.replace(/\s+/g, ' ');
    text = text.replace(/[。，、；：]{2,}/g, (match) => (match.includes('。') ? '。' : '，'));
    text = text.replace(/^[。，、；：\s]+/, '');
    return text.trim();
  }

  function splitSpeechUnits(text, maxLength = 110) {
    const clean = String(text || '').trim();
    if (!clean) return [];
    const rough = clean.split(/(?<=[。！？!?；;])/).filter((piece) => piece.trim());
    const units = [];
    for (const piece of rough) {
      if (piece.length <= maxLength) {
        units.push(piece.trim());
        continue;
      }
      const clauses = piece.split(/(?<=[，,、：:])/).filter((part) => part.trim());
      let buffer = '';
      for (const clause of clauses) {
        if (buffer && (buffer + clause).length > maxLength) {
          units.push(buffer.trim());
          buffer = '';
        }
        if (clause.length > maxLength) {
          for (let i = 0; i < clause.length; i += maxLength) {
            units.push(clause.slice(i, i + maxLength).trim());
          }
        } else {
          buffer += clause;
        }
      }
      if (buffer.trim()) units.push(buffer.trim());
    }
    return units.filter(Boolean);
  }

  // ── 知识库侧栏 ─────────────────────────────────────────────────────────

  function knowledgeCountText(knowledge) {
    if (!knowledge) return '';
    const cityCount = (knowledge.cities || []).length;
    const attractionCount = (knowledge.attractions || []).length;
    return `${cityCount} 个地市 · ${attractionCount} 处核心景点`;
  }

  function updateKnowledgeStats(knowledge) {
    if (!knowledge) return;
    const cityCount = (knowledge.cities || []).length;
    const attractionCount = (knowledge.attractions || []).length;
    if (els.welcomeKbStat) els.welcomeKbStat.textContent = `${cityCount} 个地市 · ${attractionCount} 处核心景点`;
    if (els.kbSub) {
      els.kbSub.textContent = `${cityCount} 个地市，${attractionCount} 处核心景点。点开一张卡片，看它的看点、时间和避坑提醒。`;
    }
  }

  function renderCityChips() {
    if (!state.knowledge) return;
    const cities = state.knowledge.cities || [];
    const chips = [
      `<button class="city-chip${state.kbCity === 'all' ? ' is-active' : ''}" type="button" data-city="all" aria-pressed="${state.kbCity === 'all'}">全部</button>`,
      ...cities.map(
        (city) =>
          `<button class="city-chip${state.kbCity === city.key ? ' is-active' : ''}" type="button" data-city="${escapeHtml(city.key)}" aria-pressed="${state.kbCity === city.key}">${escapeHtml(city.name)}</button>`
      ),
    ];
    els.cityFilter.innerHTML = chips.join('');
  }

  function filterKnowledge() {
    if (!state.knowledge) return;
    const query = state.kbQuery.trim().toLowerCase();
    const attractions = state.knowledge.attractions || [];
    const filtered = attractions.filter((attr) => {
      if (state.kbCity !== 'all' && attr.city !== state.kbCity) return false;
      if (!query) return true;
      const haystack = [attr.name, attr.cityName, attr.district, ...(attr.tags || []), attr.summary]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
    state.kbFiltered = filtered;
    const cityName = state.kbCity === 'all'
      ? '全部城市'
      : ((state.knowledge.cities || []).find((city) => city.key === state.kbCity) || {}).name || '';
    if (query) {
      els.kbListStat.textContent = `找到 ${filtered.length} 处 · 匹配“${truncate(query, 12)}”`;
    } else {
      els.kbListStat.textContent = `${filtered.length} 处景点 · ${cityName}`;
    }
    if (!filtered.length) {
      els.kbList.innerHTML = `<div class="kb-empty">没有找到匹配的景点。试试“云冈”“平遥”或“壁画”。</div>`;
      return;
    }
    els.kbList.innerHTML = filtered
      .map(
        (attr) => `
        <button class="kb-item" type="button" data-attraction-id="${escapeHtml(attr.id)}" aria-label="查看${escapeHtml(attr.name)}详情">
          <span class="kb-item-main">
            <span class="kb-name">${escapeHtml(attr.name)}</span>
            <span class="kb-item-meta">${escapeHtml(attr.cityName)} · ${escapeHtml(attr.duration)}</span>
          </span>
          <span class="kb-ticket">${escapeHtml(ticketLabel(attr))}</span>
        </button>`
      )
      .join('');
  }

  async function loadKnowledge() {
    try {
      const response = await fetch('/api/knowledge', { cache: 'no-store' });
      if (!response.ok) throw new Error('知识库加载失败');
      const data = await response.json();
      state.knowledge = data;
      state.knowledgeById = new Map((data.attractions || []).map((attr) => [attr.id, attr]));
      updateKnowledgeStats(data);
      renderCityChips();
      filterKnowledge();
    } catch (error) {
      els.kbList.innerHTML = `<div class="kb-empty">知识库暂时没有加载出来。可以先在对话里问我，稍后再试。</div>`;
      els.kbListStat.textContent = '加载失败';
    }
  }

  function setKbOpen(open, options = {}) {
    const { restoreFocus = true } = options;
    if (open && !window.matchMedia('(max-width: 1180px)').matches) return;
    state.kbOpen = open;
    els.knowledgePanel.classList.toggle('is-open', open);
    els.drawerScrim.hidden = !open;
    if (els.openKnowledgeBtn) els.openKnowledgeBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      state.lastFocusBeforeKb = document.activeElement;
      window.setTimeout(() => {
        if (els.closeKnowledgeBtn && els.closeKnowledgeBtn.getClientRects().length > 0) {
          els.closeKnowledgeBtn.focus({ preventScroll: true });
        }
      }, 60);
    } else if (restoreFocus && state.lastFocusBeforeKb && document.contains(state.lastFocusBeforeKb)) {
      try {
        state.lastFocusBeforeKb.focus({ preventScroll: true });
      } catch (error) {
        // 忽略
      }
    }
    if (!open) state.lastFocusBeforeKb = null;
    syncKnowledgeInert();
  }

  function openKnowledge() {
    setKbOpen(true);
  }

  function closeKnowledge(options = {}) {
    if (!state.kbOpen) return;
    setKbOpen(false, options);
  }

  // ── 景点详情抽屉 ───────────────────────────────────────────────────────

  function openDetailSkeleton() {
    els.detailContent.innerHTML = `
      <div class="detail-skeleton" aria-hidden="true">
        <div class="skeleton-line is-title skeleton-animate"></div>
        <div class="skeleton-line is-short skeleton-animate"></div>
        <div class="skeleton-line is-block skeleton-animate"></div>
        <div class="skeleton-line skeleton-animate"></div>
        <div class="skeleton-line is-short skeleton-animate"></div>
      </div>`;
  }

  function detailStat(label, value) {
    return `<div class="detail-stat"><div class="detail-stat-label">${escapeHtml(label)}</div><div class="detail-stat-value">${escapeHtml(value)}</div></div>`;
  }

  function renderDetail(attr) {
    const highlights = (attr.highlights || []).length
      ? `<section class="detail-section"><h3>值得细看</h3><ul>${attr.highlights
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join('')}</ul></section>`
      : '';
    const tips = (attr.tips || []).length
      ? `<section class="detail-section"><h3>去之前知道</h3><ul>${attr.tips
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join('')}</ul></section>`
      : '';
    const tags = (attr.tags || []).length
      ? `<div class="detail-tags">${attr.tags
          .map((tag) => `<span class="detail-tag">${escapeHtml(tag)}</span>`)
          .join('')}</div>`
      : '';
    els.detailContent.innerHTML = `
      <p class="detail-eyebrow">山西知行卡 · ${escapeHtml(attr.cityName)}</p>
      <h2 class="detail-title" id="detailTitle">${escapeHtml(attr.name)}</h2>
      <p class="detail-location"><svg class="icon" aria-hidden="true"><use href="#i-pin"></use></svg>${escapeHtml(attr.district)}</p>
      ${tags}
      <div class="detail-grid">
        ${detailStat('门票', ticketDetail(attr))}
        ${detailStat('建议停留', attr.duration)}
        ${detailStat('开放时间', attr.hours)}
        ${detailStat('最佳时段', attr.bestTime)}
      </div>
      <section class="detail-section"><h3>它在山西</h3><p>${escapeHtml(attr.intro)}</p></section>
      ${highlights}
      ${tips}
      <div class="detail-cta-row">
        <button class="detail-primary" type="button" data-detail-ask="${escapeHtml(attr.name)}">
          <svg class="icon" aria-hidden="true"><use href="#i-spark"></use></svg>让晋游记展开说说
        </button>
        <p class="detail-note">会先把问题填进输入框，你可以改完再发送。门票与开放时间以景区官方最新公示为准。</p>
      </div>`;
  }

  function setDetailOpen(open, options = {}) {
    const { restoreFocus = true } = options;
    state.detailOpen = open;
    els.detailLayer.hidden = !open;
    if (open) {
      state.lastFocusBeforeDetail = document.activeElement;
      window.setTimeout(() => {
        if (els.detailClose) els.detailClose.focus({ preventScroll: true });
      }, 40);
    } else {
      state.detailRequestToken += 1;
      if (restoreFocus && state.lastFocusBeforeDetail && document.contains(state.lastFocusBeforeDetail)) {
        try {
          state.lastFocusBeforeDetail.focus({ preventScroll: true });
        } catch (error) {
          // 忽略
        }
      }
      state.lastFocusBeforeDetail = null;
    }
  }

  async function openDetail(id) {
    if (!id) return;
    if (state.kbOpen) {
      const knowledgeHadFocus = els.knowledgePanel.contains(document.activeElement);
      closeKnowledge({ restoreFocus: false });
      if (knowledgeHadFocus && els.openKnowledgeBtn) {
        try {
          els.openKnowledgeBtn.focus({ preventScroll: true });
        } catch (error) {
          // 忽略
        }
      }
    }
    els.detailLayer.hidden = false;
    state.detailOpen = true;
    state.detailRequestToken += 1;
    const token = state.detailRequestToken;
    openDetailSkeleton();
    if (els.detailSheet) els.detailSheet.scrollTop = 0;
    setDetailOpen(true);
    let data = state.detailCache.get(id);
    if (!data) {
      try {
        const response = await fetch(`/api/attractions/${encodeURIComponent(id)}`, { cache: 'no-store' });
        if (!response.ok) throw new Error('景点详情加载失败');
        data = await response.json();
        state.detailCache.set(id, data);
      } catch (error) {
        if (token !== state.detailRequestToken) return;
        els.detailContent.innerHTML = `
          <p class="detail-eyebrow">山西知行卡</p>
          <h2 class="detail-title" id="detailTitle">没有翻开这一页</h2>
          <section class="detail-section"><p>详情暂时没有加载出来，请稍后再试，或者直接在对话里问我。</p></section>
          <div class="detail-cta-row">
            <button class="detail-primary" type="button" data-retry-detail="${escapeHtml(id)}">再试一次</button>
          </div>`;
        return;
      }
    }
    if (token !== state.detailRequestToken) return;
    renderDetail(data);
  }

  function closeDetail() {
    if (!state.detailOpen) return;
    setDetailOpen(false);
  }

  // ── 访客的模型 API 设置 ───────────────────────────────────────────────

  const API_PRESETS = {
    deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    custom: { baseUrl: '', model: '' },
  };

  function apiPresetForBaseUrl(baseUrl) {
    const value = String(baseUrl || '').toLowerCase();
    if (value.includes('api.deepseek.com')) return 'deepseek';
    if (value.includes('api.openai.com')) return 'openai';
    return 'custom';
  }

  function updateApiButtonState(meta) {
    if (!els.apiConfigBtn) return;
    const configured = Boolean(meta && meta.configured);
    els.apiConfigBtn.classList.toggle('is-configured', configured);
    const text = configured
      ? `你的模型 API 已启用：${meta.providerName || '模型'}${meta.model ? ` · ${meta.model}` : ''}（点击修改）`
      : '接入你的模型 API';
    els.apiConfigBtn.title = text;
    els.apiConfigBtn.setAttribute('aria-label', text);
    const label = els.apiConfigBtn.querySelector('.button-label');
    if (label) label.textContent = configured ? '我的 API' : '接入 API';
  }

  function setApiFeedback(message, tone = 'info') {
    if (!els.apiFeedback) return;
    els.apiFeedback.hidden = !message;
    els.apiFeedback.textContent = message || '';
    els.apiFeedback.classList.toggle('is-error', tone === 'error');
    els.apiFeedback.classList.toggle('is-success', tone === 'success');
  }

  function setApiBusy(busy) {
    state.apiLoading = Boolean(busy);
    for (const control of [els.apiProvider, els.apiBaseUrl, els.apiModel, els.apiKey, els.apiSubmitBtn]) {
      if (control) control.disabled = Boolean(busy);
    }
    if (els.apiSubmitBtn) {
      els.apiSubmitBtn.textContent = busy ? '正在测试连接…' : '测试连接并启用';
    }
    if (els.apiClearBtn) {
      els.apiClearBtn.disabled = Boolean(busy) || !state.apiConfig?.configured;
    }
  }

  function fillApiForm(meta, populate) {
    const configured = Boolean(meta && meta.configured);
    state.apiConfig = configured ? meta : { configured: false };
    const current = configured
      ? `当前使用你的 API：${meta.providerName || '模型'}${meta.model ? ` · ${meta.model}` : ''}${meta.keySuffix ? `（Key ${meta.keySuffix}）` : ''}`
      : state.status && state.status.mode === 'vendor' && !state.status.personal
        ? `当前使用服务端模型：${state.status.provider || '模型'}${state.status.model ? ` · ${state.status.model}` : ''}`
        : '当前使用：演示引擎（还没有接入你的 API）';
    if (els.apiCurrent) {
      els.apiCurrent.textContent = current;
      els.apiCurrent.classList.toggle('is-active', configured);
    }
    if (els.apiClearBtn) els.apiClearBtn.hidden = !configured;
    if (els.apiKey) {
      els.apiKey.placeholder = configured
        ? `已保存（${meta.keySuffix || '••••'}），留空沿用`
        : 'sk-...';
    }
    if (els.apiKeyHint) {
      els.apiKeyHint.textContent = configured
        ? '已经保存过 Key。修改 Base URL 或模型后可以留空 API Key，继续沿用当前保存的 Key；填新的 Key 会覆盖。'
        : '测试会向这个接口发一条很短的请求。Key 不会显示在页面上；提交后，只有当前浏览器能使用它。';
    }
    if (populate) {
      const preset = configured ? apiPresetForBaseUrl(meta.baseUrl) : 'deepseek';
      if (els.apiProvider) els.apiProvider.value = preset;
      if (els.apiBaseUrl) els.apiBaseUrl.value = configured ? meta.baseUrl || '' : API_PRESETS.deepseek.baseUrl;
      if (els.apiModel) els.apiModel.value = configured ? meta.model || '' : API_PRESETS.deepseek.model;
      if (els.apiKey) els.apiKey.value = '';
    }
    updateApiButtonState(meta);
    setApiBusy(state.apiLoading);
  }

  async function loadApiSettings(seq) {
    try {
      const response = await fetch('/api/settings', { cache: 'no-store' });
      if (!response.ok) throw new Error('settings unavailable');
      const data = await response.json();
      if (seq !== state.apiRequestSeq || !state.apiOpen) return;
      const meta = data.api || { configured: false };
      fillApiForm(meta, !state.apiFormDirty);
    } catch (error) {
      if (seq !== state.apiRequestSeq || !state.apiOpen) return;
      setApiFeedback('没有读到最新的 API 设置，可以直接填写或稍后再试。', 'error');
    }
  }

  function openApiSettings() {
    if (state.detailOpen) closeDetail();
    if (state.kbOpen) closeKnowledge({ restoreFocus: false });
    state.apiOpen = true;
    state.apiFormDirty = false;
    state.apiRequestSeq += 1;
    const seq = state.apiRequestSeq;
    state.lastFocusBeforeApi = document.activeElement;
    els.apiLayer.hidden = false;
    if (els.apiSheet) els.apiSheet.scrollTop = 0;
    setApiFeedback('', 'info');
    state.apiLoading = false;
    fillApiForm(state.status?.personalApi || { configured: false }, true);
    setApiBusy(false);
    window.setTimeout(() => {
      if (!state.apiOpen) return;
      try {
        els.apiBaseUrl.focus({ preventScroll: true });
      } catch (error) {
        // 忽略
      }
    }, 50);
    loadApiSettings(seq);
  }

  function closeApiSettings(options = {}) {
    const { restoreFocus = true } = options;
    if (!state.apiOpen) return;
    state.apiOpen = false;
    state.apiRequestSeq += 1;
    els.apiLayer.hidden = true;
    state.apiLoading = false;
    if (restoreFocus && state.lastFocusBeforeApi && document.contains(state.lastFocusBeforeApi)) {
      try {
        state.lastFocusBeforeApi.focus({ preventScroll: true });
      } catch (error) {
        // 忽略
      }
    }
    state.lastFocusBeforeApi = null;
  }

  function handleApiProviderChange() {
    state.apiFormDirty = true;
    const preset = API_PRESETS[els.apiProvider.value];
    if (!preset) return;
    if (preset.baseUrl) els.apiBaseUrl.value = preset.baseUrl;
    if (preset.model) els.apiModel.value = preset.model;
    setApiFeedback('', 'info');
  }

  async function handleApiSubmit(event) {
    if (event) event.preventDefault();
    if (state.apiLoading) return;
    const baseUrl = els.apiBaseUrl.value.trim();
    const model = els.apiModel.value.trim();
    const apiKey = els.apiKey.value.trim();
    const hasExisting = Boolean(state.apiConfig?.configured);
    if (!baseUrl) {
      setApiFeedback('请填写 Base URL。', 'error');
      els.apiBaseUrl.focus();
      return;
    }
    if (!model) {
      setApiFeedback('请填写模型名称。', 'error');
      els.apiModel.focus();
      return;
    }
    if (!apiKey && !hasExisting) {
      setApiFeedback('请填写 API Key。', 'error');
      els.apiKey.focus();
      return;
    }
    state.apiFormDirty = false;
    setApiFeedback('正在测试接口，确认它可以被当前服务器调用…', 'info');
    setApiBusy(true);
    try {
      const response = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl, model, apiKey }),
      });
      let data = {};
      try {
        data = await response.json();
      } catch (error) {
        data = {};
      }
      if (!response.ok) {
        throw new Error(data.error || '连接失败，请检查 Base URL、模型和 API Key。');
      }
      fillApiForm(data.api || { configured: true, providerName: data.provider, model: data.model }, false);
      if (els.apiKey) els.apiKey.value = '';
      setApiFeedback(
        `连接成功：${data.provider || '模型'}${data.model ? ` · ${data.model}` : ''}。现在对话会调用你的 API。`,
        'success',
      );
      loadStatus();
    } catch (error) {
      setApiFeedback(error.message || '连接失败，请稍后重试。', 'error');
    } finally {
      setApiBusy(false);
    }
  }

  async function handleApiClear() {
    if (state.apiLoading || !state.apiConfig?.configured) return;
    if (!window.confirm('要清除当前浏览器保存的 API 配置吗？清除后会回到演示引擎。')) return;
    setApiFeedback('正在清除…', 'info');
    setApiBusy(true);
    try {
      const response = await fetch('/api/settings', { method: 'DELETE' });
      let data = {};
      try {
        data = await response.json();
      } catch (error) {
        data = {};
      }
      if (!response.ok) throw new Error(data.error || '清除失败，请稍后重试。');
      state.apiFormDirty = false;
      fillApiForm({ configured: false }, false);
      if (els.apiKey) els.apiKey.value = '';
      setApiFeedback('已清除。你的对话会回到演示引擎，也可以重新填写 Key。', 'success');
      loadStatus();
    } catch (error) {
      setApiFeedback(error.message || '清除失败，请稍后重试。', 'error');
    } finally {
      setApiBusy(false);
    }
  }

  function handleApiLayerClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('[data-close-api]')) closeApiSettings();
  }

  // ── 语音合成队列（浏览器 TTS / 后端厂商 TTS）────────────────────────────

  const tts = {
    mode: 'browser',
    browserAvailable: state.browserSpeechAvailable,
    browserVoice: null,
    browserBroken: false,
    browserFallback: false,
    warnedVendor: false,
    warnedBrowser: false,
    queue: [],
    current: null,
    currentMessageId: null,
    currentText: '',
    speaking: false,
    pumping: false,
    token: 0,
    itemSeq: 0,
    audio: null,
    audioUrl: null,
    activeSettle: null,
    activeWatchdog: null,
    fetchController: null,
    drainWaiters: [],
  };

  const voice = {
    token: 0,
    recognition: null,
    recognizing: false,
    finalText: '',
    interimText: '',
    sendTimer: null,
    connecting: false,
    recording: false,
    recorder: null,
    recordStream: null,
    recordChunks: [],
    recordMime: '',
    transcribing: false,
    transcribeController: null,
    recordTimer: null,
    recordStartedAt: 0,
  };

  function canSpeakNow() {
    if (state.ttsMode === 'vendor' && !tts.browserFallback) return true;
    return state.browserSpeechAvailable && !tts.browserBroken;
  }

  function loadBrowserVoices() {
    if (!window.speechSynthesis || typeof window.speechSynthesis.getVoices !== 'function') return;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return;
    const zh = voices.filter((item) => /^(zh|cmn)/i.test(item.lang || ''));
    tts.browserVoice =
      zh.find(
        (item) =>
          /zh[-_]CN/i.test(item.lang) &&
          /(Xiaoxiao|Yunxi|Yunyang|Google|Natural|Online|普通话|女声|晓晓)/i.test(item.name)
      ) ||
      zh.find((item) => /zh[-_]CN/i.test(item.lang)) ||
      zh[0] ||
      null;
  }

  function speechIsActive() {
    return Boolean(
      tts.pumping || tts.speaking || tts.current || tts.queue.length || tts.activeSettle
    );
  }

  function speechIsActiveForMessage(messageId) {
    if (!messageId) return false;
    return (
      (tts.current && tts.current.messageId === messageId) ||
      tts.queue.some((item) => item.messageId === messageId)
    );
  }

  function resolveSpeechDrainWaiters() {
    if (tts.pumping || tts.queue.length) return;
    const waiters = tts.drainWaiters;
    tts.drainWaiters = [];
    for (const resolve of waiters) {
      try {
        resolve();
      } catch (error) {
        // 忽略等待者异常
      }
    }
  }

  function whenSpeechDrained() {
    if (!speechIsActive()) return Promise.resolve();
    return new Promise((resolve) => {
      tts.drainWaiters.push(resolve);
    });
  }

  function refreshSpeechActionButtons() {
    if (!state.messages) return;
    for (const msg of state.messages.values()) {
      if (msg && msg.actionsEl && msg.finished) renderMessageActions(msg);
    }
  }

  function handleSpeechItemStart(item) {
    if (state.voiceMode) {
      setVoiceConsole({
        phase: 'speaking',
        label: '晋游记正在回答',
        transcript: item.text,
        button: '打断',
      });
    }
    refreshSpeechActionButtons();
  }

  function playBrowserSpeech(item) {
    return new Promise((resolve) => {
      if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') {
        resolve();
        return;
      }
      if (tts.browserBroken) {
        resolve();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (tts.activeWatchdog) window.clearTimeout(tts.activeWatchdog);
        tts.activeWatchdog = null;
        tts.activeSettle = null;
        resolve();
      };
      tts.activeSettle = finish;
      let utterance;
      try {
        utterance = new window.SpeechSynthesisUtterance(item.text);
      } catch (error) {
        finish();
        return;
      }
      utterance.lang = 'zh-CN';
      utterance.rate = 1.04;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;
      if (tts.browserVoice) utterance.voice = tts.browserVoice;
      utterance.onend = finish;
      utterance.onerror = (event) => {
        const name = event && event.error ? event.error : '';
        if (!['interrupted', 'canceled'].includes(name)) {
          tts.browserBroken = true;
          if (!tts.warnedBrowser) {
            tts.warnedBrowser = true;
            toast('当前浏览器的朗读没有成功，回答文字仍然可以阅读。', 'warn');
          }
          window.setTimeout(updateVoiceButtons, 0);
        }
        finish();
      };
      tts.activeWatchdog = window.setTimeout(finish, Math.min(90000, Math.max(6000, item.text.length * 240 + 4000)));
      try {
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
      } catch (error) {
        tts.browserBroken = true;
        if (!tts.warnedBrowser) {
          tts.warnedBrowser = true;
          toast('当前浏览器无法朗读，回答文字仍然可以阅读。', 'warn');
        }
        window.setTimeout(updateVoiceButtons, 0);
        finish();
      }
    });
  }

  function playAudioUrl(url, item) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let audio;
      try {
        audio = new Audio(url);
      } catch (error) {
        reject(error);
        return;
      }
      tts.audio = audio;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        if (tts.activeWatchdog) window.clearTimeout(tts.activeWatchdog);
        tts.activeWatchdog = null;
        tts.activeSettle = null;
        audio.onended = null;
        audio.onerror = null;
        if (tts.audio === audio) tts.audio = null;
        if (error) reject(error);
        else resolve();
      };
      tts.activeSettle = finish;
      audio.onended = () => finish();
      audio.onerror = () => finish(new Error('音频播放失败'));
      tts.activeWatchdog = window.setTimeout(
        finish,
        Math.min(90000, Math.max(8000, item.text.length * 260 + 5000))
      );
      audio.play().catch((error) => finish(error));
    });
  }

  async function fetchVendorSpeech(text) {
    const controller = new AbortController();
    tts.fetchController = controller;
    try {
      const response = await fetch('/api/voice/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });
      if (!response.ok) {
        let message = '语音合成接口暂时不可用';
        try {
          const data = await response.json();
          if (data && data.error) message = data.error;
        } catch (error) {
          // 忽略解析错误
        }
        throw new Error(message);
      }
      const blob = await response.blob();
      if (!blob || !blob.size) throw new Error('语音合成返回了空音频');
      return blob;
    } catch (error) {
      if (controller.signal.aborted) {
        const aborted = new Error('aborted');
        aborted.name = 'AbortError';
        throw aborted;
      }
      throw error;
    } finally {
      if (tts.fetchController === controller) tts.fetchController = null;
    }
  }

  async function speakItem(item) {
    if (tts.mode === 'vendor' && !tts.browserFallback) {
      let objectUrl = null;
      try {
        const blob = await fetchVendorSpeech(item.text);
        if (tts.token !== item.token) return;
        objectUrl = URL.createObjectURL(blob);
        tts.audioUrl = objectUrl;
        await playAudioUrl(objectUrl, item);
        return;
      } catch (error) {
        if (tts.token !== item.token) return;
        if (error && error.name === 'AbortError') return;
        if (tts.browserAvailable && !tts.browserBroken) {
          tts.browserFallback = true;
          if (!tts.warnedVendor) {
            tts.warnedVendor = true;
            toast('服务端朗读暂时不可用，已切换到浏览器朗读。', 'warn');
          }
          await playBrowserSpeech(item);
        } else {
          if (!tts.warnedVendor) {
            tts.warnedVendor = true;
            toast('服务端朗读暂时不可用，当前浏览器也无法朗读。', 'warn');
          }
        }
        return;
      } finally {
        if (objectUrl) {
          if (tts.audioUrl === objectUrl) tts.audioUrl = null;
          try {
            URL.revokeObjectURL(objectUrl);
          } catch (error) {
            // 忽略
          }
        }
      }
    }
    if (tts.browserAvailable && !tts.browserBroken) {
      await playBrowserSpeech(item);
    }
  }

  async function pumpSpeech() {
    if (tts.pumping) return;
    tts.pumping = true;
    const sessionToken = tts.token;
    try {
      while (tts.queue.length && tts.token === sessionToken) {
        const item = tts.queue.shift();
        tts.current = item;
        tts.currentMessageId = item.messageId;
        tts.currentText = item.text;
        tts.speaking = true;
        handleSpeechItemStart(item);
        try {
          await speakItem(item);
        } catch (error) {
          if (tts.token === sessionToken) {
            console.warn('speech playback failed', error);
          }
        }
        tts.speaking = false;
        tts.current = null;
        tts.currentMessageId = null;
        tts.currentText = '';
        refreshSpeechActionButtons();
        if (tts.token !== sessionToken) break;
      }
    } finally {
      tts.pumping = false;
      tts.speaking = false;
      tts.current = null;
      tts.currentMessageId = null;
      tts.currentText = '';
      if (tts.token !== sessionToken) {
        // 语音被手动停止后，期间新入队的句子必须还能接上。
        if (tts.queue.length) window.setTimeout(ensureSpeechPump, 0);
      } else {
        resolveSpeechDrainWaiters();
      }
      refreshSpeechActionButtons();
    }
  }

  function ensureSpeechPump() {
    if (tts.pumping) return;
    pumpSpeech().catch((error) => {
      console.warn('speech pump error', error);
      tts.pumping = false;
      resolveSpeechDrainWaiters();
    });
  }

  function enqueueSpeechText(text, messageId) {
    const units = splitSpeechUnits(text);
    if (!units.length) return;
    for (const unit of units) {
      tts.queue.push({
        id: ++tts.itemSeq,
        text: unit,
        messageId,
        token: tts.token,
      });
    }
    ensureSpeechPump();
  }

  function stopSpeech() {
    tts.token += 1;
    tts.queue = [];
    if (tts.fetchController) {
      try {
        tts.fetchController.abort();
      } catch (error) {
        // 忽略
      }
      tts.fetchController = null;
    }
    if (tts.audio) {
      try {
        tts.audio.pause();
        tts.audio.currentTime = 0;
      } catch (error) {
        // 忽略
      }
      tts.audio = null;
    }
    if (tts.audioUrl) {
      try {
        URL.revokeObjectURL(tts.audioUrl);
      } catch (error) {
        // 忽略
      }
      tts.audioUrl = null;
    }
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (error) {
        // 忽略
      }
    }
    if (tts.activeWatchdog) {
      window.clearTimeout(tts.activeWatchdog);
      tts.activeWatchdog = null;
    }
    if (tts.activeSettle) {
      const settle = tts.activeSettle;
      tts.activeSettle = null;
      try {
        settle();
      } catch (error) {
        // 忽略
      }
    }
    tts.current = null;
    tts.currentMessageId = null;
    tts.currentText = '';
    tts.speaking = false;
    resolveSpeechDrainWaiters();
    refreshSpeechActionButtons();
  }

  function speakMessage(msg) {
    if (!msg || !msg.content || !msg.content.trim()) return;
    if (!canSpeakNow()) {
      toast('当前浏览器不支持朗读，回答文字仍然可以阅读。', 'warn');
      return;
    }
    stopSpeech();
    const speakable = markdownToSpeech(msg.content);
    if (!speakable) return;
    enqueueSpeechText(speakable, msg.id);
  }

  function handleSpeakMessage(msg) {
    if (!msg || !msg.finished) return;
    if (speechIsActiveForMessage(msg.id)) stopSpeech();
    else speakMessage(msg);
  }

  function feedSpeechDelta(msg, delta) {
    if (!msg || !msg.autoSpeech) return;
    msg.speechBuffer += delta;
    drainSpeechBuffer(msg, false);
  }

  function flushSpeechBuffer(msg) {
    if (!msg || !msg.autoSpeech) return;
    drainSpeechBuffer(msg, true);
  }

  function drainSpeechBuffer(msg, flush) {
    let buffer = msg.speechBuffer || '';
    while (buffer.length) {
      let boundary = -1;
      for (let i = 0; i < buffer.length; i += 1) {
        if (SENTENCE_BOUNDARY_RE.test(buffer[i])) {
          boundary = i;
          break;
        }
      }
      if (boundary === -1) {
        if (!flush && buffer.length < 72) break;
        if (buffer.length < 72) {
          boundary = buffer.length - 1;
        } else {
          let lastClause = -1;
          const scanEnd = Math.min(buffer.length - 1, 100);
          for (let i = scanEnd; i >= 24; i -= 1) {
            if ('，,、：:'.includes(buffer[i])) {
              lastClause = i;
              break;
            }
          }
          boundary = lastClause !== -1 ? lastClause : Math.min(buffer.length - 1, 80);
        }
      }
      const chunk = buffer.slice(0, boundary + 1);
      buffer = buffer.slice(boundary + 1);
      const speech = markdownToSpeech(chunk);
      if (speech && speech.replace(/[\s，。！？；：、,.!?;:]/g, '').length >= 1) {
        enqueueSpeechText(speech, msg.id);
      }
    }
    if (flush && buffer.trim()) {
      const speech = markdownToSpeech(buffer);
      if (speech) enqueueSpeechText(speech, msg.id);
      buffer = '';
    }
    msg.speechBuffer = flush ? '' : buffer;
  }

  // ── 语音状态与麦克风入口 ───────────────────────────────────────────────

  function serverAsrUsable() {
    return state.asrMode !== 'none' && state.mediaRecordingAvailable;
  }

  function canVoiceInput() {
    return state.browserSRSupported || serverAsrUsable();
  }

  function updateMicUI() {
    const classes = ['is-listening', 'is-recording', 'is-active'];
    els.micBtn.classList.remove(...classes);
    let label = '开始语音对话';
    if (state.voiceMode) {
      if (state.voicePhase === 'listening') {
        els.micBtn.classList.add('is-listening', 'is-active');
        label = '说完了';
      } else if (state.voicePhase === 'recording') {
        els.micBtn.classList.add('is-recording', 'is-active');
        label = '结束并识别';
      } else if (state.voicePhase === 'connecting') {
        els.micBtn.classList.add('is-active');
        label = '取消';
      } else {
        els.micBtn.classList.add('is-active');
        label = '打断语音';
      }
    }
    els.micBtn.title = label;
    els.micBtn.setAttribute('aria-label', label);
    const use = els.micBtn.querySelector('use');
    if (use) {
      const showStop = state.voiceMode && ['listening', 'recording'].includes(state.voicePhase);
      use.setAttribute('href', showStop ? '#i-stop' : '#i-mic');
    }
  }

  function setVoiceConsole({ phase, label, transcript, button, disabled = false }) {
    if (!state.voiceMode) {
      hideVoiceConsole();
      return;
    }
    state.voicePhase = phase;
    els.voiceConsole.hidden = false;
    els.voiceConsole.dataset.state = phase;
    els.voiceLabel.textContent = label || '';
    els.voiceTranscript.textContent = transcript || '';
    els.voiceStopBtn.textContent = button || '结束';
    els.voiceStopBtn.disabled = Boolean(disabled);
    updateMicUI();
  }

  function hideVoiceConsole() {
    els.voiceConsole.hidden = true;
    els.voiceConsole.dataset.state = 'idle';
    state.voicePhase = 'idle';
    updateMicUI();
  }

  function updateAutoReadUI() {
    const available = canSpeakNow();
    els.autoReadBtn.disabled = !available;
    els.autoReadBtn.classList.toggle('is-active', available && state.autoRead);
    els.autoReadBtn.classList.toggle('is-unavailable', !available);
    els.autoReadBtn.setAttribute('aria-pressed', String(available && state.autoRead));
    els.autoReadBtn.title = available
      ? `自动朗读：${state.autoRead ? '开' : '关'}（点击切换）`
      : '当前浏览器不支持朗读，可在后端配置 TTS API';
    const use = els.autoReadBtn.querySelector('use');
    if (use) use.setAttribute('href', available && state.autoRead ? '#i-volume' : '#i-volume-off');
  }

  function updateVoiceSupportHint() {
    if (!els.voiceSupportHint) return;
    const canInput = canVoiceInput();
    const canSpeak = canSpeakNow();
    const hints = [];
    if (!canInput && !canSpeak) {
      hints.push('当前浏览器不支持语音输入和朗读，可以先直接打字。换用 Chrome，或在后端配置语音 API 后再试。');
    } else if (!canInput) {
      hints.push('当前浏览器不支持语音输入，可以直接打字；自动朗读仍然可用。');
    } else if (!canSpeak) {
      if (state.preferServerAsr && serverAsrUsable()) {
        hints.push('录音识别模式：点麦克风开始，说完再点一次“结束并识别”。');
      } else if (!state.browserSRSupported && state.asrMode !== 'none') {
        hints.push('当前浏览器不支持实时转写，将使用录音识别：点麦克风开始，说完再点一次“结束并识别”。');
      }
      hints.push('当前浏览器不支持朗读，回答会以文字展示；可在后端配置 TTS API。');
    } else if (state.preferServerAsr && serverAsrUsable()) {
      hints.push('录音识别模式：点麦克风开始，说完再点一次“结束并识别”。');
    } else if (!state.browserSRSupported && state.asrMode !== 'none') {
      hints.push('当前浏览器不支持实时转写，将使用录音识别：点麦克风开始，说完再点一次“结束并识别”。');
    }
    const message = hints.join(' ');
    els.voiceSupportHint.hidden = !message;
    els.voiceSupportHint.textContent = message;
    els.voiceCta.classList.toggle('is-unavailable', !canInput);
    els.voiceCta.setAttribute('aria-disabled', String(!canInput));
  }

  function updateVoiceButtons() {
    updateAutoReadUI();
    updateVoiceSupportHint();
    updateMicUI();
  }

  function applyVoiceCapabilities(status) {
    state.ttsMode = status && status.voice && status.voice.tts && status.voice.tts.mode === 'vendor'
      ? 'vendor'
      : 'browser';
    state.asrMode = status && status.voice && status.voice.asr && status.voice.asr.mode
      ? status.voice.asr.mode
      : 'none';
    tts.mode = state.ttsMode;
    // 手机浏览器里的实时转写经常依赖外部语音服务，现场失败时用户只会看到麦克风权限弹窗。
    // 有后端识别能力时，触屏设备默认走更可控的录音识别；桌面浏览器仍优先实时转写。
    const touchDevice = Boolean(
      state.coarsePointer || (typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 0)
    );
    if (serverAsrUsable() && (touchDevice || !state.browserSRSupported)) {
      state.preferServerAsr = true;
    }
    updateVoiceButtons();
  }

  function cancelBrowserRecognition() {
    if (voice.sendTimer) {
      window.clearTimeout(voice.sendTimer);
      voice.sendTimer = null;
    }
    const rec = voice.recognition;
    voice.recognition = null;
    voice.recognizing = false;
    voice.finalText = '';
    voice.interimText = '';
    if (rec) {
      try {
        rec.onstart = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.abort();
      } catch (error) {
        // 识别实例可能已经结束
      }
    }
  }

  function cancelVoiceInput() {
    voice.token += 1;
    cancelBrowserRecognition();
    clearRecordingTimer();
    if (voice.transcribeController) {
      try {
        voice.transcribeController.abort();
      } catch (error) {
        // 忽略
      }
      voice.transcribeController = null;
    }
    voice.transcribing = false;
    voice.connecting = false;
    voice.recording = false;
    if (voice.recorder) {
      try {
        voice.recorder.ondataavailable = null;
        voice.recorder.onstop = null;
        voice.recorder.onerror = null;
        if (voice.recorder.state !== 'inactive') voice.recorder.stop();
      } catch (error) {
        // 忽略
      }
      voice.recorder = null;
    }
    if (voice.recordStream) {
      try {
        voice.recordStream.getTracks().forEach((track) => track.stop());
      } catch (error) {
        // 忽略
      }
      voice.recordStream = null;
    }
    voice.recordChunks = [];
    voice.recordMime = '';
  }

  function describeMediaError(error) {
    const name = (error && error.name) || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return '麦克风权限没有开启，请在浏览器设置里允许后再试。';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return '没有找到可用的麦克风。';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return '麦克风可能被其他应用占用，暂时无法打开。';
    }
    if (name === 'SecurityError') {
      return '当前页面无法使用麦克风，请用 127.0.0.1 或 HTTPS 打开。';
    }
    return '无法打开麦克风，请稍后再试。';
  }

  function finishBrowserRecognition(send = true) {
    if (!voice.recognizing) return;
    const text = (voice.finalText + voice.interimText).trim();
    const wasToken = voice.token;
    cancelBrowserRecognition();
    voice.token += 1;
    if (send && text) {
      sendMessage(text, { fromVoice: true, inputMode: 'browser' });
    } else {
      if (send && !text) toast('没有听到清晰的语音，可以再试一次。', 'info', 3000);
      endVoiceSession({ quiet: true, stopSpeech: true });
    }
    void wasToken;
  }

  function startBrowserRecognition() {
    if (!state.browserSRSupported) {
      if (serverAsrUsable()) {
        state.preferServerAsr = true;
        startServerRecording();
      } else {
        toast('当前浏览器不支持语音输入，可以直接打字。', 'warn');
        endVoiceSession({ quiet: true, stopSpeech: true });
      }
      return;
    }
    if (voice.recognizing || voice.recording || voice.connecting) return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    voice.token += 1;
    const token = voice.token;
    voice.finalText = '';
    voice.interimText = '';
    voice.recognizing = true;
    let recognition;
    try {
      recognition = new Recognition();
    } catch (error) {
      voice.recognizing = false;
      if (serverAsrUsable()) {
        state.preferServerAsr = true;
        startServerRecording();
      } else {
        toast('语音识别没有启动成功，可以直接打字。', 'warn');
        endVoiceSession({ quiet: true, stopSpeech: true });
      }
      return;
    }
    voice.recognition = recognition;
    recognition.lang = 'zh-CN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    setVoiceConsole({
      phase: 'connecting',
      label: '正在打开麦克风',
      transcript: '首次使用需要允许麦克风权限',
      button: '取消',
    });

    const updateListening = () => {
      if (token !== voice.token) return;
      const full = (voice.finalText + voice.interimText).trim();
      setVoiceConsole({
        phase: 'listening',
        label: '正在聆听',
        transcript: full || '请开始说话…',
        button: full ? '说完了' : '结束',
      });
    };

    recognition.onstart = () => {
      if (token !== voice.token) return;
      updateListening();
    };
    recognition.onresult = (event) => {
      if (token !== voice.token) return;
      let finalText = '';
      let interimText = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0] ? result[0].transcript : '';
        if (result.isFinal) finalText += transcript;
        else interimText += transcript;
      }
      voice.finalText = finalText;
      voice.interimText = interimText;
      updateListening();
      if (finalText.trim()) {
        if (voice.sendTimer) window.clearTimeout(voice.sendTimer);
        voice.sendTimer = window.setTimeout(() => {
          voice.sendTimer = null;
          if (token === voice.token) finishBrowserRecognition(true);
        }, 700);
      }
    };
    recognition.onerror = (event) => {
      if (token !== voice.token) return;
      const name = (event && event.error) || 'unknown';
      if (name === 'aborted') return;
      const capturedToken = voice.token;
      const capturedText = (voice.finalText + voice.interimText).trim();
      cancelBrowserRecognition();
      voice.token += 1;
      void capturedToken;
      if (capturedText) {
        sendMessage(capturedText, { fromVoice: true, inputMode: 'browser' });
        return;
      }
      const canFallback = serverAsrUsable() && !['not-allowed', 'audio-capture', 'no-speech'].includes(name);
      if (canFallback) {
        state.preferServerAsr = true;
        toast('浏览器实时转写不可用，已改用后端录音识别。', 'warn');
        startServerRecording();
        return;
      }
      if (name === 'not-allowed' || name === 'service-not-allowed') {
        toast('麦克风权限没有开启，请在浏览器设置里允许后再试。', 'warn');
      } else if (name === 'no-speech') {
        toast('没有听到声音，可以再试一次。', 'info', 3000);
      } else if (name === 'audio-capture') {
        toast('没有找到可用的麦克风。', 'warn');
      } else if (name === 'network') {
        toast('语音识别需要网络，当前网络没有连接到识别服务。', 'warn');
      } else {
        toast(`语音识别没有成功（${name}），可以直接打字。`, 'warn');
      }
      endVoiceSession({ quiet: true, stopSpeech: true });
    };
    recognition.onend = () => {
      if (token !== voice.token) return;
      if (!voice.recognizing) return;
      const text = (voice.finalText + voice.interimText).trim();
      cancelBrowserRecognition();
      voice.token += 1;
      if (text) {
        sendMessage(text, { fromVoice: true, inputMode: 'browser' });
      } else {
        toast('没有听清，可以再试一次。', 'info', 3000);
        endVoiceSession({ quiet: true, stopSpeech: true });
      }
    };

    try {
      recognition.start();
    } catch (error) {
      cancelBrowserRecognition();
      voice.token += 1;
      if (serverAsrUsable()) {
        state.preferServerAsr = true;
        toast('浏览器实时转写没有启动，已改用后端录音识别。', 'warn');
        startServerRecording();
      } else {
        toast('语音识别没有启动成功，可以直接打字。', 'warn');
        endVoiceSession({ quiet: true, stopSpeech: true });
      }
    }
  }

  function clearRecordingTimer() {
    if (voice.recordTimer) {
      window.clearInterval(voice.recordTimer);
      voice.recordTimer = null;
    }
    voice.recordStartedAt = 0;
  }

  function startRecordingTimer(token) {
    clearRecordingTimer();
    voice.recordStartedAt = Date.now();
    const update = () => {
      if (token !== voice.token || !voice.recording || state.voicePhase !== 'recording') return;
      const seconds = Math.max(0, Math.floor((Date.now() - voice.recordStartedAt) / 1000));
      const minutes = String(Math.floor(seconds / 60)).padStart(1, '0');
      const rest = String(seconds % 60).padStart(2, '0');
      if (els.voiceLabel) els.voiceLabel.textContent = `正在录音 ${minutes}:${rest}`;
      if (els.voiceTranscript) {
        els.voiceTranscript.textContent = '请开始说话，说完后点右侧“结束并识别”';
      }
    };
    update();
    voice.recordTimer = window.setInterval(update, 500);
  }

  async function startServerRecording() {
    if (!serverAsrUsable()) {
      toast('后端没有可用的语音识别服务。', 'warn');
      endVoiceSession({ quiet: true, stopSpeech: true });
      return;
    }
    if (voice.connecting || voice.recording || voice.transcribing) return;
    state.voiceMode = true;
    voice.token += 1;
    const token = voice.token;
    voice.connecting = true;
    clearRecordingTimer();
    setVoiceConsole({
      phase: 'connecting',
      label: '正在打开麦克风',
      transcript: '首次使用需要允许麦克风权限',
      button: '取消',
    });
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      if (token !== voice.token) return;
      voice.connecting = false;
      toast(describeMediaError(error), 'warn');
      endVoiceSession({ quiet: true, stopSpeech: true });
      return;
    }
    if (token !== voice.token || !state.voiceMode) {
      try {
        stream.getTracks().forEach((track) => track.stop());
      } catch (error) {
        // 忽略
      }
      return;
    }
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
    ];
    let mime = '';
    if (window.MediaRecorder && typeof window.MediaRecorder.isTypeSupported === 'function') {
      mime = candidates.find((type) => window.MediaRecorder.isTypeSupported(type)) || '';
    }
    let recorder;
    try {
      recorder = mime ? new window.MediaRecorder(stream, { mimeType: mime }) : new window.MediaRecorder(stream);
    } catch (error) {
      try {
        recorder = new window.MediaRecorder(stream);
      } catch (innerError) {
        try {
          stream.getTracks().forEach((track) => track.stop());
        } catch (stopError) {
          // 忽略
        }
        voice.connecting = false;
        toast('当前浏览器无法录音，可以直接打字。', 'warn');
        endVoiceSession({ quiet: true, stopSpeech: true });
        return;
      }
    }
    voice.recorder = recorder;
    voice.recordStream = stream;
    voice.recordChunks = [];
    voice.recordMime = recorder.mimeType || mime || 'audio/webm';
    voice.connecting = false;
    voice.recording = true;
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size) voice.recordChunks.push(event.data);
    };
    recorder.onstop = () => {
      clearRecordingTimer();
      try {
        stream.getTracks().forEach((track) => track.stop());
      } catch (error) {
        // 忽略
      }
      voice.recording = false;
      if (token !== voice.token || !state.voiceMode) return;
      processServerRecording(token, recorder);
    };
    recorder.onerror = () => {
      if (token !== voice.token) return;
      clearRecordingTimer();
      toast('录音过程中出现了问题，请再试一次。', 'warn');
      endVoiceSession({ quiet: true, stopSpeech: true });
    };
    try {
      recorder.start();
    } catch (error) {
      voice.recording = false;
      voice.recorder = null;
      try {
        stream.getTracks().forEach((track) => track.stop());
      } catch (stopError) {
        // 忽略
      }
      toast('录音没有启动成功，可以直接打字。', 'warn');
      endVoiceSession({ quiet: true, stopSpeech: true });
      return;
    }
    setVoiceConsole({
      phase: 'recording',
      label: '正在录音',
      transcript: '请开始说话，说完后点右侧“结束并识别”',
      button: '结束并识别',
    });
    startRecordingTimer(token);
  }

  function stopServerRecording() {
    if (!voice.recording || !voice.recorder) return;
    const recorder = voice.recorder;
    clearRecordingTimer();
    voice.recording = false;
    voice.transcribing = true;
    setVoiceConsole({
      phase: 'transcribing',
      label: '正在识别语音',
      transcript: '稍等，我在把刚才的话转成文字…',
      button: '识别中',
      disabled: true,
    });
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch (error) {
      voice.transcribing = false;
      toast('结束录音时出现了问题，请再试一次。', 'warn');
      endVoiceSession({ quiet: true, stopSpeech: true });
    }
  }

  async function processServerRecording(token, recorder) {
    const chunks = voice.recordChunks.slice();
    const mime = voice.recordMime || (recorder && recorder.mimeType) || 'audio/webm';
    voice.recordChunks = [];
    if (!chunks.length) {
      voice.transcribing = false;
      toast('没有录到声音，可以再试一次。', 'info', 3000);
      endVoiceSession({ quiet: true, stopSpeech: true });
      return;
    }
    const blob = new Blob(chunks, { type: mime });
    if (!blob.size) {
      voice.transcribing = false;
      toast('没有录到声音，可以再试一次。', 'info', 3000);
      endVoiceSession({ quiet: true, stopSpeech: true });
      return;
    }
    voice.transcribeController = new AbortController();
    try {
      const response = await fetch('/api/voice/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': mime },
        body: blob,
        signal: voice.transcribeController.signal,
      });
      let data = null;
      try {
        data = await response.json();
      } catch (error) {
        data = null;
      }
      if (token !== voice.token || !state.voiceMode) return;
      if (!response.ok || !data || !data.text) {
        throw new Error((data && data.error) || '语音识别没有成功，请再试一次。');
      }
      voice.transcribing = false;
      voice.transcribeController = null;
      sendMessage(String(data.text).trim(), { fromVoice: true, inputMode: 'server' });
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      if (token !== voice.token || !state.voiceMode) return;
      voice.transcribing = false;
      voice.transcribeController = null;
      toast((error && error.message) || '语音识别没有成功，请再试一次。', 'warn');
      endVoiceSession({ quiet: true, stopSpeech: true });
    }
  }

  function endVoiceSession(options = {}) {
    const { quiet = false, stopSpeechNow = false } = options;
    const wasVoice = state.voiceMode;
    state.voiceMode = false;
    state.turnSeq += 1;
    cancelVoiceInput();
    if (stopSpeechNow) stopSpeech();
    hideVoiceConsole();
    if (wasVoice && !quiet) {
      // 显式结束时把可能正在等待的朗读停掉；自动续听时则已经自然结束。
      stopSpeech();
    }
    updateVoiceButtons();
  }

  async function startListening() {
    if (!canVoiceInput()) {
      toast(
        '当前浏览器不支持语音输入，可以直接打字；换用 Chrome，或在 .env 配置后端语音识别后再试。',
        'warn',
        5000
      );
      return;
    }
    if (state.activeChat && !state.activeChat.finished) abortCurrentChat();
    stopSpeech();
    cancelVoiceInput();
    state.voiceMode = true;
    state.turnSeq += 1;
    if (state.preferServerAsr && serverAsrUsable()) {
      await startServerRecording();
    } else if (state.browserSRSupported) {
      startBrowserRecognition();
    } else if (serverAsrUsable()) {
      state.preferServerAsr = true;
      await startServerRecording();
    }
  }

  async function handleMicClick() {
    if (voice.connecting) {
      endVoiceSession({ quiet: true, stopSpeech: true });
      return;
    }
    if (voice.recognizing) {
      finishBrowserRecognition(true);
      return;
    }
    if (voice.recording) {
      stopServerRecording();
      return;
    }
    if (voice.transcribing) {
      toast('正在识别，请稍等。', 'info', 2200);
      return;
    }
    if (state.isGenerating || speechIsActive()) {
      abortCurrentChat();
      stopSpeech();
      await startListening();
      return;
    }
    await startListening();
  }

  function handleVoiceStopClick() {
    if (voice.connecting) {
      endVoiceSession({ quiet: true, stopSpeech: true });
      return;
    }
    if (voice.recognizing) {
      finishBrowserRecognition(true);
      return;
    }
    if (voice.recording) {
      stopServerRecording();
      return;
    }
    if (voice.transcribing) return;
    if (state.isGenerating || speechIsActive()) {
      abortCurrentChat();
      stopSpeech();
      endVoiceSession({ quiet: true, stopSpeech: true });
      return;
    }
    endVoiceSession({ quiet: true, stopSpeech: true });
  }

  function handleVoiceCtaClick() {
    if (!canVoiceInput()) {
      toast(
        '当前浏览器不支持语音输入，可以直接打字；换用 Chrome，或在 .env 配置后端语音识别后再试。',
        'warn',
        5000
      );
      return;
    }
    if (state.isGenerating || speechIsActive()) {
      abortCurrentChat();
      stopSpeech();
    }
    startListening().catch((error) => {
      console.warn('listen error', error);
      endVoiceSession({ quiet: true, stopSpeech: true });
    });
  }

  // ── 消息渲染 ───────────────────────────────────────────────────────────

  function renderAnalysis(msg) {
    if (!msg || !msg.analysisSlot) return;
    const stages = msg.stages || [];
    const open = msg.analysisOpen ? ' is-open' : '';
    const doneClass = msg.analysisDone ? ' is-done' : '';
    const title = msg.analysisDone ? (msg.analysisAborted ? '分析中止' : '分析完成') : '正在分析';
    const runningStage =
      stages.find((stage) => stage.state === 'running') || stages[stages.length - 1] || null;
    const detail = msg.analysisDone
      ? `已整理 ${stages.length} 步`
      : runningStage
        ? `${runningStage.label}${runningStage.detail ? ` · ${runningStage.detail}` : ''}`
        : '连接服务';
    const icon = msg.analysisDone
      ? '<span class="analysis-check" aria-hidden="true">✓</span>'
      : '<span class="analysis-spinner" aria-hidden="true"></span>';
    const steps = stages
      .map(
        (stage) =>
          `<li class="analysis-step is-${escapeHtml(stage.state || 'done')}"><span class="analysis-step-dot"></span>${escapeHtml(stage.label || '')}</li>`
      )
      .join('');
    msg.analysisSlot.innerHTML = `
      <div class="analysis-card${open}${doneClass}">
        <button class="analysis-toggle" type="button" data-analysis-toggle="${escapeHtml(msg.id)}" aria-expanded="${msg.analysisOpen}">
          <span class="analysis-icon">${icon}</span>
          <span class="analysis-title">${title}</span>
          <span class="analysis-detail">${escapeHtml(detail)}</span>
          <span class="analysis-chevron"><svg class="icon" aria-hidden="true"><use href="#i-chevron"></use></svg></span>
        </button>
        <ol class="analysis-steps" aria-label="分析步骤">${steps}</ol>
      </div>`;
  }

  function handleStageEvent(active, payload) {
    const msg = active.msg;
    if (!payload || !payload.key) return;
    if (payload.key !== 'connect') {
      const before = msg.stages.length;
      msg.stages = msg.stages.filter((stage) => stage.key !== 'connect');
      if (msg.stages.length === before) {
        // 没有占位阶段时不需要额外操作
      }
    }
    let stage = msg.stages.find((item) => item.key === payload.key);
    if (!stage) {
      stage = { key: payload.key };
      msg.stages.push(stage);
    }
    stage.label = payload.label || stage.label || payload.key;
    stage.detail = payload.detail || '';
    stage.state = payload.state || 'running';
    renderAnalysis(msg);

    if (
      stage.state === 'running' &&
      state.voiceMode &&
      state.activeChat === active &&
      !speechIsActive()
    ) {
      setVoiceConsole({
        phase: 'thinking',
        label: '晋游记正在分析',
        transcript: `${stage.label}${stage.detail ? ` · ${stage.detail}` : ''}`,
        button: '打断',
      });
    }
  }

  function renderNotices(msg) {
    if (!msg || !msg.noticeSlot) return;
    if (!msg.notices.length) {
      msg.noticeSlot.innerHTML = '';
      return;
    }
    msg.noticeSlot.innerHTML = msg.notices
      .map((notice) => {
        const isWarn = notice.tone === 'warn';
        return `<div class="msg-notice${isWarn ? ' is-warn' : ''}"><svg class="icon" aria-hidden="true"><use href="${isWarn ? '#i-warn' : '#i-spark'}"></use></svg><span>${escapeHtml(notice.text)}</span></div>`;
      })
      .join('');
  }

  function addNotice(msg, text, tone = 'info') {
    if (!msg || !text) return;
    if (msg.notices.some((notice) => notice.text === text)) return;
    msg.notices.push({ text, tone });
    renderNotices(msg);
  }

  function applyEngineStatus({ mode, provider, model, fallback = false, personal = false }) {
    let label = '演示引擎';
    let title = '本地演示引擎；点击右上角「接入 API」可使用自己的模型';
    let live = false;
    let fallbackClass = false;
    if (mode === 'vendor' && !fallback) {
      label = personal ? '你的 API' : '模型已接入';
      live = true;
      title = `${provider || '模型'}${model ? ` · ${model}` : ''} · ${personal ? '仅你的浏览器使用' : '由后端流式调用'}`;
    } else if (fallback) {
      label = '演示兜底';
      fallbackClass = true;
      title = '模型接口暂时不可用，已切换到本地演示引擎';
    }
    els.engineLabel.textContent = label;
    els.enginePill.classList.toggle('is-live', live);
    els.enginePill.classList.toggle('is-fallback', fallbackClass);
    els.enginePill.title = title;
  }

  function setModeChip(msg, label, kind, fallback = false) {
    if (!msg || !msg.modeChip) return;
    msg.modeChip.textContent = label;
    msg.modeChip.classList.toggle('is-vendor', kind === 'vendor');
    msg.modeChip.classList.toggle('is-fallback', Boolean(fallback));
    msg.modeChip.title = fallback
      ? '厂商模型暂时不可用，这次由本地演示引擎回答'
      : kind === 'vendor'
        ? '回答由后端调用厂商模型生成'
        : '回答由本地知识库与规则引擎生成';
  }

  function renderMessageActions(msg) {
    if (!msg || !msg.actionsEl) return;
    const hasContent = Boolean(msg.content && msg.content.trim());
    if (!msg.finished || !hasContent) {
      msg.actionsEl.innerHTML = '';
      msg.actionsRendered = false;
      return;
    }
    const speaking = speechIsActiveForMessage(msg.id);
    msg.actionsEl.innerHTML = `
      <button class="msg-action${speaking ? ' is-speaking' : ''}" type="button" data-msg-action="speak" data-msg-id="${escapeHtml(msg.id)}" title="${speaking ? '停止朗读' : '朗读这条回答'}">
        <svg class="icon" aria-hidden="true"><use href="${speaking ? '#i-stop' : '#i-volume'}"></use></svg><span>${speaking ? '停止' : '朗读'}</span>
      </button>
      <button class="msg-action" type="button" data-msg-action="copy" data-msg-id="${escapeHtml(msg.id)}" title="复制回答文字">
        <span>复制</span>
      </button>`;
    msg.actionsRendered = true;
  }

  async function copyMessage(msg) {
    if (!msg || !msg.content) return;
    const text = msg.content;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', 'readonly');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (!ok) throw new Error('copy failed');
      }
      toast('已复制回答', 'info', 2200);
    } catch (error) {
      toast('复制没有成功，请手动选择文字复制。', 'warn');
    }
  }

  function buildPlanHtml(msg) {
    const plan = msg.plan;
    if (!plan) return '';
    const esc = escapeHtml;
    const safeId = String(msg.id).replace(/[^A-Za-z0-9_-]/g, '');
    const warnings = (plan.warnings || []).length
      ? plan.warnings
          .map(
            (warning) =>
              `<div class="plan-alert"><svg class="icon" aria-hidden="true"><use href="#i-warn"></use></svg><span>${esc(warning)}</span></div>`
          )
          .join('')
      : '';
    const routeChips = [];
    if (plan.originLabel) {
      routeChips.push(`<span class="route-origin">${esc(plan.originLabel)} 出发</span>`);
      if ((plan.route || []).length) routeChips.push('<span class="route-arrow">→</span>');
    }
    (plan.route || []).forEach((stop, index) => {
      if (index) routeChips.push('<span class="route-arrow">→</span>');
      routeChips.push(`<span class="route-stop">${esc(stop)}</span>`);
    });
    const badges = [];
    if (plan.pace) badges.push(`<span class="plan-badge">节奏 · ${esc(plan.pace)}</span>`);
    if (plan.idealFor) badges.push(`<span class="plan-badge">适合 · ${esc(plan.idealFor)}</span>`);
    if (plan.flexDays) badges.push(`<span class="plan-badge">含 ${esc(plan.flexDays)} 天机动</span>`);

    const tabs = [];
    const panels = [];
    (plan.itinerary || []).forEach((day, index) => {
      const active = index === 0;
      const panelId = `plan-${safeId}-day-${index}`;
      const tabId = `plan-${safeId}-tab-${index}`;
      tabs.push(
        `<button class="plan-tab${active ? ' is-active' : ''}" type="button" role="tab" id="${tabId}" aria-controls="${panelId}" aria-selected="${active}" tabindex="${active ? '0' : '-1'}" data-plan-tab data-day="${index}">D${esc(day.day)}</button>`
      );
      const schedule = (day.schedule || [])
        .map(
          (item) => `
          <li>
            <span class="plan-time">${esc(item.time || '')}</span>
            <span class="plan-track"><span class="plan-dot"></span></span>
            <div class="plan-event">
              <strong>${esc(item.title || '')}${item.duration ? `<span class="plan-event-meta">${esc(item.duration)}</span>` : ''}</strong>
              ${item.note ? `<p>${esc(item.note)}</p>` : ''}
            </div>
          </li>`
        )
        .join('');
      const arrival = day.arrival
        ? `<p class="plan-arrival"><svg class="icon" aria-hidden="true"><use href="#i-route"></use></svg><span>${esc(day.arrival)}</span></p>`
        : '';
      const tips = (day.tips || []).length
        ? `<div class="plan-info plan-info-tips"><div class="plan-info-label">小提醒</div><div class="plan-info-value"><ul>${day.tips
            .map((tip) => `<li>${esc(tip)}</li>`)
            .join('')}</ul></div></div>`
        : '';
      const stay = day.stay
        ? `<div class="plan-info"><div class="plan-info-label">住宿</div><div class="plan-info-value">${esc(day.stay)}</div></div>`
        : '';
      panels.push(`
        <div class="plan-day${active ? ' is-active' : ''}" role="tabpanel" id="${panelId}" aria-labelledby="${tabId}" data-day-panel="${index}">
          <div class="plan-day-head">
            <span class="plan-day-num">D${esc(day.day)}</span>
            <div>
              <h4>${esc(day.title || '')}</h4>
              <p class="plan-day-sub">${esc(day.city || '')}${day.theme ? ` · ${esc(day.theme)}` : ''}</p>
            </div>
          </div>
          ${arrival}
          <ol class="plan-timeline">${schedule}</ol>
          <div class="plan-info-grid">${stay}${tips}</div>
        </div>`);
    });

    const budget = plan.budget
      ? `<div class="plan-budget">
          <div class="plan-budget-item"><div class="plan-budget-label">参考首道门票</div><div class="plan-budget-value">${esc(plan.budget.tickets || '—')}</div></div>
          <div class="plan-budget-item"><div class="plan-budget-label">吃住行估算</div><div class="plan-budget-value">${esc(plan.budget.total || '—')}</div></div>
        </div>
        <p class="plan-budget-note">${esc(plan.budget.note || '')}</p>`
      : '';
    const transport = (plan.transport || []).length
      ? `<div class="plan-more-body"><p><strong>城际交通</strong></p><ul class="plan-more-list">${plan.transport
          .map((leg) => `<li>${esc(leg)}</li>`)
          .join('')}</ul></div>`
      : '';
    const notes = (plan.notes || []).length
      ? `<div class="plan-more-body"><p><strong>预约与行程说明</strong></p><ul class="plan-more-list">${plan.notes
          .map((note) => `<li>${esc(note)}</li>`)
          .join('')}</ul></div>`
      : '';

    return `
      <section class="plan-card" data-plan-card aria-label="逐日行程：${esc(plan.title || '')}">
        <div class="plan-head">
          <p class="plan-kicker">逐日路线 · ITINERARY</p>
          <h3 class="plan-title">${esc(plan.title || '')}</h3>
          ${plan.subtitle ? `<p class="plan-sub">${esc(plan.subtitle)}</p>` : ''}
          <div class="plan-route">${routeChips.join('')}</div>
          <div class="plan-badges">${badges.join('')}</div>
          ${warnings}
        </div>
        <div class="plan-tabs" role="tablist" aria-label="选择查看哪一天">${tabs.join('')}</div>
        ${panels.join('')}
        <div class="plan-footer">
          ${budget}
          <details class="plan-more">
            <summary>交通、预约与行程说明</summary>
            ${transport}
            ${notes}
          </details>
        </div>
      </section>`;
  }

  function buildSourcesHtml(msg) {
    const items = [];
    const seen = new Set();
    for (const item of msg.sources || []) {
      if (!item || !item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    if (!items.length) return '';
    return `
      <div class="source-row">
        <span class="source-label">知识卡片</span>
        ${items
          .map(
            (item) =>
              `<button class="source-chip" type="button" data-attraction-id="${escapeHtml(item.id)}" title="打开${escapeHtml(item.name)}的知识卡"><span class="source-dot"></span><span>${escapeHtml(item.name)}</span><span class="source-city">${escapeHtml(item.cityName || '')}</span></button>`
          )
          .join('')}
      </div>`;
  }

  function maybeRenderAttachments(msg, force = false) {
    if (!msg) return;
    if (!force && !msg.finished && !msg.content) return;
    if (msg.plan && !msg.planRendered) {
      msg.planSlot.innerHTML = buildPlanHtml(msg);
      msg.planRendered = true;
    }
    if (msg.sources && msg.sources.length && !msg.sourcesRendered) {
      msg.sourcesSlot.innerHTML = buildSourcesHtml(msg);
      msg.sourcesRendered = true;
    }
  }

  function renderAnswerNow(msg) {
    if (!msg || !msg.markdownEl) return;
    msg.markdownEl.innerHTML = renderMarkdown(msg.content || '');
    if (msg.typingEl) msg.typingEl.hidden = Boolean(msg.content) || Boolean(msg.finished);
    if (msg.cursorEl) msg.cursorEl.hidden = Boolean(msg.finished) || !msg.content;
  }

  function scheduleAnswerRender(msg) {
    if (!msg || msg.renderQueued) return;
    msg.renderQueued = true;
    window.requestAnimationFrame(() => {
      msg.renderQueued = false;
      renderAnswerNow(msg);
    });
  }

  function appendUserMessage(text) {
    const article = document.createElement('article');
    article.className = 'msg user';
    const bubble = document.createElement('div');
    bubble.className = 'msg-main';
    bubble.textContent = text;
    article.appendChild(bubble);
    els.messageList.appendChild(article);
    return article;
  }

  function createAssistantMessage({ fromVoice, inputMode, turnSeq, autoSpeech }) {
    state.messageSeq += 1;
    const id = `a-${state.messageSeq}-${Date.now().toString(36)}`;
    const article = document.createElement('article');
    article.className = 'msg assistant';
    article.dataset.messageId = id;
    article.innerHTML = `
      <div class="avatar" aria-hidden="true">晋</div>
      <div class="msg-main">
        <div class="msg-head">
          <span class="msg-name">晋游记</span>
          <span class="mode-chip" data-mode-chip>连接中…</span>
          <span class="msg-time">${escapeHtml(nowTime())}</span>
        </div>
        <div class="analysis-slot"></div>
        <div class="notice-slot"></div>
        <div class="answer-slot">
          <div class="typing-indicator"><span class="typing-dots"><i></i><i></i><i></i></span><span>正在查山西的资料…</span></div>
          <div class="markdown-body"></div>
          <span class="stream-cursor" hidden></span>
        </div>
        <div class="plan-slot"></div>
        <div class="sources-slot"></div>
        <div class="msg-actions"></div>
      </div>`;
    els.messageList.appendChild(article);

    const msg = {
      id,
      el: article,
      role: 'assistant',
      content: '',
      finished: false,
      done: false,
      aborted: false,
      errorText: '',
      mode: null,
      provider: null,
      fallback: false,
      fromVoice,
      inputMode,
      turnSeq,
      autoSpeech,
      speechBuffer: '',
      plan: null,
      planRendered: false,
      sources: null,
      sourcesRendered: false,
      notices: [],
      stages: [{ key: 'connect', label: '连接晋游记', detail: '', state: 'running' }],
      analysisOpen: true,
      analysisDone: false,
      analysisAborted: false,
      renderQueued: false,
      actionsRendered: false,
      analysisSlot: article.querySelector('.analysis-slot'),
      noticeSlot: article.querySelector('.notice-slot'),
      answerSlot: article.querySelector('.answer-slot'),
      markdownEl: article.querySelector('.markdown-body'),
      typingEl: article.querySelector('.typing-indicator'),
      cursorEl: article.querySelector('.stream-cursor'),
      planSlot: article.querySelector('.plan-slot'),
      sourcesSlot: article.querySelector('.sources-slot'),
      actionsEl: article.querySelector('.msg-actions'),
      modeChip: article.querySelector('[data-mode-chip]'),
    };
    state.messages.set(id, msg);
    renderAnalysis(msg);
    return msg;
  }

  // ── 流式事件处理 ───────────────────────────────────────────────────────

  function handleMetaEvent(active, payload) {
    const msg = active.msg;
    if (payload.sessionId && payload.sessionId !== state.sessionId) {
      state.sessionId = payload.sessionId;
    }
    if (payload.mode === 'vendor' && !payload.fallback) {
      msg.mode = 'vendor';
      msg.provider = payload.provider || '模型';
      msg.fallback = false;
      setModeChip(msg, msg.provider, 'vendor', false);
      applyEngineStatus({ mode: 'vendor', provider: payload.provider, model: payload.model, personal: Boolean(payload.personal) });
    } else {
      msg.mode = 'demo';
      msg.provider = '本地演示引擎';
      msg.fallback = Boolean(payload.fallback);
      setModeChip(msg, payload.fallback ? '演示兜底' : '演示引擎', 'demo', Boolean(payload.fallback));
      applyEngineStatus({ mode: 'demo', fallback: Boolean(payload.fallback) });
    }
  }

  function handleDelta(active, payload) {
    const msg = active.msg;
    const text = payload && payload.text;
    if (!text || msg.finished) return;
    if (!msg.content) {
      if (msg.typingEl) msg.typingEl.hidden = true;
      if (msg.cursorEl) msg.cursorEl.hidden = false;
    }
    msg.content += text;
    if (msg.cursorEl) msg.cursorEl.hidden = false;
    scheduleAnswerRender(msg);
    maybeRenderAttachments(msg, false);
    feedSpeechDelta(msg, text);
    scrollChatToBottom();
  }

  function handleChatEvent(active, event, payload) {
    if (!active || active.finished) return;
    const msg = active.msg;
    if (msg.finished) return;
    switch (event) {
      case 'meta':
        handleMetaEvent(active, payload || {});
        break;
      case 'stage':
        handleStageEvent(active, payload || {});
        break;
      case 'sources':
        msg.sources = (payload && payload.items) || [];
        msg.sourcesRendered = false;
        if (msg.content || msg.finished) maybeRenderAttachments(msg, false);
        break;
      case 'plan':
        msg.plan = payload && payload.plan ? payload.plan : null;
        msg.planRendered = false;
        if (msg.content || msg.finished) maybeRenderAttachments(msg, false);
        break;
      case 'notice':
        if (payload && payload.text) addNotice(msg, payload.text, payload.tone || 'info');
        break;
      case 'delta':
        handleDelta(active, payload || {});
        break;
      case 'done':
        finalizeMessage(active, { status: 'success' });
        break;
      case 'error':
        finalizeMessage(active, {
          status: 'error',
          errorText: (payload && payload.message) || '回答暂时不可用，请稍后再试。',
        });
        break;
      default:
        break;
    }
  }

  function dispatchSseBlock(active, block) {
    if (!block) return;
    let eventName = 'message';
    const dataLines = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/\r$/, '');
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).replace(/^ /, ''));
      }
    }
    if (!dataLines.length) return;
    let payload;
    try {
      payload = JSON.parse(dataLines.join('\n'));
    } catch (error) {
      console.warn('无法解析流式事件', eventName);
      return;
    }
    handleChatEvent(active, eventName, payload);
  }

  // ── 对话生命周期 ───────────────────────────────────────────────────────

  function updateComposerState() {
    const hasText = els.userInput.value.trim().length > 0;
    const stopMode = state.isGenerating && !hasText;
    els.sendBtn.disabled = !hasText && !state.isGenerating;
    els.sendBtn.classList.toggle('is-stop', stopMode);
    els.sendBtn.classList.toggle('not-empty', hasText);
    let label = '发送';
    if (stopMode) label = '停止生成';
    else if (state.isGenerating && hasText) label = '发送并停止当前回答';
    els.sendBtn.title = label;
    els.sendBtn.setAttribute('aria-label', label);
  }

  function autoGrowInput() {
    const textarea = els.userInput;
    textarea.style.height = 'auto';
    const next = Math.min(textarea.scrollHeight || 24, 150);
    textarea.style.height = `${next}px`;
  }

  function handleInputChange() {
    autoGrowInput();
    updateComposerState();
  }

  function handleInputKeydown(event) {
    if (event.isComposing) return;
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (state.coarsePointer) return;
    event.preventDefault();
    if (!els.userInput.value.trim() && state.isGenerating) {
      handleComposerSubmit(new Event('submit'));
      return;
    }
    if (typeof els.composer.requestSubmit === 'function') {
      els.composer.requestSubmit();
    } else {
      handleComposerSubmit(new Event('submit'));
    }
  }

  function handleComposerSubmit(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    const text = els.userInput.value.trim();
    if (!text) {
      if (state.isGenerating) {
        abortCurrentChat();
        if (state.voiceMode) endVoiceSession({ quiet: true, stopSpeech: true });
      }
      return;
    }
    if (state.activeChat) abortCurrentChat();
    sendMessage(text, { fromVoice: false });
  }

  function appendAssistantIfNeeded(msg) {
    if (msg && msg.content && msg.content.trim()) {
      state.conversation.push({ role: 'assistant', content: msg.content });
    }
  }

  function finalizeMessage(active, options = {}) {
    if (!active || !active.msg) return;
    const msg = active.msg;
    if (msg.finished) return;
    let status = options.status || 'success';
    let errorText = options.errorText || '';
    if (status === 'success' && (!msg.content || !msg.content.trim())) {
      status = 'error';
      errorText = errorText || '没有收到有效回答，请稍后再试。';
    }

    msg.finished = true;
    msg.done = true;
    if (status === 'aborted') msg.aborted = true;
    if (status === 'error') msg.errorText = errorText;
    active.finished = true;

    for (const stage of msg.stages) {
      if (stage.state === 'running') stage.state = 'done';
    }
    msg.analysisDone = true;
    msg.analysisAborted = status !== 'success';
    msg.analysisOpen = false;
    renderAnalysis(msg);

    if (!msg.mode) {
      msg.mode = 'demo';
      setModeChip(msg, status === 'error' ? '连接中断' : '演示引擎', 'demo', false);
    }

    if (status === 'success') {
      flushSpeechBuffer(msg);
    } else {
      stopSpeech();
      msg.speechBuffer = '';
    }

    if (msg.typingEl) msg.typingEl.hidden = true;
    if (msg.cursorEl) msg.cursorEl.hidden = true;
    renderAnswerNow(msg);

    if (status === 'aborted') {
      addNotice(msg, '已停止生成。', 'info');
    } else if (status === 'error') {
      addNotice(msg, errorText || '回答中断，请稍后再试。', 'warn');
    }

    if (status === 'success' || (msg.content && msg.content.trim())) {
      maybeRenderAttachments(msg, true);
    }
    if (msg.content && msg.content.trim()) {
      renderMessageActions(msg);
      appendAssistantIfNeeded(msg);
    } else {
      renderMessageActions(msg);
    }

    if (state.activeChat === active) {
      state.activeChat = null;
      state.isGenerating = false;
      updateComposerState();
    }

    scrollChatToBottom();

    if (msg.fromVoice && state.voiceMode && msg.turnSeq === state.turnSeq) {
      if (status === 'success') {
        scheduleVoiceContinuation(msg);
      } else {
        endVoiceSession({ quiet: true, stopSpeech: true });
      }
    }
  }

  function scheduleVoiceContinuation(msg) {
    const token = msg.turnSeq;
    const inputMode = msg.inputMode;
    whenSpeechDrained().then(() => {
      if (!state.voiceMode || token !== state.turnSeq || state.isGenerating) return;
      const canAutoListen =
        state.autoRead &&
        canSpeakNow() &&
        state.browserSRSupported &&
        !state.preferServerAsr &&
        inputMode !== 'server';
      if (canAutoListen) {
        window.setTimeout(() => {
          if (state.voiceMode && !state.isGenerating && token === state.turnSeq) {
            startListening().catch((error) => {
              console.warn('listen error', error);
              endVoiceSession({ quiet: true, stopSpeech: true });
            });
          }
        }, 280);
      } else {
        endVoiceSession({ quiet: true, stopSpeech: false });
      }
    });
  }

  function abortCurrentChat() {
    const active = state.activeChat;
    if (!active) return;
    if (active.msg && active.msg.finished) {
      state.activeChat = null;
      state.isGenerating = false;
      updateComposerState();
      return;
    }
    active.abortedByUser = true;
    try {
      active.controller.abort();
    } catch (error) {
      // 忽略
    }
    stopSpeech();
    state.turnSeq += 1;
    finalizeMessage(active, { status: 'aborted' });
  }

  async function startChatStream(active) {
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          messages: active.outgoing,
          sessionId: state.sessionId,
          voice: active.msg.fromVoice,
        }),
        signal: active.controller.signal,
      });
      if (!response.ok) {
        let message = '对话服务暂时不可用，请稍后再试。';
        try {
          const data = await response.json();
          if (data && data.error) message = data.error;
        } catch (error) {
          // 保留通用错误
        }
        throw new Error(message);
      }
      if (!response.body) throw new Error('对话服务没有返回内容。');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamEnded = false;

      while (!streamEnded && !active.finished) {
        const { value, done } = await reader.read();
        if (done) {
          streamEnded = true;
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        let separator = -1;
        while (!active.finished && (separator = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, separator);
          buffer = buffer.slice(separator + 2);
          dispatchSseBlock(active, block);
        }
      }

      if (!active.finished) {
        buffer += decoder.decode();
        if (buffer.trim()) dispatchSseBlock(active, buffer.trim());
        if (!active.finished) {
          if (active.msg.content.trim()) finalizeMessage(active, { status: 'success' });
          else finalizeMessage(active, { status: 'error', errorText: '连接提前结束，没有收到回答。' });
        }
      }
      try {
        await reader.cancel();
      } catch (error) {
        // 流已经关闭
      }
    } catch (error) {
      if (active.finished || active.abortedByUser) return;
      let message = error && error.message ? error.message : '';
      if (!message || /Failed to fetch|NetworkError|Load failed/i.test(message)) {
        message = '连接不上对话服务，请检查网络后再试。';
      }
      finalizeMessage(active, { status: 'error', errorText: message });
    }
  }

  function sendMessage(rawText, options = {}) {
    const text = String(rawText || '').trim();
    if (!text) return;
    const fromVoice = Boolean(options.fromVoice);
    const inputMode = options.inputMode || (fromVoice ? 'browser' : 'text');

    if (state.activeChat) abortCurrentChat();
    stopSpeech();
    if (!fromVoice && state.voiceMode) {
      endVoiceSession({ quiet: true, stopSpeech: true });
    }
    cancelVoiceInput();

    state.turnSeq += 1;
    const turnSeq = state.turnSeq;

    els.welcome.hidden = true;
    appendUserMessage(text);
    state.conversation.push({ role: 'user', content: text });

    const autoSpeech = state.autoRead && canSpeakNow();
    const msg = createAssistantMessage({ fromVoice, inputMode, turnSeq, autoSpeech });

    if (!fromVoice) {
      els.userInput.value = '';
      autoGrowInput();
      updateComposerState();
    } else {
      state.lastUserSpeech = text;
    }

    if (fromVoice && state.voiceMode) {
      setVoiceConsole({
        phase: 'thinking',
        label: '晋游记正在分析',
        transcript: '正在理解你的问题…',
        button: '打断',
      });
    }

    const active = {
      id: msg.id,
      controller: new AbortController(),
      msg,
      outgoing: state.conversation.slice(-12),
      startedAt: Date.now(),
      finished: false,
      abortedByUser: false,
    };
    state.activeChat = active;
    state.isGenerating = true;
    updateComposerState();
    scrollChatToBottom(true);

    if (!state.coarsePointer && !fromVoice) {
      try {
        els.userInput.focus({ preventScroll: true });
      } catch (error) {
        // 忽略
      }
    }

    startChatStream(active);
  }

  function handleAutoReadToggle() {
    if (!canSpeakNow()) return;
    state.autoRead = !state.autoRead;
    writeStored('jinyouyi.autoRead', state.autoRead ? '1' : '0');
    updateAutoReadUI();
  }

  function startNewChat() {
    if (state.activeChat) abortCurrentChat();
    stopSpeech();
    cancelVoiceInput();
    if (state.voiceMode) endVoiceSession({ quiet: true, stopSpeech: true });

    state.messages.clear();
    state.conversation = [];
    state.messageSeq = 0;
    els.messageList.innerHTML = '';
    els.welcome.hidden = false;
    els.userInput.value = '';
    autoGrowInput();
    state.sessionId = createSessionId();
    state.turnSeq += 1;
    state.autoScroll = true;
    els.chatScroll.scrollTop = 0;
    updateComposerState();

    if (state.detailOpen) closeDetail();
    if (state.kbOpen) closeKnowledge({ restoreFocus: false });

    if (!state.coarsePointer) {
      try {
        els.userInput.focus({ preventScroll: true });
      } catch (error) {
        // 忽略
      }
    }
  }


  // ── 交互事件与初始化 ───────────────────────────────────────────────────

  function handleStarterClick(event) {
    const card = event.target instanceof Element ? event.target.closest('.starter-card') : null;
    if (!card) return;
    const prompt = card.getAttribute('data-prompt');
    if (!prompt) return;
    if (state.activeChat) abortCurrentChat();
    sendMessage(prompt, { fromVoice: false });
  }

  function handleMessageListClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const actionButton = target.closest('[data-msg-action]');
    if (actionButton) {
      const action = actionButton.getAttribute('data-msg-action');
      const msg = state.messages.get(actionButton.getAttribute('data-msg-id'));
      if (!msg) return;
      if (action === 'speak') handleSpeakMessage(msg);
      else if (action === 'copy') copyMessage(msg);
      return;
    }

    const analysisToggle = target.closest('[data-analysis-toggle]');
    if (analysisToggle) {
      const msg = state.messages.get(analysisToggle.getAttribute('data-analysis-toggle'));
      if (!msg) return;
      msg.analysisOpen = !msg.analysisOpen;
      renderAnalysis(msg);
      return;
    }

    const planTab = target.closest('[data-plan-tab]');
    if (planTab) {
      const card = planTab.closest('[data-plan-card]');
      if (!card) return;
      const day = planTab.getAttribute('data-day');
      card.querySelectorAll('[data-plan-tab]').forEach((tab) => {
        const active = tab === planTab;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
        tab.setAttribute('tabindex', active ? '0' : '-1');
      });
      card.querySelectorAll('[data-day-panel]').forEach((panel) => {
        panel.classList.toggle('is-active', panel.getAttribute('data-day-panel') === day);
      });
      return;
    }

    const sourceChip = target.closest('[data-attraction-id]');
    if (sourceChip) {
      openDetail(sourceChip.getAttribute('data-attraction-id'));
    }
  }

  function handleKnowledgeListClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const item = target.closest('[data-attraction-id]');
    if (item) openDetail(item.getAttribute('data-attraction-id'));
  }

  function handleCityChipClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const chip = target.closest('[data-city]');
    if (!chip) return;
    state.kbCity = chip.getAttribute('data-city') || 'all';
    renderCityChips();
    filterKnowledge();
  }

  function handleDetailLayerClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const close = target.closest('[data-close-detail]');
    if (close) {
      closeDetail();
      return;
    }
    const retry = target.closest('[data-retry-detail]');
    if (retry) {
      openDetail(retry.getAttribute('data-retry-detail'));
      return;
    }
    const ask = target.closest('[data-detail-ask]');
    if (ask) {
      const name = ask.getAttribute('data-detail-ask') || '';
      closeDetail();
      const question = `介绍一下${name}，重点说说怎么玩、怎么安排最顺。`;
      els.userInput.value = question;
      autoGrowInput();
      updateComposerState();
      window.setTimeout(() => {
        try {
          els.userInput.focus({ preventScroll: false });
        } catch (error) {
          // 忽略
        }
      }, 80);
      toast('已填入输入框，可以改完再发送。', 'info', 2800);
    }
  }

  function trapFocus(container, event) {
    const focusable = Array.from(
      container.querySelectorAll('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])')
    ).filter((el) => !el.disabled && el.getClientRects().length > 0);
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (!container.contains(active)) {
      event.preventDefault();
      first.focus();
      return;
    }
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleGlobalKeydown(event) {
    if (event.key === 'Escape') {
      if (state.apiOpen) {
        event.preventDefault();
        closeApiSettings();
        return;
      }
      if (state.detailOpen) {
        event.preventDefault();
        closeDetail();
        return;
      }
      if (state.kbOpen) {
        event.preventDefault();
        closeKnowledge();
        return;
      }
    }
    if (event.key === 'Tab') {
      if (state.apiOpen) trapFocus(els.apiSheet, event);
      else if (state.detailOpen) trapFocus(els.detailSheet, event);
      else if (state.kbOpen) trapFocus(els.knowledgePanel, event);
    }
  }

  function syncKnowledgeInert() {
    const isMobile = window.matchMedia('(max-width: 1180px)').matches;
    const shouldInert = isMobile && !state.kbOpen;
    if (shouldInert) els.knowledgePanel.setAttribute('inert', '');
    else els.knowledgePanel.removeAttribute('inert');
  }

  function handleResize() {
    setAppHeight();
    if (!window.matchMedia('(max-width: 1180px)').matches && state.kbOpen) {
      closeKnowledge({ restoreFocus: false });
    }
    syncKnowledgeInert();
    if (state.autoScroll) scrollChatToBottom(false);
  }

  function handleVisualViewportResize() {
    setAppHeight();
    if (state.autoScroll) scrollChatToBottom(false);
  }

  async function loadStatus() {
    try {
      const response = await fetch('/api/status', { cache: 'no-store' });
      if (!response.ok) throw new Error('status unavailable');
      const data = await response.json();
      state.status = data;
      applyVoiceCapabilities(data);
      applyEngineStatus({
        mode: data.mode,
        provider: data.provider,
        model: data.model,
        fallback: false,
        personal: Boolean(data.personal),
      });
      updateApiButtonState(data.personalApi || { configured: false });
      if (!state.apiOpen) {
        state.apiConfig = data.personalApi || { configured: false };
      }
      loadBrowserVoices();
    } catch (error) {
      applyVoiceCapabilities(null);
    }
  }

  function bindEvents() {
    els.composer.addEventListener('submit', handleComposerSubmit);
    els.userInput.addEventListener('input', handleInputChange);
    els.userInput.addEventListener('keydown', handleInputKeydown);
    els.micBtn.addEventListener('click', () => {
      handleMicClick().catch((error) => {
        console.warn('mic error', error);
        endVoiceSession({ quiet: true, stopSpeech: true });
      });
    });
    els.voiceCta.addEventListener('click', handleVoiceCtaClick);
    els.voiceStopBtn.addEventListener('click', handleVoiceStopClick);
    els.autoReadBtn.addEventListener('click', handleAutoReadToggle);
    els.apiConfigBtn.addEventListener('click', openApiSettings);
    els.apiForm.addEventListener('submit', handleApiSubmit);
    els.apiForm.addEventListener('input', () => {
      state.apiFormDirty = true;
      setApiFeedback('', 'info');
    });
    els.apiProvider.addEventListener('change', handleApiProviderChange);
    els.apiClearBtn.addEventListener('click', handleApiClear);
    els.apiLayer.addEventListener('click', handleApiLayerClick);
    els.newChatBtn.addEventListener('click', startNewChat);
    els.openKnowledgeBtn.addEventListener('click', openKnowledge);
    els.closeKnowledgeBtn.addEventListener('click', () => closeKnowledge());
    els.drawerScrim.addEventListener('click', () => closeKnowledge());
    els.kbSearch.addEventListener('input', (event) => {
      state.kbQuery = event.target.value || '';
      filterKnowledge();
    });
    els.cityFilter.addEventListener('click', handleCityChipClick);
    els.kbList.addEventListener('click', handleKnowledgeListClick);
    els.detailLayer.addEventListener('click', handleDetailLayerClick);
    els.messageList.addEventListener('click', handleMessageListClick);
    els.starterGrid.addEventListener('click', handleStarterClick);
    els.chatScroll.addEventListener(
      'scroll',
      () => {
        state.autoScroll = isNearBottom();
      },
      { passive: true }
    );
    window.addEventListener('resize', handleResize, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleVisualViewportResize, { passive: true });
    }
    document.addEventListener('keydown', handleGlobalKeydown);
  }

  async function init() {
    state.autoRead = readStored('jinyouyi.autoRead', '1') !== '0';
    setAppHeight();
    if (window.speechSynthesis) {
      loadBrowserVoices();
      const handler = () => loadBrowserVoices();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', handler);
      } else {
        window.speechSynthesis.onvoiceschanged = handler;
      }
    }
    els.openKnowledgeBtn.setAttribute('aria-controls', 'knowledgePanel');
    els.openKnowledgeBtn.setAttribute('aria-expanded', 'false');
    els.openKnowledgeBtn.setAttribute('aria-haspopup', 'dialog');
    els.apiConfigBtn.setAttribute('aria-controls', 'apiLayer');
    els.newChatBtn.title = '开始新对话（当前会话会被清空）';
    els.newChatBtn.setAttribute('aria-label', '开始新对话');
    els.kbSearch.setAttribute('autocomplete', 'off');
    bindEvents();
    updateComposerState();
    updateMicUI();
    syncKnowledgeInert();
    loadKnowledge();
    loadStatus();
  }

  if ('serviceWorker' in navigator) {
    const registerServiceWorker = () => {
      navigator.serviceWorker.register('/sw.js').catch((error) => {
        console.warn('service worker registration failed', error);
      });
    };
    if (document.readyState === 'complete') registerServiceWorker();
    else window.addEventListener('load', registerServiceWorker, { once: true });
  }

  init().catch((error) => {
    console.error('init failed', error);
    toast('页面初始化遇到问题，请刷新重试。', 'warn', 5000);
  });
})();
