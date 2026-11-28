/* Zaker — application shell.
 * Views: Library (notes in), Study (spaced repetition), Quiz, Progress (coach,
 * mastery, plan, settings). State lives in localStorage; nothing is uploaded.
 */
(function () {
  'use strict';

  var NLP = window.ZakerNLP;
  var SRS = window.ZakerSRS;
  var STORE_KEY = 'zaker.v1';

  var SAMPLE_EN = [
    'Photosynthesis is the process plants use to turn light energy into chemical energy.',
    'Chlorophyll is the green pigment inside chloroplasts that absorbs light, mostly in the blue and red parts of the spectrum.',
    'The light-dependent reactions happen in the thylakoid membranes and split water molecules to release oxygen.',
    'The Calvin cycle uses carbon dioxide and the energy carried by ATP and NADPH to build glucose.',
    'Stomata are small pores on the leaf surface that let carbon dioxide in and oxygen out.',
    'Limiting factors such as light intensity, carbon dioxide concentration and temperature control the rate of photosynthesis.',
    'Cellular respiration is the opposite set of reactions: it breaks glucose down to release energy in the form of ATP.',
    'Mitochondria are the organelles where most respiration happens.'
  ].join(' ');

  var SAMPLE_AR = [
    'الإعلام هو وسيلة نقل المعلومات والأفكار إلى الجمهور.',
    'الرسالة هي المحتوى الذي يقدمه الإعلام للمتلقي.',
    'المرسل هو المصدر الذي ينتج الرسالة ويحدد هدفها.',
    'المستقبل هو الجمهور الذي يتعرض للرسالة ويتفاعل معها.',
    'الوسيلة هي القناة التي تنتقل عبرها الرسالة مثل الصحافة والإذاعة والتلفزيون.',
    'التغذية الراجعة هي رد فعل الجمهور على الرسالة.',
    'الرأي العام هو مجموعة الأفكار السائدة بين الناس حول موضوع معين.',
    'الاتصال الجماهيري هو عملية توصيل رسالة إلى عدد كبير من الناس في وقت واحد.'
  ].join(' ');

  var state = load();
  var session = { queue: [], index: 0, revealed: false, right: 0, wrong: 0 };
  var quiz = { questions: [], index: 0, answered: 0, right: 0 };

  /* ---------------- state ---------------- */
  function blankState() {
    return {
      v: 1,
      notebooks: [],
      activeId: null,
      settings: { examDate: '', dailyMinutes: 30, apiBase: '', apiModel: '', apiKey: '' },
      streak: { last: null, count: 0 }
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return blankState();
      var s = JSON.parse(raw);
      var base = blankState();
      s.settings = Object.assign(base.settings, s.settings || {});
      s.streak = s.streak || base.streak;
      s.notebooks = s.notebooks || [];
      return s;
    } catch (e) { return blankState(); }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }
  function uid() { return 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function activeNotebook() {
    return state.notebooks.filter(function (n) { return n.id === state.activeId; })[0] || null;
  }
  function allCards(nb) {
    if (!nb) return [];
    var out = [];
    nb.concepts.forEach(function (c) { (c.cards || []).forEach(function (k) { out.push(k); }); });
    return out;
  }
  function dueCards(nb) {
    return allCards(nb).filter(function (c) { return SRS.isDue(c); })
      .sort(function (a, b) { return (a.due || 0) - (b.due || 0); });
  }
  function overallMastery(nb) {
    if (!nb || !nb.concepts.length) return 0;
    var s = 0;
    nb.concepts.forEach(function (c) { s += SRS.conceptMastery(c); });
    return Math.round(s / nb.concepts.length);
  }

  /* ---------------- dom helpers ---------------- */
  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function fmtDate(ts) {
    return new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  /* ---------------- routing ---------------- */
  function show(view) {
    $$('.view').forEach(function (v) { v.classList.remove('active'); });
    var target = $('#view-' + view);
    if (target) target.classList.add('active');
    $$('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.view === view); });
    if (view === 'study') renderStudy();
    if (view === 'quiz') renderQuiz();
    if (view === 'progress') renderProgress();
    if (view === 'library') renderLibrary();
    document.body.dataset.view = view;
  }

  /* ---------------- library ---------------- */
  function renderLibrary() {
    var list = $('#notebookList');
    list.innerHTML = '';
    if (!state.notebooks.length) {
      var li = el('li', 'empty-row');
      li.textContent = 'No notebooks yet';
      li.style.color = 'var(--muted)';
      li.style.fontSize = '.82rem';
      list.appendChild(li);
    }
    state.notebooks.forEach(function (nb) {
      var li = el('li');
      if (nb.id === state.activeId) li.className = 'active';
      var name = el('span', null, nb.name);
      var meta = el('small', null, nb.concepts.length + ' concepts');
      li.appendChild(name); li.appendChild(meta);
      li.onclick = function () { state.activeId = nb.id; save(); renderLibrary(); loadNotebookIntoForm(); show('study'); };
      list.appendChild(li);
    });

    var nb = activeNotebook();
    if (nb) {
      $('#libraryTitle').textContent = 'Notes — ' + nb.name;
      $('#notesInput').value = nb.text || '';
      $('#notebookName').value = nb.name || '';
      $('#notesStats').textContent = NLP.wordCount(nb.text || '') + ' words · ' + nb.concepts.length + ' concepts';
    } else {
      $('#libraryTitle').textContent = 'Add your notes';
      $('#notesStats').textContent = NLP.wordCount($('#notesInput').value || '') + ' words';
    }
    updateChips();
  }

  function loadNotebookIntoForm() {
    var nb = activeNotebook();
    if (!nb) return;
    $('#notesInput').value = nb.text || '';
    $('#notebookName').value = nb.name || '';
    $('#notesStats').textContent = NLP.wordCount(nb.text || '') + ' words · ' + nb.concepts.length + ' concepts';
  }

  function generate() {
    var text = $('#notesInput').value.trim();
    var name = $('#notebookName').value.trim() || 'Untitled subject';
    if (NLP.wordCount(text) < 25) {
      $('#generateNote').textContent = 'Add a bit more text — about 25 words is the minimum for a useful study kit.';
      return;
    }
    var res = NLP.extractConcepts(text, { maxConcepts: 14 });
    if (!res.concepts.length) {
      $('#generateNote').textContent = 'Could not find key concepts in this text. Try notes with full sentences.';
      return;
    }
    var items = NLP.buildItems(res.concepts);
    var now = Date.now();
    var concepts = res.concepts.map(function (c) {
      var cards = items.filter(function (i) { return i.conceptKey === c.key; })
        .map(function (i) { return SRS.newCard(i, now); });
      return {
        key: c.key, norm: c.key, term: c.term, score: c.score, count: c.count,
        defSentence: c.defSentence, sentences: (c.sentences || []).slice(0, 3),
        cards: cards
      };
    });

    var existing = activeNotebook();
    if (existing) {
      existing.name = name; existing.text = text; existing.concepts = concepts; existing.updatedAt = now;
    } else {
      var nb = { id: uid(), name: name, text: text, concepts: concepts, createdAt: now, updatedAt: now };
      state.notebooks.unshift(nb);
      state.activeId = nb.id;
    }
    save();
    $('#generateNote').textContent = 'Built ' + concepts.length + ' concepts and ' + items.length + ' cards. Starting your first session…';
    toast('Study kit ready — ' + concepts.length + ' concepts');
    renderLibrary();
    startSession();
    show('study');
  }

  /* ---------------- study ---------------- */
  function startSession() {
    var nb = activeNotebook();
    if (!nb) { session.queue = []; return; }
    var due = dueCards(nb);
    session.queue = due.length ? due : allCards(nb).slice(0, 12);
    session.index = 0; session.revealed = false; session.right = 0; session.wrong = 0;
  }

  function renderStudy() {
    var nb = activeNotebook();
    var host = $('#cardHost');
    host.innerHTML = '';
    $('#ratingRow').hidden = true;
    if (!nb) {
      host.appendChild(el('div', 'empty', 'No notebook yet. Add your notes in Library, then come back.'));
      $('#studyCounter').textContent = '0 / 0';
      $('#studyProgress').style.width = '0%';
      return;
    }
    if (!session.queue.length) startSession();
    var card = session.queue[session.index];
    var total = session.queue.length;
    $('#studyCounter').textContent = (Math.min(session.index + 1, total)) + ' / ' + total;
    $('#studyProgress').style.width = (total ? Math.round((session.index / total) * 100) : 0) + '%';

    if (!card) {
      host.appendChild(el('div', 'empty', 'Session complete. ' + session.right + ' correct, ' + session.wrong + ' to review.\nYour next cards are scheduled — check Progress for the plan.'));
      $('#studyCounter').textContent = total + ' / ' + total;
      $('#studyProgress').style.width = '100%';
      return;
    }

    var wrap = el('div', 'flashcard');
    var tag = el('div', 'tag', card.type === 'cloze' ? 'Fill the blank · ' + nb.name : 'Recall · ' + nb.name);
    var front = el('div', 'front');
    front.setAttribute('dir', 'auto');
    front.textContent = card.front;
    wrap.appendChild(tag);
    wrap.appendChild(front);

    if (session.revealed) {
      var back = el('div', 'back');
      back.setAttribute('dir', 'auto');
      var term = el('div', 'term', card.back);
      back.appendChild(term);
      if (card.context && card.context !== card.back) {
        var ctx = el('div', null, card.context);
        ctx.style.color = 'var(--muted)';
        ctx.style.fontSize = '.9rem';
        ctx.style.marginTop = '8px';
        back.appendChild(ctx);
      }
      wrap.appendChild(back);
      var meta = el('div', 'meta', 'ease ' + card.ease.toFixed(2) + ' · next in ' + SRS.intervalLabel(card) + ' after you rate it');
      wrap.appendChild(meta);
    } else {
      var hint = el('div', 'meta', 'Hint: ' + card.hint + '  ·  click or press space to reveal');
      hint.setAttribute('dir', 'auto');
      wrap.appendChild(hint);
    }

    wrap.onclick = function () { if (!session.revealed) { session.revealed = true; renderStudy(); } };
    host.appendChild(wrap);
    if (session.revealed) $('#ratingRow').hidden = false;
  }

  function rateCard(rating) {
    var card = session.queue[session.index];
    if (!card) return;
    SRS.rate(card, rating);
    if (rating === 'again') session.wrong++; else session.right++;
    session.index++;
    session.revealed = false;
    touchStreak();
    save();
    renderStudy();
    updateChips();
  }

  function touchStreak() {
    var today = SRS.startOfDay(Date.now());
    if (state.streak.last === today) return;
    var yesterday = today - 86400000;
    state.streak.count = state.streak.last === yesterday ? state.streak.count + 1 : 1;
    state.streak.last = today;
  }

  /* ---------------- quiz ---------------- */
  function renderQuiz() {
    var nb = activeNotebook();
    var host = $('#quizHost');
    host.innerHTML = '';
    if (!nb) {
      host.appendChild(el('div', 'empty', 'Build a notebook first — the quiz is generated from your own notes.'));
      $('#quizCounter').textContent = '0 / 0';
      return;
    }
    if (!quiz.questions.length) startQuiz();
    var q = quiz.questions[quiz.index];
    $('#quizCounter').textContent = Math.min(quiz.index + 1, quiz.questions.length) + ' / ' + quiz.questions.length;
    if (!q) {
      var done = el('div', 'empty', 'Quiz finished: ' + quiz.right + ' / ' + quiz.questions.length + ' correct. Weak concepts were pushed back into tomorrow\u2019s plan.');
      var again = el('button', 'btn primary', 'New quiz');
      again.style.marginTop = '14px';
      again.onclick = function () { quiz.questions = []; startQuiz(); renderQuiz(); };
      var box = el('div');
      box.style.textAlign = 'center';
      box.appendChild(done); box.appendChild(again);
      host.appendChild(box);
      return;
    }
    var qtext = el('div', 'quiz-q');
    qtext.setAttribute('dir', 'auto');
    qtext.textContent = q.question + ' ';
    var sent = el('div');
    sent.setAttribute('dir', 'auto');
    sent.style.color = 'var(--accent2)';
    sent.style.marginTop = '8px';
    sent.textContent = '\u201C' + q.sentence + '\u201D';
    qtext.appendChild(sent);
    host.appendChild(qtext);

    var opts = el('div', 'quiz-opts');
    q.options.forEach(function (o) {
      var b = el('button', 'quiz-opt', o);
      b.setAttribute('dir', 'auto');
      b.onclick = function () {
        if (q.answered) return;
        q.answered = true;
        var right = o === q.answer;
        if (right) { b.classList.add('correct'); quiz.right++; }
        else {
          b.classList.add('wrong');
          $$('.quiz-opt').forEach(function (x) { if (x.textContent === q.answer) x.classList.add('correct'); });
        }
        $$('.quiz-opt').forEach(function (x) { x.disabled = true; });
        var c = nb.concepts.filter(function (k) { return k.norm === q.conceptKey; })[0];
        if (c) {
          c.cards.forEach(function (k) { SRS.rate(k, right ? 'good' : 'again'); });
          save();
        }
        touchStreak(); updateChips();
        var next = el('button', 'btn primary', quiz.index + 1 < quiz.questions.length ? 'Next question' : 'See result');
        next.style.marginTop = '16px';
        next.onclick = function () { quiz.index++; renderQuiz(); };
        host.appendChild(next);
      };
      opts.appendChild(b);
    });
    host.appendChild(opts);
  }

  function startQuiz() {
    var nb = activeNotebook();
    quiz = { questions: [], index: 0, answered: 0, right: 0 };
    if (!nb) return;
    var ranked = nb.concepts.slice().sort(function (a, b) { return SRS.conceptMastery(a) - SRS.conceptMastery(b); });
    var picks = ranked.slice(0, 6);
    picks.forEach(function (c) {
      var q = NLP.makeQuestion(c, nb.concepts);
      if (q) quiz.questions.push(q);
    });
  }

  /* ---------------- progress ---------------- */
  function renderProgress() {
    var nb = activeNotebook();
    var cards = allCards(nb);
    var due = SRS.dueCount(cards);
    $('#statConcepts').textContent = nb ? nb.concepts.length : 0;
    $('#statCards').textContent = cards.length;
    $('#statDue').textContent = due;
    $('#statMastery').textContent = overallMastery(nb) + '%';
    $('#chipStreak').innerHTML = 'streak <b>' + state.streak.count + '</b>';
    $('#chipDue').textContent = due + ' due';
    $('#examDate').value = state.settings.examDate || '';
    $('#dailyMinutes').value = state.settings.dailyMinutes || 30;
    $('#apiBase').value = state.settings.apiBase || '';
    $('#apiModel').value = state.settings.apiModel || '';
    $('#apiKey').value = state.settings.apiKey || '';

    // coach
    var coach = $('#coachText');
    coach.innerHTML = '';
    if (!nb) {
      coach.textContent = 'Add a notebook and I will start tracking what you know, what is fading and what to study next.';
    } else {
      var ranked = nb.concepts.slice().sort(function (a, b) { return SRS.conceptMastery(b) - SRS.conceptMastery(a); });
      var strong = ranked.slice(0, 2).map(function (c) { return c.term; });
      var weak = ranked.slice(-2).reverse().map(function (c) { return c.term; });
      var lines = [];
      lines.push('You are studying <b>' + escapeHtml(nb.name) + '</b> with ' + nb.concepts.length + ' concepts and ' + cards.length + ' cards.');
      lines.push('Strongest right now: <b>' + strong.map(escapeHtml).join('</b>, <b>') + '</b>. Weakest: <b>' + weak.map(escapeHtml).join('</b>, <b>') + '</b>.');
      lines.push(due + ' cards are due now, and overall mastery is <b>' + overallMastery(nb) + '%</b>.');
      if (state.settings.examDate) {
        var daysLeft = Math.max(0, Math.round((new Date(state.settings.examDate + 'T23:59:00') - Date.now()) / 86400000));
        lines.push('Exam in <b>' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + '</b> at ' + state.settings.dailyMinutes + ' minutes a day.');
      } else {
        lines.push('Set an exam date below and I will spread these concepts across the days you have.');
      }
      coach.innerHTML = lines.map(function (l) { return '<p style="margin:0 0 8px">' + l + '</p>'; }).join('');
    }

    // mastery list
    var list = $('#masteryList');
    list.innerHTML = '';
    if (nb) {
      var sorted = nb.concepts.slice().sort(function (a, b) { return SRS.conceptMastery(a) - SRS.conceptMastery(b); });
      sorted.forEach(function (c) {
        var m = SRS.conceptMastery(c);
        var row = el('div', 'mastery-row');
        var term = el('div', 'term', c.term);
        term.setAttribute('dir', 'auto');
        term.title = c.term;
        var bar = el('div', 'bar');
        var fill = el('i');
        fill.style.width = Math.max(3, m) + '%';
        bar.appendChild(fill);
        var pct = el('div', 'pct', m + '%');
        row.appendChild(term); row.appendChild(bar); row.appendChild(pct);
        list.appendChild(row);
      });
    }

    renderPlan();
  }

  function renderPlan() {
    var nb = activeNotebook();
    var host = $('#planHost');
    host.innerHTML = '';
    if (!nb) { $('#planPill').textContent = '—'; return; }
    var plan = SRS.buildPlan(nb.concepts, state.settings.examDate, state.settings.dailyMinutes);
    $('#planPill').textContent = plan.rows.length + ' days · ' + (plan.perDay || 0) + ' concepts/day';
    var today = SRS.startOfDay(Date.now());
    plan.rows.forEach(function (r) {
      var row = el('div', 'plan-day' + (r.date === today ? ' today' : ''));
      var when = el('b', null, fmtDate(r.date));
      var body = el('span');
      body.setAttribute('dir', 'auto');
      body.textContent = (r.kind === 'review' ? 'Review + quiz · ' : 'Learn · ') + r.minutes + ' min · ' + r.terms.join(' · ');
      row.appendChild(when); row.appendChild(body);
      host.appendChild(row);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function updateChips() {
    var nb = activeNotebook();
    var due = SRS.dueCount(allCards(nb));
    $('#chipDue').textContent = due + ' due';
    $('#chipStreak').innerHTML = 'streak <b>' + (state.streak.count || 0) + '</b>';
  }

  /* ---------------- optional generative explanation ---------------- */
  function explain() {
    var card = session.queue[session.index];
    if (!card) { toast('Nothing to explain yet'); return; }
    var s = state.settings;
    if (!s.apiKey || !s.apiBase) {
      var local = 'From your notes: ' + (card.context || card.back) +
        ' In short, “' + card.back + '” is the term your notes use here — say it out loud in your own words, then check the sentence again.';
      toast('Local explanation (no key set)');
      showExplanation(local);
      return;
    }
    toast('Asking your model…');
    var url = s.apiBase.replace(/\/+$/, '') + '/chat/completions';
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.apiKey },
      body: JSON.stringify({
        model: s.apiModel || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'You are a patient tutor. Explain in 3 short sentences, in the same language as the notes.' },
          { role: 'user', content: 'Term: ' + card.back + '\nNotes: ' + (card.context || card.front) }
        ]
      })
    }).then(function (r) { return r.json(); })
      .then(function (d) {
        var txt = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
        showExplanation(txt || 'The model returned no text.');
      })
      .catch(function () { showExplanation('Could not reach the model endpoint. Your notes are still here: ' + (card.context || card.back)); });
  }

  function showExplanation(text) {
    var host = $('#cardHost');
    var box = el('div', 'flashcard');
    var tag = el('div', 'tag', 'Explanation');
    var body = el('div', 'front');
    body.style.fontSize = '1rem';
    body.setAttribute('dir', 'auto');
    body.textContent = text;
    box.appendChild(tag); box.appendChild(body);
    host.innerHTML = '';
    host.appendChild(box);
    $('#ratingRow').hidden = false;
  }

  /* ---------------- settings ---------------- */
  function saveSettings() {
    state.settings.examDate = $('#examDate').value;
    state.settings.dailyMinutes = parseInt($('#dailyMinutes').value, 10) || 30;
    state.settings.apiBase = $('#apiBase').value.trim();
    state.settings.apiModel = $('#apiModel').value.trim();
    state.settings.apiKey = $('#apiKey').value.trim();
    save();
    renderProgress();
    toast('Settings saved');
  }

  /* ---------------- wiring ---------------- */
  function init() {
    $$('.tab').forEach(function (t) {
      t.onclick = function () { show(t.dataset.view); };
    });
    $('#btnNewNotebook').onclick = function () {
      state.activeId = null;
      $('#notesInput').value = '';
      $('#notebookName').value = '';
      $('#generateNote').textContent = '';
      renderLibrary();
      $('#notesInput').focus();
    };
    $('#notesInput').addEventListener('input', function () {
      $('#notesStats').textContent = NLP.wordCount($('#notesInput').value) + ' words';
    });
    $('#btnGenerate').onclick = generate;
    $('#btnSampleEn').onclick = function () { $('#notesInput').value = SAMPLE_EN; $('#notebookName').value = 'Biology — Cell Energy'; $('#notesStats').textContent = NLP.wordCount(SAMPLE_EN) + ' words'; };
    $('#btnSampleAr').onclick = function () { $('#notesInput').value = SAMPLE_AR; $('#notebookName').value = 'المعلومات والوسائط — الوحدة الأولى'; $('#notesStats').textContent = NLP.wordCount(SAMPLE_AR) + ' words'; };
    $('#fileInput').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        $('#notesInput').value = String(r.result);
        if (!$('#notebookName').value) $('#notebookName').value = f.name.replace(/\.(txt|md)$/i, '');
        $('#notesStats').textContent = NLP.wordCount(String(r.result)) + ' words';
      };
      r.readAsText(f);
    });
    $$('.btn.rate').forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); rateCard(b.dataset.rating); };
    });
    $('#btnExplain').onclick = explain;
    $('#btnPlan').onclick = function () { saveSettings(); renderPlan(); toast('Plan rebuilt'); };
    $('#btnSaveSettings').onclick = saveSettings;
    $('#btnExport').onclick = function () {
      var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'zaker-backup.json';
      a.click();
    };
    $('#btnReset').onclick = function () {
      if (!confirm('Delete every notebook and all progress in this browser?')) return;
      state = blankState(); save(); location.reload();
    };
    document.addEventListener('keydown', function (e) {
      if (document.body.dataset.view !== 'study') return;
      if (e.code === 'Space') { e.preventDefault(); if (!session.revealed) { session.revealed = true; renderStudy(); } }
      if (session.revealed) {
        var map = { Digit1: 'again', Digit2: 'hard', Digit3: 'good', Digit4: 'easy' };
        if (map[e.code]) rateCard(map[e.code]);
      }
    });
    $('#footVersion').textContent = 'v1.0 · ' + new Date().getFullYear();
    if (state.notebooks.length) state.activeId = state.activeId || state.notebooks[0].id;
    updateChips();
    show('library');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
