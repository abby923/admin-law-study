(function () {
  'use strict';

  const STORAGE_KEY = 'admin_law_study_v1';
  const DATA = window.ADMIN_LAW_DATA;

  // ---------- Persistent State ----------
  function defaultProgress() {
    return {
      completedChapters: [],
      chapterNotes: {},
      quizAnswers: {},       // { [quizId]: { selected: number, correct: boolean } }
      wrongQuizIds: [],
      flashcardMastered: [],
      essayDrafts: {},       // { [essayId]: string }
      essayRubrics: {},      // { [essayId]: { [idx]: boolean } }
      highlights: [],        // [{ id, scopeType, scopeId, scopeLabel, color, quote, prefix, suffix, note, createdAt }]
      customNotes: []        // [{ id, chapterId, color, title, content, createdAt }]
    };
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultProgress();
      return Object.assign(defaultProgress(), JSON.parse(raw));
    } catch (e) {
      return defaultProgress();
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
    } catch (e) {
      // Ignore storage quota issues
    }
  }

  // ---------- App Runtime State ----------
  const state = {
    view: 'overview',          // overview | chapter | cases | essays | quiz | flashcards | notebook
    currentChapterId: 1,
    casePartFilter: 'all',
    caseStepReveal: {},        // { [caseId]: { [stepKey]: boolean } }
    essayPartFilter: 'all',
    essayReveal: {},           // { [essayId]: { outline: bool, answer: bool } }
    quizFilter: 'all',         // all | part-1..4 | chapter-N | wrong | mock10
    quizList: [],
    quizIndex: 0,
    quizSessionAnswers: {},    // { [quizId]: selectedIdx }
    fcCategory: 'all',
    fcOnlyUnmastered: false,
    fcList: [],
    fcIndex: 0,
    fcFlipped: false,
    nbTypeFilter: 'all',       // all | highlight | custom | noted
    nbColorFilter: 'all',      // all | yellow | pink | green | navy
    pendingSelection: null,    // { scopeType, scopeId, scopeLabel, quote, prefix, suffix }
    penMode: false,            // Tablet-friendly tap-sentence highlight mode (no OS Copy popup!)
    penTool: 'yellow',         // yellow | pink | green | note
    dockCollapsed: false,
    editingHighlightId: null,
    modalColor: 'yellow',
    progress: loadProgress()
  };

  // ---------- Utilities ----------
  function esc(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getPart(partId) {
    return DATA.parts.find(p => p.id === partId);
  }

  function getChapter(chId) {
    return DATA.chapters.find(c => c.id === chId) || DATA.chapters[0];
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function closeMobileSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebarBackdrop').classList.add('hidden');
  }

  function updateNavPills() {
    document.querySelectorAll('.nav-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === state.view);
    });
  }

  // ---------- Sidebar Rendering ----------
  function renderSidebar() {
    const completedSet = new Set(state.progress.completedChapters);
    const total = DATA.chapters.length;
    const done = completedSet.size;
    const pct = total ? Math.round((done / total) * 100) : 0;

    document.getElementById('sidebarProgressText').textContent = `${done} / ${total} 章 (${pct}%)`;
    document.getElementById('sidebarProgressBar').style.width = `${pct}%`;

    const tree = document.getElementById('syllabusTree');
    tree.innerHTML = DATA.parts.map(part => {
      const chs = DATA.chapters.filter(c => c.partId === part.id);
      return `
        <div class="part-group">
          <button class="part-header-btn" data-part-jump="${part.id}">
            <span>${esc(part.code)}・${esc(part.title)}</span>
            <span style="font-size:11px;color:var(--ink-muted);">${chs.filter(c => completedSet.has(c.id)).length}/${chs.length}</span>
          </button>
          <div class="part-chapter-list">
            ${chs.map(ch => {
              const isDone = completedSet.has(ch.id);
              const isActive = state.view === 'chapter' && state.currentChapterId === ch.id;
              const isHot = ch.heat.includes('★★★');
              return `
                <button class="chapter-nav-btn ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}" data-chapter-id="${ch.id}">
                  <span class="chapter-check">${isDone ? '✓' : ''}</span>
                  <span class="chapter-nav-title">${esc(ch.number)} ${esc(ch.title)}</span>
                  ${isHot ? '<span class="hot-dot">必考</span>' : ''}
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');

    tree.querySelectorAll('[data-chapter-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.currentChapterId = Number(btn.dataset.chapterId);
        navigate('chapter');
        closeMobileSidebar();
      });
    });

    tree.querySelectorAll('[data-part-jump]').forEach(btn => {
      btn.addEventListener('click', () => {
        const firstCh = DATA.chapters.find(c => c.partId === Number(btn.dataset.partJump));
        if (firstCh) {
          state.currentChapterId = firstCh.id;
          navigate('chapter');
          closeMobileSidebar();
        }
      });
    });
  }

  // ---------- View Router ----------
  function navigate(viewName) {
    state.view = viewName;
    updateNavPills();
    renderSidebar();
    const main = document.getElementById('mainContent');

    if (viewName === 'overview') renderOverview(main);
    else if (viewName === 'chapter') renderChapter(main);
    else if (viewName === 'cases') renderCases(main);
    else if (viewName === 'essays') renderEssays(main);
    else if (viewName === 'quiz') renderQuiz(main);
    else if (viewName === 'flashcards') renderFlashcards(main);
    else if (viewName === 'notebook') renderNotebook(main);

    state.pendingSelection = null;
    updateHlDockUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- 1. Overview & System Map ----------
  function renderOverview(container) {
    const doneCh = state.progress.completedChapters.length;
    const totalCh = DATA.chapters.length;

    const answeredEntries = Object.values(state.progress.quizAnswers);
    const quizTotalAnswered = answeredEntries.length;
    const quizCorrectCount = answeredEntries.filter(a => a.correct).length;
    const quizAcc = quizTotalAnswered ? Math.round((quizCorrectCount / quizTotalAnswered) * 100) : 0;
    const wrongCount = state.progress.wrongQuizIds.length;

    const fcMastered = state.progress.flashcardMastered.length;
    const fcTotal = DATA.flashcards.length;

    const essayPracticedCount = DATA.essays.filter(e => {
      const hasDraft = (state.progress.essayDrafts[e.id] || '').trim().length > 0;
      const rub = state.progress.essayRubrics[e.id] || {};
      const hasRubric = Object.values(rub).some(Boolean);
      return hasDraft || hasRubric;
    }).length;

    const completedSet = new Set(state.progress.completedChapters);
    const nextChapter = DATA.chapters.find(c => !completedSet.has(c.id)) || DATA.chapters[0];

    container.innerHTML = `
      <section class="hero-banner">
        <div class="hero-kicker">依莊國榮・陳宗憶《行政法》（第 12 版）四篇十八章體系</div>
        <h1>行政法體系研習室</h1>
        <p class="hero-desc">
          專為零基礎入門、大學修課與國考打底設計。以白話情境建立架構，直擊法條與實務常考考點，並整合「案例實戰引導」、「申論題高分擬答」、「選擇題錯題本」與「翻轉記憶卡」。
        </p>
        <div class="hero-actions">
          <button class="btn hero-btn-light" id="btnStartContinue">
            ${doneCh === 0 ? '從第一章開始學習 →' : `接續學習：${esc(nextChapter.number)} ${esc(nextChapter.title)} →`}
          </button>
          <button class="btn hero-btn-ghost" data-jump-view="cases">進入案例實戰室 (${DATA.cases.length} 題)</button>
          <button class="btn hero-btn-ghost" data-jump-view="essays">申論擬答工坊 (${DATA.essays.length} 題)</button>
          <button class="btn hero-btn-ghost" data-jump-view="quiz">隨堂選擇測驗 (${DATA.quizzes.length} 題)</button>
        </div>
      </section>

      <section class="stats-grid">
        <div class="stat-card">
          <div class="stat-label">章節精讀進度</div>
          <div class="stat-value">${doneCh} / ${totalCh}</div>
          <div class="stat-sub">完成率 ${Math.round((doneCh / totalCh) * 100)}%</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">選擇題正確率</div>
          <div class="stat-value">${quizTotalAnswered ? quizAcc + '%' : '尚未作答'}</div>
          <div class="stat-sub">已做 ${quizTotalAnswered} 題・錯題本 ${wrongCount} 題</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">記憶卡熟記度</div>
          <div class="stat-value">${fcMastered} / ${fcTotal}</div>
          <div class="stat-sub">涵蓋法條、釋字、大法庭</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">申論練習紀錄</div>
          <div class="stat-value">${essayPracticedCount} / ${DATA.essays.length}</div>
          <div class="stat-sub">含草稿與自我評分檢核</div>
        </div>
      </section>

      <section style="margin-bottom:26px;">
        <h2 class="section-heading">新手導航：四步驟讀懂整部行政法邏輯鏈</h2>
        <div class="logic-flow">
          ${DATA.parts.map(p => `
            <div class="logic-step ${p.colorClass}">
              <div class="logic-step-num">${esc(p.code)}</div>
              <h3>${esc(p.title)}</h3>
              <div style="font-size:12.5px;font-weight:700;color:var(--navy);margin-bottom:6px;">${esc(p.shortRole)}</div>
              <p>${esc(p.description)}</p>
            </div>
          `).join('')}
        </div>
      </section>

      <section>
        <h2 class="section-heading">全書四篇十八章互動體系圖</h2>
        <div class="system-part-grid">
          ${DATA.parts.map(part => {
            const chs = DATA.chapters.filter(c => c.partId === part.id);
            const partDone = chs.filter(c => completedSet.has(c.id)).length;
            return `
              <div class="system-part-card">
                <div class="system-part-top">
                  <div>
                    <span class="badge badge-navy" style="margin-bottom:6px;">${esc(part.code)}</span>
                    <h3 class="system-part-title">${esc(part.title)}</h3>
                  </div>
                  <span class="badge ${partDone === chs.length ? 'badge-jade' : 'badge-neutral'}">${partDone} / ${chs.length} 章</span>
                </div>
                <p class="system-part-desc">${esc(part.description)}</p>
                <div class="system-ch-list">
                  ${chs.map(ch => {
                    const isDone = completedSet.has(ch.id);
                    return `
                      <button class="system-ch-item" data-open-ch="${ch.id}">
                        <div class="system-ch-left">
                          <span class="system-ch-num">${esc(ch.number)}</span>
                          <span class="system-ch-name">${esc(ch.title)}</span>
                        </div>
                        <div class="system-ch-right">
                          ${ch.heat.includes('★★★') ? '<span class="badge badge-seal">必考</span>' : ''}
                          ${isDone ? '<span class="badge badge-jade">已讀 ✓</span>' : ''}
                        </div>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;

    document.getElementById('btnStartContinue').addEventListener('click', () => {
      state.currentChapterId = nextChapter.id;
      navigate('chapter');
    });

    container.querySelectorAll('[data-jump-view]').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.dataset.jumpView));
    });

    container.querySelectorAll('[data-open-ch]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.currentChapterId = Number(btn.dataset.openCh);
        navigate('chapter');
      });
    });
  }

  // ---------- 2. Chapter View ----------
  function renderChapter(container) {
    const ch = getChapter(state.currentChapterId);
    const part = getPart(ch.partId);
    const isDone = state.progress.completedChapters.includes(ch.id);
    const noteText = state.progress.chapterNotes[ch.id] || '';
    const prevCh = DATA.chapters.find(c => c.id === ch.id - 1);
    const nextCh = DATA.chapters.find(c => c.id === ch.id + 1);
    const relatedQuizzes = DATA.quizzes.filter(q => q.chapterId === ch.id);
    const chHighlights = (state.progress.highlights || []).filter(h => h.scopeType === 'chapter' && String(h.scopeId) === String(ch.id));
    const chCustomNotes = (state.progress.customNotes || []).filter(n => Number(n.chapterId) === ch.id);

    container.innerHTML = `
      <div class="hl-scope-root" data-hl-scope-type="chapter" data-hl-scope-id="${ch.id}" data-hl-scope-label="${esc(ch.number)} ${esc(ch.title)}">
      <div class="chapter-header-card">
        <div class="chapter-breadcrumb">
          <span class="badge badge-navy">${esc(part.code)}・${esc(part.title)}</span>
          <span class="badge ${ch.heat.includes('★★★') ? 'badge-seal' : 'badge-gold'}">${esc(ch.heat)}</span>
          ${isDone ? '<span class="badge badge-jade">✓ 已完成精讀</span>' : ''}
        </div>
        <div class="chapter-title-row">
          <h1>${esc(ch.number)}｜${esc(ch.title)}</h1>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="toggleChapterDoneBtn" class="btn ${isDone ? 'btn-jade' : 'btn-primary'}">
              ${isDone ? '✓ 已標記精讀（點擊取消）' : '標記本章已精讀'}
            </button>
            ${relatedQuizzes.length ? `<button id="goChapterQuizBtn" class="btn btn-secondary">刷本章考題 (${relatedQuizzes.length} 題)</button>` : ''}
          </div>
        </div>
        <div class="plain-hook-box">
          <div class="plain-hook-label">白話一句話掌握本章靈魂</div>
          <div style="font-size:15px;font-weight:500;">${esc(ch.plainHook)}</div>
        </div>
        <div class="chapter-hl-strip">
          <span>🖍️ <strong>獨立畫重點列（畫面下方）：</strong>平板推薦開啟<strong>「點句畫線」</strong>輕點句子直接畫（不跳拷貝列）；或反白任意字句後點畫面底部顏色（本章已有 <strong>${chHighlights.length}</strong> 條畫線、<strong>${chCustomNotes.length}</strong> 則自訂重點）。</span>
          <button class="btn btn-secondary btn-sm" id="btnOpenNotebookFromCh">打開重點筆記本 →</button>
        </div>
      </div>

      <!-- Everyday Scenario -->
      <section class="chapter-section">
        <h2 class="section-heading">生活化情境導讀</h2>
        <div class="scenario-box">
          <div class="scenario-title">${esc(ch.everydayScenario.title)}</div>
          <p>${esc(ch.everydayScenario.story).replace(/\n/g, '<br/>')}</p>
          <div style="margin-top:10px;padding-top:10px;border-top:1px dashed #bed7cc;font-size:14px;color:var(--navy-dark);">
            <strong>💡 核心啟示：</strong>${esc(ch.everydayScenario.takeaway)}
          </div>
        </div>
      </section>

      <!-- Chapter Outline -->
      <section class="chapter-section">
        <h2 class="section-heading">本章體系架構</h2>
        <div class="outline-grid">
          ${ch.outline.map(o => `
            <div class="outline-item">
              <div class="outline-item-title">${esc(o.title)}</div>
              <div class="outline-item-desc">${esc(o.desc)}</div>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- High-Yield Exam Points -->
      <section class="chapter-section">
        <h2 class="section-heading">常考核心考點精讀</h2>
        <div class="point-stack">
          ${ch.examPoints.map((pt, idx) => `
            <article class="point-card">
              <div class="point-header">
                <h3 class="point-title">考點 ${idx + 1}｜${esc(pt.title)}</h3>
                <span class="badge ${pt.heat.includes('★★★') ? 'badge-seal' : 'badge-gold'}">${esc(pt.heat)}</span>
              </div>
              <div class="point-statutes">
                ${pt.statutes.map(s => `<span class="statute-chip">${esc(s)}</span>`).join('')}
              </div>
              <p class="point-body">${esc(pt.summary)}</p>
              <ul class="point-bullets">
                ${pt.bullets.map(b => `<li>${esc(b)}</li>`).join('')}
              </ul>
              ${pt.trap ? `<div class="trap-box"><strong>⚠️ 考試陷阱與速記提醒：</strong>${esc(pt.trap)}</div>` : ''}
            </article>
          `).join('')}
        </div>
      </section>

      <!-- Landmark Precedents -->
      ${ch.precedents && ch.precedents.length ? `
        <section class="chapter-section">
          <h2 class="section-heading">必背實務見解（釋字・憲判字・大法庭）</h2>
          <div class="precedent-grid">
            ${ch.precedents.map(pr => `
              <div class="precedent-card">
                <div class="precedent-id">${esc(pr.id)}</div>
                <div class="precedent-topic">${esc(pr.topic)}</div>
                <div class="precedent-summary">${esc(pr.summary)}</div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}

      <!-- Mini Case -->
      <section class="chapter-section">
        <h2 class="section-heading">本章隨堂案例演練</h2>
        <div class="mini-case-card">
          <h3 style="font-size:17.5px;color:var(--navy-dark);margin-bottom:10px;">${esc(ch.miniCase.title)}</h3>
          <div class="case-facts">${esc(ch.miniCase.facts)}</div>
          <div class="case-question">問題：${esc(ch.miniCase.question)}</div>
          <div style="font-size:13px;color:var(--ink-muted);margin-bottom:6px;">👇 先自己思考 30 秒，再逐層點開解析：</div>
          ${ch.miniCase.analysisSteps.map((st, i) => `
            <div class="disclosure-block">
              <button class="disclosure-trigger" data-toggle-mini="${i}">
                <span>${esc(st.label)}</span>
                <span class="disclosure-arrow">展開 ▾</span>
              </button>
              <div class="disclosure-body hidden" id="miniStepBody-${i}">
                ${esc(st.content)}
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- Personal Notes -->
      <section class="chapter-section">
        <h2 class="section-heading">我的本章研讀筆記（自動儲存在本機）</h2>
        <div class="card">
          <textarea id="chapterNoteInput" class="notes-textarea" placeholder="記錄老師上課補充、自己容易混淆的法條或案例心得...">${esc(noteText)}</textarea>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
            <span id="noteSaveHint" style="font-size:12.5px;color:var(--ink-muted);">輸入後自動儲存於瀏覽器本機</span>
            <button id="saveNoteBtn" class="btn btn-secondary btn-sm">立即儲存筆記</button>
          </div>
        </div>
      </section>

      <!-- Chapter Footer Nav -->
      <div class="chapter-footer-nav">
        <div>
          ${prevCh ? `<button class="btn btn-secondary" id="btnPrevCh">← 上一章：${esc(prevCh.number)} ${esc(prevCh.title)}</button>` : '<span></span>'}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-secondary" id="btnJumpPartCases">看本篇案例實戰</button>
          <button class="btn btn-secondary" id="btnJumpPartEssays">練本篇申論擬答</button>
        </div>
        <div>
          ${nextCh ? `<button class="btn btn-primary" id="btnNextCh">下一章：${esc(nextCh.number)} ${esc(nextCh.title)} →</button>` : `<button class="btn btn-jade" id="btnAllDoneNav">回到體系總覽 ✓</button>`}
        </div>
      </div>
      </div>
    `;

    // Bind events
    document.getElementById('toggleChapterDoneBtn').addEventListener('click', () => {
      const idx = state.progress.completedChapters.indexOf(ch.id);
      if (idx === -1) {
        state.progress.completedChapters.push(ch.id);
        showToast(`已標記「${ch.number} ${ch.title}」為精讀完成！`);
      } else {
        state.progress.completedChapters.splice(idx, 1);
        showToast('已取消本章精讀標記');
      }
      saveProgress();
      renderSidebar();
      renderChapter(container);
    });

    const quizBtn = document.getElementById('goChapterQuizBtn');
    if (quizBtn) {
      quizBtn.addEventListener('click', () => {
        initQuizSession(`chapter-${ch.id}`);
        navigate('quiz');
      });
    }

    container.querySelectorAll('[data-toggle-mini]').forEach(btn => {
      btn.addEventListener('click', () => {
        const body = document.getElementById(`miniStepBody-${btn.dataset.toggleMini}`);
        const hidden = body.classList.toggle('hidden');
        btn.querySelector('.disclosure-arrow').textContent = hidden ? '展開 ▾' : '收合 ▴';
      });
    });

    const noteInput = document.getElementById('chapterNoteInput');
    const noteHint = document.getElementById('noteSaveHint');
    let noteTimer = null;
    noteInput.addEventListener('input', () => {
      noteHint.textContent = '編輯中...';
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => {
        state.progress.chapterNotes[ch.id] = noteInput.value;
        saveProgress();
        noteHint.textContent = '✓ 已自動儲存';
      }, 450);
    });
    document.getElementById('saveNoteBtn').addEventListener('click', () => {
      state.progress.chapterNotes[ch.id] = noteInput.value;
      saveProgress();
      noteHint.textContent = '✓ 已儲存';
      showToast('本章筆記已儲存！');
    });

    if (prevCh) {
      document.getElementById('btnPrevCh').addEventListener('click', () => {
        state.currentChapterId = prevCh.id;
        navigate('chapter');
      });
    }
    if (nextCh) {
      document.getElementById('btnNextCh').addEventListener('click', () => {
        state.currentChapterId = nextCh.id;
        navigate('chapter');
      });
    } else {
      document.getElementById('btnAllDoneNav').addEventListener('click', () => navigate('overview'));
    }

    document.getElementById('btnJumpPartCases').addEventListener('click', () => {
      state.casePartFilter = String(ch.partId);
      navigate('cases');
    });
    document.getElementById('btnJumpPartEssays').addEventListener('click', () => {
      state.essayPartFilter = String(ch.partId);
      navigate('essays');
    });
    const nbFromCh = document.getElementById('btnOpenNotebookFromCh');
    if (nbFromCh) nbFromCh.addEventListener('click', () => navigate('notebook'));

    applyHighlightsInContainer(container);
  }

  // ---------- 3. Case Lab View ----------
  function renderCases(container) {
    const filtered = state.casePartFilter === 'all'
      ? DATA.cases
      : DATA.cases.filter(c => String(c.partId) === state.casePartFilter);

    const stepDefs = [
      { key: 'plain', label: '① 生活白話翻譯' },
      { key: 'issues', label: '② 爭點雷達' },
      { key: 'statutes', label: '③ 法條與實務彈藥' },
      { key: 'reasoning', label: '④ 三段論法涵攝' },
      { key: 'conclusion', label: '⑤ 審題結論' }
    ];

    container.innerHTML = `
      <div class="page-intro">
        <h1>案例實戰室（共 ${DATA.cases.length} 題精選案例）</h1>
        <p>行政法最怕「書看得懂，題目不會寫」。每題都設計成<strong>五段逐步引導解題</strong>，建議先閱讀案情與問題，再依序點開爭點、法條與涵攝步驟驗證自己的思路！</p>
      </div>

      <div class="filter-bar">
        <button class="filter-chip ${state.casePartFilter === 'all' ? 'active' : ''}" data-case-part="all">全部案例 (${DATA.cases.length})</button>
        ${DATA.parts.map(p => {
          const cnt = DATA.cases.filter(c => c.partId === p.id).length;
          return `<button class="filter-chip ${state.casePartFilter === String(p.id) ? 'active' : ''}" data-case-part="${p.id}">${esc(p.code)} ${esc(p.title)} (${cnt})</button>`;
        }).join('')}
      </div>

      <div class="case-grid">
        ${filtered.map(cs => {
          const part = getPart(cs.partId);
          const rev = state.caseStepReveal[cs.id] || {};
          return `
            <article class="case-card" data-hl-scope-type="case" data-hl-scope-id="${esc(cs.id)}" data-hl-scope-label="${esc(cs.title)}">
              <div class="case-meta">
                <span class="badge badge-navy">${esc(part.code)}・${esc(part.title)}</span>
                <span class="badge badge-seal">${esc(cs.level)}</span>
                ${cs.tags.map(t => `<span class="badge badge-neutral">#${esc(t)}</span>`).join('')}
              </div>
              <h2 class="case-title">${esc(cs.title)}</h2>
              <div class="case-facts">${esc(cs.facts).replace(/\n/g, '<br/>')}</div>
              <div class="case-question">🎯 思考問題：${esc(cs.question)}</div>

              <div class="case-steps-controls">
                ${stepDefs.map(sd => `
                  <button class="btn btn-sm ${rev[sd.key] ? 'btn-primary' : 'btn-secondary'}" data-case-id="${cs.id}" data-step-key="${sd.key}">
                    ${esc(sd.label)} ${rev[sd.key] ? '✓' : ''}
                  </button>
                `).join('')}
                <button class="btn btn-sm btn-seal" data-case-all="${cs.id}">
                  ${stepDefs.every(sd => rev[sd.key]) ? '全部收合' : '一鍵展開全部解析'}
                </button>
              </div>

              ${rev.plain ? `
                <div class="step-box" style="border-left:3px solid var(--gold);">
                  <div class="step-box-label" style="color:var(--gold);">① 生活白話翻譯</div>
                  <div>${esc(cs.plainTranslation)}</div>
                </div>
              ` : ''}

              ${rev.issues ? `
                <div class="step-box">
                  <div class="step-box-label">② 爭點雷達（看到這題要抓出的關鍵點）</div>
                  <ul class="point-bullets" style="margin-bottom:0;">
                    ${cs.issues.map(i => `<li>${esc(i)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}

              ${rev.statutes ? `
                <div class="step-box">
                  <div class="step-box-label">③ 法條與實務彈藥庫</div>
                  <div style="display:flex;flex-wrap:wrap;gap:6px;">
                    ${cs.statutes.map(s => `<span class="statute-chip">${esc(s)}</span>`).join('')}
                  </div>
                </div>
              ` : ''}

              ${rev.reasoning ? `
                <div class="step-box" style="background:#fff;border-color:#d1dfee;">
                  <div class="step-box-label">④ 三段論法涵攝步驟</div>
                  <div style="white-space:pre-line;line-height:1.8;">${esc(cs.reasoning)}</div>
                </div>
              ` : ''}

              ${rev.conclusion ? `
                <div class="step-box" style="background:var(--jade-soft);border-color:#bddfd2;">
                  <div class="step-box-label" style="color:var(--jade);">⑤ 審題結論</div>
                  <div style="font-weight:600;color:var(--ink-primary);">${esc(cs.conclusion)}</div>
                </div>
              ` : ''}
            </article>
          `;
        }).join('')}
      </div>
    `;

    container.querySelectorAll('[data-case-part]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.casePartFilter = btn.dataset.casePart;
        renderCases(container);
      });
    });

    container.querySelectorAll('[data-case-id][data-step-key]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.caseId;
        const key = btn.dataset.stepKey;
        state.caseStepReveal[cid] = state.caseStepReveal[cid] || {};
        state.caseStepReveal[cid][key] = !state.caseStepReveal[cid][key];
        renderCases(container);
      });
    });

    container.querySelectorAll('[data-case-all]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.caseAll;
        const rev = state.caseStepReveal[cid] || {};
        const allOpen = stepDefs.every(sd => rev[sd.key]);
        state.caseStepReveal[cid] = {};
        stepDefs.forEach(sd => { state.caseStepReveal[cid][sd.key] = !allOpen; });
        renderCases(container);
      });
    });

    applyHighlightsInContainer(container);
  }

  // ---------- 4. Essay Workshop View ----------
  function renderEssays(container) {
    const filtered = state.essayPartFilter === 'all'
      ? DATA.essays
      : DATA.essays.filter(e => String(e.partId) === state.essayPartFilter);

    container.innerHTML = `
      <div class="page-intro">
        <h1>申論題擬答工坊（共 ${DATA.essays.length} 題精選申論題與高分擬答）</h1>
        <p>每道申論題均附<strong>審題大綱</strong>、<strong>個人草稿練習區</strong>、<strong>完整分點擬答（一、二、三格式）</strong>與<strong>自我評分得分點檢核表</strong>。先試著列大綱，再核對擬答與得分點，進步最快！</p>
      </div>

      <div class="filter-bar">
        <button class="filter-chip ${state.essayPartFilter === 'all' ? 'active' : ''}" data-essay-part="all">全部申論題 (${DATA.essays.length})</button>
        ${DATA.parts.map(p => {
          const cnt = DATA.essays.filter(e => e.partId === p.id).length;
          return `<button class="filter-chip ${state.essayPartFilter === String(p.id) ? 'active' : ''}" data-essay-part="${p.id}">${esc(p.code)} ${esc(p.title)} (${cnt})</button>`;
        }).join('')}
      </div>

      <div>
        ${filtered.map(es => {
          const rev = state.essayReveal[es.id] || { outline: false, answer: false };
          const draft = state.progress.essayDrafts[es.id] || '';
          const rub = state.progress.essayRubrics[es.id] || {};
          const checkedCount = es.rubric.filter((_, idx) => rub[idx]).length;

          return `
            <article class="essay-card" data-hl-scope-type="essay" data-hl-scope-id="${esc(es.id)}" data-hl-scope-label="${esc(es.title)}">
              <div class="case-meta">
                <span class="badge badge-navy">${esc(es.chapterRef)}</span>
                <span class="badge badge-seal">${esc(es.heat)}</span>
                <span class="badge badge-gold">${esc(es.difficulty)}</span>
                ${checkedCount > 0 ? `<span class="badge badge-jade">檢核掌握 ${checkedCount}/${es.rubric.length}</span>` : ''}
              </div>
              <h2 class="case-title">${esc(es.title)}</h2>
              <div class="essay-prompt-box">${esc(es.prompt).replace(/\n/g, '<br/>')}</div>

              <div style="margin-bottom:14px;">
                <label style="display:block;font-size:13px;font-weight:700;color:var(--ink-secondary);margin-bottom:6px;">
                  ✍️ 我的審題大綱／作答草稿（自動儲存在本機）：
                </label>
                <textarea class="notes-textarea" data-essay-draft="${es.id}" placeholder="練習列出你的答題大綱：一、...（一）... 二、...">${esc(draft)}</textarea>
              </div>

              <div class="case-steps-controls">
                <button class="btn btn-sm ${rev.outline ? 'btn-primary' : 'btn-secondary'}" data-essay-toggle="${es.id}" data-mode="outline">
                  ${rev.outline ? '收合審題大綱 ▴' : '顯示審題思考大綱 ▾'}
                </button>
                <button class="btn btn-sm ${rev.answer ? 'btn-jade' : 'btn-primary'}" data-essay-toggle="${es.id}" data-mode="answer">
                  ${rev.answer ? '隱藏完整高分擬答 ▴' : '顯示完整高分擬答與評分檢核 ▾'}
                </button>
              </div>

              ${rev.outline ? `
                <div class="step-box" style="margin-top:10px;">
                  <div class="step-box-label">🧭 審題思考與答題大綱</div>
                  <ul class="point-bullets" style="margin-bottom:0;">
                    ${es.outline.map(o => `<li>${esc(o)}</li>`).join('')}
                  </ul>
                </div>
              ` : ''}

              ${rev.answer ? `
                <div class="model-answer-body">${esc(es.modelAnswer)}</div>
                <div class="rubric-box">
                  <div style="font-weight:700;color:var(--jade);margin-bottom:8px;font-size:14px;">
                    ✅ 高分關鍵得分點自我檢核（已掌握 ${checkedCount} / ${es.rubric.length} 項）
                  </div>
                  ${es.rubric.map((item, idx) => `
                    <label class="rubric-item">
                      <input type="checkbox" data-rubric-essay="${es.id}" data-rubric-idx="${idx}" ${rub[idx] ? 'checked' : ''} />
                      <span>${esc(item)}</span>
                    </label>
                  `).join('')}
                </div>
              ` : ''}
            </article>
          `;
        }).join('')}
      </div>
    `;

    container.querySelectorAll('[data-essay-part]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.essayPartFilter = btn.dataset.essayPart;
        renderEssays(container);
      });
    });

    container.querySelectorAll('[data-essay-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const eid = btn.dataset.essayToggle;
        const mode = btn.dataset.mode;
        state.essayReveal[eid] = state.essayReveal[eid] || { outline: false, answer: false };
        state.essayReveal[eid][mode] = !state.essayReveal[eid][mode];
        renderEssays(container);
      });
    });

    container.querySelectorAll('[data-essay-draft]').forEach(ta => {
      let timer = null;
      ta.addEventListener('input', () => {
        const eid = ta.dataset.essayDraft;
        clearTimeout(timer);
        timer = setTimeout(() => {
          state.progress.essayDrafts[eid] = ta.value;
          saveProgress();
        }, 400);
      });
    });

    container.querySelectorAll('[data-rubric-essay]').forEach(cb => {
      cb.addEventListener('change', () => {
        const eid = cb.dataset.rubricEssay;
        const idx = Number(cb.dataset.rubricIdx);
        state.progress.essayRubrics[eid] = state.progress.essayRubrics[eid] || {};
        state.progress.essayRubrics[eid][idx] = cb.checked;
        saveProgress();
        renderEssays(container);
      });
    });

    applyHighlightsInContainer(container);
  }

  // ---------- 5. Quiz Arena View ----------
  function initQuizSession(filter) {
    state.quizFilter = filter;
    let pool = [];
    if (filter === 'all') {
      pool = [...DATA.quizzes];
    } else if (filter === 'wrong') {
      const wrongSet = new Set(state.progress.wrongQuizIds);
      pool = DATA.quizzes.filter(q => wrongSet.has(q.id));
    } else if (filter === 'mock10') {
      pool = [...DATA.quizzes].sort(() => Math.random() - 0.5).slice(0, 10);
    } else if (filter.startsWith('part-')) {
      const pid = Number(filter.split('-')[1]);
      pool = DATA.quizzes.filter(q => q.partId === pid);
    } else if (filter.startsWith('chapter-')) {
      const cid = Number(filter.split('-')[1]);
      pool = DATA.quizzes.filter(q => q.chapterId === cid);
    }
    state.quizList = pool;
    state.quizIndex = 0;
    state.quizSessionAnswers = {};
  }

  function renderQuiz(container) {
    if (!state.quizList.length && state.quizFilter !== 'wrong') {
      initQuizSession(state.quizFilter || 'all');
    }

    const wrongCount = state.progress.wrongQuizIds.length;
    const totalInSession = state.quizList.length;
    const sessionAnsweredCount = Object.keys(state.quizSessionAnswers).length;
    const sessionCorrectCount = state.quizList.filter(q => state.quizSessionAnswers[q.id] === q.answer).length;

    const filterHtml = `
      <div class="page-intro">
        <h1>選擇題隨堂演練（全書共 ${DATA.quizzes.length} 題精選題庫）</h1>
        <p>作答後立即顯示詳解與關鍵法條；答錯的題目會自動收入「錯題本」，直到你在練習中答對才會移出！</p>
      </div>

      <div class="filter-bar">
        <button class="filter-chip ${state.quizFilter === 'all' ? 'active' : ''}" data-qfilter="all">全範圍 (${DATA.quizzes.length})</button>
        ${DATA.parts.map(p => {
          const cnt = DATA.quizzes.filter(q => q.partId === p.id).length;
          return `<button class="filter-chip ${state.quizFilter === `part-${p.id}` ? 'active' : ''}" data-qfilter="part-${p.id}">${esc(p.code)} (${cnt})</button>`;
        }).join('')}
        <button class="filter-chip ${state.quizFilter === 'wrong' ? 'active' : ''}" data-qfilter="wrong" style="border-color:#e2b7b0;color:${state.quizFilter === 'wrong' ? '#fff' : 'var(--seal)'};">
          錯題本複習 (${wrongCount})
        </button>
        <button class="filter-chip ${state.quizFilter === 'mock10' ? 'active' : ''}" data-qfilter="mock10">🎲 隨機 10 題模擬測驗</button>
        ${state.quizFilter.startsWith('chapter-') ? `<button class="filter-chip active" data-qfilter="${esc(state.quizFilter)}">📌 ${esc(getChapter(Number(state.quizFilter.split('-')[1])).number)} 專屬題目 (${totalInSession})</button>` : ''}
      </div>
    `;

    if (totalInSession === 0) {
      container.innerHTML = filterHtml + `
        <div class="empty-state">
          <h3 style="margin-bottom:8px;color:var(--jade);">🎉 錯題本目前是空的！</h3>
          <p>太棒了，沒有尚未修正的錯題。試試全範圍測驗或隨機 10 題模擬考吧！</p>
          <button class="btn btn-primary" style="margin-top:12px;" id="btnSwitchMock">開始隨機 10 題模擬測驗</button>
        </div>
      `;
      bindQuizFilterEvents(container);
      const mockBtn = document.getElementById('btnSwitchMock');
      if (mockBtn) mockBtn.addEventListener('click', () => { initQuizSession('mock10'); renderQuiz(container); });
      return;
    }

    const q = state.quizList[state.quizIndex];
    const ch = getChapter(q.chapterId);
    const part = getPart(q.partId);
    const selected = state.quizSessionAnswers[q.id];
    const hasAnswered = selected !== undefined;
    const letters = ['A', 'B', 'C', 'D'];

    container.innerHTML = filterHtml + `
      <div class="quiz-header-bar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span class="badge badge-navy">第 ${state.quizIndex + 1} / ${totalInSession} 題</span>
          <span class="badge badge-neutral">${esc(part.code)}・${esc(ch.number)} ${esc(ch.title)}</span>
          ${state.progress.wrongQuizIds.includes(q.id) ? '<span class="badge badge-seal">在錯題本中</span>' : ''}
        </div>
        <div style="font-size:13.5px;color:var(--ink-secondary);font-weight:600;">
          本次答對：${sessionCorrectCount} / ${sessionAnsweredCount} 題
        </div>
      </div>

      <div class="quiz-card">
        <div class="quiz-q-stem">${esc(q.question)}</div>
        <div class="quiz-options">
          ${q.options.map((opt, idx) => {
            let cls = '';
            if (hasAnswered) {
              if (idx === q.answer) cls = 'correct';
              else if (idx === selected && idx !== q.answer) cls = 'wrong';
            }
            return `
              <button class="quiz-opt-btn ${cls}" data-opt-idx="${idx}" ${hasAnswered ? 'disabled' : ''}>
                <span class="quiz-opt-letter">${letters[idx]}</span>
                <span>${esc(opt)}</span>
              </button>
            `;
          }).join('')}
        </div>

        ${hasAnswered ? `
          <div class="quiz-explain">
            <div style="font-weight:700;margin-bottom:6px;color:${selected === q.answer ? 'var(--jade)' : 'var(--seal)'};">
              ${selected === q.answer ? '✓ 答對了！' : `✗ 答錯了，正確答案為 (${letters[q.answer]})`}
            </div>
            <div style="margin-bottom:8px;">${esc(q.explanation)}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
              <span class="statute-chip">關鍵依據：${esc(q.statute)}</span>
              <button class="btn btn-secondary btn-sm" id="btnReadRelatedCh">回去重讀 ${esc(ch.number)} →</button>
            </div>
          </div>
        ` : ''}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:18px;">
        <button class="btn btn-secondary" id="btnPrevQuiz" ${state.quizIndex === 0 ? 'disabled' : ''}>← 上一題</button>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-secondary" id="btnRestartQuiz">重新開始本組</button>
          ${state.quizIndex < totalInSession - 1
            ? `<button class="btn btn-primary" id="btnNextQuiz">下一題 →</button>`
            : `<button class="btn btn-jade" id="btnFinishSummary">查看本次成績總結</button>`}
        </div>
      </div>

      <div class="card-subtle">
        <div style="font-size:12.5px;font-weight:700;color:var(--ink-secondary);margin-bottom:8px;">快速跳題（綠色＝答對、紅色＝答錯）：</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${state.quizList.map((item, idx) => {
            const ans = state.quizSessionAnswers[item.id];
            let style = 'background:#fff;border:1px solid var(--border);color:var(--ink-secondary);';
            if (idx === state.quizIndex) style = 'background:var(--navy);border:1px solid var(--navy);color:#fff;';
            else if (ans !== undefined && ans === item.answer) style = 'background:var(--jade-soft);border:1px solid var(--jade);color:var(--jade);';
            else if (ans !== undefined && ans !== item.answer) style = 'background:var(--seal-soft);border:1px solid var(--seal);color:var(--seal);';
            return `<button data-jump-q="${idx}" style="width:32px;height:32px;border-radius:6px;cursor:pointer;font-size:12.5px;font-weight:700;${style}">${idx + 1}</button>`;
          }).join('')}
        </div>
      </div>
    `;

    bindQuizFilterEvents(container);

    container.querySelectorAll('[data-opt-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.optIdx);
        const isCorrect = idx === q.answer;
        state.quizSessionAnswers[q.id] = idx;
        state.progress.quizAnswers[q.id] = { selected: idx, correct: isCorrect };

        const wrongIdx = state.progress.wrongQuizIds.indexOf(q.id);
        if (!isCorrect && wrongIdx === -1) {
          state.progress.wrongQuizIds.push(q.id);
        } else if (isCorrect && wrongIdx !== -1) {
          state.progress.wrongQuizIds.splice(wrongIdx, 1);
          showToast('太棒了！已從錯題本移除本題 ✓');
        }
        saveProgress();
        renderQuiz(container);
      });
    });

    const prevBtn = document.getElementById('btnPrevQuiz');
    if (prevBtn) prevBtn.addEventListener('click', () => { state.quizIndex--; renderQuiz(container); });

    const nextBtn = document.getElementById('btnNextQuiz');
    if (nextBtn) nextBtn.addEventListener('click', () => { state.quizIndex++; renderQuiz(container); });

    const restartBtn = document.getElementById('btnRestartQuiz');
    if (restartBtn) restartBtn.addEventListener('click', () => { initQuizSession(state.quizFilter); renderQuiz(container); });

    const finishBtn = document.getElementById('btnFinishSummary');
    if (finishBtn) {
      finishBtn.addEventListener('click', () => {
        const acc = totalInSession ? Math.round((sessionCorrectCount / totalInSession) * 100) : 0;
        showToast(`本次完成 ${sessionAnsweredCount}/${totalInSession} 題，答對 ${sessionCorrectCount} 題（${acc}%）！`);
      });
    }

    const readChBtn = document.getElementById('btnReadRelatedCh');
    if (readChBtn) {
      readChBtn.addEventListener('click', () => {
        state.currentChapterId = ch.id;
        navigate('chapter');
      });
    }

    container.querySelectorAll('[data-jump-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.quizIndex = Number(btn.dataset.jumpQ);
        renderQuiz(container);
      });
    });
  }

  function bindQuizFilterEvents(container) {
    container.querySelectorAll('[data-qfilter]').forEach(btn => {
      btn.addEventListener('click', () => {
        initQuizSession(btn.dataset.qfilter);
        renderQuiz(container);
      });
    });
  }

  // ---------- 6. Flashcards View ----------
  function rebuildFlashcards(shuffle = false) {
    const masteredSet = new Set(state.progress.flashcardMastered);
    let list = DATA.flashcards.filter(fc => {
      if (state.fcCategory !== 'all' && fc.category !== state.fcCategory) return false;
      if (state.fcOnlyUnmastered && masteredSet.has(fc.id)) return false;
      return true;
    });
    if (shuffle) {
      list = [...list].sort(() => Math.random() - 0.5);
    }
    state.fcList = list;
    if (state.fcIndex >= list.length) state.fcIndex = 0;
    state.fcFlipped = false;
  }

  function renderFlashcards(container) {
    if (!state.fcList.length) rebuildFlashcards(false);

    const categories = ['關鍵法條', '重要釋字／憲判字', '大法庭與實務', '易混淆比較'];
    const masteredSet = new Set(state.progress.flashcardMastered);

    const headerHtml = `
      <div class="page-intro">
        <h1>翻轉記憶卡（共 ${DATA.flashcards.length} 張高頻考點速記卡）</h1>
        <p>點擊卡片（或按空白鍵）翻面核對答案；方向鍵 ← → 可快速切換。已熟記：<strong>${masteredSet.size} / ${DATA.flashcards.length} 張</strong>。</p>
      </div>

      <div class="filter-bar">
        <button class="filter-chip ${state.fcCategory === 'all' ? 'active' : ''}" data-fc-cat="all">全部 (${DATA.flashcards.length})</button>
        ${categories.map(cat => {
          const cnt = DATA.flashcards.filter(f => f.category === cat).length;
          return `<button class="filter-chip ${state.fcCategory === cat ? 'active' : ''}" data-fc-cat="${esc(cat)}">${esc(cat)} (${cnt})</button>`;
        }).join('')}
        <button class="filter-chip ${state.fcOnlyUnmastered ? 'active' : ''}" id="btnFcUnmastered">僅看尚未熟記</button>
        <button class="filter-chip" id="btnFcShuffle">🔀 隨機洗牌</button>
      </div>
    `;

    if (state.fcList.length === 0) {
      container.innerHTML = headerHtml + `
        <div class="empty-state">
          <h3 style="color:var(--jade);margin-bottom:8px;">🎉 此分類的記憶卡已全數熟記！</h3>
          <p>取消「僅看尚未熟記」即可重新複習所有卡片。</p>
          <button class="btn btn-primary" style="margin-top:12px;" id="btnFcShowAll">顯示全部卡片</button>
        </div>
      `;
      bindFlashcardFilters(container);
      const showAll = document.getElementById('btnFcShowAll');
      if (showAll) showAll.addEventListener('click', () => { state.fcOnlyUnmastered = false; rebuildFlashcards(false); renderFlashcards(container); });
      return;
    }

    const card = state.fcList[state.fcIndex];
    const part = getPart(card.partId);
    const isMastered = masteredSet.has(card.id);

    container.innerHTML = headerHtml + `
      <div class="flashcard-stage">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="badge badge-navy">${esc(card.category)}</span>
            <span class="badge badge-neutral">${esc(part.code)}・${esc(part.title)}</span>
            ${isMastered ? '<span class="badge badge-jade">✓ 已熟記</span>' : ''}
          </div>
          <span style="font-size:13.5px;font-weight:700;color:var(--ink-secondary);">${state.fcIndex + 1} / ${state.fcList.length}</span>
        </div>

        <div class="flashcard-scene" id="flashcardScene" tabindex="0" role="button" aria-label="翻轉記憶卡">
          <div class="flashcard-inner ${state.fcFlipped ? 'flipped' : ''}">
            <div class="flashcard-face flashcard-front">
              <div style="font-size:12px;color:var(--ink-muted);font-weight:700;">正面・先在腦中回想答案</div>
              <div class="flashcard-front-q">${esc(card.front).replace(/\n/g, '<br/>')}</div>
              <div class="flashcard-hint">點擊卡片或按 Space 鍵翻面看解析 ↻</div>
            </div>
            <div class="flashcard-face flashcard-back">
              <div style="font-size:12px;color:var(--navy);font-weight:700;">背面・核心考點速記</div>
              <div class="flashcard-back-a">${esc(card.back)}</div>
              <div class="flashcard-hint">再次點擊可翻回正面 ↻</div>
            </div>
          </div>
        </div>

        <div class="flashcard-controls">
          <button class="btn btn-secondary" id="btnFcPrev">← 上一張</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-seal" id="btnFcNeedReview">還不熟，稍後複習</button>
            <button class="btn ${isMastered ? 'btn-secondary' : 'btn-jade'}" id="btnFcMarkMastered">
              ${isMastered ? '取消熟記標記' : '已熟記 ✓'}
            </button>
          </div>
          <button class="btn btn-primary" id="btnFcNext">下一張 →</button>
        </div>
      </div>
    `;

    bindFlashcardFilters(container);

    document.getElementById('flashcardScene').addEventListener('click', () => {
      state.fcFlipped = !state.fcFlipped;
      const inner = container.querySelector('.flashcard-inner');
      if (inner) inner.classList.toggle('flipped', state.fcFlipped);
    });

    document.getElementById('btnFcPrev').addEventListener('click', () => {
      state.fcIndex = (state.fcIndex - 1 + state.fcList.length) % state.fcList.length;
      state.fcFlipped = false;
      renderFlashcards(container);
    });

    document.getElementById('btnFcNext').addEventListener('click', () => {
      state.fcIndex = (state.fcIndex + 1) % state.fcList.length;
      state.fcFlipped = false;
      renderFlashcards(container);
    });

    document.getElementById('btnFcNeedReview').addEventListener('click', () => {
      const idx = state.progress.flashcardMastered.indexOf(card.id);
      if (idx !== -1) {
        state.progress.flashcardMastered.splice(idx, 1);
        saveProgress();
      }
      state.fcIndex = (state.fcIndex + 1) % state.fcList.length;
      state.fcFlipped = false;
      showToast('已留待複習，切換下一張');
      renderFlashcards(container);
    });

    document.getElementById('btnFcMarkMastered').addEventListener('click', () => {
      const idx = state.progress.flashcardMastered.indexOf(card.id);
      if (idx === -1) {
        state.progress.flashcardMastered.push(card.id);
        saveProgress();
        showToast('已標記熟記 ✓');
        if (state.fcOnlyUnmastered) {
          rebuildFlashcards(false);
        } else {
          state.fcIndex = (state.fcIndex + 1) % state.fcList.length;
          state.fcFlipped = false;
        }
      } else {
        state.progress.flashcardMastered.splice(idx, 1);
        saveProgress();
        showToast('已取消熟記標記');
      }
      renderFlashcards(container);
    });
  }

  function bindFlashcardFilters(container) {
    container.querySelectorAll('[data-fc-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.fcCategory = btn.dataset.fcCat;
        state.fcIndex = 0;
        rebuildFlashcards(false);
        renderFlashcards(container);
      });
    });

    const unBtn = document.getElementById('btnFcUnmastered');
    if (unBtn) {
      unBtn.addEventListener('click', () => {
        state.fcOnlyUnmastered = !state.fcOnlyUnmastered;
        state.fcIndex = 0;
        rebuildFlashcards(false);
        renderFlashcards(container);
      });
    }

    const shBtn = document.getElementById('btnFcShuffle');
    if (shBtn) {
      shBtn.addEventListener('click', () => {
        state.fcIndex = 0;
        rebuildFlashcards(true);
        showToast('記憶卡已隨機洗牌 🔀');
        renderFlashcards(container);
      });
    }
  }

  // ---------- Global Search ----------
  function setupGlobalSearch() {
    const input = document.getElementById('globalSearchInput');
    const dropdown = document.getElementById('searchDropdown');

    function doSearch(query) {
      const q = query.trim().toLowerCase();
      if (!q) {
        dropdown.classList.add('hidden');
        return;
      }

      const results = [];

      // Search Chapters & Exam Points
      DATA.chapters.forEach(ch => {
        const blob = [
          ch.number, ch.title, ch.plainHook,
          ch.everydayScenario.title, ch.everydayScenario.story,
          ...ch.examPoints.map(p => `${p.title} ${p.statutes.join(' ')} ${p.summary} ${p.bullets.join(' ')}`),
          ...(ch.precedents || []).map(pr => `${pr.id} ${pr.topic} ${pr.summary}`)
        ].join(' ').toLowerCase();

        if (blob.includes(q)) {
          results.push({
            type: '章節',
            title: `${ch.number}｜${ch.title}`,
            meta: ch.plainHook,
            action: () => { state.currentChapterId = ch.id; navigate('chapter'); }
          });
        }
      });

      // Search Cases
      DATA.cases.forEach(cs => {
        const blob = `${cs.title} ${cs.tags.join(' ')} ${cs.facts} ${cs.statutes.join(' ')} ${cs.reasoning}`.toLowerCase();
        if (blob.includes(q)) {
          results.push({
            type: '案例',
            title: cs.title,
            meta: cs.question,
            action: () => { state.casePartFilter = String(cs.partId); navigate('cases'); }
          });
        }
      });

      // Search Essays
      DATA.essays.forEach(es => {
        const blob = `${es.title} ${es.prompt} ${es.modelAnswer}`.toLowerCase();
        if (blob.includes(q)) {
          results.push({
            type: '申論',
            title: es.title,
            meta: es.chapterRef,
            action: () => { state.essayPartFilter = String(es.partId); navigate('essays'); }
          });
        }
      });

      // Search Flashcards
      DATA.flashcards.forEach(fc => {
        const blob = `${fc.category} ${fc.front} ${fc.back}`.toLowerCase();
        if (blob.includes(q)) {
          results.push({
            type: '記憶卡',
            title: fc.front.replace(/\n/g, ' — '),
            meta: fc.back.slice(0, 90),
            action: () => {
              state.fcCategory = 'all';
              state.fcOnlyUnmastered = false;
              rebuildFlashcards(false);
              const idx = state.fcList.findIndex(item => item.id === fc.id);
              if (idx !== -1) state.fcIndex = idx;
              navigate('flashcards');
            }
          });
        }
      });

      // Search User Highlights & Custom Notes
      (state.progress.highlights || []).forEach(hl => {
        const blob = `${hl.scopeLabel} ${hl.quote} ${hl.note || ''}`.toLowerCase();
        if (blob.includes(q)) {
          results.push({
            type: '畫重點',
            title: hl.quote.slice(0, 42) + (hl.quote.length > 42 ? '…' : ''),
            meta: `${hl.scopeLabel}${hl.note ? '｜註解：' + hl.note : ''}`,
            action: () => jumpToHighlightSource(hl)
          });
        }
      });

      (state.progress.customNotes || []).forEach(cn => {
        const blob = `${cn.title} ${cn.content}`.toLowerCase();
        if (blob.includes(q)) {
          results.push({
            type: '自訂重點',
            title: cn.title,
            meta: cn.content.slice(0, 80),
            action: () => navigate('notebook')
          });
        }
      });

      if (!results.length) {
        dropdown.innerHTML = `<div class="search-empty">找不到與「${esc(query)}」相關的考點或法條</div>`;
      } else {
        dropdown.innerHTML = results.slice(0, 12).map((r, idx) => `
          <button class="search-item" data-sr-idx="${idx}">
            <div class="search-item-head">
              <span class="badge badge-navy">${esc(r.type)}</span>
              <span>${esc(r.title)}</span>
            </div>
            <div class="search-item-meta">${esc(r.meta)}</div>
          </button>
        `).join('');

        dropdown.querySelectorAll('[data-sr-idx]').forEach(btn => {
          btn.addEventListener('click', () => {
            results[Number(btn.dataset.srIdx)].action();
            dropdown.classList.add('hidden');
            input.value = '';
          });
        });
      }

      dropdown.classList.remove('hidden');
    }

    input.addEventListener('input', () => doSearch(input.value));
    input.addEventListener('focus', () => { if (input.value.trim()) doSearch(input.value); });

    document.addEventListener('click', e => {
      if (!e.target.closest('.search-box')) {
        dropdown.classList.add('hidden');
      }
    });
  }

  // ---------- Keyboard Shortcuts ----------
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (state.view === 'flashcards' && state.fcList.length) {
      if (e.code === 'Space') {
        e.preventDefault();
        state.fcFlipped = !state.fcFlipped;
        const inner = document.querySelector('.flashcard-inner');
        if (inner) inner.classList.toggle('flipped', state.fcFlipped);
      } else if (e.code === 'ArrowRight') {
        document.getElementById('btnFcNext')?.click();
      } else if (e.code === 'ArrowLeft') {
        document.getElementById('btnFcPrev')?.click();
      }
    }
  });

  // ---------- 7. Highlights & Annotations Engine ----------
  const HL_COLOR_LABELS = {
    yellow: '必考重點（黃）',
    pink: '陷阱注意（粉）',
    green: '法條實務（綠）',
    navy: '核心觀念（藍）'
  };

  function genId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function isReadableView() {
    return state.view === 'chapter' || state.view === 'cases' || state.view === 'essays';
  }

  function updateHlDockUI() {
    const dock = document.getElementById('hlDock');
    const fab = document.getElementById('hlDockExpandFab');
    const statusEl = document.getElementById('hlDockStatus');
    const toggleBtn = document.getElementById('hlPenToggleBtn');
    const stateText = document.getElementById('hlPenStateText');
    const mainEl = document.getElementById('mainContent');

    if (!dock || !fab) return;

    if (!isReadableView()) {
      dock.classList.add('hidden');
      fab.classList.add('hidden');
      if (mainEl) mainEl.classList.remove('pen-mode-active');
      return;
    }

    if (mainEl) {
      mainEl.classList.toggle('pen-mode-active', !!state.penMode);
    }

    // Auto-expand dock when user selects text so they can tap color right away
    if (state.pendingSelection && state.dockCollapsed) {
      state.dockCollapsed = false;
    }

    if (state.dockCollapsed) {
      dock.classList.add('hidden');
      fab.classList.remove('hidden');
      fab.textContent = state.penMode ? '🖍️ 點句畫線中（展開）' : '🖍️ 畫重點';
      return;
    }

    dock.classList.remove('hidden');
    fab.classList.add('hidden');

    if (toggleBtn && stateText) {
      toggleBtn.classList.toggle('pen-on', !!state.penMode);
      stateText.textContent = state.penMode ? '開' : '關';
    }

    dock.querySelectorAll('[data-dock-tool]').forEach(btn => {
      btn.classList.toggle('active-tool', !!state.penMode && btn.dataset.dockTool === state.penTool);
    });

    if (statusEl) {
      if (state.pendingSelection) {
        const q = state.pendingSelection.quote.trim();
        const preview = q.length > 22 ? q.slice(0, 22) + '…' : q;
        statusEl.textContent = `✓ 已選取「${preview}」— 點下方顏色或「寫重點」即可畫線`;
        statusEl.className = 'hl-dock-status selection-ready';
      } else if (state.penMode) {
        const toolName = state.penTool === 'note'
          ? '✍️ 寫重點註解'
          : (HL_COLOR_LABELS[state.penTool] || '螢光筆');
        statusEl.textContent = `🖍️ 點句畫線已開啟（${toolName}）：直接輕點任一句文字即可畫重點，不觸發系統拷貝列`;
        statusEl.className = 'hl-dock-status';
      } else {
        statusEl.className = 'hl-dock-status hidden';
      }
    }
  }

  function collectTextNodes(root) {
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('textarea, input, button, .hl-dock, .modal-backdrop, .chapter-hl-strip')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    let offset = 0;
    while ((n = walker.nextNode())) {
      const len = n.nodeValue.length;
      nodes.push({ node: n, start: offset, end: offset + len });
      offset += len;
    }
    return { nodes, fullText: nodes.map(x => x.node.nodeValue).join('') };
  }

  function findMatchIndex(fullText, quote, prefix, suffix) {
    if (!quote) return -1;
    let idx = fullText.indexOf(quote);
    if (idx === -1) return -1;
    // If multiple occurrences exist, disambiguate with prefix/suffix
    if (fullText.indexOf(quote, idx + 1) !== -1 && (prefix || suffix)) {
      let bestIdx = idx;
      let bestScore = -1;
      let cursor = 0;
      while ((cursor = fullText.indexOf(quote, cursor)) !== -1) {
        let score = 0;
        if (prefix) {
          const before = fullText.slice(Math.max(0, cursor - prefix.length), cursor);
          if (before.endsWith(prefix)) score += 2;
        }
        if (suffix) {
          const after = fullText.slice(cursor + quote.length, cursor + quote.length + suffix.length);
          if (after.startsWith(suffix)) score += 2;
        }
        if (score > bestScore) {
          bestScore = score;
          bestIdx = cursor;
        }
        cursor += 1;
      }
      return bestIdx;
    }
    return idx;
  }

  function wrapTappableSentencesInScope(scopeEl) {
    const walker = document.createTreeWalker(scopeEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || node.nodeValue.trim().length < 2) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest('mark.hl, span.hl-sent, textarea, input, button, .badge, .statute-chip, .chapter-hl-strip, .chapter-breadcrumb, .case-meta, .case-steps-controls, .chapter-footer-nav, .section-heading, h1, label')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) textNodes.push(cur);

    const sentenceRegex = /[^。！？；\n]+[。！？；]?/g;
    textNodes.forEach(tn => {
      const val = tn.nodeValue;
      const parts = val.match(sentenceRegex);
      if (!parts || !parts.length) return;
      const frag = document.createDocumentFragment();
      let pos = 0;
      parts.forEach(seg => {
        const idx = val.indexOf(seg, pos);
        if (idx > pos) {
          frag.appendChild(document.createTextNode(val.slice(pos, idx)));
        }
        if (seg.trim().length >= 2) {
          const span = document.createElement('span');
          span.className = 'hl-sent';
          span.textContent = seg;
          frag.appendChild(span);
        } else {
          frag.appendChild(document.createTextNode(seg));
        }
        pos = idx + seg.length;
      });
      if (pos < val.length) {
        frag.appendChild(document.createTextNode(val.slice(pos)));
      }
      if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
    });
  }

  function applyHighlightsInContainer(container) {
    const allHl = state.progress.highlights || [];
    const scopes = container.querySelectorAll('[data-hl-scope-type]');
    scopes.forEach(scopeEl => {
      const sType = scopeEl.dataset.hlScopeType;
      const sId = scopeEl.dataset.hlScopeId;
      const list = allHl.filter(h => h.scopeType === sType && String(h.scopeId) === String(sId));

      list.forEach(hl => {
        const { nodes, fullText } = collectTextNodes(scopeEl);
        const matchStart = findMatchIndex(fullText, hl.quote, hl.prefix, hl.suffix);
        if (matchStart === -1) return;
        const matchEnd = matchStart + hl.quote.length;

        // Wrap intersecting text nodes from back to front so earlier offsets stay valid
        const targets = nodes.filter(x => x.end > matchStart && x.start < matchEnd).reverse();
        targets.forEach((item, idxFromEnd) => {
          const textNode = item.node;
          if (!textNode.parentNode || textNode.parentElement.closest('mark.hl')) return;
          const localStart = Math.max(0, matchStart - item.start);
          const localEnd = Math.min(textNode.nodeValue.length, matchEnd - item.start);
          if (localStart >= localEnd) return;

          let targetNode = textNode;
          if (localEnd < targetNode.nodeValue.length) {
            targetNode.splitText(localEnd);
          }
          if (localStart > 0) {
            targetNode = targetNode.splitText(localStart);
          }

          const mark = document.createElement('mark');
          mark.className = `hl hl-${hl.color || 'yellow'}${hl.note && idxFromEnd === 0 ? ' has-note' : ''}`;
          mark.dataset.hlId = hl.id;
          mark.title = hl.note ? `重點註解：${hl.note}（點擊編輯）` : '已畫重點（點擊寫註解或刪除）';
          targetNode.parentNode.insertBefore(mark, targetNode);
          mark.appendChild(targetNode);
        });
      });

      if (state.penMode) {
        wrapTappableSentencesInScope(scopeEl);
      }
    });

    updateHlDockUI();
  }

  function buildSelectionInfoFromScope(scopeEl, quote) {
    const { fullText } = collectTextNodes(scopeEl);
    const idx = fullText.indexOf(quote);
    const prefix = idx > 0 ? fullText.slice(Math.max(0, idx - 18), idx) : '';
    const suffix = idx !== -1 ? fullText.slice(idx + quote.length, idx + quote.length + 18) : '';
    return {
      scopeType: scopeEl.dataset.hlScopeType,
      scopeId: scopeEl.dataset.hlScopeId,
      scopeLabel: scopeEl.dataset.hlScopeLabel || '',
      quote,
      prefix,
      suffix
    };
  }

  function captureCurrentSelection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const text = sel.toString();
    if (!text || text.trim().length < 2) return null;

    const range = sel.getRangeAt(0);
    const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const endEl = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement;
    if (!startEl || !endEl) return null;

    if (startEl.closest('textarea, input, button, .hl-dock, .modal-backdrop, .chapter-hl-strip')) return null;

    const scopeA = startEl.closest('[data-hl-scope-type]');
    const scopeB = endEl.closest('[data-hl-scope-type]');
    if (!scopeA || scopeA !== scopeB) return null;

    return buildSelectionInfoFromScope(scopeA, text);
  }

  function syncSelectionToDock() {
    if (!isReadableView() || state.penMode) return;
    const info = captureCurrentSelection();
    state.pendingSelection = info;
    updateHlDockUI();
  }

  function saveNewHighlight(color, noteText, explicitInfo) {
    const p = explicitInfo || state.pendingSelection;
    if (!p) return;
    state.progress.highlights = state.progress.highlights || [];
    state.progress.highlights.unshift({
      id: genId('hl'),
      scopeType: p.scopeType,
      scopeId: p.scopeId,
      scopeLabel: p.scopeLabel,
      color: color || 'yellow',
      quote: p.quote,
      prefix: p.prefix,
      suffix: p.suffix,
      note: (noteText || '').trim(),
      createdAt: Date.now()
    });
    saveProgress();
    state.pendingSelection = null;
    try { window.getSelection()?.removeAllRanges(); } catch (e) {}
    refreshCurrentViewPreservingScroll();
    showToast(noteText && noteText.trim() ? '已畫重點並儲存註解 ✍️' : '已畫上螢光筆重點 🖍️');
  }

  function refreshCurrentViewPreservingScroll() {
    const y = window.scrollY;
    const main = document.getElementById('mainContent');
    if (state.view === 'chapter') renderChapter(main);
    else if (state.view === 'cases') renderCases(main);
    else if (state.view === 'essays') renderEssays(main);
    else if (state.view === 'notebook') renderNotebook(main);
    window.scrollTo({ top: y, behavior: 'instant' });
  }

  function openHlModal({ mode, highlight, selectionInfo }) {
    const backdrop = document.getElementById('hlModalBackdrop');
    const titleEl = document.getElementById('hlModalTitle');
    const quoteEl = document.getElementById('hlModalQuote');
    const noteEl = document.getElementById('hlModalNoteInput');
    const delBtn = document.getElementById('hlModalDelete');

    if (mode === 'edit' && highlight) {
      state.editingHighlightId = highlight.id;
      state.modalColor = highlight.color || 'yellow';
      titleEl.textContent = '檢視／編輯重點與註解';
      quoteEl.textContent = `「${highlight.quote}」`;
      noteEl.value = highlight.note || '';
      delBtn.classList.remove('hidden');
    } else if (selectionInfo) {
      state.editingHighlightId = null;
      state.pendingSelection = selectionInfo;
      state.modalColor = 'yellow';
      titleEl.textContent = '畫重點並寫下註解';
      quoteEl.textContent = `「${selectionInfo.quote}」`;
      noteEl.value = '';
      delBtn.classList.add('hidden');
    } else {
      return;
    }

    backdrop.querySelectorAll('[data-pick-color]').forEach(btn => {
      btn.classList.toggle('selected', btn.dataset.pickColor === state.modalColor);
    });
    backdrop.classList.remove('hidden');
    setTimeout(() => noteEl.focus(), 40);
  }

  function closeHlModal() {
    document.getElementById('hlModalBackdrop').classList.add('hidden');
    state.editingHighlightId = null;
  }

  function jumpToHighlightSource(hl) {
    if (hl.scopeType === 'chapter') {
      state.currentChapterId = Number(hl.scopeId);
      navigate('chapter');
    } else if (hl.scopeType === 'case') {
      const cs = DATA.cases.find(c => c.id === hl.scopeId);
      state.casePartFilter = cs ? String(cs.partId) : 'all';
      navigate('cases');
    } else if (hl.scopeType === 'essay') {
      const es = DATA.essays.find(e => e.id === hl.scopeId);
      state.essayPartFilter = es ? String(es.partId) : 'all';
      navigate('essays');
    }
    setTimeout(() => {
      const mark = document.querySelector(`mark[data-hl-id="${hl.id}"]`);
      if (mark) mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  }

  function setupHighlighterSystem() {
    let selTimer = null;
    let touchingDock = false;

    const scheduleSync = delay => {
      clearTimeout(selTimer);
      selTimer = setTimeout(() => {
        if (touchingDock) return;
        syncSelectionToDock();
      }, delay);
    };

    document.addEventListener('mouseup', e => {
      if (e.target.closest('#hlDock, #hlModalBackdrop')) return;
      scheduleSync(80);
    });

    document.addEventListener('touchend', e => {
      if (e.target.closest('#hlDock, #hlModalBackdrop')) return;
      scheduleSync(220);
    });

    document.addEventListener('selectionchange', () => {
      if (touchingDock || state.penMode) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        // Brief delay so tapping dock button on iPad Safari can still use cached pendingSelection
        clearTimeout(selTimer);
        selTimer = setTimeout(() => {
          if (touchingDock) return;
          const s2 = window.getSelection();
          if (!s2 || s2.isCollapsed) {
            state.pendingSelection = null;
            updateHlDockUI();
          }
        }, 280);
      } else {
        scheduleSync(160);
      }
    });

    const dockEl = document.getElementById('hlDock');
    const keepSelectionGuard = e => {
      touchingDock = true;
      if (e.type === 'mousedown') e.preventDefault();
      setTimeout(() => { touchingDock = false; }, 350);
    };
    dockEl.addEventListener('mousedown', keepSelectionGuard);
    dockEl.addEventListener('touchstart', keepSelectionGuard, { passive: true });

    // Toggle Pen Tap Mode (ideal for iPad/tablets — zero OS Copy popup!)
    document.getElementById('hlPenToggleBtn').addEventListener('click', () => {
      state.penMode = !state.penMode;
      state.pendingSelection = null;
      try { window.getSelection()?.removeAllRanges(); } catch (e) {}
      refreshCurrentViewPreservingScroll();
      showToast(state.penMode
        ? '已開啟「點句畫線模式」：直接輕點任一句文字即可畫重點！'
        : '已關閉點句畫線模式（回復一般反白閱讀）');
    });

    // Collapse / Expand Independent Dock
    document.getElementById('hlDockCollapseBtn').addEventListener('click', () => {
      state.dockCollapsed = true;
      updateHlDockUI();
    });
    document.getElementById('hlDockExpandFab').addEventListener('click', () => {
      state.dockCollapsed = false;
      updateHlDockUI();
    });

    // Dock tool buttons (Yellow / Pink / Green / Note)
    dockEl.querySelectorAll('[data-dock-tool]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tool = btn.dataset.dockTool;
        const activeSel = state.pendingSelection || captureCurrentSelection();

        // Case 1: User already dragged & selected text -> apply immediately!
        if (activeSel) {
          if (tool === 'note') {
            openHlModal({ mode: 'new', selectionInfo: activeSel });
          } else {
            saveNewHighlight(tool, '', activeSel);
          }
          return;
        }

        // Case 2: No text selected -> switch Pen Tap Mode ON with this tool!
        const wasOff = !state.penMode;
        state.penMode = true;
        state.penTool = tool;
        if (wasOff) {
          refreshCurrentViewPreservingScroll();
        } else {
          updateHlDockUI();
        }
        const label = tool === 'note' ? '✍️ 寫重點' : (HL_COLOR_LABELS[tool] || '螢光筆');
        showToast(`已切換「${label}」— 直接輕點任一句話即可畫重點！`);
      });
    });

    // Click inside mainContent: edit existing <mark> OR tap sentence in Pen Mode
    document.getElementById('mainContent').addEventListener('click', e => {
      const mark = e.target.closest('mark.hl[data-hl-id]');
      if (mark) {
        const sel = window.getSelection();
        if (!state.penMode && sel && !sel.isCollapsed) return;
        const hl = (state.progress.highlights || []).find(h => h.id === mark.dataset.hlId);
        if (hl) {
          openHlModal({ mode: 'edit', highlight: hl });
        }
        return;
      }

      if (state.penMode) {
        const sent = e.target.closest('span.hl-sent');
        if (!sent) return;
        const scopeEl = sent.closest('[data-hl-scope-type]');
        if (!scopeEl) return;
        const quote = sent.textContent.trim();
        if (quote.length < 2) return;
        const info = buildSelectionInfoFromScope(scopeEl, quote);
        if (state.penTool === 'note') {
          openHlModal({ mode: 'new', selectionInfo: info });
        } else {
          saveNewHighlight(state.penTool, '', info);
        }
      }
    });

    // Modal controls
    const backdrop = document.getElementById('hlModalBackdrop');
    backdrop.querySelectorAll('[data-pick-color]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.modalColor = btn.dataset.pickColor;
        backdrop.querySelectorAll('[data-pick-color]').forEach(b => {
          b.classList.toggle('selected', b.dataset.pickColor === state.modalColor);
        });
      });
    });

    document.getElementById('hlModalClose').addEventListener('click', closeHlModal);
    document.getElementById('hlModalCancel').addEventListener('click', closeHlModal);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeHlModal(); });

    document.getElementById('hlModalSave').addEventListener('click', () => {
      const noteText = document.getElementById('hlModalNoteInput').value.trim();
      if (state.editingHighlightId) {
        const hl = (state.progress.highlights || []).find(h => h.id === state.editingHighlightId);
        if (hl) {
          hl.color = state.modalColor;
          hl.note = noteText;
          saveProgress();
          closeHlModal();
          refreshCurrentViewPreservingScroll();
          showToast('重點與註解已更新 ✓');
        }
      } else {
        closeHlModal();
        saveNewHighlight(state.modalColor, noteText);
      }
    });

    document.getElementById('hlModalDelete').addEventListener('click', () => {
      if (!state.editingHighlightId) return;
      state.progress.highlights = (state.progress.highlights || []).filter(h => h.id !== state.editingHighlightId);
      saveProgress();
      closeHlModal();
      refreshCurrentViewPreservingScroll();
      showToast('已移除該條畫線重點');
    });
  }

  // ---------- 8. Notebook View (畫重點總表 + 自訂重點卡) ----------
  function renderNotebook(container) {
    const highlights = state.progress.highlights || [];
    const customNotes = state.progress.customNotes || [];
    const notedCount = highlights.filter(h => (h.note || '').trim().length > 0).length;

    let combined = [
      ...highlights.map(h => ({ kind: 'highlight', createdAt: h.createdAt || 0, color: h.color || 'yellow', data: h })),
      ...customNotes.map(n => ({ kind: 'custom', createdAt: n.createdAt || 0, color: n.color || 'navy', data: n }))
    ].sort((a, b) => b.createdAt - a.createdAt);

    if (state.nbTypeFilter === 'highlight') combined = combined.filter(x => x.kind === 'highlight');
    else if (state.nbTypeFilter === 'custom') combined = combined.filter(x => x.kind === 'custom');
    else if (state.nbTypeFilter === 'noted') combined = combined.filter(x => x.kind === 'highlight' && (x.data.note || '').trim());

    if (state.nbColorFilter !== 'all') {
      combined = combined.filter(x => x.color === state.nbColorFilter);
    }

    container.innerHTML = `
      <div class="page-intro" style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;">
        <div>
          <h1>我的重點筆記本（畫線 ${highlights.length} 條・自訂重點 ${customNotes.length} 則）</h1>
          <p>你在章節、案例與申論擬答中反白畫下的<strong>三色螢光筆重點與註解</strong>都會集中於此；也可以直接在下方<strong>手動寫下自己的重點卡或背誦口訣</strong>！</p>
        </div>
        <button class="btn btn-secondary btn-sm" id="btnNotebookSync">🔄 跨裝置同步／備份</button>
      </div>

      <!-- Quick Custom Key Note Composer -->
      <section class="nb-composer">
        <h2 style="font-size:16.5px;color:var(--navy-dark);margin-bottom:12px;">✍️ 寫一條自訂重點卡（口訣、法條比較、老師課堂補充）</h2>
        <div class="nb-composer-row">
          <select id="nbChapterSelect" class="nb-select">
            <option value="0">全書通用／跨章重點</option>
            ${DATA.chapters.map(c => `<option value="${c.id}">${esc(c.number)} ${esc(c.title)}</option>`).join('')}
          </select>
          <select id="nbColorSelect" class="nb-select">
            <option value="yellow">🟡 必考重點（黃）</option>
            <option value="pink">🔴 陷阱注意（粉）</option>
            <option value="green">🟢 法條實務（綠）</option>
            <option value="navy">🔵 核心觀念（藍）</option>
          </select>
          <input type="text" id="nbTitleInput" class="nb-input" placeholder="重點標題或口訣（例：撤銷 vs. 廢止秒殺對照）" />
        </div>
        <textarea id="nbContentInput" class="notes-textarea" style="min-height:85px;margin-bottom:10px;" placeholder="寫下具體重點內容、法條條號或自己的白話理解..."></textarea>
        <div style="display:flex;justify-content:flex-end;">
          <button id="nbAddCustomBtn" class="btn btn-primary btn-sm">＋ 新增自訂重點卡</button>
        </div>
      </section>

      <!-- Filters -->
      <div class="filter-bar">
        <button class="filter-chip ${state.nbTypeFilter === 'all' ? 'active' : ''}" data-nb-type="all">全部 (${highlights.length + customNotes.length})</button>
        <button class="filter-chip ${state.nbTypeFilter === 'highlight' ? 'active' : ''}" data-nb-type="highlight">🖍️ 螢光筆畫線 (${highlights.length})</button>
        <button class="filter-chip ${state.nbTypeFilter === 'custom' ? 'active' : ''}" data-nb-type="custom">✍️ 自訂重點卡 (${customNotes.length})</button>
        <button class="filter-chip ${state.nbTypeFilter === 'noted' ? 'active' : ''}" data-nb-type="noted">💬 僅看有註解 (${notedCount})</button>
        <span style="margin-left:6px;font-size:12.5px;color:var(--ink-muted);">顏色：</span>
        <button class="filter-chip ${state.nbColorFilter === 'all' ? 'active' : ''}" data-nb-color="all">全色</button>
        <button class="filter-chip ${state.nbColorFilter === 'yellow' ? 'active' : ''}" data-nb-color="yellow">🟡 黃</button>
        <button class="filter-chip ${state.nbColorFilter === 'pink' ? 'active' : ''}" data-nb-color="pink">🔴 粉</button>
        <button class="filter-chip ${state.nbColorFilter === 'green' ? 'active' : ''}" data-nb-color="green">🟢 綠</button>
      </div>

      ${combined.length === 0 ? `
        <div class="empty-state">
          <h3 style="margin-bottom:8px;color:var(--navy);">目前還沒有符合條件的重點紀錄</h3>
          <p>你可以直接在上方新增「自訂重點卡」，或到任一章節、案例、申論頁面<strong>反白選取文字</strong>畫下第一條螢光筆！</p>
        </div>
      ` : `
        <div class="notebook-grid">
          ${combined.map(item => {
            if (item.kind === 'highlight') {
              const h = item.data;
              return `
                <article class="nb-item-card color-${esc(h.color || 'yellow')}">
                  <div class="nb-item-top">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                      <span class="badge badge-gold">🖍️ 畫重點</span>
                      <span class="badge badge-navy">${esc(h.scopeLabel || '正文')}</span>
                      <span class="badge badge-neutral">${esc(HL_COLOR_LABELS[h.color] || '重點')}</span>
                    </div>
                    <div style="display:flex;gap:6px;">
                      <button class="btn btn-secondary btn-sm" data-nb-jump="${esc(h.id)}">前往原文 →</button>
                      <button class="btn btn-secondary btn-sm" data-nb-edit-hl="${esc(h.id)}">編輯註解</button>
                      <button class="btn btn-seal btn-sm" data-nb-del-hl="${esc(h.id)}">刪除</button>
                    </div>
                  </div>
                  <div class="nb-quote-box">「${esc(h.quote)}」</div>
                  ${h.note ? `<div class="nb-note-box"><strong>✍️ 我的註解：</strong>${esc(h.note)}</div>` : ''}
                </article>
              `;
            } else {
              const n = item.data;
              const chLabel = Number(n.chapterId) > 0
                ? (() => { const c = getChapter(Number(n.chapterId)); return `${c.number} ${c.title}`; })()
                : '全書通用';
              return `
                <article class="nb-item-card color-${esc(n.color || 'navy')}">
                  <div class="nb-item-top">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                      <span class="badge badge-jade">✍️ 自訂重點</span>
                      <span class="badge badge-navy">${esc(chLabel)}</span>
                    </div>
                    <div style="display:flex;gap:6px;">
                      ${Number(n.chapterId) > 0 ? `<button class="btn btn-secondary btn-sm" data-nb-open-ch="${n.chapterId}">開啟章節 →</button>` : ''}
                      <button class="btn btn-seal btn-sm" data-nb-del-cn="${esc(n.id)}">刪除</button>
                    </div>
                  </div>
                  <h3 style="font-size:16.5px;color:var(--navy-dark);margin-bottom:6px;">${esc(n.title)}</h3>
                  <div class="nb-note-box" style="background:#FCFBF8;border:1px solid var(--border);">${esc(n.content)}</div>
                </article>
              `;
            }
          }).join('')}
        </div>
      `}
    `;

    document.getElementById('btnNotebookSync').addEventListener('click', openSyncModal);

    document.getElementById('nbAddCustomBtn').addEventListener('click', () => {
      const chId = Number(document.getElementById('nbChapterSelect').value);
      const color = document.getElementById('nbColorSelect').value;
      const title = document.getElementById('nbTitleInput').value.trim();
      const content = document.getElementById('nbContentInput').value.trim();
      if (!title && !content) {
        showToast('請至少輸入標題或重點內容！');
        return;
      }
      state.progress.customNotes = state.progress.customNotes || [];
      state.progress.customNotes.unshift({
        id: genId('cn'),
        chapterId: chId,
        color,
        title: title || '未命名重點',
        content,
        createdAt: Date.now()
      });
      saveProgress();
      showToast('已新增自訂重點卡 ✓');
      renderNotebook(container);
    });

    container.querySelectorAll('[data-nb-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.nbTypeFilter = btn.dataset.nbType;
        renderNotebook(container);
      });
    });

    container.querySelectorAll('[data-nb-color]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.nbColorFilter = btn.dataset.nbColor;
        renderNotebook(container);
      });
    });

    container.querySelectorAll('[data-nb-jump]').forEach(btn => {
      btn.addEventListener('click', () => {
        const hl = (state.progress.highlights || []).find(h => h.id === btn.dataset.nbJump);
        if (hl) jumpToHighlightSource(hl);
      });
    });

    container.querySelectorAll('[data-nb-edit-hl]').forEach(btn => {
      btn.addEventListener('click', () => {
        const hl = (state.progress.highlights || []).find(h => h.id === btn.dataset.nbEditHl);
        if (hl) openHlModal({ mode: 'edit', highlight: hl });
      });
    });

    container.querySelectorAll('[data-nb-del-hl]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.progress.highlights = (state.progress.highlights || []).filter(h => h.id !== btn.dataset.nbDelHl);
        saveProgress();
        showToast('已刪除該條畫重點');
        renderNotebook(container);
      });
    });

    container.querySelectorAll('[data-nb-del-cn]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.progress.customNotes = (state.progress.customNotes || []).filter(n => n.id !== btn.dataset.nbDelCn);
        saveProgress();
        showToast('已刪除自訂重點卡');
        renderNotebook(container);
      });
    });

    container.querySelectorAll('[data-nb-open-ch]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.currentChapterId = Number(btn.dataset.nbOpenCh);
        navigate('chapter');
      });
    });
  }

  // ---------- 9. Cross-Device Sync Modal ----------
  function openSyncModal() {
    document.getElementById('syncCodeTextarea').value = '';
    document.getElementById('syncModalBackdrop').classList.remove('hidden');
  }

  function closeSyncModal() {
    document.getElementById('syncModalBackdrop').classList.add('hidden');
  }

  function applyImportedProgress(rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.completedChapters)) {
        throw new Error('格式不符');
      }
      state.progress = Object.assign(defaultProgress(), parsed);
      saveProgress();
      initQuizSession('all');
      rebuildFlashcards(false);
      closeSyncModal();
      navigate(state.view);
      showToast('已成功還原跨裝置學習紀錄與畫重點 ✓');
    } catch (err) {
      showToast('同步碼或檔案格式有誤，請確認後重試');
    }
  }

  function setupSyncModal() {
    const backdrop = document.getElementById('syncModalBackdrop');
    document.getElementById('openSyncModalBtn').addEventListener('click', openSyncModal);
    document.getElementById('syncModalClose').addEventListener('click', closeSyncModal);
    document.getElementById('syncModalCancel').addEventListener('click', closeSyncModal);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeSyncModal(); });

    document.getElementById('syncDownloadJsonBtn').addEventListener('click', () => {
      const json = JSON.stringify(state.progress, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `行政法學習備份_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已下載完整 JSON 備份檔！');
    });

    document.getElementById('syncUploadJsonInput').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => applyImportedProgress(String(reader.result || ''));
      reader.readAsText(file, 'utf-8');
      e.target.value = '';
    });

    document.getElementById('syncCopyCodeBtn').addEventListener('click', () => {
      const code = JSON.stringify(state.progress);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(
          () => showToast('已複製同步碼！到另一台裝置貼上即可還原 📋'),
          () => {
            document.getElementById('syncCodeTextarea').value = code;
            showToast('已將同步碼顯示在下方框中，請全選複製');
          }
        );
      } else {
        document.getElementById('syncCodeTextarea').value = code;
        showToast('已將同步碼顯示在下方框中，請全選複製');
      }
    });

    document.getElementById('syncApplyCodeBtn').addEventListener('click', () => {
      const raw = document.getElementById('syncCodeTextarea').value.trim();
      if (!raw) {
        showToast('請先貼上同步碼');
        return;
      }
      applyImportedProgress(raw);
    });
  }

  // ---------- Export & Reset ----------
  function setupFooterActions() {
    document.getElementById('exportProgressBtn').addEventListener('click', () => {
      const highlights = state.progress.highlights || [];
      const customNotes = state.progress.customNotes || [];
      const lines = [
        '# 行政法體系研習室 — 學習紀錄與個人筆記匯出',
        `匯出時間：${new Date().toLocaleString('zh-TW')}`,
        `已完成章節：${state.progress.completedChapters.length} / ${DATA.chapters.length}`,
        `畫重點條數：${highlights.length} 條｜自訂重點卡：${customNotes.length} 則`,
        `已熟記記憶卡：${state.progress.flashcardMastered.length} / ${DATA.flashcards.length}`,
        `錯題本剩餘題數：${state.progress.wrongQuizIds.length}`,
        '',
        '## 螢光筆畫重點與註解'
      ];
      highlights.forEach(h => {
        lines.push(`- **[${h.scopeLabel}]** 「${h.quote}」${h.note ? `\n  - 註解：${h.note}` : ''}`);
      });
      lines.push('', '## 自訂重點卡');
      customNotes.forEach(n => {
        const chTag = Number(n.chapterId) > 0 ? getChapter(Number(n.chapterId)).number : '全書通用';
        lines.push(`### [${chTag}] ${n.title}`, n.content, '');
      });
      lines.push('', '## 各章個人筆記');
      DATA.chapters.forEach(ch => {
        const note = (state.progress.chapterNotes[ch.id] || '').trim();
        if (note) {
          lines.push(`### ${ch.number} ${ch.title}`, note, '');
        }
      });
      lines.push('## 申論練習草稿');
      DATA.essays.forEach(es => {
        const draft = (state.progress.essayDrafts[es.id] || '').trim();
        if (draft) {
          lines.push(`### ${es.title}`, draft, '');
        }
      });

      const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = '行政法學習紀錄與筆記.md';
      a.click();
      URL.revokeObjectURL(url);
      showToast('已匯出學習紀錄、畫線重點與個人筆記（Markdown）！');
    });

    document.getElementById('resetProgressBtn').addEventListener('click', () => {
      if (!confirm('確定要清除所有研讀進度、畫重點、自訂重點卡、錯題本、記憶卡熟記狀態與個人筆記嗎？此操作無法復原。')) return;
      state.progress = defaultProgress();
      saveProgress();
      state.quizSessionAnswers = {};
      initQuizSession('all');
      rebuildFlashcards(false);
      showToast('已重設全部學習進度');
      navigate(state.view);
    });
  }

  // ---------- Bootstrap ----------
  function init() {
    document.querySelectorAll('.nav-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.view === 'quiz' && !state.quizList.length) {
          initQuizSession('all');
        }
        if (btn.dataset.view === 'flashcards' && !state.fcList.length) {
          rebuildFlashcards(false);
        }
        navigate(btn.dataset.view);
      });
    });

    document.getElementById('brandHome').addEventListener('click', () => navigate('overview'));

    document.getElementById('sidebarToggle').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebarBackdrop').classList.toggle('hidden');
    });
    document.getElementById('sidebarBackdrop').addEventListener('click', closeMobileSidebar);

    setupGlobalSearch();
    setupHighlighterSystem();
    setupSyncModal();
    setupFooterActions();

    initQuizSession('all');
    rebuildFlashcards(false);
    navigate('overview');
  }

  init();
})();
