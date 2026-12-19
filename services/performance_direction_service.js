// =========================================================================
// PURE FUNCTIONAL PERFORMANCE DIRECTION & SUBTEXT STAGING SERVICE
// =========================================================================
// WHAT: Models subtext (surface displayed emotion vs underlying felt emotion),
//       conversational timing (dramatic pauses, trailing beats, interruptions),
//       acoustic proximity (intimate, conversational, projected), word emphasis,
//       physical states, and human director notes.
// WHY: In audiobook acting, the emotional tension lives underneath and between lines.
//      Separating surface reading from internal subtext, and timing pauses based on
//      dramatic beats rather than flat millisecond delays, turns flat speech into
//      a nuanced theatrical performance.

const {
  resolve_emotional_intensity_band,
  map_intensity_value_to_band_number
} = require("./emotional_arc_service");

/**
 * WHAT: Standard acoustic distance classifications.
 * WHY: Modulates vocal projection, resonance, and breathiness for intimacy or shouts.
 */
const ACOUSTIC_DISTANCE_LEVELS = {
  INTIMATE: "intimate",
  CONVERSATIONAL: "conversational",
  PROJECTED: "projected"
};

/**
 * WHAT: Generates an immutable, fully populated performance direction record.
 * 
 * @param {Readonly<Object>} raw_parameters 
 * @returns {Readonly<Object>} Standardized performance direction record.
 */
const TRAILING_DASH_PATTERN = /(?:--|—|–)\s*$/;
const TRAILING_ELLIPSIS_PATTERN = /(?:\.\.\.|…)\s*$/;

function create_dialogue_performance_direction(raw_parameters = {}) {
  const safe_params = raw_parameters && typeof raw_parameters === "object" ? raw_parameters : {};
  const speaking_character = String(safe_params.speakingCharacterIdentifier || safe_params.speaker || "narrator").trim();
  const addressee_character = safe_params.addresseeCharacterIdentifier || safe_params.addressee || null;
  const distance = safe_params.distanceBetweenSpeakerAndListener || safe_params.distance || ACOUSTIC_DISTANCE_LEVELS.CONVERSATIONAL;

  const clamp_band = (value, fallback) => {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return Math.max(1, Math.min(5, Math.round(value)));
  };

  // Handle displayed (surface) emotion
  const raw_displayed = safe_params.displayedEmotion && typeof safe_params.displayedEmotion === "object" ? safe_params.displayedEmotion : {};
  const displayed_emotion_name = String(raw_displayed.emotion || safe_params.emotion || "neutral").trim().toLowerCase();
  const displayed_band = typeof raw_displayed.intensityBand === "number" && Number.isFinite(raw_displayed.intensityBand)
    ? clamp_band(raw_displayed.intensityBand, 1)
    : map_intensity_value_to_band_number(Number.isFinite(safe_params.intensity) ? safe_params.intensity : 0.2);

  // Handle felt (underlying) emotion
  const raw_felt = safe_params.feltEmotion && typeof safe_params.feltEmotion === "object" ? safe_params.feltEmotion : {};
  const felt_emotion_name = String(raw_felt.emotion || displayed_emotion_name).trim().toLowerCase();
  const felt_band = typeof raw_felt.intensityBand === "number" && Number.isFinite(raw_felt.intensityBand)
    ? clamp_band(raw_felt.intensityBand, displayed_band)
    : (typeof safe_params.felt_intensity === "number" && Number.isFinite(safe_params.felt_intensity)
      ? map_intensity_value_to_band_number(safe_params.felt_intensity)
      : displayed_band);

  const expression_mode = safe_params.expressionMode || safe_params.expression || "balanced";

  const physical_state_tags = Array.isArray(safe_params.physicalStateTags)
    ? [...safe_params.physicalStateTags]
    : (Array.isArray(safe_params.physical_state) ? [...safe_params.physical_state] : []);

  const emphasized_words_in_line = Array.isArray(safe_params.emphasizedWordsInLine)
    ? [...safe_params.emphasizedWordsInLine]
    : (Array.isArray(safe_params.emphasis) ? [...safe_params.emphasis] : []);

  return Object.freeze({
    speakingCharacterIdentifier: speaking_character,
    addresseeCharacterIdentifier: typeof addressee_character === "string" ? addressee_character.trim() : null,
    distanceBetweenSpeakerAndListener: distance,
    displayedEmotion: Object.freeze({
      emotion: displayed_emotion_name,
      intensityBand: displayed_band
    }),
    feltEmotion: Object.freeze({
      emotion: felt_emotion_name,
      intensityBand: felt_band
    }),
    expressionMode: expression_mode,
    physicalStateTags: Object.freeze(physical_state_tags),
    emphasizedWordsInLine: Object.freeze(emphasized_words_in_line),
    secondsOfSilenceBeforeLine: typeof safe_params.secondsOfSilenceBeforeLine === "number" && Number.isFinite(safe_params.secondsOfSilenceBeforeLine)
      ? safe_params.secondsOfSilenceBeforeLine
      : null,
    secondsOfSilenceAfterLine: typeof safe_params.secondsOfSilenceAfterLine === "number" && Number.isFinite(safe_params.secondsOfSilenceAfterLine)
      ? safe_params.secondsOfSilenceAfterLine
      : null,
    lineIsInterruptedByNextSpeaker: Boolean(safe_params.lineIsInterruptedByNextSpeaker || safe_params.is_interrupted),
    directorNoteFromHuman: safe_params.directorNoteFromHuman || safe_params.director_note || null
  });
}

/**
 * WHAT: Compiles an advanced natural language secondary prompt for AuK/Qwen3 Instruct-TTS.
 * WHY: Translates multi-layered performance metadata (surface vs subtext, distance, emphasis,
 *      physical states, and human director notes) into an explicit vocal acting instruction.
 *      Enforces human override precedence and prevents prompt clause bloat.
 * 
 * @param {Readonly<Object>} performance_record 
 * @param {string} dialogue_text 
 * @param {Readonly<{ resolve_human_override?: boolean, compact_mode?: boolean }>} [options]
 * @returns {string} Compiled instruction prompt string.
 */
function compile_advanced_auk_performance_instruction(performance_record, dialogue_text, options = {}) {
  const { resolve_human_override = false } = options;
  const record = create_dialogue_performance_direction(performance_record);
  const prompt_clauses = [];

  // WHAT: Human Director's Note has primary precedence.
  // WHY: If the human director specifically requests a delivery (e.g. "quieter, holding back tears"),
  //      it overrides conflicting automated staging tags when resolve_human_override is true.
  const has_human_override = Boolean(record.directorNoteFromHuman && record.directorNoteFromHuman.trim().length > 0);

  // 1. Addressee and Distance
  if (record.addresseeCharacterIdentifier) {
    if (record.distanceBetweenSpeakerAndListener === ACOUSTIC_DISTANCE_LEVELS.INTIMATE) {
      prompt_clauses.push(`Speaking directly to ${record.addresseeCharacterIdentifier} in close, intimate proximity`);
    } else if (record.distanceBetweenSpeakerAndListener === ACOUSTIC_DISTANCE_LEVELS.PROJECTED) {
      prompt_clauses.push(`Projecting voice across distance to ${record.addresseeCharacterIdentifier}`);
    } else {
      prompt_clauses.push(`Speaking to ${record.addresseeCharacterIdentifier}`);
    }
  } else if (record.distanceBetweenSpeakerAndListener === ACOUSTIC_DISTANCE_LEVELS.INTIMATE) {
    prompt_clauses.push("Close, intimate vocal delivery");
  } else if (record.distanceBetweenSpeakerAndListener === ACOUSTIC_DISTANCE_LEVELS.PROJECTED) {
    prompt_clauses.push("Projected voice, addressing the entire room");
  }

  // 2. Emotion and Subtext (Displayed vs Felt)
  if (!resolve_human_override || !has_human_override) {
    const displayed_info = resolve_emotional_intensity_band(
      record.displayedEmotion.emotion,
      (record.displayedEmotion.intensityBand - 0.5) / 5.0
    );

    const has_subtext_discrepancy = (record.displayedEmotion.emotion !== record.feltEmotion.emotion) ||
                                    (record.displayedEmotion.intensityBand !== record.feltEmotion.intensityBand);

    if (has_subtext_discrepancy) {
      const felt_info = resolve_emotional_intensity_band(
        record.feltEmotion.emotion,
        (record.feltEmotion.intensityBand - 0.5) / 5.0
      );
      prompt_clauses.push(
        `Surface delivery is ${displayed_info.label} (${displayed_info.description}), with underlying suppressed ${felt_info.label} subtext (${felt_info.description})`
      );
    } else {
      prompt_clauses.push(`Delivery is ${displayed_info.label} (${displayed_info.description})`);
    }

    // 3. Expression Mode
    if (record.expressionMode === "suppressed") {
      prompt_clauses.push("tightly held-back, suppressed cadence");
    } else if (record.expressionMode === "released") {
      prompt_clauses.push("open, uninhibited vocal release");
    }
  }

  // 4. Physical State Modifiers
  if (record.physicalStateTags.length > 0) {
    prompt_clauses.push(`Physical state: ${record.physicalStateTags.join(", ")}`);
  }

  // 5. Word-Level Emphasis
  if (record.emphasizedWordsInLine.length > 0) {
    const quoted_words = record.emphasizedWordsInLine.map(w => `'${w}'`).join(" and ");
    prompt_clauses.push(`emphasizing the word(s) ${quoted_words}`);
  }

  // 6. Human Director's Note Override
  if (has_human_override) {
    prompt_clauses.push(`[Director: ${record.directorNoteFromHuman.trim()}]`);
  }

  const combined_cues = prompt_clauses.join(", ");
  const cleaned_text = (dialogue_text || "").trim();

  return `Say the following with the same voice, ${combined_cues}: '${cleaned_text}'`;
}

/**
 * WHAT: Computes a deterministic pseudo-random jitter offset between -percentage and +percentage.
 * WHY: Prevents metronomic mechanical timing across hundreds of book lines while ensuring
 *      that audio timeline assembly remains 100% deterministic and reproducible across runs.
 * 
 * @param {string|number} seed_key 
 * @param {number} jitter_ratio - Default 0.12 (+/- 12%)
 * @returns {number} Multiplier between (1.0 - jitter_ratio) and (1.0 + jitter_ratio).
 */
function compute_deterministic_timing_jitter(seed_key, jitter_ratio = 0.12) {
  const safe_ratio = Number.isFinite(jitter_ratio) ? Math.max(0.0, Math.min(1.0, jitter_ratio)) : 0.12;
  const seed_string = String(seed_key || "default_seed");
  let hash_accum = 0;
  for (let idx = 0; idx < seed_string.length; idx++) {
    hash_accum = ((hash_accum << 5) - hash_accum) + seed_string.charCodeAt(idx);
    hash_accum |= 0;
  }
  // Map hash to 0.0 .. 1.0
  const normalized_hash = Math.abs(hash_accum % 1000) / 1000.0;
  // Map to (-safe_ratio .. +safe_ratio)
  const jitter_delta = (normalized_hash * 2.0 - 1.0) * safe_ratio;
  return Number((1.0 + jitter_delta).toFixed(3));
}

function derive_dramatic_pause_timing(current_segment, preceding_segment, options = {}) {
  const safe_current = current_segment && typeof current_segment === "object" ? current_segment : {};
  const safe_options = options && typeof options === "object" ? options : {};
  const current_text = String(safe_current.text || safe_current.content || "").trim();
  const preceding_text = preceding_segment && typeof preceding_segment === "object"
    ? String(preceding_segment.text || preceding_segment.content || "").trim()
    : "";

  const scene_tempo = safe_options.scene_tempo || safe_current.scene_tempo || "normal";
  const tempo_multiplier = scene_tempo === "fast" ? 0.75 : (scene_tempo === "slow" ? 1.25 : 1.0);
  const jitter_factor = safe_options.enable_jitter !== false
    ? compute_deterministic_timing_jitter(safe_current.line_id || safe_current.id || current_text)
    : 1.0;

  const preceding_has_dash = TRAILING_DASH_PATTERN.test(preceding_text);
  const current_has_dash = TRAILING_DASH_PATTERN.test(current_text);
  const dash_pattern = TRAILING_DASH_PATTERN;
  const ellipsis_pattern = TRAILING_ELLIPSIS_PATTERN;

  const prev_is_narrator = preceding_segment && preceding_segment.type === "narrator";
  const prev_speaker = !prev_is_narrator && preceding_segment
    ? String(preceding_segment.speaker || preceding_segment.character || "").trim().toLowerCase()
    : "";
  const curr_speaker = String(safe_current.speaker || safe_current.character || "").trim().toLowerCase();
  const is_speaker_switch = Boolean(prev_speaker && curr_speaker && prev_speaker !== curr_speaker);

  // WHAT: Distinguish Cross-Speaker Interruption from Self-Interruption / Trailing Thought (excluding narrator lines)
  const is_cross_speaker_interruption = preceding_has_dash && is_speaker_switch;
  const is_self_interruption = preceding_has_dash && Boolean(prev_speaker && curr_speaker && prev_speaker === curr_speaker);

  let base_seconds_before = 0.45;
  let base_seconds_after = 0.45;
  let overlap_seconds = 0.0;

  if (is_cross_speaker_interruption) {
    // Sharp cross-speaker interruption cut
    base_seconds_before = 0.0;
    overlap_seconds = -0.15; // 150ms overlap into cut-off speaker
  } else if (is_self_interruption) {
    // Speaker trails off on their own thought
    base_seconds_before = 0.75;
  } else if (current_segment.feltEmotion && current_segment.displayedEmotion) {
    // High subtext tension creates a pregnant hesitation before speaking
    const tension_gap = Math.abs(current_segment.feltEmotion.intensityBand - current_segment.displayedEmotion.intensityBand);
    if (tension_gap >= 2) {
      base_seconds_before = 0.95;
    }
  }

  // Trailing thought with ellipsis leaves a longer silence
  if (ellipsis_pattern.test(current_text)) {
    base_seconds_after = 0.85;
  }

  const seconds_before = Number((base_seconds_before * tempo_multiplier * (base_seconds_before > 0 ? jitter_factor : 1.0)).toFixed(3));
  const seconds_after = Number((base_seconds_after * tempo_multiplier * jitter_factor).toFixed(3));

  return {
    seconds_before,
    seconds_after,
    is_interrupted: current_has_dash,
    is_cross_speaker_interruption,
    overlap_seconds
  };
}

module.exports = {
  ACOUSTIC_DISTANCE_LEVELS,
  create_dialogue_performance_direction,
  compile_advanced_auk_performance_instruction,
  compute_deterministic_timing_jitter,
  derive_dramatic_pause_timing
};

