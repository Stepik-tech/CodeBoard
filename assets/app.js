(() => {
  'use strict';

  const DATA = window.FORGE_STUDY_DATA;
  if (!DATA || !Array.isArray(DATA.questions)) {
    document.getElementById('mainContent').innerHTML = '<div class="empty-state">Не удалось загрузить учебные материалы.</div>';
    return;
  }

  const QUESTIONS = DATA.questions;
  const GROUPS = DATA.groups;
  const LEGACY_STORAGE_KEY = 'forge-board-progress-v1';
  const STORAGE_PREFIX = 'forge-board-progress-v2:';
  const storageKey = userId => STORAGE_PREFIX + String(userId || 'guest');
  const main = document.getElementById('mainContent');
  const breadcrumbs = document.getElementById('breadcrumbs');
  const toastNode = document.getElementById('toast');
  let toastTimer = null;
  let progressSyncTimer = null;
  let currentUser = null;
  let currentSearch = '';
  let activeQuiz = null;
  let lastQuizResult = null;

  let state = loadState('guest');

  function loadState(userId = 'guest') {
    try {
      const raw = localStorage.getItem(storageKey(userId)) ||
        (userId === 'guest' ? localStorage.getItem(LEGACY_STORAGE_KEY) : null) || '{}';
      const saved = JSON.parse(raw);
      return {
        learned: Array.isArray(saved.learned) ? [...new Set(saved.learned)] : [],
        attempts: Array.isArray(saved.attempts) ? saved.attempts.slice(0, 30) : [],
        lastWrongIds: Array.isArray(saved.lastWrongIds) ? [...new Set(saved.lastWrongIds)] : []
      };
    } catch (_) {
      return { learned: [], attempts: [], lastWrongIds: [] };
    }
  }

  function normalizeProgress(saved) {
    const source = saved && typeof saved === 'object' ? saved : {};
    return {
      learned: Array.isArray(source.learned) ? [...new Set(source.learned.filter(id => getQuestion(id)))].slice(0, 96) : [],
      attempts: Array.isArray(source.attempts) ? source.attempts.slice(0, 30) : [],
      lastWrongIds: Array.isArray(source.lastWrongIds) ? [...new Set(source.lastWrongIds.filter(id => getQuestion(id)))].slice(0, 96) : []
    };
  }

  async function syncProgressNow() {
    if (!currentUser) return false;
    try {
      const response = await fetch('/api/progress', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(state)
      });
      if (response.ok) return true;
      if (response.status !== 401) showToast('Не удалось синхронизировать прогресс с сервером.');
      return false;
    } catch (_) {
      showToast('Нет соединения: прогресс пока сохранён только на этом устройстве.');
      return false;
    }
  }

  function scheduleProgressSync() {
    clearTimeout(progressSyncTimer);
    progressSyncTimer = setTimeout(syncProgressNow, 450);
  }

  function updateAccountUI(user) {
    const name = user && user.displayName ? user.displayName : 'Участник';
    const initial = name.trim().charAt(0).toLocaleUpperCase('ru') || 'U';
    document.getElementById('accountName').textContent = name;
    document.getElementById('accountInitial').textContent = initial;
    document.getElementById('sideUserName').textContent = name;
    document.getElementById('sideAvatar').textContent = initial;
  }

  async function enterPortal(user) {
    currentUser = user;
    const guestState = loadState('guest');
    state = loadState(user.id);
    let serverReached = false;
    let guestStateCanBeCleared = false;
    try {
      const response = await fetch('/api/progress', { credentials: 'same-origin', headers: { 'Accept': 'application/json' } });
      if (response.ok) {
        serverReached = true;
        const payload = await response.json();
        if (payload.progress) {
          state = normalizeProgress(payload.progress);
          guestStateCanBeCleared = true;
        } else {
          const hasAccountProgress = state.learned.length || state.attempts.length || state.lastWrongIds.length;
          const hasGuestProgress = guestState.learned.length || guestState.attempts.length || guestState.lastWrongIds.length;
          if (!hasAccountProgress && hasGuestProgress) state = guestState;
          guestStateCanBeCleared = await syncProgressNow();
        }
      }
    } catch (_) {
      // Keep this account's browser copy available when the server is temporarily unreachable.
    }
    try { localStorage.setItem(storageKey(user.id), JSON.stringify(state)); } catch (_) {}
    if (serverReached && guestStateCanBeCleared) {
      try {
        localStorage.removeItem(storageKey('guest'));
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch (_) {}
    }
    updateAccountUI(user);
    document.getElementById('authGate').hidden = true;
    document.getElementById('appShell').hidden = false;
    document.body.classList.add('portal-entering');
    updateSidebar();
    renderRoute();
    setTimeout(() => document.body.classList.remove('portal-entering'), 650);
  }

  function leavePortal() {
    currentUser = null;
    clearTimeout(progressSyncTimer);
    document.getElementById('appShell').hidden = true;
    document.getElementById('authGate').hidden = false;
    document.body.classList.remove('portal-entering');
  }

  function saveState() {
    try {
      localStorage.setItem(storageKey(currentUser ? currentUser.id : 'guest'), JSON.stringify(state));
    } catch (_) {
      showToast('Браузер не разрешил сохранить локальную копию прогресса.');
    }
    updateSidebar();
    if (currentUser) scheduleProgressSync();
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function formatDate(value = new Date()) {
    return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' }).format(value);
  }

  function showToast(message) {
    toastNode.textContent = message;
    toastNode.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastNode.classList.remove('show'), 2400);
  }

  function getGroup(id) { return GROUPS.find(group => group.id === id); }
  function getQuestion(id) { return QUESTIONS.find(question => question.id === id); }
  function isLearned(id) { return state.learned.includes(id); }
  function groupQuestions(groupId) { return QUESTIONS.filter(question => question.group === groupId); }

  function setBreadcrumb(parts) {
    breadcrumbs.innerHTML = parts.map((part, index) => {
      const sep = index ? '<b>›</b>' : '';
      if (part.href) return `${sep}<a href="${escapeHTML(part.href)}">${escapeHTML(part.label)}</a>`;
      return `${sep}<span>${escapeHTML(part.label)}</span>`;
    }).join('');
  }

  function updateNav(active) {
    document.querySelectorAll('.main-nav a').forEach(link => {
      link.classList.toggle('active', link.dataset.nav === active);
    });
  }

  function updateSidebar() {
    const learned = state.learned.length;
    const attempts = state.attempts.length;
    const best = state.attempts.reduce((max, attempt) => Math.max(max, attempt.percent || 0), 0);
    document.getElementById('sideLearned').textContent = `${learned} / ${QUESTIONS.length}`;
    document.getElementById('sideProgressFill').style.width = `${Math.round(learned / QUESTIONS.length * 100)}%`;
    document.getElementById('sideAttempts').textContent = attempts;
    document.getElementById('sideBest').textContent = attempts ? String(best) + '%' : '—';
    const activity = document.getElementById('sideActivity');
    if (activity) {
      activity.innerHTML = state.attempts.slice(0, 3).map(attempt =>
        `<a href="#progress"><strong>${escapeHTML(attempt.title || 'Тестирование')}</strong><br>${escapeHTML(formatDate(new Date(attempt.date)))} · ${Number(attempt.percent) || 0}%</a>`
      ).join('') || '<span>Пока нет завершённых тестов.</span>';
    }
  }

  function statsHTML() {
    const learned = state.learned.length;
    const best = state.attempts.reduce((max, attempt) => Math.max(max, attempt.percent || 0), 0);
    return `<div class="stats-strip">
      <div class="stat-box"><strong>${QUESTIONS.length}</strong><span>экзаменационных вопросов</span></div>
      <div class="stat-box"><strong>${learned}</strong><span>отмечено как изученное</span></div>
      <div class="stat-box"><strong>${state.attempts.length ? best + '%' : '—'}</strong><span>лучший результат</span></div>
    </div>`;
  }

  function groupRow(group) {
    const count = groupQuestions(group.id).length;
    const learned = groupQuestions(group.id).filter(q => isLearned(q.id)).length;
    const latest = groupQuestions(group.id).slice(-1)[0];
    return `<tr>
      <td class="forum-main"><div class="forum-row">
        <span class="folder-icon ${learned === count ? 'unread' : ''}"></span>
        <div><a class="forum-title" href="#section/${group.id}">${escapeHTML(group.title)}</a>
        <span class="forum-desc">${escapeHTML(group.description)}</span></div>
      </div></td>
      <td class="forum-topics">${count}</td>
      <td class="forum-posts">${count}</td>
      <td class="forum-last"><a class="last-post-title" href="#thread/${latest.id}">${escapeHTML(latest.id)} · ${escapeHTML(latest.title)}</a><span class="last-post-meta">Учебный материал</span></td>
    </tr>`;
  }

  function renderHome() {
    updateNav('home');
    setBreadcrumb([{ label: 'Forge Engine' }, { label: 'Обучение и подготовка' }]);
    const admission = GROUPS.find(group => group.id === 'admission');
    const course = GROUPS.filter(group => group.id !== 'admission');
    const learned = state.learned.length;
    const latestAttempt = state.attempts[0];
    main.innerHTML = `
      <section class="home-heading">
        <div>
          <div class="home-eyebrow">УЧЕБНЫЙ ПОРТАЛ · FORGE ENGINE 5.1.5</div>
          <h1>Обучение и подготовка</h1>
          <p>96 вопросов · 9 разделов · ${learned} тем изучено</p>
        </div>
        <div class="home-heading-action"><a class="button" href="#tests">Перейти к тестированию →</a></div>
      </section>
      ${admission ? `<section class="panel">
        <h2 class="panel-heading">Основы и допуск <small>24 базовых вопроса</small></h2>
        <div class="panel-body" style="padding:0">
          <table class="forum-table"><thead><tr><th class="forum-main">Раздел</th><th class="forum-topics">Темы</th><th class="forum-posts">Сообщения</th><th class="forum-last">Последняя тема</th></tr></thead>
          <tbody>${groupRow(admission)}</tbody></table>
        </div>
      </section>` : ''}
      <section class="panel">
        <h2 class="panel-heading">Основной курс <small>8 разделов · 72 вопроса</small></h2>
        <div class="panel-body" style="padding:0">
          <table class="forum-table"><thead><tr><th class="forum-main">Раздел</th><th class="forum-topics">Темы</th><th class="forum-posts">Сообщения</th><th class="forum-last">Последняя тема</th></tr></thead>
          <tbody>${course.map(groupRow).join('')}</tbody></table>
        </div>
      </section>
      <section class="panel">
        <h2 class="panel-heading">Тестирование <small>Выбери формат проверки знаний</small></h2>
        <div class="quick-test-list">
          <a class="quick-test-row" href="#tests"><strong>Тесты по разделам</strong><small>Проверка каждой темы отдельно</small><span class="quick-arrow">›</span></a>
          <a class="quick-test-row" href="#tests" data-action="start-quick"><strong>Тренировка</strong><small>10 случайных вопросов</small><span class="quick-arrow">›</span></a>
          <a class="quick-test-row" href="#tests" data-action="start-admission"><strong>Допуск</strong><small>24 базовых вопроса</small><span class="quick-arrow">›</span></a>
          <a class="quick-test-row" href="#tests" data-action="start-exam"><strong>Итоговый экзамен</strong><small>20 вопросов из всей базы</small><span class="quick-arrow">›</span></a>
        </div>
      </section>
      ${latestAttempt ? `<div class="panel-intro">Последняя попытка: <strong>${escapeHTML(latestAttempt.title)}</strong> · ${latestAttempt.percent}% · ${escapeHTML(formatDate(new Date(latestAttempt.date)))}</div>` : ''}
    `;
  }
  function renderForum() {
    updateNav('forum');
    setBreadcrumb([{ label: 'Главная', href: '#home' }, { label: 'Форум' }]);
    main.innerHTML = `
      <section class="welcome-box"><h1>Учебный форум</h1><p>Выбери раздел, чтобы открыть список тем. Каждый экзаменационный вопрос оформлен как отдельная форумная тема с объяснением.</p></section>
      <section class="panel"><h2 class="panel-heading">Категории и разделы <small>9 разделов · 96 тем</small></h2><div class="panel-body" style="padding:0">
        <table class="forum-table"><thead><tr><th class="forum-main">Название раздела</th><th class="forum-topics">Темы</th><th class="forum-posts">Сообщ.</th><th class="forum-last">Последняя тема</th></tr></thead><tbody>${GROUPS.map(groupRow).join('')}</tbody></table>
      </div></section>`;
  }

  function renderSection(groupId) {
    const group = getGroup(groupId);
    if (!group) return renderForum();
    updateNav('forum');
    setBreadcrumb([{ label: 'Главная', href: '#home' }, { label: 'Форум', href: '#forum' }, { label: group.title }]);
    const questions = groupQuestions(groupId);
    const learned = questions.filter(q => isLearned(q.id)).length;
    main.innerHTML = `
      <div class="thread-toolbar"><div><h1 class="thread-title">${escapeHTML(group.title)}</h1><div class="topic-item-meta">${questions.length} тем · ${learned} изучено · ${questions.length * 2} сообщений</div></div><button class="button" data-action="start-section" data-group="${group.id}">Тест по разделу</button></div>
      <section class="welcome-box"><p>${escapeHTML(group.description)}</p><div class="welcome-meta"><span>Вопросов: <strong>${questions.length}</strong></span><span>Изучено: <strong>${learned}/${questions.length}</strong></span><span>Состояние: <strong>${learned === questions.length ? 'раздел пройден' : 'есть темы для изучения'}</strong></span></div></section>
      <section class="topic-list"><div class="topic-list-head"><span>Темы раздела</span><span>${questions.length} тем</span></div>
      ${questions.map((q, index) => `<a class="topic-item" href="#thread/${q.id}">
        <span class="topic-icon ${isLearned(q.id) ? 'done' : ''}">${isLearned(q.id) ? '✓' : 'T'}</span>
        <span><span class="topic-item-title">${escapeHTML(q.id)} · ${escapeHTML(q.title)}</span><span class="topic-item-meta">Автор: Forge Tutor · ${isLearned(q.id) ? 'Отмечено как изученное' : 'Не изучено'} · ${index + 1} из ${questions.length}</span></span>
        <span class="topic-item-last"><strong>${isLearned(q.id) ? 'Изучено' : 'Открыть тему'}</strong>${q.prefix === 'Д' ? 'Допуск' : 'Экзамен'}</span>
      </a>`).join('')}</section>
      <div class="thread-actions"><a class="button secondary" href="#forum">← Все разделы</a><button class="button" data-action="start-section" data-group="${group.id}">Пройти тест</button></div>`;
  }

  function renderThread(questionId) {
    const q = getQuestion(questionId);
    if (!q) return renderForum();
    const group = getGroup(q.group);
    const groupQs = groupQuestions(q.group);
    const index = groupQs.findIndex(item => item.id === q.id);
    const prev = groupQs[index - 1];
    const next = groupQs[index + 1];
    updateNav('forum');
    setBreadcrumb([{ label: 'Главная', href: '#home' }, { label: 'Форум', href: '#forum' }, { label: group.title, href: `#section/${group.id}` }, { label: q.id }]);
    main.innerHTML = `
      <div class="thread-toolbar"><div><h1 class="thread-title">${escapeHTML(q.title)}</h1><div class="topic-item-meta">${escapeHTML(q.id)} · ${escapeHTML(group.title)}</div></div><span class="section-label">${isLearned(q.id) ? 'ИЗУЧЕНО' : 'НОВАЯ ТЕМА'}</span></div>
      <article class="post">
        <div class="post-user"><div class="avatar avatar-blue">?</div><strong>Экзаменационный вопрос</strong><span class="user-rank">Исходный билет</span><div class="user-info">Тема ${escapeHTML(q.id)}<br>Forge Engine 5.1.5</div></div>
        <div class="post-main"><div class="post-head"><span>Сообщение #1</span><span>Вопрос билета · ${escapeHTML(q.id)}</span></div><div class="post-body"><h3>${escapeHTML(q.title)}</h3><p>Попробуй сначала ответить самостоятельно, не открывая объяснение. Сформулируй главную мысль в двух-трёх предложениях.</p></div><div class="post-footer"><span>Источник: ответы.docx</span><span>Вопрос ${escapeHTML(q.id)}</span></div></div>
      </article>
      <article class="post">
        <div class="post-user"><div class="avatar avatar-green">F</div><strong>Forge Tutor</strong><span class="user-rank">Учебное объяснение</span><div class="user-info">Материал экзамена<br>Сборка 5.1.5</div></div>
        <div class="post-main"><div class="post-head"><span>Сообщение #2</span><span>Ответ и разбор</span></div><div class="post-body"><h3>Объяснение простыми словами</h3><p>${escapeHTML(q.answer)}</p><p class="answer-note">Как проверить себя: закрой этот ответ и попробуй объяснить тему своими словами. Если можешь привести собственный пример и не путаешь термин с соседними понятиями — переходи дальше.</p></div><div class="post-footer"><span>Перенесено из твоего учебного документа</span><span>Ответ сохранён без изменения смысла</span></div></div>
      </article>
      <div class="thread-actions">
        <button class="button mark-done ${isLearned(q.id) ? 'is-done' : ''}" data-action="toggle-learned" data-id="${q.id}">${isLearned(q.id) ? '✓ Уже изучено' : 'Отметить как изученное'}</button>
        <button class="button secondary" data-action="start-single" data-id="${q.id}">Проверить себя</button>
        ${prev ? `<a class="button secondary" href="#thread/${prev.id}">← Предыдущая</a>` : ''}
        ${next ? `<a class="button secondary" href="#thread/${next.id}">Следующая →</a>` : `<a class="button secondary" href="#section/${group.id}">К разделу</a>`}
      </div>
      <div class="topic-item-meta">Навигация по разделу: тема ${index + 1} из ${groupQs.length}.</div>`;
  }

  function testCard(title, description, count, action, attrs = '') {
    return `<article class="test-card"><h3>${escapeHTML(title)}</h3><p>${escapeHTML(description)}</p><div class="test-card-meta"><span>${count} вопросов</span><button class="button" data-action="${action}" ${attrs}>Начать</button></div></article>`;
  }

  function renderTests() {
    updateNav('tests');
    setBreadcrumb([{ label: 'Главная', href: '#home' }, { label: 'Тесты и экзамен' }]);
    main.innerHTML = `
      <section class="test-intro"><h1>Тесты и экзаменационная</h1><p>Проверяй не память на формулировки, а понимание. В тестах используются все 96 вопросов из твоего документа.</p><p>В тренировке объяснение появляется после ответа. В экзаменационном режиме разбор будет доступен только после завершения.</p></section>
      <section class="panel"><h2 class="panel-heading">Общие тесты <small>Выбери формат подготовки</small></h2><div class="panel-body"><div class="test-cards">
        ${testCard('Быстрая тренировка','10 случайных вопросов из всех разделов. Для ежедневного повторения.',10,'start-quick')}
        ${testCard('Полный экзамен','20 случайных вопросов. Результат и разбор ошибок после завершения.',20,'start-exam')}
        ${testCard('Допуск','Все 24 базовых вопроса. Проверь фундаментальные понятия.',24,'start-admission')}
        ${testCard('Повторить ошибки','Повторный тест по вопросам, на которых ты ошибся в последней попытке.',state.lastWrongIds.length,'start-retry')}
      </div></div></section>
      <section class="panel"><h2 class="panel-heading">Тесты по разделам <small>Все вопросы выбранной темы</small></h2><div class="panel-body"><div class="test-cards">
        ${GROUPS.filter(group => group.id !== 'admission').map(group => testCard(group.title,group.description,group.count,'start-section',`data-group="${group.id}"`)).join('')}
      </div></div></section>`;
  }

  function shuffle(array) {
    const copy = array.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function buildOptions(question) {
    const sameGroup = QUESTIONS.filter(q => q.group === question.group && q.id !== question.id);
    let distractors = shuffle(sameGroup);
    if (distractors.length < 3) distractors = shuffle(QUESTIONS.filter(q => q.id !== question.id));
    const picked = distractors.slice(0, 3).map(q => ({ id: q.id, text: q.summary }));
    const options = [{ id: question.id, text: question.summary, correct: true }, ...picked.map(item => ({ ...item, correct: false }))];
    return shuffle(options);
  }

  function startQuiz(mode, groupId = null, ids = null) {
    let pool = ids ? ids.map(getQuestion).filter(Boolean) : groupId ? groupQuestions(groupId) : QUESTIONS.slice();
    if (!pool.length) {
      showToast('Пока нет вопросов для этого теста.');
      return;
    }
    if (mode === 'quick') pool = shuffle(pool).slice(0, 10);
    if (mode === 'exam') pool = shuffle(pool).slice(0, 20);
    if (mode === 'single') pool = pool.slice(0, 1);
    if (mode === 'retry') pool = shuffle(pool);
    activeQuiz = {
      mode,
      groupId,
      questions: pool,
      index: 0,
      answers: {},
      options: buildOptions(pool[0]),
      submitted: false
    };
    location.hash = 'quiz';
    renderQuiz();
  }

  function quizTitle() {
    if (!activeQuiz) return 'Тестирование';
    if (activeQuiz.mode === 'exam') return 'Полный экзамен';
    if (activeQuiz.mode === 'admission') return 'Допуск';
    if (activeQuiz.mode === 'quick') return 'Быстрая тренировка';
    if (activeQuiz.mode === 'retry') return 'Повтор ошибок';
    if (activeQuiz.mode === 'single') return 'Проверка одной темы';
    const group = getGroup(activeQuiz.groupId);
    return group ? `Тест: ${group.title}` : 'Тест по разделу';
  }

  function renderQuiz() {
    if (!activeQuiz) return renderTests();
    updateNav('tests');
    setBreadcrumb([{ label: 'Главная', href: '#home' }, { label: 'Тесты', href: '#tests' }, { label: quizTitle() }]);
    const q = activeQuiz.questions[activeQuiz.index];
    const selectedId = activeQuiz.answers[q.id] || null;
    const selectedOption = activeQuiz.options.find(option => option.id === selectedId);
    const isExam = activeQuiz.mode === 'exam';
    const feedbackVisible = !isExam && !!selectedId;
    const progress = Math.round((activeQuiz.index / activeQuiz.questions.length) * 100);
    const optionLetters = ['A', 'B', 'C', 'D'];
    main.innerHTML = `
      <div class="quiz-shell">
        <div class="quiz-top"><strong>${escapeHTML(quizTitle())}</strong><span>Вопрос ${activeQuiz.index + 1} из ${activeQuiz.questions.length}</span></div>
        <div class="quiz-progress"><i style="width:${progress}%"></i></div>
        <div class="quiz-content">
          <div class="quiz-kicker">${escapeHTML(q.id)} · ${escapeHTML(q.groupTitle)}</div>
          <h1 class="quiz-question">${escapeHTML(q.title)}</h1>
          <div class="quiz-options">
            ${activeQuiz.options.map((option, index) => {
              let cls = 'quiz-option';
              if (selectedId === option.id) cls += ' selected';
              if (feedbackVisible && option.correct) cls += ' correct';
              if (feedbackVisible && selectedId === option.id && !option.correct) cls += ' wrong';
              return `<button class="${cls}" data-action="select-answer" data-option="${escapeHTML(option.id)}" ${selectedId ? 'disabled' : ''}><span class="option-letter">${optionLetters[index]}</span><span>${escapeHTML(option.text)}</span></button>`;
            }).join('')}
          </div>
          ${feedbackVisible ? `<div class="quiz-feedback ${selectedOption && selectedOption.correct ? 'good' : 'bad'}"><strong>${selectedOption && selectedOption.correct ? 'Верно.' : 'Пока нет.'}</strong> ${escapeHTML(q.answer)}</div>` : ''}
          <div class="quiz-controls"><span class="topic-item-meta">${isExam ? 'Ответы проверяются в конце экзамена.' : selectedId ? 'Ответ сохранён.' : 'Выбери один вариант ответа.'}</span>
            ${feedbackVisible ? `<button class="button" data-action="next-question">${activeQuiz.index + 1 === activeQuiz.questions.length ? 'Завершить' : 'Следующий вопрос →'}</button>` : `<button class="button" data-action="${isExam ? 'exam-next' : 'skip-question'}" ${!selectedId ? 'disabled' : ''}>${activeQuiz.index + 1 === activeQuiz.questions.length ? 'Завершить' : 'Далее →'}</button>`}
          </div>
        </div>
      </div>
      <div class="thread-actions"><a class="button secondary" href="#tests" data-action="exit-quiz">Выйти из теста</a></div>`;
  }

  function selectAnswer(optionId) {
    if (!activeQuiz) return;
    const q = activeQuiz.questions[activeQuiz.index];
    if (activeQuiz.answers[q.id]) return;
    activeQuiz.answers[q.id] = optionId;
    renderQuiz();
  }

  function advanceQuiz() {
    if (!activeQuiz) return;
    if (activeQuiz.index >= activeQuiz.questions.length - 1) return finishQuiz();
    activeQuiz.index += 1;
    activeQuiz.options = buildOptions(activeQuiz.questions[activeQuiz.index]);
    renderQuiz();
  }

  function finishQuiz() {
    if (!activeQuiz) return;
    const questions = activeQuiz.questions;
    let correct = 0;
    const wrongIds = [];
    const answerDetails = [];
    questions.forEach(q => {
      const options = activeQuiz.optionsForResult && activeQuiz.optionsForResult[q.id];
      // Each answer key is the question's own ID; the options are rebuilt from the same deterministic source.
      const selected = activeQuiz.answers[q.id] || null;
      if (selected === q.id) correct += 1;
      else wrongIds.push(q.id);
      answerDetails.push({ id: q.id, selected, correct: selected === q.id });
    });
    const total = questions.length;
    const percent = Math.round(correct / total * 100);
    const attempt = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: quizTitle(),
      mode: activeQuiz.mode,
      date: new Date().toISOString(),
      correct,
      total,
      percent,
      wrongIds,
      answers: answerDetails
    };
    state.attempts.unshift(attempt);
    state.attempts = state.attempts.slice(0, 30);
    state.lastWrongIds = wrongIds;
    saveState();
    lastQuizResult = { attempt, questions: questions.slice(), answers: { ...activeQuiz.answers } };
    activeQuiz = null;
    renderQuizResult(lastQuizResult);
  }

  function renderQuizResult(result) {
    updateNav('tests');
    setBreadcrumb([{ label: 'Главная', href: '#home' }, { label: 'Тесты', href: '#tests' }, { label: 'Результат' }]);
    const { attempt, questions, answers } = result;
    const message = attempt.percent >= 90 ? 'Отличная подготовка' : attempt.percent >= 70 ? 'Хороший результат' : attempt.percent >= 50 ? 'Есть база, но нужно повторить' : 'Нужно вернуться к материалу';
    const review = questions.filter(q => answers[q.id] !== q.id);
    main.innerHTML = `
      <section class="quiz-shell"><div class="quiz-top"><strong>Результат тестирования</strong><span>${escapeHTML(attempt.title)}</span></div>
        <div class="quiz-result"><h2>${message}</h2><div class="quiz-result-score">${attempt.percent}%</div><p>Правильных ответов: <strong>${attempt.correct} из ${attempt.total}</strong></p><p>Ошибок: <strong>${attempt.total - attempt.correct}</strong> · Дата: ${escapeHTML(formatDate(new Date(attempt.date)))}</p>
          <div class="quick-actions" style="justify-content:center"><button class="button" data-action="retake-same">Пройти ещё раз</button><button class="button secondary" data-action="start-retry" ${review.length ? '' : 'disabled'}>Повторить ошибки (${review.length})</button><a class="button secondary" href="#tests">К списку тестов</a></div>
        </div>
      </section>
      <section class="panel"><h2 class="panel-heading">Разбор ответов <small>${review.length ? 'Вопросы для повторения' : 'Все ответы верны'}</small></h2><div class="panel-body">
        ${questions.map(q => {
          const selected = answers[q.id];
          const ok = selected === q.id;
          const picked = q.summary;
          return `<div class="review-item"><strong>${ok ? '✓' : '✕'} ${escapeHTML(q.id)} · ${escapeHTML(q.title)}</strong><p><b>${ok ? 'Твой ответ:' : 'Правильный ответ:'}</b> ${escapeHTML(q.summary)}</p>${!ok ? `<p><b>Твой выбор:</b> ${selected ? escapeHTML((QUESTIONS.find(item => item.id === selected) || {}).summary || 'Ответ не выбран') : 'Ответ не выбран'}</p>` : ''}<p>${escapeHTML(q.answer)}</p><p><a href="#thread/${q.id}">Открыть тему на форуме →</a></p></div>`;
        }).join('')}
      </div></section>`;
  }

  function renderProgress() {
    updateNav('progress');
    setBreadcrumb([{ label: 'Главная', href: '#home' }, { label: 'Мой прогресс' }]);
    const learned = state.learned.length;
    const best = state.attempts.reduce((max, attempt) => Math.max(max, attempt.percent || 0), 0);
    const avg = state.attempts.length ? Math.round(state.attempts.reduce((sum, attempt) => sum + attempt.percent, 0) / state.attempts.length) : 0;
    main.innerHTML = `
      <section class="welcome-box"><h1>Мой прогресс</h1><p>Отметки изучения и результаты тестов привязаны к твоей учётной записи и синхронизируются с сервером.</p></section>
      <div class="progress-summary"><div class="stat-box"><strong>${learned}/96</strong><span>изучено тем</span></div><div class="stat-box"><strong>${best ? best + '%' : '—'}</strong><span>лучший тест</span></div><div class="stat-box"><strong>${avg ? avg + '%' : '—'}</strong><span>средний результат</span></div></div>
      <section class="panel"><h2 class="panel-heading">Прогресс по разделам <small>Отмечай темы после изучения</small></h2><div class="panel-body" style="padding:0"><table class="progress-table"><thead><tr><th>Раздел</th><th>Изучено</th><th>Всего</th><th>Прогресс</th></tr></thead><tbody>${GROUPS.map(group => { const qs = groupQuestions(group.id); const done = qs.filter(q => isLearned(q.id)).length; return `<tr><td><a href="#section/${group.id}">${escapeHTML(group.title)}</a></td><td>${done}</td><td>${qs.length}</td><td><span class="status-pill ${done === qs.length ? 'done' : ''}">${Math.round(done / qs.length * 100)}%</span></td></tr>`; }).join('')}</tbody></table></div></section>
      <section class="panel"><h2 class="panel-heading">История тестирования <small>${state.attempts.length} попыток</small></h2><div class="panel-body" style="padding:0">
        ${state.attempts.length ? `<table class="progress-table"><thead><tr><th>Тест</th><th>Дата</th><th>Результат</th><th>Ошибки</th></tr></thead><tbody>${state.attempts.map(attempt => `<tr><td>${escapeHTML(attempt.title)}</td><td>${escapeHTML(formatDate(new Date(attempt.date)))}</td><td><strong>${attempt.percent}%</strong> (${attempt.correct}/${attempt.total})</td><td>${attempt.wrongIds.length}</td></tr>`).join('')}</tbody></table>` : '<div class="history-empty">Пока нет попыток. Перейди в раздел «Тесты» и пройди первую тренировку.</div>'}
      </div></section>
      <div class="thread-actions"><button class="button secondary" data-action="reset-progress">Сбросить весь прогресс</button><a class="button" href="#tests">Перейти к тестам</a></div>`;
  }

  function renderAbout() {
    updateNav('about');
    setBreadcrumb([{ label: 'Главная', href: '#home' }, { label: 'О проекте' }]);
    main.innerHTML = `
      <section class="welcome-box"><h1>О Forge Board</h1><p>Это личная учебная площадка для подготовки к теоретическому экзамену по Forge Engine. Она не заменяет исходный документ, а превращает его в удобную базу тем и тестов.</p></section>
      <section class="panel"><h2 class="panel-heading">Состав учебной базы</h2><div class="panel-body">
        <ul style="margin:0;padding-left:20px;color:#5d7181;line-height:1.9"><li>24 вопроса допуска и 72 основных вопроса в восьми разделах.</li><li>Каждая тема содержит исходный вопрос и подробное объяснение.</li><li>Доступны тренировки, тест допуска, тесты по разделам и итоговый экзамен.</li><li>Прогресс и история попыток синхронизируются с учётной записью через сервер.</li></ul>
        <p class="answer-note" style="margin-top:12px">Важно: тестовые варианты сформированы из кратких выдержек ответов из документа. Если вопрос спорный или непонятный, открывай форумную тему и сверяйся с полным объяснением. Содержание не является независимой технической проверкой Forge Engine.</p>
      </div></section>
      <section class="panel"><h2 class="panel-heading">Источник</h2><div class="panel-body"><p><strong>${escapeHTML(DATA.source.title)}</strong></p><p>${escapeHTML(DATA.source.edition)}</p><p>Материал перенесён из загруженного файла «ответы.docx». Полные объяснения сохранены в исходной формулировке.</p></div></section>`;
  }

  function renderSearch() {
    updateNav('forum');
    setBreadcrumb([{ label: 'Главная', href: '#home' }, { label: 'Поиск' }]);
    const unlearnedOnly = currentSearch === '__UNLEARNED__';
    const query = currentSearch.trim().toLocaleLowerCase('ru');
    const found = unlearnedOnly ? QUESTIONS.filter(q => !isLearned(q.id)) : query ? QUESTIONS.filter(q => `${q.id} ${q.title} ${q.answer} ${q.groupTitle}`.toLocaleLowerCase('ru').includes(query)) : [];
    const heading = unlearnedOnly ? 'Неизученные темы' : 'Поиск по учебной базе';
    const queryLabel = unlearnedOnly ? 'все темы без отметки «изучено»' : (currentSearch || 'не задан');
    main.innerHTML = `
      <section class="welcome-box"><h1>${heading}</h1><p>Запрос: <strong>${escapeHTML(queryLabel)}</strong> · Найдено: <strong>${found.length}</strong></p></section>
      <section class="topic-list"><div class="topic-list-head"><span>Результаты поиска</span><span>${found.length} тем</span></div>
      ${found.length ? found.map(q => `<a class="topic-item" href="#thread/${q.id}"><span class="topic-icon ${isLearned(q.id) ? 'done' : ''}">${isLearned(q.id) ? '✓' : 'T'}</span><span><span class="topic-item-title">${escapeHTML(q.id)} · ${escapeHTML(q.title)}</span><span class="topic-item-meta">${escapeHTML(q.groupTitle)} · ${isLearned(q.id) ? 'Изучено' : 'Не изучено'}</span></span><span class="topic-item-last"><strong>Открыть тему</strong>Просмотр ответа</span></a>`).join('') : '<div class="empty-state">Ничего не найдено. Попробуй другое слово или термин.</div>'}
      </section>`;
  }

  function renderRoute() {
    const route = location.hash.replace(/^#/, '') || 'home';
    if (route === 'home') return renderHome();
    if (route === 'forum') return renderForum();
    if (route === 'tests') return renderTests();
    if (route === 'progress') return renderProgress();
    if (route === 'about') return renderAbout();
    if (route === 'quiz') return activeQuiz ? renderQuiz() : lastQuizResult ? renderQuizResult(lastQuizResult) : renderTests();
    if (route === 'search') return renderSearch();
    if (route.startsWith('section/')) return renderSection(route.split('/')[1]);
    if (route.startsWith('thread/')) return renderThread(decodeURIComponent(route.split('/')[1]));
    return renderHome();
  }

  document.addEventListener('click', event => {
    const actionNode = event.target.closest('[data-action]');
    if (!actionNode) return;
    const action = actionNode.dataset.action;
    if (action === 'toggle-learned') {
      const id = actionNode.dataset.id;
      if (isLearned(id)) state.learned = state.learned.filter(item => item !== id);
      else state.learned.push(id);
      saveState(); renderThread(id); showToast(isLearned(id) ? 'Тема отмечена как изученная.' : 'Отметка снята.');
    } else if (action === 'start-quick') startQuiz('quick');
    else if (action === 'start-exam') startQuiz('exam');
    else if (action === 'start-admission') startQuiz('admission', 'admission');
    else if (action === 'start-section') startQuiz('section', actionNode.dataset.group);
    else if (action === 'start-single') startQuiz('single', null, [actionNode.dataset.id]);
    else if (action === 'start-retry') {
      if (!state.lastWrongIds.length) showToast('В последней попытке ошибок нет.');
      else startQuiz('retry', null, state.lastWrongIds);
    } else if (action === 'select-answer') selectAnswer(actionNode.dataset.option);
    else if (action === 'next-question' || action === 'exam-next') advanceQuiz();
    else if (action === 'skip-question') showToast('Сначала выбери вариант ответа.');
    else if (action === 'exit-quiz') { activeQuiz = null; location.hash = 'tests'; }
    else if (action === 'retake-same') {
      if (lastQuizResult) startQuiz(lastQuizResult.attempt.mode, lastQuizResult.attempt.mode === 'section' ? lastQuizResult.questions[0].group : null, lastQuizResult.questions.map(q => q.id));
    } else if (action === 'reset-progress') {
      if (window.confirm('Сбросить отметки изучения и всю историю тестов на этом устройстве?')) {
        state.learned = []; state.attempts = []; state.lastWrongIds = []; saveState(); renderProgress(); showToast('Прогресс сброшен.');
      }
    } else if (action === 'unlearned') {
      currentSearch = '';
      location.hash = 'search';
      setTimeout(() => { currentSearch = '__UNLEARNED__'; renderSearch(); }, 0);
    }
  });

  document.getElementById('searchForm').addEventListener('submit', event => {
    event.preventDefault();
    currentSearch = document.getElementById('globalSearch').value.trim();
    location.hash = 'search';
    renderSearch();
  });

  document.getElementById('headerDate').textContent = formatDate();
  window.addEventListener('hashchange', () => {
    if (currentUser) renderRoute();
  });
  updateSidebar();
  window.ForgeAuth.start(enterPortal, leavePortal);
})();
