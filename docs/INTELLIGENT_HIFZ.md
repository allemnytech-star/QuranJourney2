# Phase 3 learning and revision

## Guided Hifz

Production sessions share the existing Guided, Free and Mushaf stores and exact canonical ranges. The learning preference and minutes shape each guided segment and its optional understanding and retry activities. A short session keeps the overall selected range and offers continuation. Existing sessions keep their original card order and position.

The feed introduces open recall early. When learners struggle, it can offer reference repetition and a weak-word exercise with first-letter and word hints. Independent recall uses fewer follow-ups. Cumulative groups start with two ayahs and then use windows of at most five. Transition cards can use the end of one ayah to cue the next, including some same-Surah page boundaries. The full-segment exercise offers a random later starting ayah. Cross-Surah transitions and measured, pace-based estimates are still open.

The daily entry resumes unfinished work, then checks due reviews and existing plan tasks. Time, retention history, unresolved weak words and confirmed Tilawa observations influence suggestions. Manual scope selection keeps its own range, and replacing an unfinished session from the selector requires consent. Existing Plans screens still own explicit plan completion.

The page view keeps existing audio, Tafsir, zoom, progressive hiding and an option to recall the entire page. A learner can select any ayah on the visible page within the current scope, hide it, get a first-letter or word hint and assess recall in place. Outcomes follow the learning session into Focus. Manual assessment is the only input to scheduling. Recording practice never awards memorization mastery.

## Smart Revision

Assessment writes use a versioned local ledger keyed by canonical ayah. Repeat submissions for the same session and ayah are deduplicated. The ledger records due and last-review times, the last quality, independent recall count and streak, hints, lapses and interval. An independent recall after the due time can move the ayah from initial to consolidating, strong and eventually established. The starting intervals are later the same day, 1, 3, 7, 14 and 30 days. Hints and failures bring the next review closer. Early repeats cannot advance the streak, and missed days never reset evidence. A clock rollback cannot advance eligibility or backdate an assessment. The existing memorization and plan data stay in their own stores.

Revision shows due, overdue and upcoming items with links into open recall. Learners can dismiss a false Tilawa observation. Only confirmed, unresolved and undismissed observations suggest weak-word practice, and these observations never change recall quality, retention or mastery.

## Mushaf sources and layout

The selected renderer remains reflowing. It uses the repository's unchanged KFGQPC Hafs chapter files, canonical page boundaries and unmodified UthmanicHafs V18 font, with the existing Tanzil Uthmani 1.1 CC BY 3.0 text and Amiri Quran OFL fallback. The local font notices document the KFGQPC use, copying and distribution terms and the Amiri SIL OFL 1.1.

- QUL identifies the 604-page KFGQPC 1421H V2 layout and exposes ordered lines, reading order, ayah word references, Surah headers, Bismillah and page-specific glyph assets. QUL lists copyright information as unavailable for both that layout and the matched font set. Quran Foundation's API documentation explains the per-page font and marker handling. Its API content terms do not grant a general right to redistribute a dataset in a public repository. [Layout](https://qul.tarteel.ai/resources/mushaf-layout/10/docs) · [QUL layout terms](https://qul.tarteel.ai/resources/mushaf-layout/10/licence) · [QUL font terms](https://qul.tarteel.ai/resources/font/249/licence) · [Font handling](https://api-docs.quran.com/docs/tutorials/fonts/font-rendering/) · [Developer terms](https://api-docs.quran.foundation/legal/developer-terms/)
- KFGQPC lists an official vector edition for printing. A separate V4 project describes a CC BY 4.0 decomposition with mapped words and an image API. The API supplies ayah crops, and a redistributable, verified word/line export matched to the app's full-page text and special layouts was not established. The project imports no new Mushaf assets. [KFGQPC](https://qurancomplex.gov.sa/) · [V4 decomposition](https://png.quran.ws/about/) · [Image API](https://png.quran.ws/api/)
- The new renderer contract reserves fixed-edition line anchors for a verified provider. Printed line-start, ayah-location and exact page-layout exercises remain unavailable. Existing word exercises use only the verified Quran text and whole-ayah reference audio. The similar-ayah exercise presents open recall before choices based on the existing linked textual matches. A separately licensed scholarly similarity corpus, word glosses and word-aligned audio were not established.

## Offline and Tilawa

The production build registers a versioned service worker after the window loads. The shell precaches the app assets and two existing Quran fonts. Only chapter JSON read successfully is cached. A different route can use cached chapters after refresh. External Tafsir or audio may require connectivity. The worker's activation deletes only older shell caches at its scope. Existing settings, schedules, learning records and model artifacts live in separate stores.

Tilawa still uses the pinned Phase 2 SDK and recommends Lite. On explicit Stop, the capture worklet flushes the trailing partial packet before the inference worker receives Stop. The queue remains bounded and a missing flush acknowledgement is shown as an error. The Phase 2 report documents measurement conditions and detection limits. No inference starts during app startup.
