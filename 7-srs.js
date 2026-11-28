/* Zaker — adaptive scheduler.
 * A trimmed SM-2: every card carries an ease factor and an interval, and the
 * interval grows with the answer you give. Mastery is derived from interval,
 * accuracy and ease so the coach and the study plan can rank weak concepts.
 */
(function (global) {
  'use strict';

  var DAY = 86400000;
  var MIN = 60000;

  function newCard(item, now) {
    return {
      id: item.id,
      conceptKey: item.conceptKey,
      term: item.term,
      type: item.type,
      front: item.front,
      back: item.back,
      hint: item.hint,
      context: item.context,
      ease: 2.5,
      intervalDays: 0,
      due: now,
      reps: 0,
      lapses: 0,
      lastRating: null,
      seen: 0
    };
  }

  function rate(card, rating, now) {
    now = now || Date.now();
    card.seen = (card.seen || 0) + 1;
    card.lastRating = rating;
    if (rating === 'again') {
      card.lapses += 1;
      card.reps = 0;
      card.ease = Math.max(1.3, card.ease - 0.2);
      card.intervalDays = 0;
      card.due = now + 10 * MIN;
    } else if (rating === 'hard') {
      card.reps += 1;
      card.ease = Math.max(1.3, card.ease - 0.15);
      card.intervalDays = card.intervalDays ? card.intervalDays * 1.2 : 0.5;
      card.due = now + card.intervalDays * DAY;
    } else if (rating === 'good') {
      card.reps += 1;
      card.intervalDays = card.intervalDays ? card.intervalDays * card.ease : 1;
      card.due = now + card.intervalDays * DAY;
    } else {
      card.reps += 1;
      card.ease = card.ease + 0.15;
      card.intervalDays = card.intervalDays ? card.intervalDays * card.ease * 1.3 : 2.5;
      card.due = now + card.intervalDays * DAY;
    }
    if (card.intervalDays > 180) card.intervalDays = 180;
    return card;
  }

  function isDue(card, now) {
    return !card.due || card.due <= (now || Date.now());
  }

  function cardMastery(card) {
    var interval = card.intervalDays || 0;
    var stability = 100 * (1 - Math.exp(-interval / 12));
    var accuracy = 100 * (card.reps || 0) / ((card.reps || 0) + (card.lapses || 0) + 1.2);
    var easeBoost = Math.min(12, Math.max(-12, ((card.ease || 2.5) - 2.5) * 40));
    var m = 0.55 * stability + 0.45 * accuracy + easeBoost;
    return Math.max(0, Math.min(100, Math.round(m)));
  }

  function conceptMastery(concept) {
    var cards = concept.cards || [];
    if (!cards.length) return 0;
    var sum = 0;
    cards.forEach(function (c) { sum += cardMastery(c); });
    return Math.round(sum / cards.length);
  }

  function dueCount(cards, now) {
    var n = 0;
    cards.forEach(function (c) { if (isDue(c, now)) n++; });
    return n;
  }

  function intervalLabel(card) {
    if (!card.intervalDays) return '10 min';
    var d = card.intervalDays;
    if (d < 1) return Math.round(d * 24) + ' h';
    if (d < 30) return Math.round(d) + ' d';
    return (d / 30).toFixed(1) + ' mo';
  }

  function startOfDay(ts) {
    var d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  /* Day-by-day plan from the concepts that are weakest, ending at the exam. */
  function buildPlan(concepts, examDate, minutesPerDay, now) {
    now = now || Date.now();
    minutesPerDay = Math.max(10, Math.min(240, minutesPerDay || 30));
    if (!concepts.length) return { rows: [], days: 0 };
    var exam = examDate ? new Date(examDate + 'T23:59:00').getTime() : now + 7 * DAY;
    var startDay = startOfDay(now);
    var lastDay = startOfDay(exam);
    var days = Math.max(1, Math.round((lastDay - startDay) / DAY) + 1);
    if (days > 60) days = 60;

    var ranked = concepts.slice().sort(function (a, b) { return conceptMastery(a) - conceptMastery(b); });
    var perDay = Math.max(1, Math.ceil(ranked.length / days));
    var rows = [];
    var cursor = 0;
    for (var i = 0; i < days && i < 30; i++) {
      var date = startDay + i * DAY;
      var isReview = i > 0 && (i % 4 === 3);
      var slice;
      if (isReview) {
        slice = ranked.slice(0, Math.min(3, ranked.length));
      } else {
        slice = ranked.slice(cursor, cursor + perDay);
        cursor += perDay;
      }
      if (!slice.length) slice = ranked.slice(0, Math.min(2, ranked.length));
      var minutes = isReview ? Math.round(minutesPerDay * 0.7) : minutesPerDay;
      rows.push({
        date: date,
        kind: isReview ? 'review' : 'learn',
        minutes: minutes,
        terms: slice.map(function (c) { return c.term; }),
        avgMastery: Math.round(slice.reduce(function (s, c) { return s + conceptMastery(c); }, 0) / slice.length)
      });
    }
    return { rows: rows, days: days, perDay: perDay };
  }

  global.ZakerSRS = {
    newCard: newCard,
    rate: rate,
    isDue: isDue,
    cardMastery: cardMastery,
    conceptMastery: conceptMastery,
    dueCount: dueCount,
    intervalLabel: intervalLabel,
    buildPlan: buildPlan,
    startOfDay: startOfDay
  };
})(window);
