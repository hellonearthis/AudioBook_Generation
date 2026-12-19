/**
 * WHAT: Pure functional audio prompt compilation and formatting module.
 * WHY:  Isolates AuK instruction synthesis, natural prose voice description normalization,
 *       and emotion mapping from the queue worker and file system operations.
 */

/**
 * WHAT: Comprehensive dictionary mapping paralinguistic and nonverbal sound tokens to
 *       natural language acting and delivery instructions.
 * WHY:  AuK Diffusion Transformer does not treat inline bracketed tokens (e.g. [laughs], [sighs])
 *       as special phonemes. Placing them in raw text causes the model to speak the word or stutter.
 *       Translating them to descriptive natural language performance prompts in the secondary input
 *       enables AuK to naturally perform laughs, sighs, whispers, giggles, yawns, and screams.
 */
const PARALINGUISTIC_CUE_TO_NATURAL_LANGUAGE_MAP = Object.freeze({
  laughs: "laughing with an amused chuckle",
  laugh: "laughing with an amused chuckle",
  chuckles: "chuckling with subdued amusement",
  chuckle: "chuckling with subdued amusement",
  giggles: "giggling with playful amusement",
  giggle: "giggling with playful amusement",
  snickers: "snickering with sarcastic mirth",
  snicker: "snickering with sarcastic mirth",
  sighs: "taking a heavy, audible sigh",
  sigh: "taking a heavy, audible sigh",
  whispers: "in a hushed, breathy whisper",
  whisper: "in a hushed, breathy whisper",
  whispered: "in a hushed, breathy whisper",
  whispering: "in a hushed, breathy whisper",
  yawns: "with a drowsy, yawning cadence",
  yawn: "with a drowsy, yawning cadence",
  screams: "in an intense, projected scream",
  scream: "in an intense, projected scream",
  screamed: "in an intense, projected scream",
  screaming: "in an intense, projected scream",
  yells: "shouting with forceful projection",
  yell: "shouting with forceful projection",
  yelled: "shouting with forceful projection",
  yelling: "shouting with forceful projection",
  shouts: "shouting with forceful projection",
  shout: "shouting with forceful projection",
  shouted: "shouting with forceful projection",
  shouting: "shouting with forceful projection",
  banter: "spoken with amused banter",
  "amused banter": "spoken with amused banter",
  gasps: "with a sharp, audible intake of breath",
  gasp: "with a sharp, audible intake of breath",
  coughs: "clearing throat with a dry cough",
  cough: "clearing throat with a dry cough",
  groans: "groaning with strained vocal weight",
  groan: "groaning with strained vocal weight",
  sobs: "sobbing with tearful, wavering breath",
  sob: "sobbing with tearful, wavering breath",
  cries: "crying with broken, emotional delivery",
  cry: "crying with broken, emotional delivery",
  whimpers: "whimpering with fragile, fearful tremor",
  whimper: "whimpering with fragile, fearful tremor",
  "clears throat": "clearing throat deliberately before speaking",
  "throat clear": "clearing throat deliberately before speaking",
  snorts: "snorting with derisive breath",
  snort: "snorting with derisive breath",
  shudders: "with a trembling, shuddering delivery",
  shudder: "with a trembling, shuddering delivery"
});

/**
 * WHAT: Strips enclosing dialogue quotation marks and decorative wrappers from speech text
 *       while strictly preserving internal contractions (don't, can't, it's, 'em).
 * WHY:  When book segments are parsed from raw text, they may be wrapped in curly quotes (“...”),
 *       single quotes ('...'), double quotes ("..."), guillemets («...»), or em-dashes (— ...).
 *       Feeding wrapping quotes into TTS engines or embedding them inside instructional templates
 *       (e.g. ' 'dialogue' ') causes awkward phoneme glitches, duration calculation errors,
 *       and punctuation artifacts.
 *
 * @param {string} raw_dialogue_text
 * @returns {string} Sanitized dialogue string with enclosing quotes stripped.
 */
function clean_and_strip_dialogue_quotes(raw_dialogue_text) {
  if (!raw_dialogue_text || typeof raw_dialogue_text !== "string") {
    return "";
  }

  let cleaned_text = raw_dialogue_text.trim();

  // Strip leading dialogue dashes (e.g. "— Other round" or "- Other round")
  cleaned_text = cleaned_text.replace(/^[—–\-]\s*/, "");

  // Match and strip matching outer enclosing quotes (curly double, curly single, straight double, straight single, guillemets)
  const outer_quotes_pattern = /^([“"‘'«])([\s\S]*?)([”"’'»])$/;
  const quotes_match = outer_quotes_pattern.exec(cleaned_text);
  if (quotes_match) {
    cleaned_text = quotes_match[2].trim();
  } else {
    // If only leading quote or only trailing quote exists due to split dialogue
    cleaned_text = cleaned_text
      .replace(/^[“"‘'«]/, "")
      .replace(/[”"’'»]$/, "")
      .trim();
  }

  return cleaned_text;
}

/**
 * WHAT: Extracts inline bracketed or asterisk-wrapped paralinguistic cues and translates them
 *       into natural language performance instructions while producing clean dialogue text.
 * WHY:  Enables AuK (AuK-01 Instruct-TTS & AuK-02 Voice Clone) to serve as the default system
 *       that interprets paralinguistic cues in natural language without audio glitches.
 *
 * @param {string} raw_dialogue_text - Raw dialogue string potentially containing [laughs], *sighs*, etc.
 * @returns {Readonly<{
 *   sanitized_dialogue_text: string,
 *   extracted_cues: readonly string[],
 *   descriptive_performance_cues: readonly string[],
 *   has_paralinguistic_cues: boolean
 * }>}
 */
function extract_and_translate_paralinguistic_cues(raw_dialogue_text) {
  if (!raw_dialogue_text || typeof raw_dialogue_text !== "string") {
    return Object.freeze({
      sanitized_dialogue_text: "",
      extracted_cues: Object.freeze([]),
      descriptive_performance_cues: Object.freeze([]),
      has_paralinguistic_cues: false
    });
  }

  const extracted_cue_tokens_list = [];
  const descriptive_cues_list = [];

  // Match bracketed cues like [laughs], [sighs], [clears throat] or asterisk cues like *laughs*, *sighs*
  const paralinguistic_regex_pattern = /(?:\[|\*)([a-zA-Z\s]{2,30}?)(?:\]|\*)/g;

  let match_result_cursor = paralinguistic_regex_pattern.exec(raw_dialogue_text);
  while (match_result_cursor !== null) {
    const raw_token_content = match_result_cursor[1].trim().toLowerCase();
    extracted_cue_tokens_list.push(raw_token_content);

    // Check exact dictionary match or partial phrase match
    let translated_description = PARALINGUISTIC_CUE_TO_NATURAL_LANGUAGE_MAP[raw_token_content];
    if (!translated_description) {
      // Check for partial keywords inside compound cues (e.g. "laughs softly", "deep sigh", "quiet chuckle")
      for (const [dictionary_cue_key, dictionary_description_value] of Object.entries(PARALINGUISTIC_CUE_TO_NATURAL_LANGUAGE_MAP)) {
        if (raw_token_content.includes(dictionary_cue_key)) {
          translated_description = dictionary_description_value;
          break;
        }
      }
    }

    if (translated_description && !descriptive_cues_list.includes(translated_description)) {
      descriptive_cues_list.push(translated_description);
    } else if (!translated_description) {
      // Fallback for custom or novel cues (e.g. "trembles"): convert to natural delivery phrase
      const fallback_description = `with a ${raw_token_content} delivery`;
      if (!descriptive_cues_list.includes(fallback_description)) {
        descriptive_cues_list.push(fallback_description);
      }
    }

    match_result_cursor = paralinguistic_regex_pattern.exec(raw_dialogue_text);
  }

  // Strip matched paralinguistic tags and tidy up whitespace/punctuation
  let sanitized_dialogue_text = raw_dialogue_text
    .replace(/(?:\[|\*)[a-zA-Z\s]{2,30}?(?:\]|\*)/g, " ")
    .replace(/\s*,\s*,+/g, ",")
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/^[,\s]+/, "")
    .replace(/[,\s]+$/, "")
    .replace(/\s+/g, " ")
    .trim();

  // WHAT: Strip enclosing dialogue quotes (single, double, curly, guillemets, dashes).
  // WHY: Dialogue may be imported as 'other round' or “other round” or other round without quotes.
  //      Sanitizing enclosing quotes prevents redundant nested quotes in templates and TTS stutter.
  sanitized_dialogue_text = clean_and_strip_dialogue_quotes(sanitized_dialogue_text);

  return Object.freeze({
    sanitized_dialogue_text,
    extracted_cues: Object.freeze(extracted_cue_tokens_list),
    descriptive_performance_cues: Object.freeze(descriptive_cues_list),
    has_paralinguistic_cues: extracted_cue_tokens_list.length > 0
  });
}

/**
 * WHAT: Normalizes structured voice profile text into a fluent single descriptive sentence.
 * WHY:  AuK Instruct-TTS attention heads get confused by multi-line YAML headers ("Voice Profile:", etc.),
 *       causing phrase stuttering or sentence restarts. This pure function converts structured profiles
 *       into single-line natural prose with guaranteed dry studio isolation tags.
 *
 * @param {string} raw_description_text - Raw design prompt or multi-line character description.
 * @returns {string} Clean, natural-sounding descriptive sentence without newlines or key-value headers.
 */
function format_natural_auk_voice_description(raw_description_text) {
  if (!raw_description_text || typeof raw_description_text !== "string") {
    return "A clear, natural, and warm speaking voice in a dry studio environment with zero reverb.";
  }

  // Split lines and discard blank lines
  const raw_lines = raw_description_text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const descriptive_clauses = [];

  for (const single_line of raw_lines) {
    // Strip common section headers
    const stripped_line = single_line.replace(
      /^(Voice Profile|Character Type|Gender|Age Category|Vocal Demeanor|Directorial Notes|Acoustic Environment):\s*/i,
      ""
    ).trim();
    if (stripped_line && !descriptive_clauses.includes(stripped_line)) {
      descriptive_clauses.push(stripped_line);
    }
  }

  let merged_description = descriptive_clauses.join(". ");

  // Deduplicate exact consecutive duplicated sentences or phrases
  merged_description = merged_description.replace(/([^.]+?\b)\s*\.\s*\1/gi, "$1");

  // Clean trailing punctuation and normalize whitespace
  merged_description = merged_description
    .replace(/["']/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*\.\s*\./g, ".")
    .replace(/\.+$/, "")
    .trim();

  // Ensure mandatory dry studio isolation conditioning
  if (!merged_description.toLowerCase().includes("zero reverb") && !merged_description.toLowerCase().includes("dry studio")) {
    merged_description += ". Dry studio recording, close-microphone, soundproof vocal booth, zero reverb, zero echo.";
  }

  return merged_description;
}

/**
 * WHAT: Maps shorthand emotion tags into rich paralinguistic acoustic descriptions.
 * WHY:  AuK produces richer, more expressive vocal dynamics when given descriptive acoustic cues.
 *
 * @param {string} raw_emotion_label_string - Input emotion string (e.g. "angry", "sad", "whispered").
 * @returns {string} Expanded descriptive phrase.
 */
function transform_simple_emotion_label_into_rich_description_string(raw_emotion_label_string) {
  if (!raw_emotion_label_string || typeof raw_emotion_label_string !== "string") {
    return "calm and neutral";
  }
  const normalized_emotion_label_string = raw_emotion_label_string.toLowerCase().trim();

  if (normalized_emotion_label_string.includes("happy") || normalized_emotion_label_string.includes("joyous")) {
    return "bubbly, energetic, and optimistic";
  }
  if (normalized_emotion_label_string.includes("sad") || normalized_emotion_label_string.includes("somber") || normalized_emotion_label_string.includes("melancholy")) {
    return "hollow, breathy, and melancholic";
  }
  if (normalized_emotion_label_string.includes("angry") || normalized_emotion_label_string.includes("intense")) {
    return "intense, aggressive, and booming";
  }
  if (normalized_emotion_label_string.includes("fearful") || normalized_emotion_label_string.includes("anxious") || normalized_emotion_label_string.includes("terrified") || normalized_emotion_label_string.includes("trembling")) {
    return "shaky, trembling, and anxious";
  }
  if (normalized_emotion_label_string.includes("whispered") || normalized_emotion_label_string.includes("intimate") || normalized_emotion_label_string.includes("whisper")) {
    return "intimate, quiet, and breathy";
  }
  if (normalized_emotion_label_string.includes("excited")) {
    return "joyous, rapid, and enthusiastic";
  }
  if (normalized_emotion_label_string.includes("surprised") || normalized_emotion_label_string.includes("shocked")) {
    return "shocked, breathless, and wide-eyed";
  }
  if (normalized_emotion_label_string.includes("disgusted") || normalized_emotion_label_string.includes("bitter")) {
    return "bitter, sneering, and resentful";
  }

  return raw_emotion_label_string;
}

/**
 * WHAT: Pure functional compiler assembling voice quality, prosody, style, and emotion prompt blocks for AuK.
 * WHY:  Decouples multi-layered directorial prompt assembly and subtext injection from the audio queue service,
 *       ensuring deterministic output and 100% testability.
 *
 * @param {Readonly<Object>} directorial_parameters_record - Synthesis style parameters.
 * @returns {Readonly<Object>} Record containing compiled prompt blocks, rich emotion label, and final assembled string.
 */
function assemble_directorial_speech_prompt_blocks(directorial_parameters_record) {
  const speaker_gender_specification = directorial_parameters_record.speaker_gender_specification || "neutral";
  const speaker_age_specification = directorial_parameters_record.speaker_age_specification || "adult";
  const speaker_personality_traits = directorial_parameters_record.speaker_personality_traits || "clear tone";
  const speaker_voice_profile = (directorial_parameters_record.speaker_voice_profile || "").trim();

  const active_pitch_level = directorial_parameters_record.active_pitch_level || "balanced";
  const active_pacing_level = directorial_parameters_record.active_pacing_level || "steady speaking speed";
  const active_acting_style = directorial_parameters_record.active_acting_style || "natural narrator";
  const active_emotional_state = directorial_parameters_record.active_emotional_state || "neutral";

  const raw_segment_intent = (directorial_parameters_record.raw_segment_intent || "").trim();
  const raw_segment_energy = typeof directorial_parameters_record.raw_segment_energy === "number"
    ? directorial_parameters_record.raw_segment_energy
    : 1.0;
  const inject_breath_flag = directorial_parameters_record.inject_breath_flag !== false;

  const has_rich_qwen_style_metadata = Boolean(directorial_parameters_record.has_rich_qwen_style_metadata);
  const rich_qwen_style_texture = directorial_parameters_record.rich_qwen_style_texture || speaker_personality_traits;
  const rich_qwen_style_persona = directorial_parameters_record.rich_qwen_style_persona || active_acting_style;
  const rich_qwen_style_technique = directorial_parameters_record.rich_qwen_style_technique || "steady cadence and rhythmic speech";
  const rich_qwen_style_emotion = directorial_parameters_record.rich_qwen_style_emotion || active_emotional_state;
  const inline_qwen_style_object = directorial_parameters_record.inline_qwen_style_object || null;

  let compiled_voice_quality_block = "";
  let compiled_prosody_block = "";
  let compiled_style_block = "";
  let compiled_emotion_block = "";
  let rich_emotional_description_string = "";

  if (has_rich_qwen_style_metadata) {
    rich_emotional_description_string = rich_qwen_style_emotion || active_emotional_state;
    const voice_profile_prefix = speaker_voice_profile ? `${speaker_voice_profile}. ` : "";

    if (inline_qwen_style_object) {
      const qwen_inline_age = inline_qwen_style_object.age_range || speaker_age_specification;
      const qwen_inline_gender = inline_qwen_style_object.gender || speaker_gender_specification;
      const qwen_inline_pitch = inline_qwen_style_object.pitch || active_pitch_level;
      const qwen_inline_pacing = inline_qwen_style_object.pacing || active_pacing_level;
      const qwen_inline_cadence = inline_qwen_style_object.cadence || "steady cadence";

      compiled_voice_quality_block = `Voice Quality: ${voice_profile_prefix}Base voice is ${speaker_age_specification.toLowerCase()} ${speaker_gender_specification.toLowerCase()} with a ${speaker_personality_traits.toLowerCase()} tone. Subtly influenced by a ${qwen_inline_pitch.toLowerCase()} pitch and a ${rich_qwen_style_texture.toLowerCase()} texture.`;
      compiled_prosody_block = `Prosody: Core pacing is ${active_pacing_level}. Gently inflected with ${qwen_inline_pacing.toLowerCase()} pacing and ${qwen_inline_cadence.toLowerCase()} speech.`;
      compiled_style_block = `Style: Base style is ${active_acting_style}. Softly nuanced by a ${rich_qwen_style_persona} persona, emphasizing ${rich_qwen_style_technique.toLowerCase()}.`;
      compiled_emotion_block = `Emotion: Emotionally grounded with subtle layers of ${rich_emotional_description_string}.`;
    } else {
      compiled_voice_quality_block = `Voice Quality: ${voice_profile_prefix}Base voice is ${speaker_age_specification.toLowerCase()} ${speaker_gender_specification.toLowerCase()} with a ${speaker_personality_traits.toLowerCase()} tone. Subtly influenced by a ${active_pitch_level} pitch and a ${rich_qwen_style_texture.toLowerCase()} texture.`;
      compiled_prosody_block = `Prosody: Core pacing is ${active_pacing_level} delivery, gently inflected with ${rich_qwen_style_technique.toLowerCase()} speech.`;
      compiled_style_block = `Style: Base style is ${active_acting_style}. Softly nuanced by a ${rich_qwen_style_persona} persona.`;
      compiled_emotion_block = `Emotion: Emotionally grounded with subtle layers of ${rich_emotional_description_string}.`;
    }
  } else {
    rich_emotional_description_string = transform_simple_emotion_label_into_rich_description_string(active_emotional_state);
    const voice_profile_prefix = speaker_voice_profile ? `${speaker_voice_profile}. ` : "";
    compiled_voice_quality_block = `Voice Quality: ${voice_profile_prefix}${speaker_age_specification.toLowerCase()} ${speaker_gender_specification.toLowerCase()} with a ${active_pitch_level} pitch and a ${speaker_personality_traits.toLowerCase()} texture.`;
    compiled_prosody_block = `Prosody: ${active_pacing_level} delivery, featuring steady cadence and rhythmic speech.`;
    compiled_style_block = `Style: ${active_acting_style}.`;
    compiled_emotion_block = `Emotion: ${rich_emotional_description_string}.`;
  }

  // Inject subtext, breath intake, and energy intensity
  let augmented_emotion_block = compiled_emotion_block;
  let augmented_prosody_block = compiled_prosody_block;
  let augmented_voice_quality_block = compiled_voice_quality_block;
  let augmented_rich_emotion_string = rich_emotional_description_string;

  if (raw_segment_intent) {
    augmented_emotion_block += ` Subtext and dramatic intent: ${raw_segment_intent}.`;
    augmented_rich_emotion_string += ` (intent: ${raw_segment_intent})`;
  }
  if (inject_breath_flag) {
    augmented_prosody_block += ` Delivered with a subtle natural intake of breath before speaking.`;
  }
  if (raw_segment_energy !== 1.0) {
    const energy_label = raw_segment_energy > 1.3 ? "high dynamic energy" : (raw_segment_energy < 0.7 ? "subdued low energy" : "moderate energy");
    augmented_voice_quality_block += ` Intensity: ${energy_label}.`;
  }

  const generated_qwen3_style_prompt_string = `${augmented_voice_quality_block} ${augmented_prosody_block} ${compiled_style_block} ${augmented_emotion_block}`.trim();

  return Object.freeze({
    compiled_voice_quality_block: augmented_voice_quality_block,
    compiled_prosody_block: augmented_prosody_block,
    compiled_style_block,
    compiled_emotion_block: augmented_emotion_block,
    rich_emotional_description_string: augmented_rich_emotion_string,
    generated_qwen3_style_prompt_string
  });
}

// =========================================================================
// AUK-NATIVE PROMPTING, 30s BUDGET CHUNKING & TWO-PASS WORKFLOW HELPERS
// =========================================================================

const AUK_NONVERBAL_PHRASE_MAP = Object.freeze({
  laughs: "laughter",
  laugh: "laughter",
  laughing: "laughter",
  chuckles: "laughter",
  chuckle: "laughter",
  chuckling: "laughter",
  giggles: "laughter",
  giggle: "laughter",
  giggling: "laughter",
  sighs: "sigh",
  sigh: "sigh",
  sighing: "sigh",
  coughs: "cough",
  cough: "cough",
  coughing: "cough",
  gasps: "breath",
  gasp: "breath",
  gasping: "breath",
  breath: "breath",
  breathes: "breath",
  breathe: "breath",
  yawns: "sigh",
  yawn: "sigh"
});

const AUK_EMOTION_MATCHERS = Object.freeze([
  Object.freeze({ canonical: "happy", regex: /\b(happy|cheerful|joy|joyful|amused|gleeful|delighted)\b/i }),
  Object.freeze({ canonical: "angry", regex: /\b(angry|anger|furious|mad|snarl|rage|enraged|hostile)\b/i }),
  Object.freeze({ canonical: "sad", regex: /\b(sad|sadness|sorrow|weary|grief|mourn|melancholy|heartbroken|depressed)\b/i }),
  Object.freeze({ canonical: "fearful", regex: /\b(fear|fearful|afraid|scared|terrified|panic|anxious|dread)\b/i }),
  Object.freeze({ canonical: "surprised", regex: /\b(surprised|surprise|shocked|astonished|startled)\b/i }),
  Object.freeze({ canonical: "disgusted", regex: /\b(disgust|disgusted|revulsion|repulsed)\b/i }),
  Object.freeze({ canonical: "excited", regex: /\b(excited|excitement|exult|thrilled|enthusiastic|eager)\b/i })
]);

/**
 * WHAT: Estimates speech generation duration using Comfyui-Auk-T8/duration.py byte-weight rules.
 * WHY:  Matches AuK's internal PE duration estimator (0.0656s per EN byte, 0.0803s per CJK byte,
 *       0.3 speed boost for <10 UTF-8 bytes) clamped cleanly to [0.6, 30.0] seconds.
 *
 * @param {string} raw_text
 * @param {number} max_seconds
 * @returns {number}
 */
/**
 * WHAT: Greedily packs ordered text units into chunks that stay within the AuK duration budget.
 * WHY:  Eliminates duplicated word/clause/sentence packing loops inside split_text_for_auk_30s_budget
 *       while preserving original ordering and spacing.
 *
 * @param {ReadonlyArray<string>} ordered_text_units
 * @param {number} max_chunk_seconds
 * @returns {ReadonlyArray<string>}
 */
function pack_text_units_within_auk_budget(ordered_text_units, max_chunk_seconds) {
  const packed_chunks = [];
  let active_chunk_text = "";

  for (const text_unit of ordered_text_units) {
    const candidate_chunk_text = active_chunk_text ? `${active_chunk_text} ${text_unit}` : text_unit;
    if (active_chunk_text && estimate_auk_tts_seconds(candidate_chunk_text) > max_chunk_seconds) {
      packed_chunks.push(active_chunk_text);
      active_chunk_text = text_unit;
    } else {
      active_chunk_text = candidate_chunk_text;
    }
  }

  if (active_chunk_text) {
    packed_chunks.push(active_chunk_text);
  }
  return packed_chunks;
}

/**
 * WHAT: Deep-clones a JSON-serializable workflow object cleanly in both Node and browser contexts.
 * WHY:  Prefers native structuredClone when available, falling back to JSON round-trip in older runtimes.
 *
 * @param {Readonly<Record<string, any>>} source_graph_object
 * @returns {Record<string, any>}
 */
function clone_workflow_graph_safely(source_graph_object) {
  const normalized_source_object = source_graph_object || {};
  if (typeof structuredClone === "function") {
    return structuredClone(normalized_source_object);
  }
  return JSON.parse(JSON.stringify(normalized_source_object));
}

/**
 * WHAT: Classifies a single Unicode code point as CJK ("zh"), ASCII Latin ("en"), or neutral (null).
 * WHY:  Replacing per-character regular expressions with integer range comparisons eliminates
 *       thousands of regex evaluations when chunking long narration blocks under AuK's 30s budget.
 *
 * @param {number} unicode_code_point
 * @returns {"zh" | "en" | null}
 */
function classify_character_language_code_point(unicode_code_point) {
  if (
    (unicode_code_point >= 0x3400 && unicode_code_point <= 0x4dbf) ||
    (unicode_code_point >= 0x4e00 && unicode_code_point <= 0x9fff) ||
    (unicode_code_point >= 0xf900 && unicode_code_point <= 0xfaff)
  ) {
    return "zh";
  }
  if (
    (unicode_code_point >= 0x41 && unicode_code_point <= 0x5a) ||
    (unicode_code_point >= 0x61 && unicode_code_point <= 0x7a)
  ) {
    return "en";
  }
  return null;
}

function estimate_auk_tts_seconds(raw_text, max_seconds = 30.0) {
  const trimmed_source_text = String(raw_text || "").trim();
  if (!trimmed_source_text) {
    return 0.6;
  }

  // WHAT: Precompute per-code-point languages and UTF-8 byte lengths in a single forward pass.
  // WHY:  Avoids allocating an extra Array.from copy and running regexes on every character
  //       while keeping identical byte-weight math to Comfyui-Auk-T8/duration.py.
  const character_language_codes = [];
  const character_utf8_byte_lengths = [];
  let has_any_cjk_character = false;
  let total_utf8_bytes = 0;

  for (let string_unit_index = 0; string_unit_index < trimmed_source_text.length; ) {
    const unicode_code_point = trimmed_source_text.codePointAt(string_unit_index) || 0;
    const utf16_code_unit_width = unicode_code_point > 0xffff ? 2 : 1;
    const utf8_byte_length =
      unicode_code_point <= 0x7f ? 1 :
      unicode_code_point <= 0x7ff ? 2 :
      unicode_code_point <= 0xffff ? 3 : 4;
    const detected_language_code = classify_character_language_code_point(unicode_code_point);

    if (detected_language_code === "zh") {
      has_any_cjk_character = true;
    }

    character_language_codes.push(detected_language_code);
    character_utf8_byte_lengths.push(utf8_byte_length);
    total_utf8_bytes += utf8_byte_length;
    string_unit_index += utf16_code_unit_width;
  }

  const fallback_language_code = has_any_cjk_character ? "zh" : "en";
  const character_count = character_language_codes.length;
  const next_known_language_codes = new Array(character_count).fill(null);
  let next_language_cursor = null;

  for (let reverse_character_index = character_count - 1; reverse_character_index >= 0; reverse_character_index--) {
    if (character_language_codes[reverse_character_index] !== null) {
      next_language_cursor = character_language_codes[reverse_character_index];
    }
    next_known_language_codes[reverse_character_index] = next_language_cursor;
  }

  let total_weight_seconds = 0.0;
  let previous_known_language_code = null;

  for (let character_index = 0; character_index < character_count; character_index++) {
    let active_language_code = character_language_codes[character_index];
    if (active_language_code === null) {
      active_language_code =
        previous_known_language_code ||
        next_known_language_codes[character_index] ||
        fallback_language_code;
    } else {
      previous_known_language_code = active_language_code;
    }

    const seconds_per_utf8_byte = active_language_code === "zh" ? 0.0803 : 0.0656;
    total_weight_seconds += character_utf8_byte_lengths[character_index] * seconds_per_utf8_byte;
  }

  const short_text_speed = total_utf8_bytes < 10 ? 0.3 : 1.0;
  const sample_rate = 24000;
  const hop_length = 256;
  const frame_count = Math.floor((total_weight_seconds * sample_rate) / hop_length / short_text_speed);
  const raw_seconds = (frame_count * hop_length) / sample_rate;
  const stepped_seconds = Math.ceil(raw_seconds * 10.0 - 1e-9) / 10.0;

  return Math.min(Number(max_seconds), Math.max(0.6, stepped_seconds));
}

/**
 * WHAT: Splits overly long text into chunks each fitting comfortably under AuK's 30s sequence limit.
 * WHY:  AuK does not auto-split long text; paired with a <=6s reference clip, keeping each
 *       chunk <= 18s prevents truncation, rushing, and 30s overflow errors.
 *
 * @param {string} raw_text
 * @param {number} max_chunk_seconds
 * @returns {ReadonlyArray<string>}
 */
function split_text_for_auk_30s_budget(raw_text, max_chunk_seconds = 18.0) {
  const trimmed = String(raw_text || "").trim();
  if (!trimmed) {
    return Object.freeze([]);
  }

  if (estimate_auk_tts_seconds(trimmed) <= max_chunk_seconds) {
    return Object.freeze([trimmed]);
  }

  // WHAT: Expands any single sentence that exceeds the budget into clause or word-sized units.
  // WHY:  Packing clauses first preserves natural breathing pauses before falling back to words.
  const expand_oversized_unit = (unit_text) => {
    const clean_unit = unit_text.trim();
    if (!clean_unit) return [];
    if (estimate_auk_tts_seconds(clean_unit) <= max_chunk_seconds) {
      return [clean_unit];
    }

    const clause_parts = clean_unit.split(/(?<=[,;:])\s+/).filter(Boolean);
    if (clause_parts.length > 1) {
      const atomic_clause_units = clause_parts.flatMap((clause_item) =>
        estimate_auk_tts_seconds(clause_item) <= max_chunk_seconds
          ? [clause_item]
          : pack_text_units_within_auk_budget(clause_item.split(/\s+/).filter(Boolean), max_chunk_seconds)
      );
      return pack_text_units_within_auk_budget(atomic_clause_units, max_chunk_seconds);
    }

    return pack_text_units_within_auk_budget(clean_unit.split(/\s+/).filter(Boolean), max_chunk_seconds);
  };

  const sentences = trimmed.split(/(?<=[.!?])\s+/).filter(Boolean);
  const atomic_units = sentences.flatMap(expand_oversized_unit);

  return Object.freeze(pack_text_units_within_auk_budget(atomic_units, max_chunk_seconds));
}

/**
 * WHAT: Extracts a Comfyui-Auk-T8 Nonverbal Sound Editing instruction from inline tags.
 * WHY:  Comfyui-Auk-T8 task_templates._nonverbal_instruction requires exact phrases like
 *       "Add laughter at the start" or "Add sigh at the end" in Pass 2 rather than Pass 1 text.
 *
 * @param {string} raw_text
 * @returns {string|null}
 */
function extract_auk_nonverbal_edit_instruction(raw_text) {
  const source_text = String(raw_text || "").trim();
  if (!source_text) {
    return null;
  }

  const tag_regex = /(?:\[|\*)([a-zA-Z\s]{2,30}?)(?:\]|\*)/g;
  let tag_match;
  while ((tag_match = tag_regex.exec(source_text)) !== null) {
    const token_words = tag_match[1].trim().toLowerCase().split(/\s+/);
    let mapped_sound = null;
    for (const token_word of token_words) {
      if (AUK_NONVERBAL_PHRASE_MAP[token_word]) {
        mapped_sound = AUK_NONVERBAL_PHRASE_MAP[token_word];
        break;
      }
    }

    if (mapped_sound) {
      const trailing_spoken_text = source_text
        .slice(tag_match.index + tag_match[0].length)
        .replace(/['"“”‘’\s.,!?;:]/g, "");
      const relative_position = source_text.length > 0 ? tag_match.index / source_text.length : 0;
      const position_phrase = (trailing_spoken_text.length === 0 || relative_position >= 0.7)
        ? "at the end"
        : "at the start";
      return `Add ${mapped_sound} ${position_phrase}`;
    }
  }

  return null;
}

/**
 * WHAT: Strips embedded transcripts and negated emotion phrases from raw acting directions.
 * WHY:  render.instruction embeds the spoken text (`Say the following...: '...'`) and notes
 *       sometimes contain negations ("not angry", "without fear"), which otherwise trigger
 *       false-positive Pass 2 Emotion Editing or Whisper Conversion.
 *
 * @param {string} raw_direction_str
 * @returns {string}
 */
function sanitize_direction_for_auk_pass2(raw_direction_str) {
  let cleaned = String(raw_direction_str || "").trim();
  if (!cleaned) return "";

  cleaned = cleaned.replace(/^Say\s+the\s+following\s+with\s+the\s+same\s+voice\s*,?\s*/i, "");
  cleaned = cleaned.replace(/:\s*['"“‘][\s\S]*['"”’]\s*$/g, "");
  cleaned = cleaned.replace(
    /\b(?:not|never|no|without|neither|nor)\s+(?:\w+\s+)?(?:happy|cheerful|joy(?:ful|ous)?|amused|angry|anger|furious|mad|sad(?:ness)?|sorrow|weary|fear(?:ful)?|afraid|scared|terrified|panic|surprised?|shocked|disgust(?:ed)?|excited|excitement|whisper(?:ed|ing|s)?)\b/gi,
    ""
  );
  return cleaned.trim();
}

/**
 * WHAT: Selects which Pass 2 edit nodes apply to a specific chunk in a multi-chunk AuK run.
 * WHY:  Whisper and Emotion styles must persist uniformly across every chunk (0..N-1), while
 *       start nonverbals belong on chunk 0 and end nonverbals belong on the final chunk (N-1).
 *
 * @param {ReadonlyArray<Readonly<{ task: string, primary: string, secondary?: string }>>} pass2_steps
 * @param {number} chunk_index
 * @param {number} total_chunks
 * @returns {ReadonlyArray<Readonly<{ task: string, primary: string, secondary?: string }>>}
 */
function select_auk_pass2_steps_for_chunk(pass2_steps = [], chunk_index = 0, total_chunks = 1) {
  const safe_steps = Array.isArray(pass2_steps) ? pass2_steps : [];
  const safe_total = Math.max(1, Number(total_chunks) || 1);
  return Object.freeze(
    safe_steps.filter((step_entry) => {
      if (!step_entry || !step_entry.task) return false;
      if (step_entry.task === "Nonverbal Sound Editing") {
        if (/\bat the end\b/i.test(String(step_entry.primary || ""))) {
          return chunk_index === safe_total - 1;
        }
        return chunk_index === 0;
      }
      return true;
    })
  );
}

/**
 * WHAT: Builds a pure two-pass Comfyui-Auk-T8 execution plan and chunked segments.
 * WHY:  Comfyui-Auk-T8 Zero-Shot TTS ignores secondary instructions; emotions, whispers,
 *       and nonverbal effects must execute as chained Pass 2 AuKGenerateEdit nodes.
 *
 * @param {Readonly<Object>} params
 * @returns {Readonly<Object>}
 */
function build_auk_two_pass_plan(params = {}) {
  const raw_dialogue_text = String(params.raw_dialogue_text || params.sanitized_dialogue_text || "").trim();
  const sanitized_dialogue_text = String(params.sanitized_dialogue_text || raw_dialogue_text).trim();
  const max_chunk_seconds = typeof params.max_chunk_seconds === "number" ? params.max_chunk_seconds : 18.0;
  const is_narrator = Boolean(params.is_narrator);
  const direction_str = sanitize_direction_for_auk_pass2(params.direction || "");
  const director_note_str = sanitize_direction_for_auk_pass2(params.director_note || "");
  const combined_direction_context = `${params.auk08_emotion || ""} ${params.emotion || ""} ${direction_str} ${director_note_str}`.trim();

  const pass2_steps = [];

  const has_whisper_tag = /\[whispers?\]|\*whispers?\*/i.test(raw_dialogue_text);
  // WHAT: Checking params.emotion alongside direction/director notes/auk08_emotion for whisper cues.
  // WHY:  Ensures selecting "whisper" or "whispered" in a card's emotion field triggers Pass 2
  //       Whisper Conversion rather than falling through to a clean zero-shot read.
  const whisper_search_source = is_narrator
    ? director_note_str
    : `${direction_str} ${director_note_str} ${params.auk08_emotion || ""} ${params.emotion || ""}`;
  const has_whisper_direction = /\bwhisper(?:ed|ing|s)?\b/i.test(whisper_search_source);

  if (Boolean(params.is_whisper) || has_whisper_tag || has_whisper_direction) {
    pass2_steps.push(Object.freeze({
      task: "Whisper Conversion",
      primary: "Convert to whisper",
      secondary: ""
    }));
  } else {
    const primary_emotion_text = String(params.auk08_emotion || params.emotion || "").trim();
    const is_explicit_calm_or_neutral = /^(?:calm|neutral)$/i.test(primary_emotion_text);
    const search_haystack = is_narrator
      ? director_note_str
      : (is_explicit_calm_or_neutral ? `${direction_str} ${director_note_str}` : combined_direction_context);

    if (search_haystack.trim()) {
      for (const matcher_entry of AUK_EMOTION_MATCHERS) {
        if (matcher_entry.regex.test(search_haystack)) {
          pass2_steps.push(Object.freeze({
            task: "Emotion Editing",
            primary: matcher_entry.canonical,
            secondary: ""
          }));
          break;
        }
      }
    }
  }

  const nonverbal_instruction = extract_auk_nonverbal_edit_instruction(raw_dialogue_text);
  if (nonverbal_instruction) {
    pass2_steps.push(Object.freeze({
      task: "Nonverbal Sound Editing",
      primary: nonverbal_instruction,
      secondary: ""
    }));
  }

  return Object.freeze({
    pass1_task: "Zero-Shot TTS (Voice Clone)",
    pass1_primary: sanitized_dialogue_text,
    pass1_secondary: "",
    pass1_compiled_instruction: `Say the following with the same voice: "${sanitized_dialogue_text}"`,
    pass2_steps: Object.freeze(pass2_steps),
    chunks: split_text_for_auk_30s_budget(sanitized_dialogue_text, max_chunk_seconds)
  });
}

/**
 * WHAT: Constructs an immutable ComfyUI API graph chaining Pass 1 Zero-Shot TTS with optional Pass 2 edits.
 * WHY:  Shares the loaded AuKModelLoader engine node ["1", 0] without reloading VRAM, passes empty
 *       secondary in Pass 1, uses Auto Estimate unless overridden, and rewires Preview/Save outputs.
 *
 * @param {Readonly<Record<string, any>>} base_workflow_nodes
 * @param {string} chunk_text
 * @param {ReadonlyArray<Readonly<{ task: string, primary: string, secondary?: string }>>} pass2_steps
 * @param {number} seed_value
 * @param {number|undefined|null} explicit_gen_seconds
 * @returns {Record<string, any>}
 */
function build_auk_chained_workflow_graph(
  base_workflow_nodes,
  chunk_text,
  pass2_steps = [],
  seed_value = 12345,
  explicit_gen_seconds = null
) {
  const cloned_graph = clone_workflow_graph_safely(base_workflow_nodes);
  const safe_steps = Array.isArray(pass2_steps) ? pass2_steps : [];
  const use_manual_duration = typeof explicit_gen_seconds === "number" && explicit_gen_seconds > 0;
  const max_safe_manual_seconds = safe_steps.length > 0 ? 24.0 : 29.5;
  const clamped_manual_seconds = use_manual_duration
    ? Math.min(max_safe_manual_seconds, Math.max(0.6, explicit_gen_seconds))
    : null;

  if (cloned_graph["3"] && cloned_graph["3"].inputs) {
    cloned_graph["3"].inputs.task = "Zero-Shot TTS (Voice Clone)";
    cloned_graph["3"].inputs.primary = chunk_text;
    cloned_graph["3"].inputs.secondary = "";
    cloned_graph["3"].inputs.seed = seed_value;
    cloned_graph["3"].inputs.duration_mode = use_manual_duration
      ? "Manual Duration"
      : "Auto Estimate (TTS Recommended)";
    cloned_graph["3"].inputs.generation_seconds = use_manual_duration
      ? clamped_manual_seconds
      : estimate_auk_tts_seconds(chunk_text);
  }

  let last_audio_node_id = "3";

  safe_steps.forEach((step_entry, step_idx) => {
    const edit_node_id = String(10 + step_idx);
    cloned_graph[edit_node_id] = {
      inputs: {
        task: step_entry.task,
        primary: step_entry.primary,
        secondary: "",
        generation_seconds: 3,
        seed: seed_value + step_idx + 1,
        nfe_steps: 32,
        cfg_strength: 2,
        sway_sampling_coef: -1,
        duration_mode: "Auto Estimate (TTS Recommended)",
        engine: ["1", 0],
        input_audio: [last_audio_node_id, 0]
      },
      class_type: "AuKGenerateEdit",
      _meta: {
        title: `AuK Pass 2: ${step_entry.task}`
      }
    };
    last_audio_node_id = edit_node_id;
  });

  if (cloned_graph["4"] && cloned_graph["4"].inputs) {
    cloned_graph["4"].inputs.audio = [last_audio_node_id, 0];
  }
  if (cloned_graph["5"] && cloned_graph["5"].inputs) {
    cloned_graph["5"].inputs.audio = [last_audio_node_id, 0];
  }

  return cloned_graph;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    PARALINGUISTIC_CUE_TO_NATURAL_LANGUAGE_MAP,
    clean_and_strip_dialogue_quotes,
    extract_and_translate_paralinguistic_cues,
    format_natural_auk_voice_description,
    transform_simple_emotion_label_into_rich_description_string,
    assemble_directorial_speech_prompt_blocks,
    estimate_auk_tts_seconds,
    split_text_for_auk_30s_budget,
    extract_auk_nonverbal_edit_instruction,
    sanitize_direction_for_auk_pass2,
    select_auk_pass2_steps_for_chunk,
    build_auk_two_pass_plan,
    build_auk_chained_workflow_graph
  };
}

if (typeof window !== "undefined") {
  window.PARALINGUISTIC_CUE_TO_NATURAL_LANGUAGE_MAP = PARALINGUISTIC_CUE_TO_NATURAL_LANGUAGE_MAP;
  window.clean_and_strip_dialogue_quotes = clean_and_strip_dialogue_quotes;
  window.extract_and_translate_paralinguistic_cues = extract_and_translate_paralinguistic_cues;
  window.format_natural_auk_voice_description = format_natural_auk_voice_description;
  window.transform_simple_emotion_label_into_rich_description_string = transform_simple_emotion_label_into_rich_description_string;
  window.assemble_directorial_speech_prompt_blocks = assemble_directorial_speech_prompt_blocks;
  window.estimate_auk_tts_seconds = estimate_auk_tts_seconds;
  window.split_text_for_auk_30s_budget = split_text_for_auk_30s_budget;
  window.extract_auk_nonverbal_edit_instruction = extract_auk_nonverbal_edit_instruction;
  window.sanitize_direction_for_auk_pass2 = sanitize_direction_for_auk_pass2;
  window.select_auk_pass2_steps_for_chunk = select_auk_pass2_steps_for_chunk;
  window.build_auk_two_pass_plan = build_auk_two_pass_plan;
  window.build_auk_chained_workflow_graph = build_auk_chained_workflow_graph;
}
