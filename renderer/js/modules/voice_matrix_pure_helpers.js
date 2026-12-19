/**
 * WHAT: Pure functional helpers for Voice Matrix formatting, relationship resolution, and color math.
 * WHY:  Isolates pure deterministic calculations and string formatting from DOM event handlers.
 */

// WHAT: High-contrast curated palette optimized for audio drama track lanes.
// WHY: Visually distinct hues with calibrated luminance (50-65%) and saturation (70-90%)
//      guarantee instant speaker recognition and high readability on dark DAW timelines.
const DISTINCT_TIMELINE_PALETTE = Object.freeze([
  "#38bdf8", // Sky Blue
  "#f43f5e", // Rose Red
  "#a855f7", // Violet / Purple
  "#10b981", // Emerald Green
  "#f59e0b", // Amber / Warm Orange
  "#06b6d4", // Cyan
  "#ec4899", // Pink
  "#84cc16", // Lime Green
  "#eab308", // Golden Yellow
  "#6366f1", // Indigo
  "#14b8a6", // Teal
  "#f97316", // Coral Orange
  "#d946ef", // Fuchsia
  "#0ea5e9", // Vivid Cerulean
  "#22c55e", // Bright Green
  "#fb7185", // Salmon Coral
  "#8b5cf6", // Lavender
  "#2dd4bf", // Aquamarine
  "#fbbf24", // Sunburst Gold
  "#c084fc", // Orchid
  "#e11d48", // Crimson
  "#4f46e5", // Electric Indigo
  "#059669", // Mint Pine
  "#d97706", // Burnt Sienna
  "#0284c7", // Cobalt
  "#be123c", // Ruby
  "#7c3aed", // Deep Violet
  "#047857"  // Jade
]);

// WHAT: Standard phonetically balanced calibration scripts for Voice Matrix audition tests.
// WHY: Calibrated sentences covering diverse phonetic distributions, plosives, and sibilants.
const STANDARD_CALIBRATION_SCRIPTS = Object.freeze({
  "option1": "The direct path through the valley was covered in thick, dark moss, while a magnificent bluejay sang a remarkably clear and articulate melody in the calm morning air.",
  "option2": "The direct path through the valley was covered in thick, dark moss. Young children should always evaluate their choices before jumping into unknown waters. She saw a magnificent bluejay perched high upon the smooth wooden fence, singing a remarkably clear and articulate melody in the calm morning air.",
  "option3": "Please pack those five big leather bags into the red truck as quickly as possible. We realized the complex project required specific technical expertise and an extra measure of patience. The bright yellow sunlight cast long, dramatic shadows through the glass windows, creating a striking contrast against the rough stone floor.",
  "option4": "The silver sunrise cast a sharp reflection across the frozen surface of the lake. She observed several small, unusual birds searching for seeds beneath the thick brush. It was a exceptionally quiet morning, matching her peaceful state of mind before the long, strenuous journey across the southern plains finally began.",
  "option5": "The winding mountain trail offered a truly magnificent view of the entire valley below. Many local folklore stories were originally written around these ancient, towering pine trees. As the cold autumn wind began to howl, a strange sense of wonder and calm settled over the solitary traveler."
});

/**
 * WHAT: Compiles an individual relationship entity into a human-readable display string.
 * WHY: Supports both single-state relationships and multi-state timeline schema cleanly.
 */
function format_single_relationship_item(relationship_item) {
  if (!relationship_item || typeof relationship_item !== "object") {
    return String(relationship_item || "");
  }
  const target_character_identifier_string = relationship_item.target_id || relationship_item.b || relationship_item.char_b || "";
  const source_character_identifier_string = relationship_item.a || relationship_item.char_a || "";

  if (Array.isArray(relationship_item.states) && relationship_item.states.length > 0) {
    const total_states_recorded_count = relationship_item.states.length;
    const compiled_state_summaries_list = relationship_item.states.map(active_state_record => {
      const relationship_type_string = active_state_record.relation_type || "";
      const relationship_tone_suffix_string = active_state_record.relation_tone && active_state_record.relation_tone !== "neutral" && active_state_record.relation_tone !== "unknown" ? ` (${active_state_record.relation_tone})` : "";
      const relationship_status_bracket_string = active_state_record.status && active_state_record.status !== "current" ? ` [${active_state_record.status}]` : "";
      const power_dynamic_indicator_string = active_state_record.power_dynamic && active_state_record.power_dynamic !== "equal" && active_state_record.power_dynamic !== "unknown" ? ` <${active_state_record.power_dynamic}>` : "";
      const narrative_position_coordinate_string = active_state_record.from ? `ch.${active_state_record.from.chapter || 1}s.${active_state_record.from.segment || 1}` : "";
      const trigger_event_description_string = active_state_record.trigger ? ` "${active_state_record.trigger}"` : "";
      const baseline_state_label_string = `${relationship_type_string}${relationship_tone_suffix_string}${relationship_status_bracket_string}${power_dynamic_indicator_string}`;
      
      return narrative_position_coordinate_string 
        ? `${baseline_state_label_string} @ ${narrative_position_coordinate_string}${trigger_event_description_string}` 
        : `${baseline_state_label_string}${trigger_event_description_string}`;
    });

    const relationship_header_string = source_character_identifier_string 
      ? `${source_character_identifier_string} ↔ ${target_character_identifier_string}` 
      : `↔ ${target_character_identifier_string}`;
    return `${relationship_header_string} [${total_states_recorded_count} state${total_states_recorded_count > 1 ? 's' : ''}: ${compiled_state_summaries_list.join(" ➔ ")}]`;
  }

  const relationship_type_string = relationship_item.relation_type || relationship_item.dynamic || relationship_item.relation || "";
  const tone_string = relationship_item.relation_tone && relationship_item.relation_tone !== "neutral" && relationship_item.relation_tone !== "unknown" ? ` (${relationship_item.relation_tone})` : "";
  const status_string = relationship_item.status && relationship_item.status !== "current" ? ` [${relationship_item.status}]` : "";
  const power_string = relationship_item.power_dynamic && relationship_item.power_dynamic !== "equal" && relationship_item.power_dynamic !== "unknown" ? ` <${relationship_item.power_dynamic}>` : "";
  const dynamic_label = relationship_type_string ? `${relationship_type_string}${tone_string}${status_string}${power_string}` : "";

  if (target_character_identifier_string && dynamic_label) {
    return source_character_identifier_string 
      ? `${source_character_identifier_string} -> ${dynamic_label} with ${target_character_identifier_string}` 
      : `${dynamic_label} with ${target_character_identifier_string}`;
  } else if (target_character_identifier_string) {
    return `connected to ${target_character_identifier_string}`;
  } else if (dynamic_label) {
    return dynamic_label;
  }
  return "";
}

/**
 * WHAT: Formats relationships structured data to a clean, readable string.
 * WHY: Guarantees UI cards and textareas receive cleanly formatted text without [object Object].
 */
function format_relationships_to_readable_string(relationships_input_field) {
  if (typeof relationships_input_field === "string") {
    return relationships_input_field;
  }
  if (!relationships_input_field) {
    return "";
  }
  if (Array.isArray(relationships_input_field)) {
    const formatted_relationship_parts = [];
    for (let item_index = 0; item_index < relationships_input_field.length; item_index++) {
      const relationship_item = relationships_input_field[item_index];
      if (typeof relationship_item === "string") {
        formatted_relationship_parts.push(relationship_item);
      } else if (relationship_item && typeof relationship_item === "object") {
        const formatted_string_output = format_single_relationship_item(relationship_item);
        if (formatted_string_output) formatted_relationship_parts.push(formatted_string_output);
      }
    }
    return formatted_relationship_parts.join(", ");
  }
  if (typeof relationships_input_field === "object") {
    return format_single_relationship_item(relationships_input_field);
  }
  return String(relationships_input_field);
}

/**
 * WHAT: Resolves the active relationship state between two characters at a given narrative position.
 * WHY: Pure traversal finding the latest dynamic state whose 'from' coordinate is <= (chapter, segment).
 */
function resolve_relationship_state_at_position(relationships_list, char_a_name, char_b_name, chapter_number = 1, segment_number = 1) {
  if (!Array.isArray(relationships_list) || relationships_list.length === 0) return null;
  if (!char_a_name || !char_b_name) return null;

  const target_character_a_normalized_name = char_a_name.toLowerCase().trim();
  const target_character_b_normalized_name = char_b_name.toLowerCase().trim();

  for (let relationship_index = 0; relationship_index < relationships_list.length; relationship_index++) {
    const current_relationship_entity = relationships_list[relationship_index];
    if (!current_relationship_entity || typeof current_relationship_entity !== "object") continue;

    const relationship_character_a_name = (current_relationship_entity.a || current_relationship_entity.char_a || "").toLowerCase().trim();
    const relationship_character_b_name = (current_relationship_entity.b || current_relationship_entity.char_b || "").toLowerCase().trim();

    const is_direct_character_order_match = relationship_character_a_name === target_character_a_normalized_name && relationship_character_b_name === target_character_b_normalized_name;
    const is_inverted_character_order_match = relationship_character_a_name === target_character_b_normalized_name && relationship_character_b_name === target_character_a_normalized_name;

    if (is_direct_character_order_match || is_inverted_character_order_match) {
      if (Array.isArray(current_relationship_entity.states) && current_relationship_entity.states.length > 0) {
        const chronologically_sorted_states = [...current_relationship_entity.states].sort((first_state_candidate, second_state_candidate) => {
          const first_state_chapter_number = first_state_candidate.from?.chapter || 1;
          const second_state_chapter_number = second_state_candidate.from?.chapter || 1;
          if (first_state_chapter_number !== second_state_chapter_number) {
            return first_state_chapter_number - second_state_chapter_number;
          }
          const first_state_segment_number = first_state_candidate.from?.segment || 1;
          const second_state_segment_number = second_state_candidate.from?.segment || 1;
          return first_state_segment_number - second_state_segment_number;
        });

        let active_resolved_state_record = null;
        for (let candidate_index = 0; candidate_index < chronologically_sorted_states.length; candidate_index++) {
          const candidate_state_record = chronologically_sorted_states[candidate_index];
          const candidate_chapter_number = candidate_state_record.from?.chapter || 1;
          const candidate_segment_number = candidate_state_record.from?.segment || 1;

          if (candidate_chapter_number < chapter_number || (candidate_chapter_number === chapter_number && candidate_segment_number <= segment_number)) {
            active_resolved_state_record = candidate_state_record;
          } else {
            break;
          }
        }
        return active_resolved_state_record || chronologically_sorted_states[0] || null;
      }
      return current_relationship_entity;
    }
  }
  return null;
}

/**
 * WHAT: Converts HSL color values to a standardized 6-digit hexadecimal color string.
 * WHY: Provides deterministic color generation for dynamic timeline lanes.
 */
function hsl_to_hex_color(hue_degrees, saturation_percent, lightness_percent) {
  const normalized_saturation = saturation_percent / 100;
  const normalized_lightness = lightness_percent / 100;
  const chroma_value = (1 - Math.abs(2 * normalized_lightness - 1)) * normalized_saturation;
  const intermediate_x_value = chroma_value * (1 - Math.abs(((hue_degrees / 60) % 2) - 1));
  const lightness_match_offset = normalized_lightness - chroma_value / 2;
  let red_channel = 0, green_channel = 0, blue_channel = 0;

  if (hue_degrees >= 0 && hue_degrees < 60) {
    red_channel = chroma_value; green_channel = intermediate_x_value; blue_channel = 0;
  } else if (hue_degrees >= 60 && hue_degrees < 120) {
    red_channel = intermediate_x_value; green_channel = chroma_value; blue_channel = 0;
  } else if (hue_degrees >= 120 && hue_degrees < 180) {
    red_channel = 0; green_channel = chroma_value; blue_channel = intermediate_x_value;
  } else if (hue_degrees >= 180 && hue_degrees < 240) {
    red_channel = 0; green_channel = intermediate_x_value; blue_channel = chroma_value;
  } else if (hue_degrees >= 240 && hue_degrees < 300) {
    red_channel = intermediate_x_value; green_channel = 0; blue_channel = chroma_value;
  } else {
    red_channel = chroma_value; green_channel = 0; blue_channel = intermediate_x_value;
  }

  const format_channel_to_two_digit_hex = (channel_intensity) =>
    Math.round((channel_intensity + lightness_match_offset) * 255).toString(16).padStart(2, "0");
  return `#${format_channel_to_two_digit_hex(red_channel)}${format_channel_to_two_digit_hex(green_channel)}${format_channel_to_two_digit_hex(blue_channel)}`;
}

/**
 * WHAT: Determines a guaranteed unique timeline color for a character from voiceMapping.
 * WHY: Prevents color collisions on multi-track timelines using a 28-color curated palette and golden-ratio fallback.
 */
function assign_unique_character_timeline_color(voice_mapping_matrix, character_name_key) {
  const existing_characters = voice_mapping_matrix ? Object.keys(voice_mapping_matrix) : [];
  const used_colors = new Set();

  for (let idx = 0; idx < existing_characters.length; idx++) {
    const char_key = existing_characters[idx];
    if (char_key !== character_name_key) {
      const char_profile = voice_mapping_matrix[char_key];
      if (char_profile && char_profile.colorCode && typeof char_profile.colorCode === "string") {
        used_colors.add(char_profile.colorCode.toLowerCase());
      }
    }
  }

  for (let pal_idx = 0; pal_idx < DISTINCT_TIMELINE_PALETTE.length; pal_idx++) {
    const candidate_color = DISTINCT_TIMELINE_PALETTE[pal_idx].toLowerCase();
    if (!used_colors.has(candidate_color)) {
      return DISTINCT_TIMELINE_PALETTE[pal_idx];
    }
  }

  const golden_ratio_conjugate = 0.618033988749895;
  const seed_index = existing_characters.length;
  for (let attempt = 0; attempt < 36; attempt++) {
    const hue = Math.round(((seed_index + attempt * golden_ratio_conjugate) % 1) * 360);
    const hex_color = hsl_to_hex_color(hue, 75, 58).toLowerCase();
    if (!used_colors.has(hex_color)) {
      return hex_color;
    }
  }

  return "#38bdf8";
}

/**
 * WHAT: Pure lookup for standardized calibration phrases by option key.
 * WHY: Centralizes test phrases for character audition and anchor baking.
 */
function get_calibration_script_by_option_key(option_key) {
  return STANDARD_CALIBRATION_SCRIPTS[option_key] || null;
}

/**
 * WHAT: Formats general metadata fields (traits, visual details, notes) to clean display strings.
 * WHY: Ensures that if an LLM outputs lists or objects instead of flat strings, the UI parses and
 *      renders them cleanly without displaying "[object Object]".
 * 
 * @param {any} metadata_field_value 
 * @returns {string} Sanitized display string.
 */
function format_general_metadata_field_to_string(metadata_field_value) {
  if (typeof metadata_field_value === "string") {
    return metadata_field_value;
  }
  if (!metadata_field_value) {
    return "";
  }
  if (Array.isArray(metadata_field_value)) {
    const formatted_metadata_parts = [];
    for (let item_index = 0; item_index < metadata_field_value.length; item_index++) {
      const metadata_item = metadata_field_value[item_index];
      if (metadata_item && typeof metadata_item === "object") {
        formatted_metadata_parts.push(JSON.stringify(metadata_item));
      } else if (metadata_item) {
        formatted_metadata_parts.push(String(metadata_item));
      }
    }
    return formatted_metadata_parts.join(", ");
  }
  if (typeof metadata_field_value === "object") {
    return JSON.stringify(metadata_field_value);
  }
  return String(metadata_field_value);
}

/**
 * WHAT: Formats the entire inner HTML markup for a Voice Matrix character card.
 * WHY: Pure functional template generator isolating HTML string assembly from DOM attachment,
 *      enabling batch DOM fragment insertion and zero-reflow rendering.
 * 
 * @param {Object} template_context_configuration 
 * @returns {string} Rendered card inner HTML.
 */
function format_character_timbre_card_inner_html(template_context_configuration) {
  const character_name_string = template_context_configuration.character_name_string;
  const character_timbre_details = template_context_configuration.character_timbre_details || {};
  const current_workflow_type = character_timbre_details.workflowType || "";
  const current_synthesis_mode = character_timbre_details.synthesisMode || "";

  const is_drama3_clone_mode = Boolean(
    template_context_configuration.is_drama3_clone_mode ||
    current_workflow_type === "drama3_voice_clone" ||
    current_synthesis_mode === "drama3_clone"
  );
  const is_drama3_tts_mode = Boolean(
    template_context_configuration.is_drama3_tts_mode ||
    current_workflow_type === "drama3_tts" ||
    current_synthesis_mode === "drama3_tts"
  );
  const is_auk_clone_mode = Boolean(
    !is_drama3_clone_mode && !is_drama3_tts_mode &&
    (template_context_configuration.is_auk_clone_mode ||
     current_workflow_type === "auk_voice_clone" ||
     current_synthesis_mode === "auk_clone")
  );
  const is_auk_design_mode = Boolean(
    !is_drama3_clone_mode && !is_drama3_tts_mode && !is_auk_clone_mode
  );
  const is_clone_engine = is_auk_clone_mode || is_drama3_clone_mode;

  const has_reference_audio = Boolean(template_context_configuration.has_reference_audio);
  const reference_audio_file_path = template_context_configuration.reference_audio_file_path || "";
  const reference_audio_filename = template_context_configuration.reference_audio_filename || "";
  const reference_audio_extension = template_context_configuration.reference_audio_extension || "";
  const reference_audio_src_url = template_context_configuration.reference_audio_src_url || "";
  const is_narrator_profile = Boolean(template_context_configuration.is_narrator_profile);
  const is_locked = Boolean(template_context_configuration.is_locked);
  const character_entity_type = template_context_configuration.character_entity_type || "Human";
  const entity_badge_icon = template_context_configuration.entity_badge_icon || "👤";

  const human_readable_voice_profile_string = template_context_configuration.human_readable_voice_profile_string || "";
  const human_readable_identity_background_string = template_context_configuration.human_readable_identity_background_string || "";
  const human_readable_physical_appearance_string = template_context_configuration.human_readable_physical_appearance_string || "";
  const human_readable_personality_traits_string = template_context_configuration.human_readable_personality_traits_string || "";
  const human_readable_directorial_notes_string = template_context_configuration.human_readable_directorial_notes_string || "";
  const test_audio_players_html = template_context_configuration.test_audio_players_html || "";

  const escaped_character_name = character_name_string.replace(/'/g, "\\'");

  const header_buttons_html = `
    <div class="d-flex gap-6" style="margin-left: auto;">
      <button class="cyber_btn btn_secondary p-6-10 text-12 ${is_locked ? 'border-purple-glow text-purple' : 'border-glass-subtle text-muted'}" onclick="toggle_character_lock('${escaped_character_name}')" title="${is_locked ? 'Unlock Profile' : 'Lock Profile from AI Overwrites'}">
        ${is_locked ? '🔒' : '🔓'}
      </button>
      ${!is_narrator_profile ? `
        <button class="cyber_btn btn_secondary p-6-10 text-12 border-coral-glow text-coral" onclick="trigger_character_deletion('${escaped_character_name}')" title="Delete Cast Profile">
          🗑️
        </button>
      ` : ''}
    </div>
  `;

  return `
    <div class="character_card_identity_header">
      <div class="character_avatar_emblem">${character_name_string.charAt(0).toUpperCase()}</div>
      <div class="character_identity_details">
        <h3>${character_name_string}</h3>
        <span>Synthesizer Cast Profile</span>
      </div>
      ${header_buttons_html}
    </div>

    <div class="character_implicit_metadata_badges">
      <span class="character_meta_badge text-emerald border-emerald-glow" title="Entity / Species Type">${entity_badge_icon} ${character_entity_type}</span>
      <span class="character_meta_badge text-purple border-purple-glow" title="Vocal Pitch & Register">${character_timbre_details.gender || 'Unknown'}</span>
      <span class="character_meta_badge">${character_timbre_details.age || 'Adult'}</span>
      ${is_auk_clone_mode && has_reference_audio ? `<span class="character_meta_badge text-neon-blue border-cyan-glow">AuK Voice Clone</span>` : ""}
      ${is_auk_design_mode ? `<span class="character_meta_badge text-neon-blue border-cyan-glow">AuK Voice Design</span>` : ""}
      ${is_drama3_clone_mode && has_reference_audio ? `<span class="character_meta_badge text-purple border-purple-glow">Drama 3 Clone</span>` : ""}
      ${is_drama3_tts_mode ? `<span class="character_meta_badge text-purple border-purple-glow">Drama 3 TTS</span>` : ""}
      ${character_timbre_details.anchorFilePath ? `<span class="character_meta_badge text-gold border-gold-glow" title="Master voice anchor locked in">🔒 Anchor Locked</span>` : ""}
    </div>

    <!-- Voice Design Character Card properties -->
    <div class="d-flex flex-column gap-10 mt-15 pt-10 border-top-glass">
      <h4 class="font-display text-11 font-semibold text-gold" style="margin: 0;">🎭 VOICE DESIGN CHARACTER CARD</h4>
      
      <div class="d-flex gap-10 flex-wrap">
        <div class="form_input_group mb-0 flex-1" style="min-width: 120px;">
          <label class="form_input_label text-10 text-muted mb-4">Character Type</label>
          <select class="form_text_field w-100 text-11 bg-input-glass" style="height: 34px; padding: 4px 8px;" onchange="modify_character_type('${escaped_character_name}', this.value)" title="Character species / entity type (independent of voice register)">
            <option value="Human" ${character_entity_type === 'Human' ? 'selected' : ''}>👤 Human</option>
            <option value="Machine" ${character_entity_type === 'Machine' ? 'selected' : ''}>🤖 Machine / Drone</option>
            <option value="AI" ${character_entity_type === 'AI' ? 'selected' : ''}>🧠 AI / Ship Mind</option>
            <option value="Alien" ${character_entity_type === 'Alien' ? 'selected' : ''}>👽 Alien</option>
            <option value="Creature" ${character_entity_type === 'Creature' ? 'selected' : ''}>🐾 Creature / Beast</option>
            <option value="Narrator" ${character_entity_type === 'Narrator' ? 'selected' : ''}>📖 Narrator</option>
          </select>
        </div>

        <div class="form_input_group mb-0 flex-1" style="min-width: 120px;">
          <label class="form_input_label text-10 text-muted mb-4">Vocal Register</label>
          <select class="form_text_field w-100 text-11 bg-input-glass" style="height: 34px; padding: 4px 8px;" onchange="modify_character_gender('${escaped_character_name}', this.value)" title="Vocal timbre and pitch register (independent of character entity type)">
            <option value="Male" ${character_timbre_details.gender === 'Male' ? 'selected' : ''}>Masculine (Male)</option>
            <option value="Female" ${character_timbre_details.gender === 'Female' ? 'selected' : ''}>Feminine (Female)</option>
            <option value="Asexual" ${character_timbre_details.gender === 'Asexual' ? 'selected' : ''}>Asexual / Androgynous</option>
            <option value="Non-Binary" ${character_timbre_details.gender === 'Non-Binary' ? 'selected' : ''}>Non-Binary</option>
            <option value="Synthetic" ${character_timbre_details.gender === 'Synthetic' ? 'selected' : ''}>Synthetic / Robotic</option>
            <option value="Unknown" ${(!character_timbre_details.gender || character_timbre_details.gender === 'Unknown') ? 'selected' : ''}>Neutral / Unspecified</option>
          </select>
        </div>

        <div class="form_input_group mb-0 flex-1" style="min-width: 120px;">
          <label class="form_input_label text-10 text-muted mb-4">Age Category</label>
          <select class="form_text_field w-100 text-11 bg-input-glass" style="height: 34px; padding: 4px 8px;" onchange="modify_character_age('${escaped_character_name}', this.value)" title="Character age category">
            <option value="Child" ${character_timbre_details.age === 'Child' ? 'selected' : ''}>Child</option>
            <option value="Teenager" ${character_timbre_details.age === 'Teenager' ? 'selected' : ''}>Teenager</option>
            <option value="Young Adult" ${character_timbre_details.age === 'Young Adult' ? 'selected' : ''}>Young Adult</option>
            <option value="Adult" ${(!character_timbre_details.age || character_timbre_details.age === 'Adult') ? 'selected' : ''}>Adult</option>
            <option value="Middle-Aged" ${character_timbre_details.age === 'Middle-Aged' ? 'selected' : ''}>Middle-Aged</option>
            <option value="Elderly" ${character_timbre_details.age === 'Elderly' ? 'selected' : ''}>Elderly</option>
          </select>
        </div>

        <div class="form_input_group mb-0 flex-1" style="min-width: 120px;">
          <label class="form_input_label text-10 text-muted mb-4">Voice Engine</label>
          <select class="form_text_field w-100 text-11 bg-input-glass" style="height: 34px; padding: 4px 8px;" onchange="modify_character_workflow_type('${escaped_character_name}', this.value)" title="Voice generation engine workflow">
            <option value="auk_instruct_tts" ${is_auk_design_mode ? 'selected' : ''}>🎙️ AuK Voice Design</option>
            <option value="auk_voice_clone" ${is_auk_clone_mode ? 'selected' : ''}>🧬 AuK Voice Clone</option>
            <option value="drama3_voice_clone" ${is_drama3_clone_mode ? 'selected' : ''}>🧬 Drama 3 Voice Clone (Qwen3-ASR)</option>
            <option value="drama3_tts" ${is_drama3_tts_mode ? 'selected' : ''}>🎭 Drama 3 Text-to-Speech</option>
          </select>
        </div>
      </div>

      <div class="d-flex gap-8 mb-8 align-items-end">
        <div class="form_input_group mb-0 flex-1">
          <label class="form_input_label text-10 text-muted mb-4">Accent / Dialect</label>
          <select class="form_text_field w-100 text-11 bg-input-glass" style="height: 34px; padding: 4px 8px;" onchange="modify_character_accent('${escaped_character_name}', this.value)" title="Regional dialect / accent acoustic model">
            <option value="none" ${(!character_timbre_details.accent || character_timbre_details.accent === 'none') ? 'selected' : ''}>Standard / Neutral</option>
            <option value="french" ${character_timbre_details.accent === 'french' ? 'selected' : ''}>🇫🇷 French</option>
            <option value="british_rp" ${character_timbre_details.accent === 'british_rp' ? 'selected' : ''}>🇬🇧 British (RP / Aristocratic)</option>
            <option value="scottish" ${character_timbre_details.accent === 'scottish' ? 'selected' : ''}>🏴󠁧󠁢󠁳󠁣󠁴󠁿 Scottish</option>
            <option value="welsh" ${character_timbre_details.accent === 'welsh' ? 'selected' : ''}>🏴󠁧󠁢󠁷󠁬󠁳󠁿 Welsh</option>
            <option value="irish" ${character_timbre_details.accent === 'irish' ? 'selected' : ''}>🇮🇪 Irish</option>
            <option value="german" ${character_timbre_details.accent === 'german' ? 'selected' : ''}>🇩🇪 German</option>
            <option value="australian" ${character_timbre_details.accent === 'australian' ? 'selected' : ''}>🇦🇺 Australian</option>
            <option value="new_zealand" ${character_timbre_details.accent === 'new_zealand' ? 'selected' : ''}>🇳🇿 New Zealand</option>
            <option value="spanish" ${character_timbre_details.accent === 'spanish' ? 'selected' : ''}>🇪🇸 Spanish / Hispanic</option>
            <option value="italian" ${character_timbre_details.accent === 'italian' ? 'selected' : ''}>🇮🇹 Italian</option>
            <option value="russian" ${character_timbre_details.accent === 'russian' ? 'selected' : ''}>🇷🇺 Russian</option>
            <option value="japanese" ${character_timbre_details.accent === 'japanese' ? 'selected' : ''}>🇯🇵 Japanese</option>
            <option value="american_southern" ${character_timbre_details.accent === 'american_southern' ? 'selected' : ''}>🇺🇸 American Southern</option>
            <option value="american_ny" ${character_timbre_details.accent === 'american_ny' ? 'selected' : ''}>🇺🇸 New York / Brooklyn</option>
          </select>
        </div>
        <div class="form_input_group mb-0 flex-1">
          <label class="form_input_label text-10 text-muted mb-4">Accent Strength</label>
          <select class="form_text_field w-100 text-11 bg-input-glass" style="height: 34px; padding: 4px 8px;" onchange="modify_character_accent_strength('${escaped_character_name}', this.value)" title="Acoustic prominence of the accent">
            <option value="subtle" ${character_timbre_details.accentStrength === 'subtle' ? 'selected' : ''}>Subtle (25%)</option>
            <option value="moderate" ${character_timbre_details.accentStrength === 'moderate' ? 'selected' : ''}>Moderate (50%)</option>
            <option value="pronounced" ${(!character_timbre_details.accentStrength || character_timbre_details.accentStrength === 'pronounced') ? 'selected' : ''}>Pronounced (75%)</option>
            <option value="heavy" ${character_timbre_details.accentStrength === 'heavy' ? 'selected' : ''}>Heavy / Native (100%)</option>
          </select>
        </div>
        <div>
          <button type="button" class="cyber_btn btn_secondary text-10 p-2-6" style="height: 34px; white-space: nowrap;" onclick="tune_character_voice_profile_with_accent('${escaped_character_name}')" title="Auto-tune the Voice Profile text with calibrated acoustic markers for this accent">⚡ Auto-Tune</button>
        </div>
      </div>
      
      <div class="form_input_group mb-0">
        <label class="form_input_label text-10 text-muted mb-4">Voice Profile</label>
        <textarea id="voice_profile_textarea_${escaped_character_name}" class="form_text_field w-100 text-11 line-height-1-4 resize-vertical bg-input-glass" rows="3" placeholder="Detailed physical voice description, pitch, resonance, and delivery register..." onchange="modify_character_voice_profile_text('${escaped_character_name}', this.value)">${human_readable_voice_profile_string}</textarea>
      </div>

      <div class="form_input_group mb-0">
        <label class="form_input_label text-10 text-muted mb-4">Identity & Background</label>
        <textarea id="identity_background_textarea_${escaped_character_name}" class="form_text_field w-100 text-11 line-height-1-4 resize-vertical bg-input-glass" rows="3" placeholder="Professional standing, age context, life experience, cultural gravity..." onchange="modify_character_identity_background('${escaped_character_name}', this.value)">${human_readable_identity_background_string}</textarea>
      </div>

      <div class="form_input_group mb-0">
        <label class="form_input_label text-10 text-muted mb-4">Physical Appearance</label>
        <textarea id="physical_appearance_textarea_${escaped_character_name}" class="form_text_field w-100 text-11 line-height-1-4 resize-vertical bg-input-glass" rows="3" placeholder="Stature, attire, facial expressions, physical presence..." onchange="modify_character_physical_appearance('${escaped_character_name}', this.value)">${human_readable_physical_appearance_string}</textarea>
      </div>

      <div class="form_input_group mb-0">
        <label class="form_input_label text-10 text-muted mb-4">Personality Traits</label>
        <textarea id="personality_traits_textarea_${escaped_character_name}" class="form_text_field w-100 text-11 line-height-1-4 resize-vertical bg-input-glass" rows="3" placeholder="Core conviction, psychological disposition, surface vs internal nature..." onchange="modify_character_personality_traits('${escaped_character_name}', this.value)">${human_readable_personality_traits_string}</textarea>
      </div>

      <div class="form_input_group mb-0">
        <label class="form_input_label text-10 text-muted mb-4">Directorial / Performance Notes</label>
        <textarea id="directorial_notes_textarea_${escaped_character_name}" class="form_text_field w-100 text-11 line-height-1-4 resize-vertical bg-input-glass" rows="3" placeholder="Directorial notes on character demeanor, vocal nuance, psychological intent, relationship context..." onchange="modify_character_directorial_notes('${escaped_character_name}', this.value)">${human_readable_directorial_notes_string}</textarea>
      </div>

      <div class="form_input_group mb-0 mt-10">
        <label class="form_input_label">Character Timeline Color</label>
        <div class="d-flex gap-10 align-items-center">
          <input type="color" value="${character_timbre_details.colorCode || '#485F86'}" class="voice-color-picker" onchange="modify_character_color_code('${escaped_character_name}', this.value)" title="Pick custom timeline block color for this character">
          <span class="text-11 text-muted">Identifies character clips in the Post-Production Audio Editor</span>
        </div>
      </div>

      ${(character_timbre_details.anchorFilePath || character_timbre_details.savedVoiceFilename) ? `
        <div class="d-flex align-items-center gap-6 p-8 border-radius-4 bg-glass-panel border-gold-glow mt-8">
          <span class="text-gold">⭐</span>
          <span class="text-11 text-gold flex-1">Character Anchor Bound: <strong style="word-break: break-all;">${(character_timbre_details.anchorFilePath || character_timbre_details.savedVoiceFilename).split(/[\\/]/).pop()}</strong></span>
          <button class="cyber_btn btn_secondary p-2-6 text-9 text-coral" onclick="trigger_character_voice_mapping_reset('${escaped_character_name}')" title="Remove voice anchor assignment for this character">Remove</button>
        </div>
      ` : ""}

      <div class="form_input_group mb-0 mt-15 pt-10 border-top-glass">
        <div class="d-flex justify-content-between align-items-center mb-10 flex-wrap gap-6">
          <h4 class="font-display text-11 font-semibold text-gold" style="margin: 0;">🧪 TESTING & VOICE SYNTHESIS</h4>
          <div class="d-flex gap-4 flex-wrap" style="background: rgba(0,0,0,0.3); padding: 2px 4px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.08);">
            <button type="button" class="cyber_btn ${is_auk_design_mode ? 'btn_primary text-gold border-gold-glow font-semibold' : 'btn_secondary text-muted'} text-10 p-2-6" onclick="set_character_synthesis_mode('${escaped_character_name}', 'auk_design')" title="Design character voice from text description and seed using AuK Instruct-TTS">
              🎙️ AuK Design
            </button>
            <button type="button" class="cyber_btn ${is_auk_clone_mode ? 'btn_primary text-gold border-gold-glow font-semibold' : 'btn_secondary text-muted'} text-10 p-2-6" onclick="set_character_synthesis_mode('${escaped_character_name}', 'auk_clone')" title="Clone character voice from loaded reference audio file using AuK Zero-Shot">
              🧬 AuK Clone
            </button>
            <button type="button" class="cyber_btn ${is_drama3_clone_mode ? 'btn_primary text-gold border-gold-glow font-semibold' : 'btn_secondary text-muted'} text-10 p-2-6" onclick="set_character_synthesis_mode('${escaped_character_name}', 'drama3_clone')" title="Clone voice with Drama 3 using Qwen3-ASR transcription and reference audio">
              🧬 Drama 3 Clone
            </button>
            <button type="button" class="cyber_btn ${is_drama3_tts_mode ? 'btn_primary text-gold border-gold-glow font-semibold' : 'btn_secondary text-muted'} text-10 p-2-6" onclick="set_character_synthesis_mode('${escaped_character_name}', 'drama3_tts')" title="Generate speech using Drama 3 with seed-conditioned vocal style">
              🎭 Drama 3 TTS
            </button>
          </div>
        </div>
        
        ${is_clone_engine ? `
          <div class="form_input_group mb-10 d-flex flex-column gap-6 p-8 border-radius-4" style="background: rgba(0, 200, 255, 0.05); border: 1px dashed rgba(0, 200, 255, 0.35);">
            ${has_reference_audio ? `
              <div class="d-flex align-items-center justify-content-between gap-8">
                <span class="text-11 text-gold font-semibold text-truncate" title="${reference_audio_file_path}">🎙️ ${reference_audio_filename}</span>
                <div class="d-flex gap-4">
                  <button type="button" class="cyber_btn btn_secondary text-10 p-2-6" onclick="trigger_character_reference_audio_load('${escaped_character_name}')" title="Choose a different audio file">📂 Replace</button>
                  <button type="button" class="cyber_btn btn_secondary text-10 p-2-6 text-coral" onclick="trigger_character_reference_audio_remove('${escaped_character_name}')" title="Remove reference audio">✕ Clear</button>
                </div>
              </div>
              <audio controls src="${reference_audio_src_url}" class="w-100 mt-4 mb-2" style="height: 24px;"></audio>
              <div class="d-flex align-items-center justify-content-between">
                <span class="text-9 text-neon-blue">✨ ${is_drama3_clone_mode ? 'Drama 3 Zero-Shot Voice Clone (Qwen3-ASR)' : 'AuK Zero-Shot Voice Clone'} active</span>
                <span class="text-9 text-muted">${reference_audio_extension} Source</span>
              </div>
            ` : `
              <div class="d-flex flex-column align-items-center justify-content-center gap-6 p-4 text-center">
                <span class="text-11 text-muted">No voice recording loaded for ${is_drama3_clone_mode ? 'Drama 3' : 'AuK'} clone</span>
                <button type="button" class="cyber_btn btn_primary text-11 p-6-12 border-cyan-glow" onclick="trigger_character_reference_audio_load('${escaped_character_name}')" title="Open file browser to select reference voice recording">
                  📂 Load Voice Audio File (.wav, .mp3, .flac)
                </button>
                <span class="text-9 text-muted">${is_drama3_clone_mode ? 'Drama 3 ComfyUI workflow will clone this vocal identity with Qwen3-ASR.' : 'AuK ComfyUI workflow will clone this vocal identity into test phrases and book dialogue.'}</span>
              </div>
            `}
          </div>
        ` : `
          <div class="form_input_group mb-10 d-flex align-items-center gap-10 flex-wrap flex-row" style="align-content: flex-start;">
            <input type="number" id="test_seed_${character_name_string}" value="${character_timbre_details.seed || Math.floor(Math.random() * 90000) + 10000}" class="form_text_field flex-1 text-11 bg-input-glass" onchange="modify_character_voice_synthesis_seed('${escaped_character_name}', this.value)" title="Numerical randomization seed controlling vocal timbre contours">
            <button class="cyber_btn btn_secondary text-11 p-0 p-4-8" onclick="trigger_randomized_voice_seed_generation('${escaped_character_name}')" title="Randomize Seed">🎲</button>
            <label class="form_input_label text-10 text-muted" style="margin: 0; white-space: nowrap;">Voice Seed (${is_drama3_tts_mode ? 'Drama 3 TTS' : 'AuK Instruct'})</label>
          </div>
        `}
        
        <div class="form_input_group mb-10">
          <div class="d-flex justify-content-between align-items-center mb-4">
            <label class="form_input_label text-10 text-muted mb-0">Calibration / Anchor Phrase</label>
            <select class="form_text_field bg-input-glass text-muted" style="width: 140px; font-size: 9px; padding: 2px;" onchange="populate_test_phrase_dropdown('${escaped_character_name}', this.value)" title="Choose a standard phonetically balanced calibration phrase">
              <option value="">-- Load Script --</option>
              <option value="option1" selected>Option 1 (Recommended - 6s)</option>
              <option value="option2">Option 2: Full Extended Suite (18s)</option>
              <option value="option3">Option 3: Plosive & Sibilant Test</option>
              <option value="option4">Option 4: Atmospheric Reflection Test</option>
              <option value="option5">Option 5: Narrative Cadence Test</option>
            </select>
          </div>
          <textarea id="test_phrase_${character_name_string}" class="form_text_field w-100 text-11 line-height-1-4 resize-vertical bg-input-glass p-2-4" rows="6" onchange="modify_character_test_phrase('${escaped_character_name}', this.value)">${character_timbre_details.testPhrase || character_timbre_details.anchorPhrase || 'The direct path through the valley was covered in thick, dark moss, while a magnificent bluejay sang a remarkably clear and articulate melody in the calm morning air.'}</textarea>
          <div class="mt-4 p-6 bg-dark-overlay border-glass-subtle radius-4 text-10 text-muted line-height-1-4">
            <span class="text-gold font-semibold">💡 TIP:</span> A 6-second master anchor generates in ~5 seconds, prevents duration drift, and leaves 24 seconds of audio budget for chapter line generation with AuK-02-Voice-Clone (since reference audio + generated line must fit within 30 seconds total).
          </div>
        </div>
        
        <button id="test_btn_${character_name_string}" data-default-label="${is_drama3_clone_mode ? '🧬 Generate Test Phrase (Drama 3 Clone)' : (is_drama3_tts_mode ? '🎭 Generate Test Phrase (Drama 3 TTS)' : (is_auk_clone_mode ? '🧬 Generate Test Phrase (AuK Clone)' : '🎙️ Generate Test Phrase (AuK Voice Design)'))}" class="cyber_btn btn_primary w-100 text-11 p-6 mb-10" onclick="trigger_character_voice_test('${escaped_character_name}')" title="${is_clone_engine ? ('Generates a test clip using ' + (is_drama3_clone_mode ? 'Drama 3' : 'AuK') + ' Zero-Shot Voice Clone from the loaded reference audio.') : ('Generates a test clip using ' + (is_drama3_tts_mode ? 'Drama 3' : 'AuK') + ' TTS from seed and text.')}">
          ${is_drama3_clone_mode ? '🧬 Generate Test Phrase (Drama 3 Clone)' : (is_drama3_tts_mode ? '🎭 Generate Test Phrase (Drama 3 TTS)' : (is_auk_clone_mode ? '🧬 Generate Test Phrase (AuK Clone)' : '🎙️ Generate Test Phrase (AuK Voice Design)'))}
        </button>
        
        <div id="test_audio_container_${character_name_string}" class="d-flex flex-column gap-6">
          ${test_audio_players_html}
        </div>
      </div>

    </div>
  `;
}

/**
 * WHAT: Collects character names from voiceMapping that appear in a given scene/chapter.
 * WHY:  Inspects parsed scriptSegments first and falls back to whole-word matching on raw_text
 *       so scenes work both before and after dialogue attribution.
 *
 * @param {Readonly<Object>} scene_chapter_object
 * @param {readonly string[]} all_cast_names
 * @returns {Set<string>} Set of matching cast names from all_cast_names.
 */
/**
 * WHAT: Builds a boundary-safe case-insensitive RegExp for matching a character name in prose.
 * WHY:  Standard `\b` fails around names that start or end with punctuation (e.g. "Mr. X", "J.K.",
 *       "Drone #2"). Precompiling once per classification avoids thousands of repeated RegExp
 *       allocations across long multi-scene novels.
 *
 * @param {string} character_name
 * @returns {RegExp}
 */
function compile_character_name_search_regex(character_name) {
  const escaped_character_name = character_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const leading_boundary = /^\w/.test(character_name) ? "\\b" : "(?:^|[^\\w])";
  const trailing_boundary = /\w$/.test(character_name) ? "\\b" : "(?:$|[^\\w])";
  return new RegExp(`${leading_boundary}${escaped_character_name}${trailing_boundary}`, "i");
}

/**
 * WHAT: Collects character names from voiceMapping that appear in a given scene/chapter.
 * WHY:  Inspects parsed scriptSegments first and falls back to boundary-safe matching on raw_text
 *       so scenes work both before and after dialogue attribution. Accepts optional precompiled
 *       regexes and an exclusion set to keep multi-scene scans fast.
 *
 * @param {Readonly<Object>} scene_chapter_object
 * @param {readonly string[]} all_cast_names
 * @param {ReadonlyMap<string, RegExp>} [precompiled_name_regex_map]
 * @param {ReadonlySet<string>} [already_discovered_character_names]
 * @returns {Set<string>} Set of matching cast names from all_cast_names.
 */
function collect_characters_present_in_scene(
  scene_chapter_object,
  all_cast_names,
  precompiled_name_regex_map = null,
  already_discovered_character_names = null
) {
  const present_characters = new Set();
  if (!scene_chapter_object || !Array.isArray(all_cast_names)) {
    return present_characters;
  }

  const normalized_name_lookup = new Map();
  for (let name_index = 0; name_index < all_cast_names.length; name_index++) {
    const cast_name = all_cast_names[name_index];
    normalized_name_lookup.set(cast_name.trim().toLowerCase(), cast_name);
  }

  const scene_segments = Array.isArray(scene_chapter_object.scriptSegments)
    ? scene_chapter_object.scriptSegments
    : [];

  for (let segment_index = 0; segment_index < scene_segments.length; segment_index++) {
    const segment_item = scene_segments[segment_index];
    if (segment_item && segment_item.speaker) {
      const matched_name = normalized_name_lookup.get(String(segment_item.speaker).trim().toLowerCase());
      if (matched_name) {
        present_characters.add(matched_name);
      }
    }
  }

  const raw_scene_text = typeof scene_chapter_object.raw_text === "string"
    ? scene_chapter_object.raw_text
    : "";

  if (raw_scene_text.trim().length > 0) {
    for (let name_index = 0; name_index < all_cast_names.length; name_index++) {
      const cast_name = all_cast_names[name_index];
      if (
        cast_name === "Narrator" ||
        present_characters.has(cast_name) ||
        (already_discovered_character_names && already_discovered_character_names.has(cast_name))
      ) {
        continue;
      }
      const character_name_regex = precompiled_name_regex_map && precompiled_name_regex_map.has(cast_name)
        ? precompiled_name_regex_map.get(cast_name)
        : compile_character_name_search_regex(cast_name);
      if (character_name_regex.test(raw_scene_text)) {
        present_characters.add(cast_name);
      }
    }
  }

  return present_characters;
}

/**
 * WHAT: Classifies and orders characters for a selected scene, placing new characters first
 *       and marking previously defined characters with returning status for distinct styling.
 * WHY:  Breaks large multi-scene casts into manageable per-scene rosters so directors can
 *       immediately spot new voices to design/lock while distinguishing returning voices.
 *
 * @param {Readonly<Object>} voice_mapping_matrix
 * @param {readonly Object[]} chapters_list
 * @param {string|null} active_chapter_id
 * @param {readonly Object[]} [active_script_segments]
 * @returns {readonly Object[]} Ordered immutable classification descriptors.
 */
function classify_and_order_characters_for_scene(
  voice_mapping_matrix,
  chapters_list,
  active_chapter_id,
  active_script_segments = []
) {
  const all_cast_names = voice_mapping_matrix ? Object.keys(voice_mapping_matrix) : [];
  if (all_cast_names.length === 0) {
    return Object.freeze([]);
  }

  if (!Array.isArray(chapters_list) || chapters_list.length === 0 || !active_chapter_id || active_chapter_id === "all") {
    return Object.freeze(
      all_cast_names.map((character_name) =>
        Object.freeze({
          character_name,
          appearance_status: "all",
          first_seen_scene_number: null,
          first_seen_scene_title: null
        })
      )
    );
  }

  const active_scene_index = chapters_list.findIndex((chap) => chap.chapter_id === active_chapter_id);
  if (active_scene_index === -1) {
    return Object.freeze(
      all_cast_names.map((character_name) =>
        Object.freeze({
          character_name,
          appearance_status: "all",
          first_seen_scene_number: null,
          first_seen_scene_title: null
        })
      )
    );
  }

  // WHAT: Precompile one regex per character name and reuse it across every scene.
  // WHY:  Turns O(scenes * cast) RegExp compilations into O(cast) on every scene switch.
  const precompiled_name_regex_map = new Map(
    all_cast_names
      .filter((character_name) => character_name !== "Narrator")
      .map((character_name) => [character_name, compile_character_name_search_regex(character_name)])
  );

  // Track first-seen scene for every character across prior scenes (0 .. active_scene_index - 1)
  const first_seen_map = new Map();
  const already_seen_names_set = new Set();
  for (let prior_index = 0; prior_index < active_scene_index; prior_index++) {
    if (already_seen_names_set.size >= all_cast_names.length) {
      break;
    }
    const prior_chapter = chapters_list[prior_index];
    const prior_present = collect_characters_present_in_scene(
      prior_chapter,
      all_cast_names,
      precompiled_name_regex_map,
      already_seen_names_set
    );
    for (const character_name of prior_present) {
      if (!first_seen_map.has(character_name)) {
        already_seen_names_set.add(character_name);
        first_seen_map.set(character_name, {
          scene_number: prior_index + 1,
          scene_title: prior_chapter.title || `Scene ${prior_index + 1}`
        });
      }
    }
  }

  // Narrator is treated as previously defined after Scene 1
  if (active_scene_index > 0 && voice_mapping_matrix["Narrator"] && !first_seen_map.has("Narrator")) {
    const first_chapter = chapters_list[0];
    first_seen_map.set("Narrator", {
      scene_number: 1,
      scene_title: (first_chapter && first_chapter.title) || "Scene 1"
    });
  }

  // Build active scene object combining active_script_segments if provided
  const active_chapter = chapters_list[active_scene_index];
  const merged_active_chapter = {
    ...active_chapter,
    scriptSegments: (Array.isArray(active_script_segments) && active_script_segments.length > 0)
      ? active_script_segments
      : (active_chapter.scriptSegments || [])
  };
  const current_scene_present = collect_characters_present_in_scene(
    merged_active_chapter,
    all_cast_names,
    precompiled_name_regex_map
  );

  const status_priority = {
    new_in_scene: 0,
    returning_in_scene: 1,
    other_scene: 2
  };

  const classified_records = all_cast_names.map((character_name) => {
    const prior_info = first_seen_map.get(character_name) || null;
    const is_present_in_active_scene = current_scene_present.has(character_name);

    let appearance_status = "other_scene";
    if (is_present_in_active_scene) {
      appearance_status = prior_info ? "returning_in_scene" : "new_in_scene";
    }

    return Object.freeze({
      character_name,
      appearance_status,
      first_seen_scene_number: prior_info ? prior_info.scene_number : (is_present_in_active_scene ? active_scene_index + 1 : null),
      first_seen_scene_title: prior_info ? prior_info.scene_title : (is_present_in_active_scene ? (active_chapter.title || `Scene ${active_scene_index + 1}`) : null)
    });
  });

  const sorted_records = classified_records.toSorted(
    (record_a, record_b) => status_priority[record_a.appearance_status] - status_priority[record_b.appearance_status]
  );

  return Object.freeze(sorted_records);
}

// Universal Module Definition
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DISTINCT_TIMELINE_PALETTE,
    STANDARD_CALIBRATION_SCRIPTS,
    format_single_relationship_item,
    format_relationships_to_readable_string,
    resolve_relationship_state_at_position,
    hsl_to_hex_color,
    assign_unique_character_timeline_color,
    get_calibration_script_by_option_key,
    format_general_metadata_field_to_string,
    format_character_timbre_card_inner_html,
    collect_characters_present_in_scene,
    classify_and_order_characters_for_scene
  };
} else if (typeof window !== 'undefined') {
  window.VoiceMatrixPureHelpers = {
    DISTINCT_TIMELINE_PALETTE,
    STANDARD_CALIBRATION_SCRIPTS,
    format_single_relationship_item,
    format_relationships_to_readable_string,
    resolve_relationship_state_at_position,
    hsl_to_hex_color,
    assign_unique_character_timeline_color,
    get_calibration_script_by_option_key,
    format_general_metadata_field_to_string,
    format_character_timbre_card_inner_html,
    collect_characters_present_in_scene,
    classify_and_order_characters_for_scene
  };
}

