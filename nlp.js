/* Zaker — local NLP engine.
 * Runs entirely in the browser: no network calls, no API keys, no data leaving
 * the device. Pipeline: text -> sentences -> tokens (Arabic-aware normalisation
 * and light stemming) -> TF-IDF key-concept extraction over uni/bi/tri-grams ->
 * definition-sentence ranking -> cloze and multiple-choice item generation.
 */
(function (global) {
  'use strict';

  var AR_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

  var STOP_RAW = ('من في على الى عن مع هذا هذه ذلك تلك هؤلاء الذي التي الذين اللاتي ما لا لم لن هو هي هم هن أنا أنت أنتم نحن كان كانت يكون تكون قد لقد كل بعض غير بين بعد قبل حتى أو ثم كما أي أيضا لكن بل منذ حول دون عبر ضمن خلال عند لدى حيث إذا إن أنه أنها وهو وهي به بها له لها فيه فيها عليه عليها منه منها اليه إليه يا ايضا كذلك هناك هنا الان الآن جدا ذات ذو وهذا وهذه والتي والذي وكان وكانت ف ان او كانت يكون ' +
    'the a an and or of to in on for with as at by from is are was were be been being this that these those it its we you they he she them our your their not no nor but if then than so such can could should would may might must do does did done has have had into about over under between within without which who whom whose what when where why how all any both each few more most other some only own same too very just also there here one two three us me my mine i s t').split(/\s+/);

  var CUES = [' is ', ' are ', ' means ', ' refers to ', ' defined as ', ' known as ', ' called ', ' consists of ', ' describes ',
    ' هو ', ' هي ', ' يعني ', ' تعني ', ' تعريف ', ' عباره عن ', ' يعرف ', ' تعرف ', ' تتمثل ', ' يشير ', ' تشير '];

  var DEF_WORDS = Object.create(null);
  ('is are was were means refers describes defines called ' +
   'هو هي يعني تعني يعرف تعرف عباره عبارة يتمثل تشير يشير').split(' ').forEach(function (w) { DEF_WORDS[normalize(w)] = 1; });

  function stripMarks(w) {
    return w.replace(AR_MARKS, '')
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/\u0624/g, '\u0648')
      .replace(/\u0626/g, '\u064A');
  }

  function normalize(w) {
    return stripMarks(String(w).toLowerCase());
  }

  // grouping key: folds English plurals and the Arabic definite article so
  // "chloroplast" / "chloroplasts" and "الرسالة" / "رسالة" count as one concept
  function keyOf(norm) {
    var k = norm;
    if (/^[a-z0-9'_-]+$/.test(k)) {
      if (k.length > 4 && k.slice(-1) === 's' && k.slice(-2) !== 'ss') k = k.slice(0, -1);
    } else if (k.length > 4 && k.slice(0, 2) === '\u0627\u0644') {
      k = k.slice(2);
    } else if (k.length > 5 && k[0] === '\u0648' && k.slice(1, 3) === '\u0627\u0644') {
      k = k.slice(3);
    }
    return k;
  }

  var STOP = Object.create(null);
  STOP_RAW.forEach(function (w) { if (w) STOP[normalize(w)] = 1; });

  function isStop(norm) { return !!STOP[norm]; }

  var WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}\u2019'_-]*/gu;

  function tokenize(text) {
    var out = [];
    var m;
    WORD_RE.lastIndex = 0;
    while ((m = WORD_RE.exec(text)) !== null) {
      var raw = m[0];
      out.push({ raw: raw, norm: normalize(raw), start: m.index, end: m.index + raw.length });
    }
    return out;
  }

  function isNumber(n) { return /^[\d\u0660-\u0669]+$/.test(n); }

  function contentTokens(toks) {
    return toks.filter(function (t) {
      return t.norm.length > 1 && !isStop(t.norm) && !isNumber(t.norm);
    });
  }

  function splitSentences(text) {
    var sents = [];
    var buf = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '\n') {
        if (buf.trim()) sents.push(buf.trim());
        buf = '';
        continue;
      }
      buf += ch;
      if (ch === '.' || ch === '!' || ch === '?' || ch === '\u061F' || ch === '\u061B' || ch === ';') {
        var next = text[i + 1] || ' ';
        if (/\s/.test(next)) {
          if (buf.trim()) sents.push(buf.trim());
          buf = '';
        }
      }
    }
    if (buf.trim()) sents.push(buf.trim());
    return sents.filter(function (s) { return s.replace(/\s+/g, ' ').length > 2; });
  }

  function wordCount(text) { return (text.match(WORD_RE) || []).length; }

  /* ---- key concept extraction ------------------------------------------- */

  function extractConcepts(text, opts) {
    opts = opts || {};
    var maxConcepts = opts.maxConcepts || 14;
    var sents = splitSentences(text);
    if (!sents.length) return { concepts: [], sentences: sents };

    var N = sents.length;
    var tf = Object.create(null);
    var df = Object.create(null);
    var surface = Object.create(null);   // key -> {form, count}
    var sentKeys = [];                   // per sentence: keys of content words (stop-words removed)
    var sentAllKeys = [];                // per sentence: keys of every token, in order
    var sentToks = [];

    sents.forEach(function (s) {
      var toks = tokenize(s);
      sentToks.push(toks);
      var ct = contentTokens(toks);
      sentKeys.push(ct.map(function (t) { return keyOf(t.norm); }));
      sentAllKeys.push(toks.map(function (t) { return keyOf(t.norm); }));
      var seen = Object.create(null);
      toks.forEach(function (t) {
        if (t.norm.length < 2 || isStop(t.norm) || isNumber(t.norm)) return;
        var k = keyOf(t.norm);
        tf[k] = (tf[k] || 0) + 1;
        var sf = surface[k] || (surface[k] = { form: t.raw, count: 0 });
        sf.count++;
        if (!seen[k]) { seen[k] = 1; df[k] = (df[k] || 0) + 1; }
      });
    });

    function idf(d) { return Math.log((N + 1) / ((d || 1) + 0.5)) + 1; }

    // does a sentence define this key?  "X is ...", "X هي ...", "X means ..."
    function definitional(parts) {
      if (typeof parts === 'string') parts = [parts];
      for (var i = 0; i < sentAllKeys.length; i++) {
        var ks = sentAllKeys[i];
        if (ks.length <= parts.length) continue;
        var match = true;
        for (var j = 0; j < parts.length; j++) { if (ks[j] !== parts[j]) { match = false; break; } }
        if (match && DEF_WORDS[ks[parts.length]]) return true;
      }
      return false;
    }

    function score(count, d, size, isDef) {
      var base = Math.sqrt(count) * idf(d);
      var common = 1 - 0.45 * (d / N);          // terms in most sentences are not key concepts
      var defBoost = isDef ? 1.25 : 0;
      var phraseBoost = size > 1 ? 0.18 : 0;
      return base * (1 + defBoost + phraseBoost) * Math.max(0.35, common);
    }

    var cands = [];
    Object.keys(tf).forEach(function (k) {
      if (k.length < 3 || isStop(k) || isNumber(k)) return;
      var d = df[k] || 1;
      cands.push({
        key: k, norm: k, term: surface[k].form, count: tf[k], df: d, size: 1,
        score: score(tf[k], d, 1, definitional([k]))
      });
    });

    // phrases: 2- and 3-grams of adjacent tokens in the original sentence, so a
    // removed stop-word can never glue two unrelated words together
    var pCount = Object.create(null), pDf = Object.create(null), pForm = Object.create(null);
    sentToks.forEach(function (toks) {
      var seen = Object.create(null);
      for (var n = 2; n <= 3; n++) {
        for (var j = 0; j + n <= toks.length; j++) {
          var span = toks.slice(j, j + n);
          var okSpan = true;
          for (var z = 0; z < span.length; z++) {
            var t = span[z];
            if (t.norm.length < 2 || isStop(t.norm) || isNumber(t.norm)) { okSpan = false; break; }
          }
          if (!okSpan) continue;
          var keys = span.map(function (x) { return keyOf(x.norm); });
          var key = keys.join(' ');
          pCount[key] = (pCount[key] || 0) + 1;
          if (!pForm[key]) pForm[key] = span.map(function (x) { return x.raw; }).join(' ');
          if (!seen[key]) { seen[key] = 1; pDf[key] = (pDf[key] || 0) + 1; }
        }
      }
    });

    Object.keys(pCount).forEach(function (key) {
      var c = pCount[key];
      var parts = key.split(' ');
      var d = pDf[key] || 1;
      var isDef = definitional(parts);
      var startsSentence = sentAllKeys.some(function (ks) {
        if (ks.length < parts.length) return false;
        for (var q = 0; q < parts.length; q++) { if (ks[q] !== parts[q]) return false; }
        return true;
      });
      if (c < 2 && !isDef && !startsSentence) return;
      cands.push({
        key: key, norm: key, term: pForm[key], count: c, df: d, size: parts.length, parts: parts,
        score: score(c, d, parts.length, isDef)
      });
    });

    cands.sort(function (a, b) { return b.score - a.score; });

    var used = Object.create(null);
    var picked = [];
    for (var i = 0; i < cands.length && picked.length < maxConcepts; i++) {
      var c = cands[i];
      var clash = c.size > 1
        ? c.parts.some(function (p) { return used[p]; })
        : !!used[c.key];
      if (clash) continue;
      if (c.size > 1) c.parts.forEach(function (p) { used[p] = 1; });
      used[c.key] = 1;
      picked.push(c);
    }

    picked.forEach(function (c) {
      var m = matchSentences(sents, sentKeys, c);
      c.sentences = m.hits;
      c.defSentence = m.defSentence;
      c.density = m.hits.length / N;
    });

    return { concepts: picked, sentences: sents };
  }

  function containsSeq(arr, seq) {
    for (var i = 0; i + seq.length <= arr.length; i++) {
      var ok = true;
      for (var j = 0; j < seq.length; j++) { if (arr[i + j] !== seq[j]) { ok = false; break; } }
      if (ok) return true;
    }
    return false;
  }

  function matchSentences(sents, sentKeys, concept) {
    var parts = concept.parts || [concept.key];
    var hits = [];
    sents.forEach(function (s, idx) {
      if (containsSeq(sentKeys[idx], parts)) hits.push({ text: s, idx: idx });
    });
    var best = null, bestScore = -Infinity;
    hits.forEach(function (h) {
      var low = ' ' + h.text.toLowerCase() + ' ';
      var cue = 0;
      for (var i = 0; i < CUES.length; i++) { if (low.indexOf(CUES[i]) !== -1) { cue = 1; break; } }
      var ks = sentKeys[h.idx];
      var startBonus = (ks[0] === parts[0]) ? 1.2 : 0;
      var len = h.text.length;
      var lenPenalty = len > 240 ? (len - 240) / 140 : 0;
      var sc = 2.2 * cue + 1.4 * startBonus + 0.6 * concept.density - lenPenalty;
      if (sc > bestScore) { bestScore = sc; best = h; }
    });
    return { hits: hits.map(function (h) { return h.text; }), defSentence: best ? best.text : '' };
  }

  // replace the concept inside a sentence with a blank, keeping punctuation
  function blankOut(sentence, concept) {
    var parts = concept.parts || [concept.key];
    var toks = tokenize(sentence);
    var keys = toks.map(function (t) { return keyOf(t.norm); });
    for (var i = 0; i + parts.length <= toks.length; i++) {
      var ok = true;
      for (var j = 0; j < parts.length; j++) { if (keys[i + j] !== parts[j]) { ok = false; break; } }
      if (ok) {
        var start = toks[i].start;
        var end = toks[i + parts.length - 1].end;
        return sentence.slice(0, start) + '_____' + sentence.slice(end);
      }
    }
    return null;
  }

  function hintFor(term) {
    var t = String(term).trim();
    var letters = t.replace(/\s+/g, '');
    return t.charAt(0) + ' ' + new Array(Math.max(2, letters.length)).join('_') +
      ' (' + letters.length + ' letters' + (t.indexOf(' ') !== -1 ? ', ' + t.split(/\s+/).length + ' words' : '') + ')';
  }

  /* ---- item generation --------------------------------------------------- */

  function buildItems(concepts) {
    var items = [];
    concepts.forEach(function (c, ci) {
      var def = c.defSentence || (c.sentences && c.sentences[0]) || '';
      var blanked = def ? blankOut(def, c) : null;
      if (blanked) {
        items.push({
          id: 'c' + ci + '-cloze', conceptKey: c.key, term: c.term, type: 'cloze',
          front: blanked, back: c.term, hint: hintFor(c.term), context: def
        });
      }
      if (def && def.replace(/\s+/g, ' ').length < 280) {
        items.push({
          id: 'c' + ci + '-def', conceptKey: c.key, term: c.term, type: 'define',
          front: 'Explain in your own words: \u201C' + c.term + '\u201D',
          back: def, hint: 'Think of the sentence your notes use.', context: def
        });
      }
    });
    return items;
  }

  function makeQuestion(concept, allConcepts) {
    var def = concept.defSentence || (concept.sentences && concept.sentences[0]) || '';
    var blanked = def ? blankOut(def, concept) : null;
    if (!blanked) return null;
    var pool = allConcepts.filter(function (c) { return c.key !== concept.key; });
    pool.sort(function (a, b) { return Math.abs(a.score - concept.score) - Math.abs(b.score - concept.score); });
    var near = pool.slice(0, Math.max(4, Math.ceil(pool.length / 2)));
    var picks = shuffle(near).slice(0, 3);
    if (picks.length < 3) picks = picks.concat(shuffle(pool).slice(0, 3 - picks.length));
    var options = shuffle(picks.map(function (c) { return c.term; }).concat([concept.term]));
    return {
      conceptKey: concept.key,
      question: 'Which term completes this sentence from your notes?',
      sentence: blanked, options: options, answer: concept.term, context: def
    };
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  global.ZakerNLP = {
    normalize: normalize, keyOf: keyOf, tokenize: tokenize, splitSentences: splitSentences,
    wordCount: wordCount, extractConcepts: extractConcepts, buildItems: buildItems,
    makeQuestion: makeQuestion, blankOut: blankOut, hintFor: hintFor, shuffle: shuffle
  };
})(window);
