/**
 * WHAT: Pure functional audio prompt compilation and formatting module.
 * WHY:  Isolates AuK instruction synthesis, natural prose voice description normalization,
 *       and emotion mapping from the queue worker and file system operations.
 */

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

module.exports = {
  format_natural_auk_voice_description,
  transform_simple_emotion_label_into_rich_description_string,
  assemble_directorial_speech_prompt_blocks
};
