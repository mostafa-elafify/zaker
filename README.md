# Zaker — an offline AI study coach for your own notes

**Zaker** turns a page of notes into a study kit: key concepts, fill-the-blank flashcards, a multiple-choice quiz and a day-by-day plan that ends on your exam date.

The part that makes it different: **the AI runs inside your browser.** No account, no API key, no server, no upload. Your notes never leave your device, and it keeps working on a bad connection or with the Wi-Fi off. It reads Arabic and English notes.

Built for the **STEM2Connect AI Hackathon 2026** — Education track.

---

## The problem

Students in Egypt and across the region study from their own notes, in Arabic and English, mostly a few days before an exam. The study apps that exist are English-first, subscription-based, and need a constant connection. So the actual work — working out what matters in a chapter, turning it into questions, and spacing the review — is done by hand, badly, at the worst possible time.

Zaker does that work locally, on the notes the student already has.

## What it does

1. **Paste or import notes** (`.txt` / `.md`), in Arabic or English.
2. **Concept extraction** — the app reads the text and pulls out the 10–14 ideas that actually carry the chapter, with the sentence that defines each one.
3. **Flashcards** — a fill-the-blank card built from the definition sentence, plus a "explain it in your own words" card, for every concept.
4. **Spaced repetition** — after each card you rate it *Again / Hard / Good / Easy*. The scheduler sets the next review date; weak cards come back sooner.
5. **Quiz** — multiple choice generated from your own sentences, with distractors taken from the other concepts in the same notebook. Wrong answers push that concept back into the plan.
6. **Coach and plan** — mastery per concept, what is due now, and a day-by-day plan built from your exam date and the minutes you have per day, weakest concepts first.
7. **Explain simply** — a plain-language explanation from your own notes; if you add your own OpenAI-compatible key it can call a model instead (optional, off by default).

Everything is stored in the browser's `localStorage`. Nothing is sent anywhere unless you add a key yourself.

## How the "AI" works

There is no cloud call in the default path. The pipeline is small and readable — it is all in `nlp.js`:

- **Arabic-aware normalisation** — strips diacritics and tatweel, folds alef/ya/ta-marbuta variants, then a light stem that folds the definite article and English plurals so `الرسالة` / `رسالة` and `chloroplast` / `chloroplasts` count as one concept.
- **Sentence segmentation** and a bilingual stop-word list.
- **TF-IDF key-concept extraction** over unigrams, bigrams and trigrams, with real adjacency (a removed stop-word can never glue two words into a fake phrase), a definitional-position boost (`X is …`, `X هي …`), and a penalty for words that appear in most sentences.
- **Definition-sentence ranking** using definitional cues, position and length.
- **Item generation** — cloze blanks and multiple-choice questions with distractors sampled from concepts of similar weight.
- **Adaptive scheduling** — a trimmed SM-2: each card carries an ease factor and an interval; mastery combines interval stability, accuracy and ease, which is what ranks the plan and the quiz.

Honest framing: this is classical NLP plus an adaptive scheduler, not a language model. It was chosen because it runs on a cheap phone, in Arabic, offline, with no API credits — which is exactly the constraint the students this is built for live under. The optional LLM path exists for anyone who wants generative explanations.

## Run it

No build step, no dependencies.

```bash
git clone https://github.com/mostafa-elafify/zaker.git
cd zaker
# open index.html in any modern browser, or serve it:
python3 -m http.server 8000
```

Live demo: **https://mostafa-elafify.github.io/zaker/**

Try it in 30 seconds: open the app → *Load English sample* (or *تحميل نموذج عربي*) → *Build study kit*.

Keyboard: `space` reveals a card, `1`–`4` rate it.

## Project structure

```
index.html    single page shell
styles.css    all styling
nlp.js        normalisation, concept extraction, item generation
srs.js        scheduler, mastery, study plan
app.js        views, state, local persistence
TESTING.md    what was tested and how
```

Four script files, no build step: open `index.html` and it runs.

## Privacy

No analytics, no accounts, no network requests in the default path. The only outbound request the app can make is the optional explanation call, and only if the user has pasted their own API key and endpoint in Settings. Notes are stored in the browser and can be exported as JSON or wiped from the Settings panel.

## AI tools used (disclosure)

- **AI coding assistance:** the implementation was written by an AI coding assistant (Claude, Anthropic, running through Instinct) working from the author's specification — the product scope, the constraints (Arabic support, offline, no API key, beginner-friendly stack) and the review checklist. The author reviewed the behaviour and the build was tested end to end in Chrome before submission; the test log is in [TESTING.md](TESTING.md).
- **Demo video:** narration was generated with a text-to-speech voice; the screen recording is of the real app.
- **No third-party libraries.** No frameworks, no CDNs, no fonts loaded from the network. Everything in the repository was written for this project.

## What is next

- Import from PDF and photos of handwriting (the biggest real-world gap for these students).
- Shared notebooks for a class, so a teacher can publish one study kit.
- A proper spaced-repetition export to Anki, and an offline-first PWA install.
- Measuring learning: compare exam results of students using the plan against their own baseline.

## License

MIT — see [LICENSE](LICENSE).

Demo video: https://vimeo.com/1250835335
