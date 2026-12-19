// =========================================================================
// PURE FUNCTIONAL EMOTIONAL ARC & INTENSITY MODELING SERVICE
// =========================================================================
// WHAT: Models emotional intensity as a dynamic state evolving across lines and scenes,
//       separating emotion type from intensity bands (1-5) and expression axis (suppressed vs released).
// WHY: Deciding emotion per line independently causes abrupt, jarring jumps in vocal acting.
//      Real dramatic performance follows build-ups, sustained tension, and gradual decay.

const resolve_paralinguistic_cues_extractor = typeof require === "function"
  ? require("./audio_prompt_formatter").extract_and_translate_paralinguistic_cues
  : (typeof window !== "undefined" ? window.extract_and_translate_paralinguistic_cues : null);

/**
 * WHAT: Discrete 5-tier intensity taxonomy mapping canonical emotions to specific vocal adjectives.
 * WHY: Speech models (AuK, Qwen3) respond far more reliably to calibrated descriptive bands
 *      than to continuous floating-point sliders.
 */
const EMOTIONAL_INTENSITY_BANDS_TABLE = {
  angry: [
    { band: 1, label: "irritated", description: "mildly annoyed, slight edge in tone" },
    { band: 2, label: "frustrated", description: "visibly displeased, strained patience" },
    { band: 3, label: "angry", description: "firm, stern, unmistakable anger" },
    { band: 4, label: "furious", description: "intense, seething, venomous fury" },
    { band: 5, label: "enraged", description: "explosive, ballistic, trembling with rage" }
  ],
  fearful: [
    { band: 1, label: "uneasy", description: "wary, hesitant, slight caution" },
    { band: 2, label: "anxious", description: "nervous, rapid breathing, unsettled" },
    { band: 3, label: "fearful", description: "scared, defensive, clear tremble" },
    { band: 4, label: "terrified", description: "intense terror, high-tension panic" },
    { band: 5, label: "hysterical", description: "paralyzed with dread, breathless shock" }
  ],
  sad: [
    { band: 1, label: "somber", description: "quiet, wistful, subdued" },
    { band: 2, label: "gloomy", description: "downcast, dejected, heavy cadence" },
    { band: 3, label: "sorrowful", description: "sad, melancholic, cracking voice" },
    { band: 4, label: "heartbroken", description: "grief-stricken, choked with emotion" },
    { band: 5, label: "despairing", description: "anguished, completely broken, weeping" }
  ],
  happy: [
    { band: 1, label: "content", description: "pleased, mild smile, relaxed" },
    { band: 2, label: "cheerful", description: "upbeat, warm, approachable" },
    { band: 3, label: "happy", description: "bright, joyful, noticeable lift" },
    { band: 4, label: "delighted", description: "radiant, laughing, energized" },
    { band: 5, label: "ecstatic", description: "euphoric, triumphant, bubbling over" }
  ],
  surprised: [
    { band: 1, label: "intrigued", description: "curious, caught by surprise" },
    { band: 2, label: "startled", description: "taken aback, sharp intake of air" },
    { band: 3, label: "surprised", description: "wide-eyed, clear astonishment" },
    { band: 4, label: "shocked", description: "stunned, disbelieving, breathless" },
    { band: 5, label: "thunderstruck", description: "dumbfounded, speech momentarily halted" }
  ],
  disgusted: [
    { band: 1, label: "distasteful", description: "mild disapproval, curled lip" },
    { band: 2, label: "scornful", description: "sneering, disdainful" },
    { band: 3, label: "disgusted", description: "revolted, unmistakable aversion" },
    { band: 4, label: "repulsed", description: "deep visceral disgust, shuddering" },
    { band: 5, label: "nauseated", description: "sickened, choking back nausea" }
  ],
  excited: [
    { band: 1, label: "eager", description: "engaged, focused interest" },
    { band: 2, label: "animated", description: "lively, brisk cadence" },
    { band: 3, label: "excited", description: "high-energy, spirited projection" },
    { band: 4, label: "thrilled", description: "exhilarated, electric delivery" },
    { band: 5, label: "fervent", description: "wild enthusiasm, breathless intensity" }
  ],
  calm: [
    { band: 1, label: "steady", description: "even, standard delivery" },
    { band: 2, label: "collected", description: "composed, unhurried" },
    { band: 3, label: "calm", description: "soothing, tranquil, soft pace" },
    { band: 4, label: "serene", description: "deeply peaceful, meditative" },
    { band: 5, label: "tranquil", description: "whisper-soft, utterly still" }
  ],
  neutral: [
    { band: 1, label: "neutral", description: "balanced, natural speech" },
    { band: 2, label: "neutral", description: "clear, balanced narrator prose" },
    { band: 3, label: "matter-of-fact", description: "direct, informative, factual" },
    { band: 4, label: "detached", description: "clinical, emotionally reserved" },
    { band: 5, label: "monotone", description: "flat, completely devoid of inflection" }
  ]
};

/**
 * WHAT: Maps an continuous intensity value (0.0 to 1.0) to an integer band (1 to 5).
 * 
 * @param {number} numeric_intensity_value 
 * @returns {number} Integer band 1, 2, 3, 4, or 5.
 */
function map_intensity_value_to_band_number(numeric_intensity_value) {
  const clamped_value = Math.max(0.0, Math.min(1.0, Number(numeric_intensity_value) || 0.0));
  if (clamped_value <= 0.20) return 1;
  if (clamped_value <= 0.40) return 2;
  if (clamped_value <= 0.65) return 3;
  if (clamped_value <= 0.85) return 4;
  return 5;
}

const EMOTION_SYNONYM_MAPPING = {
  anger: "angry",
  rage: "angry",
  fear: "fearful",
  terror: "fearful",
  sadness: "sad",
  grief: "sad",
  joy: "happy",
  happiness: "happy",
  surprise: "surprised",
  disgust: "disgusted",
  excitement: "excited"
};

/**
 * WHAT: Resolves the emotional intensity band descriptor for an emotion and numeric level.
 * 
 * @param {string} canonical_emotion 
 * @param {number} intensity_value_zero_to_one 
 * @returns {{ readonly band: number, readonly label: string, readonly description: string }}
 */
function resolve_emotional_intensity_band(canonical_emotion, intensity_value_zero_to_one) {
  const raw_key = (canonical_emotion || "neutral").trim().toLowerCase();
  const normalized_emotion_key = EMOTION_SYNONYM_MAPPING[raw_key] || raw_key;
  const bands_list = EMOTIONAL_INTENSITY_BANDS_TABLE[normalized_emotion_key] || EMOTIONAL_INTENSITY_BANDS_TABLE.neutral;
  const band_number = map_intensity_value_to_band_number(intensity_value_zero_to_one);
  const matched_band = bands_list.find(b => b.band === band_number) || bands_list[0];

  return {
    band: matched_band.band,
    label: matched_band.label,
    description: matched_band.description
  };
}

/**
 * WHAT: Updates a character's emotional intensity level across chronological dialogue lines.
 * WHY: Gradually pulls level back toward baseline via decay, while applying line triggers
 *      and capping sudden unnatural jumps between neighboring lines.
 * 
 * @param {Readonly<{
 *   previous_intensity: number,
 *   baseline_intensity: number,
 *   trigger_strength: number,
 *   lines_since_last_trigger?: number,
 *   decay_rate_per_line?: number,
 *   max_adjacent_jump?: number
 * }>} parameters_payload 
 * @returns {number} Updated intensity value bounded strictly between 0.0 and 1.0.
 */
function update_character_emotional_intensity(parameters_payload) {
  const safe_params = parameters_payload && typeof parameters_payload === "object" ? parameters_payload : {};
  const clamp_unit = (value, fallback) => {
    const num = Number.isFinite(value) ? value : fallback;
    return Math.max(0.0, Math.min(1.0, num));
  };

  const previous_intensity = clamp_unit(safe_params.previous_intensity, 0.2);
  const baseline_intensity = clamp_unit(safe_params.baseline_intensity, 0.2);
  const trigger_strength = Number.isFinite(safe_params.trigger_strength) ? safe_params.trigger_strength : 0.0;
  const raw_lines_since = safe_params.lines_since_last_trigger;
  const lines_since = Number.isFinite(raw_lines_since) ? Math.max(0, raw_lines_since) : 1;
  const decay_rate = clamp_unit(safe_params.decay_rate_per_line, 0.15);
  const max_jump = Number.isFinite(safe_params.max_adjacent_jump) ? Math.max(0.0, safe_params.max_adjacent_jump) : 0.30;

  // WHAT: Pull previous level back toward the baseline based on elapsed lines.
  // WHY: Without decay, a character who got furious remains furious indefinitely.
  const decayed_level = baseline_intensity + (previous_intensity - baseline_intensity) * Math.pow(1 - decay_rate, lines_since);

  // WHAT: Add this line's trigger.
  const raw_new_level = decayed_level + trigger_strength;

  // WHAT: Apply smoothing clamp unless the line's trigger was explicitly explosive (|trigger| >= 0.4).
  let smoothed_level = raw_new_level;
  const effective_max_jump = max_jump * Math.max(1, lines_since);
  if (Math.abs(trigger_strength) < 0.40) {
    const jump_delta = raw_new_level - previous_intensity;
    if (jump_delta > effective_max_jump) {
      smoothed_level = previous_intensity + effective_max_jump;
    } else if (jump_delta < -effective_max_jump) {
      smoothed_level = previous_intensity - effective_max_jump;
    }
  }

  return Number(Math.max(0.0, Math.min(1.0, smoothed_level)).toFixed(3));
}

/**
 * WHAT: Resolves baseline emotional intensity from the active interpersonal relationship state.
 * WHY: Hostile or tense relationships establish an elevated initial tension floor.
 * 
 * @param {string} relationship_status - e.g., "hostile", "tense", "estranged", "warm", "allied".
 * @param {string} tone - e.g., "hostile", "tense", "guarded", "warm", "neutral".
 * @returns {number} Baseline intensity between 0.10 and 0.55.
 */
function resolve_relationship_emotional_baseline(relationship_status, tone) {
  const norm_status = (relationship_status || "neutral").toLowerCase();
  const norm_tone = (tone || "neutral").toLowerCase();

  if (norm_status === "hostile" || norm_tone === "hostile") {
    return 0.55;
  }
  if (norm_status === "tense" || norm_tone === "tense" || norm_tone === "guarded") {
    return 0.40;
  }
  if (norm_status === "estranged") {
    return 0.35;
  }
  if (norm_status === "warm" || norm_tone === "warm" || norm_status === "allied") {
    return 0.15;
  }

  return 0.20; // Default calm/neutral baseline
}

/**
 * WHAT: Compiles full natural language instruction for AuK and Qwen3 conditioning.
 * WHY: Combines emotion, intensity band adjective, and expression axis (suppressed vs released)
 *      into an explicit vocal director cue.
 * 
 * @param {Readonly<{
 *   emotion: string,
 *   intensity_value: number,
 *   expression?: "suppressed" | "released" | "balanced",
 *   dialogue_text: string
 * }>} options 
 * @returns {string} Compiled prompt instruction string.
 */
function compile_auk_emotional_instruction(options) {
  const {
    emotion = "neutral",
    intensity_value = 0.4,
    expression = "balanced",
    dialogue_text = "",
    paralinguistic_prefix = ""
  } = options;
  const band_info = resolve_emotional_intensity_band(emotion, intensity_value);

  let expression_modifier = "";
  if (expression === "suppressed") {
    expression_modifier = "in a tight, suppressed, quiet, and controlled manner";
  } else if (expression === "released") {
    expression_modifier = "in an open, dynamic, outward, and projecting manner";
  } else {
    expression_modifier = "naturally";
  }

  const band_label = band_info.label;
  const band_num = band_info.band;

  return `Say the following with the same voice, ${paralinguistic_prefix}${expression_modifier}, with ${band_label} delivery (intensity ${band_num}/5, ${band_info.description}): '${dialogue_text}'`;
}

/**
 * WHAT: Builds the complete AuK Zero-Shot Voice Clone secondary instruction.
 * WHY: AuK Diffusion Transformer requires the template "Say the following [delivery] with the same voice: '{text}'"
 *      to dynamically modulate performance (whisper, shout, emotional delivery, subtext) without
 *      drifting away from the locked character anchor audio.
 *
 * @param {Readonly<{
 *   direction?: string,
 *   emotion?: string,
 *   intensity_value?: number,
 *   expression?: "suppressed" | "released" | "balanced",
 *   intent?: string,
 *   inject_breath?: boolean,
 *   dialogue_text: string,
 *   additional_cues?: readonly string[]
 * }>} options
 * @returns {string} Fully formed AuK clone instruction.
 */
function build_auk_clone_instruction(options) {
  const {
    direction,
    director_note,
    director_notes,
    emotion = "neutral",
    intensity_value = 0.4,
    expression = "balanced",
    intent,
    inject_breath = false,
    dialogue_text = "",
    additional_cues = []
  } = options;

  // WHAT: Extract any inline bracketed or asterisk-wrapped paralinguistic cues ([laughs], [sighs], etc.).
  // WHY: AuK does not take raw bracketed tokens in text; it interprets natural language performance instructions.
  const safe_dialogue_text = typeof dialogue_text === "string" ? dialogue_text : "";
  const paralinguistic_result = resolve_paralinguistic_cues_extractor
    ? resolve_paralinguistic_cues_extractor(safe_dialogue_text)
    : { sanitized_dialogue_text: safe_dialogue_text.trim(), descriptive_performance_cues: [], has_paralinguistic_cues: false };
  const clean_dialogue_text = paralinguistic_result.has_paralinguistic_cues
    ? paralinguistic_result.sanitized_dialogue_text
    : (paralinguistic_result.sanitized_dialogue_text || safe_dialogue_text.trim());

  // Combine extracted natural language cues with any explicit additional cues
  const combined_paralinguistic_cues = [
    ...paralinguistic_result.descriptive_performance_cues,
    ...(Array.isArray(additional_cues) ? additional_cues : [])
  ].filter((cue_item, cue_index, cue_array) => cue_array.indexOf(cue_item) === cue_index);

  const paralinguistic_prefix = combined_paralinguistic_cues.length > 0
    ? `${combined_paralinguistic_cues.join(", ")}, `
    : "";

  let base_instruction = "";
  const raw_direction = (direction || "").trim();
  const raw_director_note = (director_note || director_notes || "").trim();
  const director_suffix = raw_director_note ? ` [Director: ${raw_director_note}]` : "";

  if (raw_direction && raw_direction !== "default delivery" && raw_direction !== "calm delivery") {
    if (raw_direction.toLowerCase().startsWith("say the following")) {
      base_instruction = raw_direction;
    } else {
      const lower_direction = raw_direction.toLowerCase();
      if (lower_direction === "whisper" || lower_direction === "whispering" || lower_direction === "whispered") {
        base_instruction = `Say the following ${paralinguistic_prefix}in a whisper with the same voice${director_suffix}: '${clean_dialogue_text}'`;
      } else if (lower_direction === "shout" || lower_direction === "shouting" || lower_direction === "shouted" || lower_direction === "yelling" || lower_direction === "yell") {
        base_instruction = `Say the following ${paralinguistic_prefix}shouting with the same voice${director_suffix}: '${clean_dialogue_text}'`;
      } else if (lower_direction.startsWith("spoken ") || lower_direction.startsWith("delivered ") || lower_direction.startsWith("in ") || lower_direction.startsWith("with ")) {
        base_instruction = `Say the following with the same voice, ${paralinguistic_prefix}${raw_direction}${director_suffix}: '${clean_dialogue_text}'`;
      } else if (lower_direction.endsWith("ly")) {
        base_instruction = `Say the following ${paralinguistic_prefix}${raw_direction} with the same voice${director_suffix}: '${clean_dialogue_text}'`;
      } else {
        base_instruction = `Say the following with the same voice, ${paralinguistic_prefix}in a ${raw_direction} tone${director_suffix}: '${clean_dialogue_text}'`;
      }
    }
  } else if (raw_director_note) {
    // If direction is default/empty, use the Director's Note directly as the delivery instruction
    base_instruction = `Say the following with the same voice, ${paralinguistic_prefix}${raw_director_note}: '${clean_dialogue_text}'`;
  } else {
    base_instruction = compile_auk_emotional_instruction({
      emotion,
      intensity_value,
      expression,
      dialogue_text: clean_dialogue_text,
      paralinguistic_prefix
    });
  }

  const subtext_fragment = intent ? `. Subtext: ${intent}` : "";
  const breath_fragment = inject_breath ? `. Preceded by an audible, subtle intake of breath.` : "";

  return `${base_instruction}${subtext_fragment}${breath_fragment}`;
}

/**
 * WHAT: Resolves intensity-calibrated drift thresholds for speaker embedding QC.
 * WHY: Shouts and high-intensity emotional deliveries naturally deform the vocal tract,
 *      causing lower cosine similarity to a neutral reference audio clip.
 * 
 * @param {number} intensity_band - Integer 1 to 5.
 * @returns {number} Calibrated cosine similarity threshold (0.60 to 0.75).
 */
function get_calibrated_drift_threshold(intensity_band) {
  switch (Number(intensity_band)) {
    case 5: return 0.60; // Screams / sobbing: allow lower similarity to neutral anchor
    case 4: return 0.65; // Intense shouting / crying
    case 3: return 0.70; // Pronounced emotion
    case 2: return 0.73; // Moderate emotion
    case 1:
    default: return 0.75; // Mild/neutral baseline
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    EMOTIONAL_INTENSITY_BANDS_TABLE,
    map_intensity_value_to_band_number,
    resolve_emotional_intensity_band,
    update_character_emotional_intensity,
    resolve_relationship_emotional_baseline,
    compile_auk_emotional_instruction,
    build_auk_clone_instruction,
    get_calibrated_drift_threshold
  };
}

if (typeof window !== "undefined") {
  window.build_auk_clone_instruction = build_auk_clone_instruction;
  window.compile_auk_emotional_instruction = compile_auk_emotional_instruction;
  window.resolve_emotional_intensity_band = resolve_emotional_intensity_band;
}
