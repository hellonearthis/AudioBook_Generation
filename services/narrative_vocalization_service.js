// =========================================================================
// PURE FUNCTIONAL NARRATIVE NON-VERBAL VOCALIZATION SERVICE
// =========================================================================
// WHAT: Detects character non-verbal vocalizations (laughs, sighs, chuckles,
//       gasps, curses, sobs, shouts) inside narrator prose and either:
//       1. Injects inline paralinguistic tags ([laughs], [sighs]) onto the
//          adjacent dialogue line when the narrator sentence acts as a tag, OR
//       2. Inserts a short standalone character vocalization beat segment so
//          the character actually performs the sound in audio.
// WHY:  Prevents emotional performances described in prose ("Yay laughed.")
//       from being read flatly by the Narrator alone.

const NARRATIVE_VOCALIZATION_VERB_TO_TAG_MAP = Object.freeze({
  laughed: "[laughs]",
  laugh: "[laughs]",
  laughing: "[laughs]",
  chuckled: "[chuckles]",
  chuckle: "[chuckles]",
  chuckling: "[chuckles]",
  giggled: "[giggles]",
  giggle: "[giggles]",
  giggling: "[giggles]",
  snorted: "[snorts]",
  snort: "[snorts]",
  sighed: "[sighs]",
  sigh: "[sighs]",
  sighing: "[sighs]",
  gasped: "[gasps]",
  gasp: "[gasps]",
  groaned: "[groans]",
  groan: "[groans]",
  moaned: "[moans]",
  moan: "[moans]",
  sobbed: "[sobs]",
  sob: "[sobs]",
  "cried out": "[cries out]",
  shouted: "[shouts]",
  yelled: "[yells]",
  screamed: "[screams]",
  cursed: "[curses]",
  coughed: "[coughs]"
});

const NARRATIVE_VOCALIZATION_MATCH_REGEX =
  /\b(cried out|laughed|laughing|laugh|chuckled|chuckling|chuckle|giggled|giggling|giggle|snorted|snort|sighed|sighing|sigh|gasped|gasp|groaned|groan|moaned|moan|sobbed|sob|shouted|yelled|screamed|cursed|coughed)\b/i;

const INLINE_PARALINGUISTIC_TAG_CHECK_REGEX = /(?:\[|\*)[a-zA-Z\s]{2,30}(?:\]|\*)/;

/**
 * WHAT: Finds the first narrative vocalization verb inside a prose string.
 * WHY:  Maps raw verbs to canonical inline tags accepted by AuK and Drama 3.
 *
 * @param {string} raw_prose_text
 * @returns {Readonly<{ matched_verb: string, inline_tag: string, match_index: number }>|null}
 */
function detect_narrative_vocalization_in_text(raw_prose_text) {
  const trimmed_prose_text = String(raw_prose_text || "").trim();
  if (!trimmed_prose_text) {
    return null;
  }
  const vocalization_match = NARRATIVE_VOCALIZATION_MATCH_REGEX.exec(trimmed_prose_text);
  if (!vocalization_match) {
    return null;
  }
  const matched_verb_lowercase = vocalization_match[1].toLowerCase();
  const mapped_inline_tag = NARRATIVE_VOCALIZATION_VERB_TO_TAG_MAP[matched_verb_lowercase];
  if (!mapped_inline_tag) {
    return null;
  }
  return Object.freeze({
    matched_verb: matched_verb_lowercase,
    inline_tag: mapped_inline_tag,
    match_index: vocalization_match.index
  });
}

/**
 * WHAT: Pre-compiles boundary-safe regular expressions for known character names, sorted longest-first.
 * WHY:  Compiles matchers once per pass instead of sorting and allocating RegExp objects on every
 *       narrator line in long scenes. Longest-first matching ensures "Yay Meristinoux" beats "Yay".
 *
 * @param {ReadonlyArray<string>} known_character_names
 * @returns {ReadonlyArray<Readonly<{ character_name: string, matcher_regex: RegExp }>>}
 */
function compile_sorted_character_matchers(known_character_names) {
  if (!Array.isArray(known_character_names)) {
    return Object.freeze([]);
  }

  const ignored_role_names = new Set(["narrator", "unknown", "speaker"]);
  return Object.freeze(
    [...known_character_names]
      .map((candidate_name) => String(candidate_name || "").trim())
      .filter((candidate_name) => candidate_name.length >= 2 && !ignored_role_names.has(candidate_name.toLowerCase()))
      .toSorted((name_a, name_b) => name_b.length - name_a.length)
      .map((character_name) => {
        const escaped_character_name = character_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return Object.freeze({
          character_name,
          matcher_regex: new RegExp(`(?<![A-Za-z0-9_])${escaped_character_name}(?![A-Za-z0-9_])`, "i")
        });
      })
  );
}

/**
 * WHAT: Matches the most specific known character name referenced in a narrator sentence.
 * WHY:  Reuses precompiled matchers when provided to avoid repeated regex allocations.
 *
 * @param {string} raw_prose_text
 * @param {ReadonlyArray<string>} known_character_names
 * @param {ReadonlyArray<Readonly<{ character_name: string, matcher_regex: RegExp }>>|null} [precompiled_matchers]
 * @returns {string|null}
 */
function detect_subject_character_name(raw_prose_text, known_character_names, precompiled_matchers = null) {
  const safe_prose_text = String(raw_prose_text || "");
  if (!safe_prose_text.trim()) {
    return null;
  }

  const active_character_matchers = Array.isArray(precompiled_matchers)
    ? precompiled_matchers
    : compile_sorted_character_matchers(known_character_names);

  for (const matcher_entry of active_character_matchers) {
    if (matcher_entry.matcher_regex.test(safe_prose_text)) {
      return matcher_entry.character_name;
    }
  }
  return null;
}

/**
 * WHAT: Checks whether a speaker string refers to the same character (exact or alias/partial).
 * WHY:  Dialogue lines may be labeled "Yay" while narrator prose writes "Yay Meristinoux".
 *
 * @param {string} speaker_name_a
 * @param {string} speaker_name_b
 * @returns {boolean}
 */
function speakers_match_loosely(speaker_name_a, speaker_name_b) {
  const normalized_a = String(speaker_name_a || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const normalized_b = String(speaker_name_b || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!normalized_a || !normalized_b) {
    return false;
  }
  if (normalized_a === normalized_b) {
    return true;
  }
  return normalized_a.length >= 2 && normalized_b.length >= 2 &&
    (normalized_a.includes(normalized_b) || normalized_b.includes(normalized_a));
}

/**
 * WHAT: Applies inline dialogue-tag vocalization injection and optional standalone character
 *       vocalization beats across an immutable copy of a screenplay segment list.
 * WHY:  Runs idempotently so clicking "Apply Vocalizations" twice never duplicates tags or beats.
 *
 * @param {ReadonlyArray<Readonly<Object>>} original_script_segments
 * @param {ReadonlyArray<string>} known_character_names
 * @param {Readonly<{ inject_dialogue_tags?: boolean, spawn_standalone_beats?: boolean, max_standalone_words?: number }>} [options]
 * @returns {Readonly<{
 *   updated_segments: ReadonlyArray<Object>,
 *   dialogue_tags_injected: number,
 *   standalone_beats_inserted: number
 * }>}
 */
function apply_narrative_vocalizations_to_script(
  original_script_segments,
  known_character_names = [],
  options = {}
) {
  const safe_segments = Array.isArray(original_script_segments) ? original_script_segments : [];
  if (safe_segments.length === 0) {
    return Object.freeze({
      updated_segments: Object.freeze([]),
      dialogue_tags_injected: 0,
      standalone_beats_inserted: 0
    });
  }

  const inject_dialogue_tags = options.inject_dialogue_tags !== false;
  const spawn_standalone_beats = options.spawn_standalone_beats !== false;
  const max_standalone_words = typeof options.max_standalone_words === "number" ? options.max_standalone_words : 16;

  // WHAT: Precompile character regexes once before iterating all segments.
  // WHY:  Keeps large multi-scene passes fast with zero per-line sorting or regex creation.
  const precompiled_character_matchers = compile_sorted_character_matchers(known_character_names);

  // Working shallow clones preserve caller immutability while letting us annotate adjacent lines cleanly.
  const cloned_segments = safe_segments.map((segment_item) => ({ ...segment_item }));
  const standalone_beats_after_index = new Map();
  let dialogue_tags_injected = 0;
  let standalone_beats_inserted = 0;

  for (let segment_index = 0; segment_index < cloned_segments.length; segment_index++) {
    const active_segment = cloned_segments[segment_index];
    const segment_type_lowercase = String(active_segment.type || "").toLowerCase();
    if (segment_type_lowercase !== "narrator") {
      continue;
    }

    const detected_vocalization = detect_narrative_vocalization_in_text(active_segment.text);
    if (!detected_vocalization) {
      continue;
    }

    const matched_subject_character = detect_subject_character_name(
      active_segment.text,
      known_character_names,
      precompiled_character_matchers
    );
    const previous_segment = segment_index > 0 ? cloned_segments[segment_index - 1] : null;
    const next_segment = segment_index + 1 < cloned_segments.length ? cloned_segments[segment_index + 1] : null;
    const narrator_word_count = String(active_segment.text || "").trim().split(/\s+/).filter(Boolean).length;
    const max_words_for_unnamed_tag = matched_subject_character ? 10 : 5;

    let handled_by_dialogue_tag = false;

    // WHAT: Trailing dialogue tag check (e.g. "'Good run,' Yay laughed.").
    // WHY:  Appending the tag to the preceding dialogue line makes the speaker perform it naturally.
    //       Requiring <= 5 words when no explicit character name matches avoids tagging the wrong
    //       speaker after longer descriptive prose.
    if (
      inject_dialogue_tags &&
      previous_segment &&
      String(previous_segment.type || "").toLowerCase() === "dialogue" &&
      narrator_word_count <= max_words_for_unnamed_tag &&
      (!matched_subject_character || speakers_match_loosely(previous_segment.speaker, matched_subject_character))
    ) {
      if (!INLINE_PARALINGUISTIC_TAG_CHECK_REGEX.test(String(previous_segment.text || ""))) {
        cloned_segments[segment_index - 1] = {
          ...previous_segment,
          text: `${String(previous_segment.text || "").trim()} ${detected_vocalization.inline_tag}`.trim()
        };
        dialogue_tags_injected += 1;
      }
      handled_by_dialogue_tag = true;
    }

    // WHAT: Leading dialogue tag check (e.g. "Za chuckled." followed immediately by Za's dialogue).
    // WHY:  Prepending the tag cues the performance right as the character begins speaking, and
    //       marking an already-tagged adjacent line as handled prevents duplicate standalone beats.
    if (
      !handled_by_dialogue_tag &&
      inject_dialogue_tags &&
      next_segment &&
      String(next_segment.type || "").toLowerCase() === "dialogue" &&
      (!matched_subject_character || speakers_match_loosely(next_segment.speaker, matched_subject_character))
    ) {
      if (!INLINE_PARALINGUISTIC_TAG_CHECK_REGEX.test(String(next_segment.text || ""))) {
        cloned_segments[segment_index + 1] = {
          ...next_segment,
          text: `${detected_vocalization.inline_tag} ${String(next_segment.text || "").trim()}`.trim()
        };
        dialogue_tags_injected += 1;
      }
      handled_by_dialogue_tag = true;
    }

    // WHAT: Standalone narrative vocalization beat (e.g. "Yay sighed." with no adjacent dialogue).
    // WHY:  Inserts a short character beat so the character voices the sound after the narrator cue.
    if (
      !handled_by_dialogue_tag &&
      spawn_standalone_beats &&
      matched_subject_character &&
      narrator_word_count <= max_standalone_words
    ) {
      const already_has_beat_after =
        next_segment &&
        Boolean(next_segment.is_vocalization_beat) &&
        String(next_segment.text || "").trim().toLowerCase() === detected_vocalization.inline_tag.toLowerCase();

      if (!already_has_beat_after) {
        standalone_beats_after_index.set(segment_index, {
          speaker: matched_subject_character,
          type: "dialogue",
          text: detected_vocalization.inline_tag,
          emotion: "neutral",
          is_vocalization_beat: true,
          source_vocalization_verb: detected_vocalization.matched_verb
        });
        standalone_beats_inserted += 1;
      }
    }
  }

  const final_reindexed_segments = [];
  for (let segment_index = 0; segment_index < cloned_segments.length; segment_index++) {
    final_reindexed_segments.push({
      ...cloned_segments[segment_index],
      index_position: final_reindexed_segments.length
    });
    if (standalone_beats_after_index.has(segment_index)) {
      final_reindexed_segments.push({
        ...standalone_beats_after_index.get(segment_index),
        index_position: final_reindexed_segments.length
      });
    }
  }

  return Object.freeze({
    updated_segments: Object.freeze(final_reindexed_segments),
    dialogue_tags_injected,
    standalone_beats_inserted
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    NARRATIVE_VOCALIZATION_VERB_TO_TAG_MAP,
    detect_narrative_vocalization_in_text,
    detect_subject_character_name,
    apply_narrative_vocalizations_to_script
  };
}

if (typeof window !== "undefined") {
  window.NarrativeVocalizationService = {
    NARRATIVE_VOCALIZATION_VERB_TO_TAG_MAP,
    detect_narrative_vocalization_in_text,
    detect_subject_character_name,
    apply_narrative_vocalizations_to_script
  };
}
