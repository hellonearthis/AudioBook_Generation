/**
 * WHAT: Pure functional HTML card template generation module for the Screenplay Editor.
 * WHY:  Decouples complex HTML template interpolation and badge formatting from
 *       DOM node creation, mutation, and event listener lifecycle in renderer/js/editor.js.
 */

/**
 * WHAT: Escapes unsafe HTML characters in a string.
 * WHY:  Prevents broken markup and cross-site scripting when injecting user-supplied text
 *       into contenteditable spans and HTML attributes.
 *
 * @param {string} raw_string_value - The unescaped text input.
 * @returns {string} Sanitized string with HTML entities replaced.
 */
function escape_html_attribute_or_text(raw_string_value) {
  if (typeof raw_string_value !== "string") {
    return "";
  }
  return raw_string_value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * WHAT: Generates an HTML <option> string for character voice selection dropdowns.
 * WHY:  Pure generator enabling deterministic unit testing without DOM element dependencies.
 *
 * @param {readonly string[]} list_of_known_character_names - Array of all known character identifiers.
 * @param {string} currently_selected_speaker_name - The active speaker to mark as selected.
 * @returns {string} Concatenated HTML <option> elements.
 */
function format_speaker_dropdown_options_html(
  list_of_known_character_names,
  currently_selected_speaker_name
) {
  const safe_character_names_list = Array.isArray(list_of_known_character_names)
    ? list_of_known_character_names
    : [];

  return safe_character_names_list
    .map((single_character_name) => {
      const is_selected_match = single_character_name === currently_selected_speaker_name;
      const selected_attribute_string = is_selected_match ? "selected" : "";
      const escaped_character_name = escape_html_attribute_or_text(single_character_name);
      return `<option value="${escaped_character_name}" ${selected_attribute_string}>${escaped_character_name}</option>`;
    })
    .join("");
}

/**
 * WHAT: Generates the take selection dropdown HTML pill for cards with multiple audio takes.
 * WHY:  Isolates take switching markup from the main card container.
 *
 * @param {number} segment_index_counter - The index position of the card.
 * @param {readonly Object[]} audio_take_versions_list - List of recorded audio takes.
 * @returns {string} HTML string containing the take select dropdown, or empty string if no takes exist.
 */
function format_take_select_pill_html(segment_index_counter, audio_take_versions_list) {
  if (!Array.isArray(audio_take_versions_list) || audio_take_versions_list.length === 0) {
    return "";
  }

  const take_options_html = audio_take_versions_list
    .map((single_take_version_record) => {
      const is_active_take = Boolean(single_take_version_record.isActive);
      const selected_attribute_flag = is_active_take ? "selected" : "";
      const take_identifier = escape_html_attribute_or_text(String(single_take_version_record.take));
      return `<option value="${take_identifier}" ${selected_attribute_flag}>Take ${take_identifier}</option>`;
    })
    .join("");

  return `<select class="take_select_pill" onchange="handle_card_take_change_event(${segment_index_counter}, this.value, false)" title="Switch active audio take">${take_options_html}</select>`;
}

/**
 * WHAT: Formats an inline editable span for Qwen Voice Style parameter adjustment.
 * WHY:  Allows directors to adjust individual voice parameters (age, gender, pitch, texture, emotion)
 *       directly on each screenplay card without opening modal dialogues.
 *
 * @param {number} segment_index_counter - Index position of the card.
 * @param {string} style_parameter_value - The current value of the parameter.
 * @param {string} parameter_placeholder_label - User-facing placeholder and title.
 * @param {string} property_field_key - The key in qwen_style object (e.g. 'pitch', 'rich_emotion').
 * @returns {string} HTML span element string with event bindings.
 */
function format_inline_qwen_style_input_html(
  segment_index_counter,
  style_parameter_value,
  parameter_placeholder_label,
  property_field_key
) {
  const sanitized_value_string = escape_html_attribute_or_text(style_parameter_value || "");
  const sanitized_placeholder_string = escape_html_attribute_or_text(parameter_placeholder_label);
  const sanitized_property_key = escape_html_attribute_or_text(property_field_key);

  return `<span class="inline_qwen_input" contenteditable="true" data-placeholder="${sanitized_placeholder_string}" title="Edit ${sanitized_placeholder_string}" oninput="handle_card_qwen_style_modification_event(${segment_index_counter}, '${sanitized_property_key}', this.textContent)" onkeydown="if(event.key === 'Enter') { event.preventDefault(); this.blur(); }">${sanitized_value_string}</span>`;
}

/**
 * WHAT: Resolves a speaker's voice mapping profile using exact -> case/punctuation -> longest partial/alias matching.
 * WHY:  Mirrors services/audio_queue_service.js so cards and Prompt Inspector never show fallback blanks
 *       when attribution uses slight casing differences or full/short character name variants, while
 *       ensuring short names (e.g. "Ann" or "Nar") never shadow longer names ("Annette" or "Narrator").
 *
 * @param {Readonly<Record<string, any>>} voice_mapping
 * @param {string} raw_speaker_name
 * @returns {Readonly<Object>}
 */
function resolve_speaker_profile_from_mapping(voice_mapping, raw_speaker_name) {
  const safe_voice_mapping = (voice_mapping && typeof voice_mapping === "object") ? voice_mapping : {};
  const trimmed_speaker_name = String(raw_speaker_name || "").trim();
  if (!trimmed_speaker_name) {
    return {};
  }
  if (safe_voice_mapping[trimmed_speaker_name]) {
    return safe_voice_mapping[trimmed_speaker_name];
  }

  const lowercase_target_speaker = trimmed_speaker_name.toLowerCase();
  const normalized_target_speaker = lowercase_target_speaker.replace(/[^a-z0-9]+/g, " ").trim();
  const available_voice_keys = Object.keys(safe_voice_mapping);

  const exact_normalized_matched_key = available_voice_keys.find((candidate_voice_key) => {
    const lowercase_candidate_key = candidate_voice_key.trim().toLowerCase();
    const normalized_candidate_key = lowercase_candidate_key.replace(/[^a-z0-9]+/g, " ").trim();
    return lowercase_candidate_key === lowercase_target_speaker || normalized_candidate_key === normalized_target_speaker;
  });
  if (exact_normalized_matched_key) {
    return safe_voice_mapping[exact_normalized_matched_key];
  }

  // WHAT: Select the longest normalized key (length >= 3) matching as a substring.
  // WHY:  Prevents short alias keys from shadowing more specific character names.
  let longest_partial_matched_key = null;
  let longest_partial_match_length = 0;
  for (const candidate_voice_key of available_voice_keys) {
    const normalized_candidate_key = candidate_voice_key.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (
      normalized_candidate_key.length >= 3 &&
      (normalized_target_speaker.includes(normalized_candidate_key) || normalized_candidate_key.includes(normalized_target_speaker)) &&
      normalized_candidate_key.length > longest_partial_match_length
    ) {
      longest_partial_matched_key = candidate_voice_key;
      longest_partial_match_length = normalized_candidate_key.length;
    }
  }
  return longest_partial_matched_key ? safe_voice_mapping[longest_partial_matched_key] : {};
}

/**
 * WHAT: Purely compiles a live preview of the exact ComfyUI payload (engine, primary text,
 *       secondary emotional/performance prompt, seed, anchor, and duration) for a screenplay card.
 * WHY:  Powers the flippable back-of-card ComfyUI Prompt Inspector so directors can verify
 *       what emotional cues and text are actually sent to ComfyUI for any line.
 *
 * @param {Readonly<Object>} segment_item
 * @param {Readonly<Object>} [speaker_profile]
 * @returns {Readonly<{
 *   engine_label: string,
 *   workflow_key: string,
 *   primary_text: string,
 *   secondary_prompt: string,
 *   seed_value: string|number,
 *   anchor_label: string,
 *   estimated_seconds: number
 * }>}
 */
function compile_card_comfyui_prompt_preview(segment_item, speaker_profile = {}) {
  const seg = segment_item || {};
  const profile = speaker_profile || {};
  const override = seg.workflowOverride || {};
  const render_block = seg.render || {};

  const registry_module =
    (typeof require === "function"
      ? (() => { try { return require("../../../services/tts_engine_registry"); } catch (_) { return null; } })()
      : null) ||
    (typeof window !== "undefined" && window.TtsEngineRegistry ? window.TtsEngineRegistry : null);

  let workflow_key = "auk_instruct_tts";
  let engine_label = "AuK-01 Instruct-TTS";
  if (registry_module && typeof registry_module.resolve_active_tts_engine_route === "function") {
    const resolved_engine_route = registry_module.resolve_active_tts_engine_route(override, profile, render_block);
    workflow_key = resolved_engine_route.id;
    engine_label = resolved_engine_route.label;
  } else {
    const has_ref = Boolean(
      override.referenceAudioPath ||
      render_block.reference_audio ||
      profile.anchorFilePath ||
      profile.referenceAudioPath ||
      (profile.voice && profile.voice.reference_audio)
    );
    workflow_key = has_ref ? "auk_voice_clone" : "auk_instruct_tts";
    engine_label = has_ref ? "AuK-02 Voice Clone" : "AuK-01 Instruct-TTS";
  }

  const raw_text = String(seg.text || "");
  const formatter_mod = typeof require === "function"
    ? (() => { try { return require("../../../services/audio_prompt_formatter"); } catch (_) { return null; } })()
    : null;
  const paralinguistic_fn = (formatter_mod && formatter_mod.extract_and_translate_paralinguistic_cues) ||
    (typeof extract_and_translate_paralinguistic_cues === "function" ? extract_and_translate_paralinguistic_cues : null) ||
    (typeof window !== "undefined" && window.extract_and_translate_paralinguistic_cues) ||
    null;

  const para_result = paralinguistic_fn
    ? paralinguistic_fn(raw_text)
    : { sanitized_dialogue_text: raw_text.trim(), descriptive_performance_cues: [] };

  const primary_text = para_result.sanitized_dialogue_text || raw_text.trim();

  const raw_direction = (
    render_block.instruction ||
    seg.direction ||
    (seg.delivery && seg.delivery.instruction) ||
    (seg.qwen_style && seg.qwen_style.rich_emotion) ||
    ""
  ).trim();

  const raw_director_note = (
    seg.directorNoteFromHuman ||
    seg.director_notes ||
    seg.director_note ||
    seg.notes ||
    ""
  ).trim();

  const raw_intent = (seg.intent || raw_director_note || "").trim();

  let secondary_prompt = "";
  if (workflow_key === "drama3_voice_clone" || workflow_key === "drama3_tts") {
    secondary_prompt = "(Drama 3 uses inline tags like [laughs] / [sighs] directly in primary text — no secondary prompt.)";
  } else if (workflow_key === "auk_voice_clone" || workflow_key === "auk_clone") {
    const two_pass_fn = (formatter_mod && formatter_mod.build_auk_two_pass_plan) ||
      (typeof build_auk_two_pass_plan === "function" ? build_auk_two_pass_plan : null) ||
      (typeof window !== "undefined" && window.build_auk_two_pass_plan) ||
      null;

    if (two_pass_fn) {
      const is_narrator_seg = String(seg.type || "").toLowerCase() === "narrator" ||
        String(seg.speaker || "").trim().toLowerCase() === "narrator";
      const auk_plan = two_pass_fn({
        raw_dialogue_text: raw_text,
        sanitized_dialogue_text: primary_text,
        emotion: seg.emotion || "neutral",
        auk08_emotion: seg.auk08_emotion || "",
        is_whisper: Boolean(seg.is_whisper),
        is_narrator: is_narrator_seg,
        direction: raw_direction,
        director_note: raw_director_note,
        max_chunk_seconds: 18.0
      });

      if (auk_plan.chunks && auk_plan.chunks.length > 1) {
        engine_label = `🧬 AuK-02 Voice Clone (${auk_plan.chunks.length} chunks · ≤6s ref)`;
      }

      const pass1_line = `Pass 1 (Zero-Shot Clone): ${auk_plan.pass1_compiled_instruction}`;
      const pass2_line = auk_plan.pass2_steps && auk_plan.pass2_steps.length > 0
        ? `Pass 2 (Chained Edit): ${auk_plan.pass2_steps.map((step) => `${step.task} → "${step.primary}"`).join(" → ")}`
        : "Pass 2: None (clean zero-shot clone; AuK-02 ignores secondary prompt)";
      secondary_prompt = `${pass1_line}\n${pass2_line}`;
    } else {
      secondary_prompt = `Pass 1 (Zero-Shot Clone): Say the following with the same voice: "${primary_text}"\nPass 2: None (clean zero-shot clone; AuK-02 ignores secondary prompt)`;
    }
  } else {
    const format_desc_fn = (formatter_mod && formatter_mod.format_natural_auk_voice_description) ||
      (typeof format_natural_auk_voice_description === "function" ? format_natural_auk_voice_description : null) ||
      (typeof window !== "undefined" && window.format_natural_auk_voice_description) ||
      null;

    const base_desc = override.designPrompt || profile.designPrompt || profile.voiceProfile || profile.traits || "A natural, clear, and warm speaking voice";
    let compiled_desc = format_desc_fn ? format_desc_fn(base_desc) : String(base_desc);
    if (raw_direction && raw_direction !== "default delivery" && raw_direction !== "calm delivery") {
      compiled_desc += ` Direction: ${raw_direction}.`;
    }
    if (raw_director_note) {
      compiled_desc += ` [Director: ${raw_director_note}].`;
    }
    if (para_result.descriptive_performance_cues && para_result.descriptive_performance_cues.length > 0) {
      compiled_desc += ` Delivered ${para_result.descriptive_performance_cues.join(", ")}.`;
    }
    secondary_prompt = compiled_desc;
  }

  const auk_duration_fn = (formatter_mod && formatter_mod.estimate_auk_tts_seconds) ||
    (typeof estimate_auk_tts_seconds === "function" ? estimate_auk_tts_seconds : null) ||
    (typeof window !== "undefined" && window.estimate_auk_tts_seconds) ||
    null;

  const duration_fn = typeof compute_speech_duration_seconds === "function"
    ? compute_speech_duration_seconds
    : (typeof window !== "undefined" && window.compute_speech_duration_seconds) || null;

  const estimated_seconds = (typeof render_block.gen_seconds === "number" && render_block.gen_seconds > 0)
    ? render_block.gen_seconds
    : (
        (workflow_key.startsWith("auk") && auk_duration_fn)
          ? auk_duration_fn(primary_text)
          : (
              duration_fn
                ? duration_fn({ target_dialogue_text: primary_text, explicit_generation_seconds: render_block.gen_seconds })
                : Math.max(0.9, Math.round(((primary_text.split(/\s+/).filter(Boolean).length / 2.05) + 0.35) * 10) / 10)
            )
      );

  const seed_value = override.seed !== undefined && override.seed !== null && override.seed !== ""
    ? override.seed
    : (profile.seed || 12345);

  const raw_anchor_path = override.referenceAudioPath || render_block.reference_audio || profile.anchorFilePath || profile.referenceAudioPath || "";
  const anchor_label = raw_anchor_path ? String(raw_anchor_path).split(/[\\/]/).pop() : "None (Description Only)";

  return Object.freeze({
    engine_label,
    workflow_key,
    primary_text,
    secondary_prompt,
    seed_value,
    anchor_label,
    estimated_seconds
  });
}

const VOCALIZATION_HINT_VERB_MAP = Object.freeze({
  laughed: "[laughs]",
  laugh: "[laughs]",
  chuckled: "[chuckles]",
  chuckle: "[chuckles]",
  giggled: "[giggles]",
  giggle: "[giggles]",
  snorted: "[snorts]",
  snort: "[snorts]",
  sighed: "[sighs]",
  sigh: "[sighs]",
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

const VOCALIZATION_HINT_REGEX = /\b(laughed|laugh|chuckled|chuckle|giggled|giggle|snorted|snort|sighed|sigh|gasped|gasp|groaned|groan|moaned|moan|sobbed|sob|cried out|shouted|yelled|screamed|cursed|coughed)\b/i;

/**
 * WHAT: Pure detector that checks whether a screenplay card contains a narrative vocalization
 *       or missing inline paralinguistic cue that the editor might want to adjust.
 * WHY:  Alerts the editor with a non-intrusive icon and popup explaining what could be changed
 *       and why (e.g., "Yay laughed" in Narrator prose won't be performed by Yay unless split
 *       or tagged).
 *
 * @param {Readonly<Object>} segment_item
 * @returns {Readonly<{ kind: string, matched_verb: string, suggested_tag: string, excerpt: string, what: string, why: string }>|null}
 */
function detect_card_vocalization_hint(segment_item) {
  if (!segment_item || typeof segment_item !== "object" || segment_item.vocalization_hint_dismissed) {
    return null;
  }

  const segment_text = String(segment_item.text || "").trim();
  const segment_type = String(segment_item.type || "").toLowerCase();
  if (!segment_text) {
    return null;
  }

  const already_has_inline_tag = /(?:\[|\*)[a-zA-Z\s]{2,30}(?:\]|\*)/.test(segment_text);

  if (segment_type === "narrator") {
    const match = VOCALIZATION_HINT_REGEX.exec(segment_text);
    if (!match) return null;

    const matched_verb = match[1].toLowerCase();
    const suggested_tag = VOCALIZATION_HINT_VERB_MAP[matched_verb] || "[laughs]";
    const snippet_start = Math.max(0, match.index - 24);
    const snippet_end = Math.min(segment_text.length, match.index + matched_verb.length + 32);
    const excerpt = (snippet_start > 0 ? "..." : "") + segment_text.slice(snippet_start, snippet_end).trim() + (snippet_end < segment_text.length ? "..." : "");

    return Object.freeze({
      kind: "narrator_vocalization",
      matched_verb,
      suggested_tag,
      excerpt,
      what: `Narrator prose describes a vocalization ("${matched_verb}").`,
      why: `Because this is a Narrator block, the Narrator reads "${excerpt}" as prose and the character does not actually perform ${suggested_tag} in audio. If you want the character to voice it, split this card (✂️) right after that beat and add a short character card with ${suggested_tag}, or add ${suggested_tag} to the adjacent dialogue line.`
    });
  }

  if (segment_type === "dialogue" && !already_has_inline_tag) {
    const direction_context = [
      segment_item.direction,
      segment_item.directorNoteFromHuman,
      segment_item.director_notes,
      segment_item.qwen_style && segment_item.qwen_style.rich_emotion
    ]
      .filter(Boolean)
      .join(" ");

    const dir_match = VOCALIZATION_HINT_REGEX.exec(direction_context);
    if (!dir_match) return null;

    const matched_verb = dir_match[1].toLowerCase();
    const suggested_tag = VOCALIZATION_HINT_VERB_MAP[matched_verb] || "[laughs]";

    return Object.freeze({
      kind: "dialogue_missing_tag",
      matched_verb,
      suggested_tag,
      excerpt: segment_text.slice(0, 80),
      what: `Add inline vocal cue ${suggested_tag} to this dialogue line.`,
      why: `The acting direction mentions "${matched_verb}", but the spoken text has no inline tag. Inserting ${suggested_tag} lets AuK/Drama 3 perform the vocalization directly in the character's voice.`
    });
  }

  return null;
}

/**
 * WHAT: Computes an appropriate initial row count for a screenplay card textarea.
 * WHY:  Long narrator or dialogue blocks should expand the card automatically so the
 *       user can read the line without scrolling inside a cramped 2-row box.
 *
 * @param {string} raw_text_value - Segment text content.
 * @returns {number} Row count clamped between 2 and 12.
 */
function compute_screenplay_textarea_rows(raw_text_value) {
  const normalized_text = String(raw_text_value || "");
  if (!normalized_text.trim()) {
    return 2;
  }
  const logical_lines = normalized_text.split(/\r?\n/);
  const estimated_wrapped_rows = logical_lines.reduce((total_rows, line_text) => {
    const wrapped_count = Math.max(1, Math.ceil(line_text.length / 72));
    return total_rows + wrapped_count;
  }, 0);
  return Math.max(2, Math.min(12, estimated_wrapped_rows));
}

/**
 * WHAT: Pure functional template compiler generating the entire inner HTML string of a screenplay card.
 * WHY:  Provides a 100% deterministic, side-effect-free transformation of segment state into HTML markup,
 *       enabling instantaneous card re-renders and comprehensive Jest snapshot/contract testing.
 *
 * @param {Readonly<Object>} template_context_configuration - Configuration payload containing:
 *   - segment_index_counter: number
 *   - active_script_segment_item: Object
 *   - character_select_options_html: string
 *   - voice_mapping_dictionary: Object
 * @returns {string} Complete inner HTML markup for the card.
 */
function format_screenplay_card_inner_html(template_context_configuration) {
  const segment_index_counter = template_context_configuration.segment_index_counter;
  const active_script_segment_item = template_context_configuration.active_script_segment_item || {};
  const character_select_options_html = template_context_configuration.character_select_options_html || "";
  const voice_mapping_dictionary = template_context_configuration.voice_mapping_dictionary || {};

  const is_custom_override_enabled_on_card = Boolean(
    active_script_segment_item.workflowOverride &&
    active_script_segment_item.workflowOverride.workflowType &&
    active_script_segment_item.workflowOverride.workflowType !== "inherit"
  );

  const override_button_text = is_custom_override_enabled_on_card ? "⚙️ Override Active" : "⚙️ Override";
  const override_button_class = is_custom_override_enabled_on_card
    ? "btn-override-active"
    : "btn-override-default";

  const take_select_options_html = format_take_select_pill_html(
    segment_index_counter,
    active_script_segment_item.audioVersions
  );

  const character_mapping_details_for_active_speaker = resolve_speaker_profile_from_mapping(
    voice_mapping_dictionary,
    active_script_segment_item.speaker
  );

  const active_qwen_style_configuration_object = active_script_segment_item.qwen_style || {
    age_range: character_mapping_details_for_active_speaker.age || "Adult",
    gender: character_mapping_details_for_active_speaker.gender || "Unknown",
    pitch: "medium",
    vocal_texture: character_mapping_details_for_active_speaker.traits || "smooth and authoritative",
    pacing: "normal",
    cadence: "steady cadence",
    acting_persona: "natural narrator",
    vocal_technique: "steady rhythm",
    rich_emotion: active_script_segment_item.direction || "calm delivery"
  };

  const is_tech_book = Object.keys(voice_mapping_dictionary).length === 1 && Boolean(voice_mapping_dictionary["Narrator"]);

  const has_audio_takes = Array.isArray(active_script_segment_item.audioVersions) && active_script_segment_item.audioVersions.length > 0;

  const safe_textarea_segment_text = String(active_script_segment_item.text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Format diff pill if attribution difference proposal exists
  let attribution_diff_pill_html = "";
  if (active_script_segment_item.proposed_diff) {
    const previous_speaker = escape_html_attribute_or_text(active_script_segment_item.proposed_diff.previous_speaker || "");
    const proposed_speaker = escape_html_attribute_or_text(active_script_segment_item.proposed_diff.proposed_speaker || "");
    const confidence_percentage = Math.round((active_script_segment_item.proposed_diff.confidence || 0.85) * 100);

    attribution_diff_pill_html = `
      <div class="attribution_diff_pill" id="attribution_diff_pill_${segment_index_counter}">
        <span class="diff_pill_label">⚡ Diff: <span class="diff_speaker_old">${previous_speaker}</span> ➔ <span class="diff_speaker_new">${proposed_speaker}</span> <span class="diff_confidence_pct">(${confidence_percentage}%)</span></span>
        <div class="diff_pill_buttons_group">
          <button class="diff_pill_btn diff_accept_btn" onclick="accept_attribution_diff(${segment_index_counter})" title="Accept proposed speaker (${proposed_speaker})">✓ Accept</button>
          <button class="diff_pill_btn diff_dismiss_btn" onclick="dismiss_attribution_diff(${segment_index_counter})" title="Keep current speaker (${previous_speaker})">✕ Keep ${previous_speaker}</button>
        </div>
      </div>
    `;
  }

  // Format badges in metadata header
  const user_locked_badge_html = active_script_segment_item.is_user_locked
    ? `<span class="user_locked_badge" title="Speaker assignment locked by user (Protected Ground Truth)">🔒 Locked</span>`
    : "";

  const unmarked_badge_html = active_script_segment_item.unmarked
    ? `<span class="unmarked_span_badge" title="Extracted via Stage 2A Literary Boundary Detection (Unmarked Dialogue)">📖 Unmarked</span>`
    : "";

  const laya_badge_html = (active_script_segment_item.engine === "laya" && active_script_segment_item.confidence)
    ? `<span class="laya_confidence_badge ${active_script_segment_item.is_ambiguous ? 'low_confidence' : ''}" title="Laya Decision Confidence: ${(active_script_segment_item.confidence * 100).toFixed(0)}%">
        ⚡ ${(active_script_segment_item.confidence * 100).toFixed(0)}%
      </span>`
    : "";

  const flagged_badge_html = active_script_segment_item.is_flagged
    ? `<span class="badge radius-3 p-1-4 text-10 cursor-pointer" onclick="toggle_segment_flag(${segment_index_counter})" title="Flagged for director review (Press F to toggle)" style="background: rgba(214,121,62,0.25); color: #ff9d66; border: 1px solid rgba(214,121,62,0.45);">🚩 Flagged</span>`
    : "";

  const vocalization_hint = detect_card_vocalization_hint(active_script_segment_item);
  const vocalization_hint_badge_html = vocalization_hint
    ? `<button type="button" class="badge radius-3 p-1-4 text-10 cursor-pointer" onclick="open_vocalization_hint_popup(${segment_index_counter})" title="Edit Suggestion: ${escape_html_attribute_or_text(vocalization_hint.what)} (Click for details)" style="background: rgba(212, 159, 10, 0.16); color: #D49F0A; border: 1px solid rgba(212, 159, 10, 0.45);">Hint</button>`
    : "";

  const segment_visuals_record = active_script_segment_item.visuals;
  const has_line_visual_override = Boolean(
    segment_visuals_record &&
    (String(segment_visuals_record.image_path || "").trim() ||
     String(segment_visuals_record.visual_cue || "").trim() ||
     String(segment_visuals_record.camera_note || "").trim())
  );
  // WHAT: Subtle status pip shown whenever a line overrides scene visuals.
  // WHY:  Lets editors spot image or camera cuts while scrolling with Column 4 closed.
  const visual_override_pip_html = has_line_visual_override
    ? `<button type="button" class="badge radius-3 p-1-4 text-10 cursor-pointer" onclick="open_visuals_column_for_line(${segment_index_counter})" title="Line has visual override (click to open Visuals column)" style="background: rgba(191, 157, 171, 0.16); color: #BF9DAB; border: 1px solid rgba(191, 157, 171, 0.4);">Visual</button>`
    : "";

  const card_type_badge_html = `<span class="card_type_badge ${is_tech_book ? 'd-none' : ''}" title="Segment category: dialogue, narrative exposition, or parenthetical direction">${escape_html_attribute_or_text(active_script_segment_item.type || "")}</span>`;

  // Format audio editing buttons if takes exist
  const take_operations_buttons_html = has_audio_takes
    ? `<button class="card_operation_btn btn_edit_take text-purple border-purple-glow" title="AuK Audio Editing Suite (Whisper, Denoise, Pitch, Speed, Emotion)" onclick="open_auk_edit_tools_modal(${segment_index_counter}, false)">
        <span class="text-12">🪄</span>
      </button>
      <button class="card_operation_btn btn_delete_take text-coral border-coral-glow" title="Delete active take" onclick="trigger_delete_active_take(${segment_index_counter}, false)">
        <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
      </button>`
    : "";

  const flag_icon_class = active_script_segment_item.is_flagged ? "text-coral" : "text-muted";

  // WHAT: Resolve initial synthesis status and pre-render indicator bulb, label, and play button.
  // WHY: Eliminates expensive post-render DOM querying loops (getElementById x3 across hundreds of cards).
  const card_synthesis_status_string = template_context_configuration.card_synthesis_status ||
    (active_script_segment_item.audioPath ? "completed" : "idle");
  const card_synthesis_custom_message = template_context_configuration.card_synthesis_message || "";

  let indicator_dot_css_class = "status_dot";
  let status_label_display_text = "Idle";
  let status_label_inline_style = "color: #E0EFF1; font-weight: 500;";
  let play_clip_button_inline_style = "display: none;";

  if (card_synthesis_status_string === "completed") {
    indicator_dot_css_class = "status_dot state_completed";
    status_label_display_text = "Synthesized";
    status_label_inline_style = "color: #4ade80; font-weight: 600;";
    play_clip_button_inline_style = "display: flex;";
  } else if (card_synthesis_status_string === "processing") {
    indicator_dot_css_class = "status_dot state_processing";
    status_label_display_text = card_synthesis_custom_message || "Synthesizing...";
    status_label_inline_style = "color: var(--accent-cyber-gold); font-weight: 600;";
    play_clip_button_inline_style = "display: none;";
  } else if (card_synthesis_status_string === "failed") {
    indicator_dot_css_class = "status_dot state_failed";
    status_label_display_text = card_synthesis_custom_message || "Failed";
    status_label_inline_style = "color: var(--accent-coral-red); font-weight: 600;";
    play_clip_button_inline_style = "display: none;";
  }

  return `
    <div class="screenplay_card_front_face">
    <div class="screenplay_card_meta_header">
      <div class="d-flex flex-wrap align-items-center gap-8">
        <span class="text-11 text-muted font-mono" title="Line Number">Line ${segment_index_counter}</span>
        <select class="speaker_select_pill" onchange="handle_card_speaker_modification_event(${segment_index_counter}, this.value)" title="Assign character voice to this line">
          ${character_select_options_html}
        </select>
        <button class="focus_anchor_btn" title="Focus and sync raw text & columns" onclick="highlight_synchronize_active_segment(${segment_index_counter}, false)">
          <svg viewBox="0 0 24 24" width="10" height="10"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>
          Focus
        </button>
        <button class="focus_anchor_btn ${override_button_class}" title="Configure workflow overrides" onclick="open_cell_workflow_config_modal(${segment_index_counter}, false)">
          ${override_button_text}
        </button>
        <button class="focus_anchor_btn" title="Flip card to inspect the exact ComfyUI emotional prompt & parameters" onclick="flip_screenplay_card(${segment_index_counter})">
          🔄 Prompt
        </button>
      </div>
      <div class="d-flex flex-wrap align-items-center gap-6">
        ${user_locked_badge_html}
        ${unmarked_badge_html}
        ${laya_badge_html}
        ${vocalization_hint_badge_html}
        ${visual_override_pip_html}
        ${flagged_badge_html}
        ${card_type_badge_html}
      </div>
    </div>

    ${attribution_diff_pill_html}

    <textarea class="screenplay_text_input" onchange="handle_card_text_modification_event(${segment_index_counter}, this.value)" rows="${compute_screenplay_textarea_rows(active_script_segment_item.text)}">${safe_textarea_segment_text}</textarea>

    <div class="performance_direction_row">
      <div class="qwen_section_row">
        <span class="qwen_label_prefix">[Voice Quality]:</span>
        <span>${format_inline_qwen_style_input_html(segment_index_counter, active_qwen_style_configuration_object.age_range, 'Age Range', 'age_range')} ${format_inline_qwen_style_input_html(segment_index_counter, active_qwen_style_configuration_object.gender, 'Gender', 'gender')} with a ${format_inline_qwen_style_input_html(segment_index_counter, active_qwen_style_configuration_object.pitch, 'Pitch', 'pitch')} pitch and a ${format_inline_qwen_style_input_html(segment_index_counter, active_qwen_style_configuration_object.vocal_texture, 'Texture', 'vocal_texture')} texture.</span>
      </div>
      <div class="qwen_section_row">
        <span class="qwen_label_prefix">[Prosody]:</span>
        <span>${format_inline_qwen_style_input_html(segment_index_counter, active_qwen_style_configuration_object.pacing, 'Pacing', 'pacing')} delivery, featuring ${format_inline_qwen_style_input_html(segment_index_counter, active_qwen_style_configuration_object.cadence, 'Cadence', 'cadence')} speech.</span>
      </div>
      <div class="qwen_section_row">
        <span class="qwen_label_prefix">[Style]:</span>
        <span>${format_inline_qwen_style_input_html(segment_index_counter, active_qwen_style_configuration_object.acting_persona, 'Persona', 'acting_persona')}. Emphasize ${format_inline_qwen_style_input_html(segment_index_counter, active_qwen_style_configuration_object.vocal_technique, 'Specific technique', 'vocal_technique')}.</span>
      </div>
      <div class="qwen_section_row">
        <span class="qwen_label_prefix">[Emotion]:</span>
        <span>${format_inline_qwen_style_input_html(segment_index_counter, active_qwen_style_configuration_object.rich_emotion, 'Primary emotional state', 'rich_emotion')}.</span>
      </div>
      <div class="qwen_section_row">
        <span class="qwen_label_prefix">[Director Note]:</span>
        <input type="text" class="inline_qwen_input" style="width: 72%; text-align: left;" value="${escape_html_attribute_or_text(active_script_segment_item.directorNoteFromHuman || active_script_segment_item.director_notes || active_script_segment_item.director_note || active_script_segment_item.notes || '')}" placeholder="Optional acting note / subtext (e.g. spoken with amused banter)" onchange="handle_card_director_note_modification_event(${segment_index_counter}, this.value)" title="Direct acting guidance or subtext note injected directly into AuK's natural language prompt" />
      </div>
    </div>

    <div class="screenplay_card_actions_bar">
      <div class="synthesis_status_indicator">
        <div class="${indicator_dot_css_class}" id="synthesis_light_dot_${segment_index_counter}"></div>
        <span id="synthesis_status_label_text_${segment_index_counter}" style="${status_label_inline_style}">${status_label_display_text}</span>
      </div>
      
      <div class="card_operational_buttons">
        ${take_select_options_html}
        ${take_operations_buttons_html}
        <button class="card_operation_btn ${flag_icon_class}" title="Flag line for review (Press F)" onclick="toggle_segment_flag(${segment_index_counter})">
          <span>🚩</span>
        </button>
        <button class="card_operation_btn text-muted" title="Split line into two segments" onclick="trigger_split_segment_prompt(${segment_index_counter})">
          <span>✂️</span>
        </button>
        <button class="card_operation_btn btn_regenerate" title="Synthesize this line" onclick="trigger_single_line_speech_synthesis(${segment_index_counter})">
          <svg viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
        </button>
        <button class="card_operation_btn btn_play_audio" style="${play_clip_button_inline_style}" title="Play synthesized audio clip" id="btn_play_clip_element_${segment_index_counter}" onclick="play_individual_line_clip(${segment_index_counter})">
          <svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        </button>
      </div>
    </div>
    </div>
    <div class="screenplay_card_back_face d-none" id="screenplay_card_back_${segment_index_counter}"></div>
  `;
}

// Universal Module Definition (UMD) export for both Jest / Node.js and Browser global script loading
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    escape_html_attribute_or_text,
    format_speaker_dropdown_options_html,
    format_take_select_pill_html,
    format_inline_qwen_style_input_html,
    compute_screenplay_textarea_rows,
    detect_card_vocalization_hint,
    resolve_speaker_profile_from_mapping,
    compile_card_comfyui_prompt_preview,
    format_screenplay_card_inner_html
  };
} else if (typeof window !== "undefined") {
  window.EditorCardTemplates = {
    escape_html_attribute_or_text,
    format_speaker_dropdown_options_html,
    format_take_select_pill_html,
    format_inline_qwen_style_input_html,
    compute_screenplay_textarea_rows,
    detect_card_vocalization_hint,
    resolve_speaker_profile_from_mapping,
    compile_card_comfyui_prompt_preview,
    format_screenplay_card_inner_html
  };
  // WHAT: Expose canonical HTML escaper globally so modals, Voice Matrix, and Visuals
  //       share one deterministic escaping implementation with zero duplication.
  window.escape_shared_html_value = escape_html_attribute_or_text;
}
