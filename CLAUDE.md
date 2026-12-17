# Project Conventions — alfalaah

## Arabiyyah 101 lesson authoring rules

Source of truth for all lesson content is [public/content/arabiyyah/](public/content/arabiyyah/). Lessons are HTML files rendered in-app via iframe / full_html. When rewriting lessons:

### Voice and tone
- **Write like a human teacher writing notes**, not like AI. No "Imagine you are walking through a desert…", no "Welcome to your very first…", no rhetorical questions, no "Ready?", no "breathtaking", no motivational preamble.
- Notes are **supporting material for a teacher's explanation in class** — they must be precise and concise, not substitute for the teacher.
- State the rule, show the example, move on. No filler, no drama, no "secret unlocks" framing.
- No AI-signal words: *unveil, journey, dive into, unpack, breathtaking, fingerprint, architecture, secret, magic, let's, together, the beautiful surprise, zoom into*.

### Content discipline
- **Do not invent rules or examples from AI training.** Only use rules and examples that exist in the user-supplied handwritten notes / existing lesson files.
- **Preserve the rich examples** from existing lessons — when rewriting, keep the vocabulary tables, Qur'anic examples, and scholar references intact.
- **Every Qur'anic example must be accurate** — verified āyah wording and correct sūrah reference. If unsure, omit rather than guess.
- Terminology for Arabic word categories: use **noun / verb / particle** (the user's audience has English grammar background). Not Namer/Doer/Connector.

### Structure
- Keep the existing HTML styling conventions used across [01_al-kalam_wa_aqsaamuhu.html](public/content/arabiyyah/01_al-kalam_wa_aqsaamuhu.html) and [05_al-ism_naouhu_wa_adaduhu.html](public/content/arabiyyah/05_al-ism_naouhu_wa_adaduhu.html) — green/teal schematic tables, `<div class="tip">` callouts, `dir="rtl"` on Arabic, RTL table ordering (first `<td>` sits on the right).
- RTL tables: the first `<td>` in a row is the rightmost cell when reading. For a Qur'anic āyah tagged word-by-word, put the first word of the āyah as the first `<td>`.
- Use schematic tables (tree-style, with ↓ arrows) for classification hierarchies where they aid comprehension.

### When user asks to split or merge lessons
- Keep all vocabulary tables and examples — redistribute, don't delete.
- Split on a clean conceptual boundary (e.g. definite/indefinite is one lesson; gender/type is another; number is another; case is another).
- Each lesson should have one clear grammatical focus, not three.

## Makhārij Explorer rules (from Makharij-Explorer-handover/handover/HANDOVER.md)

1. **Keep the drawing and behaviour; the page follows the site.** The page frame uses the student portal's lesson-reader layout (header with Back, letters in the gray sidebar, white sheets, wine only for Play and the active letter), as in the approved mockup (owner approved, 2026-12-16). Keep the prototype's drawing, motion timing and controls. English for students is simple, concise and pedagogical (owner, 2026-12-17): one or two short sentences per note, said as an instruction ("Press the tip of your tongue…"), only what matters for that letter, standard terms such as "hard palate". If you think something should change, list it in your report and ask. Don't just change it.
2. **No colour or style changes nobody asked for.** Palette: skin `#f3d6c1`, air spaces in the side view (mouth, throat, nose) dark wine `#8e3442` / nasal `#a8404e` as in at-Tajwīd al-Muṣawwar (owner approved 2026-12-16; was mouth lining `#fbe7ea`), bone `#efdfc0`, tongue `#dc6a70`, gums fill `#e88c9c` / stroke `#c95d70`, throat wall `#9a7bc4`, highlight wine `#7a2e39`. Don't add gradients or a full head. Light only, like the rest of the student portal (owner decision 2026-12-16; replaces the dark mode approved on 2026-12-15).
3. **The side view is cropped to the mouth and throat**, like at-Tajwīd al-Muṣawwar p. 75. Don't draw the full head.
4. **Teeth are one coherent row.** They run from just behind the lips back along the length of the tongue, with a straight biting line and incisor, canine, premolars and molars in order and in proportion. The gums are a clearly different colour from the teeth. Use `TEETH_ROW` as given.
5. **Sākin only** in Phase 1. Each letter is shown in its sākin syllable (أَضْ, أَدْ…). Harakāt come later.
6. **Arabic letters, not transliterated names.** On screen, write ض, not "ḍād". (Transliterated terms like makhraj and khayshūm are fine.)
7. **Mutaḥarrik means "with a ḥarakah".** Never translate it as "moving".
8. **Labels show only for the selected letter, and only once the contact is reached.** Label opacity follows the glow (0 at rest, 1 at contact). Never show every label at once.
9. **Controls stay simple.** There is one Play button (it shows Release while held at the makhraj), the letter buttons, the ض options (Both sides by default, Right side, Left side) and a Settings panel (gear icon only, no border, owner 2026-12-16) with: Slow motion, Stop at the makhraj until I press Play again, Show labels, Full screen. Don't add step buttons or speed sliders to the main bar.
10. **The books win.** If the drawing or text ever disagrees with the TMP textbook (الفتح الرباني) or at-Tajwīd al-Muṣawwar, the books are right. Each letter is drawn from its page in at-Tajwīd al-Muṣawwar, and the page cites only that book: *at-Tajwīd al-Muṣawwar*, Dr Ayman Rushdi Suwaid, p. N (owner, 2026-12-16).
11. **Enrolled students and teachers.** Put the page behind the site's existing enrolment check. Students with any active enrolment and active teachers get in (teachers added by the owner, 2026-12-16). Logged-out visitors sign in and come back; everyone else gets the normal "enrol to access" page.
12. **Audio.** The owner will record each sākin syllable. Each letter has a named slot, `src/features/makharij/audio/<id>-sakin.mp3` (for example `dad-sakin.mp3`; see the README there). Only files that exist are bundled, so with no file present the page works silently with no errors and no requests.
13. **Accessibility.** Keyboard works (space plays, ↑ ↓ move between letters, 1–4 jump to an area: al-jawf, al-ḥalq, al-lisān, ash-shafatān; L toggles labels; owner approved, 2026-12-17). Buttons have accessible names. Respect `prefers-reduced-motion` by jumping straight to the contact pose.

