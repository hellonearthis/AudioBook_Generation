let accent_tuning_service_module = null;
if (typeof require !== "undefined") {
  try {
    accent_tuning_service_module = require("../../services/accent_tuning_service");
  } catch (e1) {
    try {
      accent_tuning_service_module = require("../services/accent_tuning_service");
    } catch (e2) {}
  }
}

// WHAT: Resolves pure functional Voice Matrix helpers from modular script or CommonJS.
let _voice_matrix_helpers = (typeof window !== "undefined" && window.VoiceMatrixPureHelpers) || {};
if (typeof require !== "undefined" && (!_voice_matrix_helpers || !_voice_matrix_helpers.format_character_timbre_card_inner_html)) {
  try {
    _voice_matrix_helpers = require("./modules/voice_matrix_pure_helpers");
  } catch (error_relative_path) {
    try {
      _voice_matrix_helpers = require("./renderer/js/modules/voice_matrix_pure_helpers");
    } catch (error_root_path) {
      try {
        _voice_matrix_helpers = require("../renderer/js/modules/voice_matrix_pure_helpers");
      } catch (error_test_path) {}
    }
  }
}

const resolve_accent_tuning_builder = () => (typeof window !== "undefined" && window.build_accent_tuned_voice_profile) ||
  (accent_tuning_service_module && accent_tuning_service_module.build_accent_tuned_voice_profile);
const resolve_accent_detector = () => (typeof window !== "undefined" && window.detect_accent_from_text) ||
  (accent_tuning_service_module && accent_tuning_service_module.detect_accent_from_text);
const resolve_accent_stripper = () => (typeof window !== "undefined" && window.strip_accent_leads_and_characteristics) ||
  (accent_tuning_service_module && accent_tuning_service_module.strip_accent_leads_and_characteristics);

// =========================================================================
// CAST METADATA FORMATTING UTILITIES
// =========================================================================

// WHAT: Formats relationships structured data to a clean, comma-separated string.
// WHY: We want to ensure that if the relationships are stored as an array of target/dynamic objects
//      (e.g., from the cast discovery LLM schema), we format them beautifully for the user textarea
//      and prevent raw "[object Object]" displaying in the DOM.
// WHAT: Compiles an individual relationship entity into a human-readable display string.
// WHY: We need to support both legacy single-state relationships and the modern multi-state timeline schema
//      without returning raw [object Object] or unformatted JSON strings into UI elements.
function format_single_relationship_item(relationship_item) {
  if (!relationship_item || typeof relationship_item !== "object") {
    return String(relationship_item || "");
  }
  const target_character_identifier_string = relationship_item.target_id || relationship_item.b || relationship_item.char_b || "";
  const source_character_identifier_string = relationship_item.a || relationship_item.char_a || "";

  // WHAT: Handle dynamic relationship state timeline.
  // WHY: Renders multi-state transitions across the story cleanly in the UI so users can inspect state evolution.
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

  // WHAT: Handle legacy single-state relationship object.
  // WHY: Guarantees backward compatibility with older project files where relationships were stored as flat dictionaries.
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

// WHAT: Formats relationships structured data to a clean, readable string.
// WHY: Ensures that whether relationships are stored as timelines of states or flat objects,
//      they are formatted beautifully for UI cards and textareas without raw [object Object].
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

// WHAT: Resolves the active relationship state between two characters at a given narrative position (chapter & segment).
// WHY: As relationships evolve across the narrative timeline, voice direction and narration use the latest
//      active state whose 'from' position is at or before the current reading location.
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
      // WHAT: Resolving the relationship state from a chronological timeline of states.
      // WHY: Traverses states to identify the most recent dynamic applicable up to the requested narrative position.
      if (Array.isArray(current_relationship_entity.states) && current_relationship_entity.states.length > 0) {
        // Sort states chronologically by chapter then segment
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

        // Find the latest state whose 'from' is at or before current (chapter, segment)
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

        const resolved_state_result = active_resolved_state_record || chronologically_sorted_states[0];
        if (is_inverted_character_order_match && resolved_state_result.power_dynamic) {
          let inverted_power_dynamic_string = resolved_state_result.power_dynamic;
          if (resolved_state_result.power_dynamic === "a_over_b") inverted_power_dynamic_string = "b_over_a";
          else if (resolved_state_result.power_dynamic === "b_over_a") inverted_power_dynamic_string = "a_over_b";
          return { ...resolved_state_result, power_dynamic: inverted_power_dynamic_string };
        }
        return resolved_state_result;
      }

      // WHAT: Legacy flat relationship handling with perspective inversion if queried in reverse.
      if (is_inverted_character_order_match && current_relationship_entity.power_dynamic) {
        let inverted_power_dynamic_string = current_relationship_entity.power_dynamic;
        if (current_relationship_entity.power_dynamic === "a_over_b") inverted_power_dynamic_string = "b_over_a";
        else if (current_relationship_entity.power_dynamic === "b_over_a") inverted_power_dynamic_string = "a_over_b";
        return { ...current_relationship_entity, power_dynamic: inverted_power_dynamic_string };
      }
      return current_relationship_entity;
    }
  }
  return null;
}

// WHAT: Formats general metadata fields (traits, visual details, key objects) to a clean string.
// WHY: Ensures that if an LLM outputs lists or arrays instead of flat strings, the UI parses and
//      renders them elegantly without displaying "[object Object]" or raw arrays.
function format_general_metadata_field_to_string(metadata_field_value) {
  // WHAT: If it is already a plain string, return it immediately.
  // WHY: Reduces processing overhead for standard text structures.
  if (typeof metadata_field_value === "string") {
    return metadata_field_value;
  }
  // WHAT: If it is null or undefined, return an empty string.
  // WHY: Prevents displaying placeholder garbage text.
  if (!metadata_field_value) {
    return "";
  }
  // WHAT: If it is an array, join elements gracefully.
  // WHY: Combines list elements (like ["key", "props"]) into a single, clean text string.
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
  // WHAT: If it is an object, format using standard JSON serialization.
  // WHY: Safely displays the content instead of failing with [object Object].
  if (typeof metadata_field_value === "object") {
    return JSON.stringify(metadata_field_value);
  }
  return String(metadata_field_value);
}

// WHAT: Formats a local audio file path into a safe peaksaudio:// URL for playback inside the renderer.
// WHY: Electron's security boundaries can block direct file:/// media loading in sandboxed windows;
//      peaksaudio:// is routed directly through the protocol handler in main.js.
function format_safe_audio_playback_url(raw_audio_file_path) {
  if (!raw_audio_file_path || typeof raw_audio_file_path !== "string") {
    return "";
  }
  if (raw_audio_file_path.startsWith("peaksaudio://") || raw_audio_file_path.startsWith("http://") || raw_audio_file_path.startsWith("https://")) {
    return `${raw_audio_file_path}${raw_audio_file_path.includes("?") ? "&" : "?"}t=${Date.now()}`;
  }
  const path_without_file_protocol = raw_audio_file_path.replace(/^file:\/\/\/?/i, "");
  const normalized_path_string = path_without_file_protocol.replace(/\\/g, "/").replace(/^\/+/, "");
  return `peaksaudio:///${normalized_path_string}?t=${Date.now()}`;
}

// =========================================================================
// CHARACTER TIMELINE COLOR ASSIGNMENT UTILITIES
// =========================================================================
// WHAT: Curated palette and pure color helpers (DISTINCT_TIMELINE_PALETTE,
//       hsl_to_hex_color, assign_unique_character_timeline_color) are defined
//       in renderer/js/modules/voice_matrix_pure_helpers.js and loaded prior
//       to this file in renderer/index.html.
// WHY:  Single source of truth avoids global SyntaxError duplicate declaration
//       collisions in browser script scope.

// =========================================================================
// CAST PROFILE CARD BUILDER
// =========================================================================

// WHAT: Synchronizes the Characters tab scene filter dropdown with the project's chapters/scenes.
// WHY:  Allows directors to break characters down by scene, listing new characters first
//       and visually distinguishing previously defined characters.
// WHAT: Delegates HTML escaping to the canonical shared helper loaded by editor_card_templates.js.
// WHY:  Keeps escaping logic centralized while protecting Queue Manager and scene dropdowns.
function escape_voice_matrix_html_text(raw_text_value) {
  if (typeof window !== "undefined" && typeof window.escape_shared_html_value === "function") {
    return window.escape_shared_html_value(raw_text_value);
  }
  return String(raw_text_value ?? "");
}

function sync_voice_matrix_scene_selector() {
  const filter_bar_element = document.getElementById("voice_matrix_scene_filter_bar");
  const legend_bar_element = document.getElementById("voice_matrix_scene_legend_bar");
  const selector_element = document.getElementById("voice_matrix_scene_selector");
  if (!filter_bar_element || !selector_element) return;

  const chapters_list = (active_loaded_project_state_object && Array.isArray(active_loaded_project_state_object.chapters))
    ? active_loaded_project_state_object.chapters
    : [];

  if (chapters_list.length === 0) {
    filter_bar_element.classList.add("d-none");
    filter_bar_element.style.display = "none";
    if (legend_bar_element) {
      legend_bar_element.classList.add("d-none");
      legend_bar_element.style.display = "none";
    }
    return;
  }

  filter_bar_element.classList.remove("d-none");
  filter_bar_element.style.display = "flex";

  const previous_selected_value = selector_element.value;
  let options_html = `<option value="all">All Scenes (Full Cast)</option>`;
  for (let chapter_idx = 0; chapter_idx < chapters_list.length; chapter_idx++) {
    const chap = chapters_list[chapter_idx];
    const chap_label = escape_voice_matrix_html_text(chap.title || `Scene ${chapter_idx + 1}`);
    const safe_chapter_id = escape_voice_matrix_html_text(chap.chapter_id);
    options_html += `<option value="${safe_chapter_id}">Scene ${chapter_idx + 1}: ${chap_label}</option>`;
  }
  selector_element.innerHTML = options_html;

  const active_chapter_id = active_loaded_project_state_object.active_chapter_id || chapters_list[0].chapter_id;
  if (previous_selected_value && (previous_selected_value === "all" || chapters_list.some((c) => c.chapter_id === previous_selected_value))) {
    selector_element.value = previous_selected_value;
  } else {
    selector_element.value = active_chapter_id;
  }

  if (legend_bar_element) {
    if (selector_element.value !== "all") {
      legend_bar_element.classList.remove("d-none");
      legend_bar_element.style.display = "flex";
    } else {
      legend_bar_element.classList.add("d-none");
      legend_bar_element.style.display = "none";
    }
  }

  const prev_scene_btn = document.getElementById("btn_voice_matrix_prev_scene");
  const next_scene_btn = document.getElementById("btn_voice_matrix_next_scene");
  const current_scene_idx = chapters_list.findIndex((c) => c.chapter_id === selector_element.value);
  if (prev_scene_btn) {
    prev_scene_btn.disabled = selector_element.value === "all" || current_scene_idx <= 0;
  }
  if (next_scene_btn) {
    next_scene_btn.disabled = selector_element.value !== "all" && current_scene_idx >= chapters_list.length - 1;
  }
}

// WHAT: Handles scene filter selection changes in the Characters tab.
function handle_voice_matrix_scene_filter_change() {
  populate_voice_matrix_configuration_cards();
}

// WHAT: Steps forward or backward through scenes in the Characters tab using the arrow buttons.
function jump_voice_matrix_relative_scene(direction_offset) {
  if (!active_loaded_project_state_object || !Array.isArray(active_loaded_project_state_object.chapters)) return;
  const chapters_list = active_loaded_project_state_object.chapters;
  if (chapters_list.length === 0) return;

  const selector_element = document.getElementById("voice_matrix_scene_selector");
  if (!selector_element) return;

  const current_val = selector_element.value;
  let target_index = 0;

  if (current_val === "all") {
    target_index = direction_offset > 0 ? 0 : chapters_list.length - 1;
  } else {
    const current_idx = chapters_list.findIndex((c) => c.chapter_id === current_val);
    target_index = current_idx + direction_offset;
  }

  if (target_index >= 0 && target_index < chapters_list.length) {
    selector_element.value = chapters_list[target_index].chapter_id;
    populate_voice_matrix_configuration_cards();
  }
}

// WHAT: Compiles and renders list cards for each discovered speaking entity in the book project.
// WHY: Allows the user to cast voice profiles, specify gender/age tags, and select seed parameters.
function populate_voice_matrix_configuration_cards() {
  const cards_grid_wrapper_element = document.getElementById("voice_matrix_cards_grid");
  if (!cards_grid_wrapper_element) {
    return;
  }
  cards_grid_wrapper_element.innerHTML = "";

  if (!active_loaded_project_state_object || !active_loaded_project_state_object.voiceMapping) {
    return;
  }

  sync_voice_matrix_scene_selector();

  const list_of_cast_names = Object.keys(active_loaded_project_state_object.voiceMapping);

  if (list_of_cast_names.length === 0) {
    // WHAT: Displaying empty placeholder warning.
    // WHY: Shows instructions to scan book paragraphs if no characters are found yet.
    cards_grid_wrapper_element.innerHTML = `
      <div class="empty_state_screen grid-col-full vh-50">
        <div class="empty_state_hex_glow text-gold border-gold-glow">
          <svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        </div>
        <h4 class="empty_state_title">No Cast Profiles Identified</h4>
        <p class="empty_state_tagline">Discover speakers automatically by clicking "Scan Characters" above or parse book paragraphs in the Script Editor tab.</p>
      </div>
    `;
    return;
  }

  const scene_selector_element = document.getElementById("voice_matrix_scene_selector");
  const scene_only_checkbox = document.getElementById("voice_matrix_scene_only_toggle");
  const selected_scene_id = scene_selector_element ? scene_selector_element.value : "all";
  const show_current_scene_only = scene_only_checkbox ? scene_only_checkbox.checked : false;
  const chapters_list = Array.isArray(active_loaded_project_state_object.chapters)
    ? active_loaded_project_state_object.chapters
    : [];
  const active_segments_for_selected_scene = (
    selected_scene_id !== "all" &&
    selected_scene_id === active_loaded_project_state_object.active_chapter_id
  )
    ? (active_loaded_project_state_object.scriptSegments || [])
    : [];

  let ordered_cast_descriptors = typeof classify_and_order_characters_for_scene === "function"
    ? classify_and_order_characters_for_scene(
        active_loaded_project_state_object.voiceMapping,
        chapters_list,
        selected_scene_id,
        active_segments_for_selected_scene
      )
    : list_of_cast_names.map((character_name) => ({
        character_name,
        appearance_status: "all",
        first_seen_scene_number: null,
        first_seen_scene_title: null
      }));

  if (selected_scene_id !== "all" && show_current_scene_only) {
    ordered_cast_descriptors = ordered_cast_descriptors.filter(
      (descriptor) => descriptor.appearance_status !== "other_scene"
    );
  }

  if (ordered_cast_descriptors.length === 0) {
    cards_grid_wrapper_element.innerHTML = `
      <div class="empty_state_screen grid-col-full vh-50">
        <div class="empty_state_hex_glow text-gold border-gold-glow">
          <svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/></svg>
        </div>
        <h4 class="empty_state_title">No Characters Detected in This Scene Yet</h4>
        <p class="empty_state_tagline">Parse or attribute dialogue for this scene in the Script Editor, or uncheck "Current Scene Only" to view the full cast.</p>
      </div>
    `;
    return;
  }

  // WHAT: Using a DocumentFragment to batch voice matrix cards in a single atomic DOM insertion.
  // WHY: Eliminates layout thrashing and reflow across character cards.
  const voice_matrix_cards_fragment = document.createDocumentFragment();

  // WHAT: Iterating through mapped characters (ordered with new scene characters first).
  // WHY: Renders a control dashboard for each specific persona with visual status differentiation.
  for (let cast_index = 0; cast_index < ordered_cast_descriptors.length; cast_index++) {
    const cast_descriptor = ordered_cast_descriptors[cast_index];
    const character_name_string = cast_descriptor.character_name;
    const character_timbre_details = active_loaded_project_state_object.voiceMapping[character_name_string];

    // WHAT: Ensure character always has a unique timeline color.
    if (!character_timbre_details.colorCode) {
      character_timbre_details.colorCode = assign_unique_character_timeline_color(
        active_loaded_project_state_object.voiceMapping,
        character_name_string
      );
    }

    const character_timbre_card_element = document.createElement("div");
    character_timbre_card_element.className = "character_timbre_card";
    if (cast_descriptor.appearance_status === "new_in_scene") {
      character_timbre_card_element.style.border = "2px solid rgba(16, 185, 129, 0.65)";
      character_timbre_card_element.style.boxShadow = "0 0 18px rgba(16, 185, 129, 0.14)";
    } else if (cast_descriptor.appearance_status === "returning_in_scene") {
      character_timbre_card_element.style.border = "1px solid rgba(99, 102, 241, 0.5)";
      character_timbre_card_element.style.background = "rgba(47, 39, 35, 0.68)";
    } else if (cast_descriptor.appearance_status === "other_scene") {
      character_timbre_card_element.style.opacity = "0.72";
      character_timbre_card_element.style.border = "1px dashed rgba(157, 136, 62, 0.38)";
    }

    // WHAT: Formatting the new Qwen3 DesignVoice schema fields into readable strings for the UI.
    // WHY: Keeps UI elements clean and ensures textareas display readable strings rather than "[object Object]".
    //      Uses backward-compatible fallback reads from old field names for pre-upgrade projects.
    const human_readable_voice_profile_string = format_general_metadata_field_to_string(
      character_timbre_details.voiceProfile || character_timbre_details.baseVoice || character_timbre_details.traits || ""
    );
    const human_readable_identity_background_string = format_general_metadata_field_to_string(
      character_timbre_details.identityBackground || ""
    );
    const human_readable_physical_appearance_string = format_general_metadata_field_to_string(
      character_timbre_details.physicalAppearance || character_timbre_details.visualDetails || ""
    );
    const human_readable_personality_traits_string = format_general_metadata_field_to_string(
      character_timbre_details.personalityTraits || character_timbre_details.traits || ""
    );
    const human_readable_directorial_notes_string = format_general_metadata_field_to_string(
      character_timbre_details.directorialNotes || character_timbre_details.notes || ""
    );

    // WHAT: Checking if the character is in AuK Voice Clone mode or AuK Voice Design mode.
    // WHY: Pure AuK architecture: sculpt a new voice with Instruct-TTS or zero-shot clone an audio recording.
    // Also sanitizes legacy/corrupted testPhrase and anchorPhrase values from previous runs.
    if (character_timbre_details.testPhrase && character_timbre_details.testPhrase.includes("singing a remarkably clear tune")) {
      character_timbre_details.testPhrase = character_timbre_details.testPhrase.replace(
        /singing a remarkably clear tune\s+(singing a remarkably clear and articulate melody)/g,
        "$1"
      );
    }
    if (character_timbre_details.anchorPhrase && character_timbre_details.anchorPhrase.includes("singing a remarkably clear tune")) {
      character_timbre_details.anchorPhrase = character_timbre_details.anchorPhrase.replace(
        /singing a remarkably clear tune\s+(singing a remarkably clear and articulate melody)/g,
        "$1"
      );
    }

    const is_drama3_clone_mode = character_timbre_details.synthesisMode === "drama3_clone" ||
      character_timbre_details.workflowType === "drama3_voice_clone";
    const is_drama3_tts_mode = character_timbre_details.synthesisMode === "drama3_tts" ||
      character_timbre_details.workflowType === "drama3_tts";
    const is_auk_clone_mode = !is_drama3_clone_mode && !is_drama3_tts_mode && (
      character_timbre_details.synthesisMode === "auk_clone" ||
      character_timbre_details.workflowType === "auk_voice_clone"
    );
    const is_auk_design_mode = !is_drama3_clone_mode && !is_drama3_tts_mode && !is_auk_clone_mode;

    const reference_audio_file_path = character_timbre_details.referenceAudioPath ||
      character_timbre_details.anchorFilePath ||
      (character_timbre_details.voice && character_timbre_details.voice.reference_audio) ||
      "";

    const has_reference_audio = Boolean(reference_audio_file_path && reference_audio_file_path.trim().length > 0);
    const reference_audio_filename = has_reference_audio
      ? reference_audio_file_path.split(/[\\/]/).pop()
      : "";
    const reference_audio_extension = has_reference_audio
      ? (reference_audio_filename.split(".").pop() || "").toUpperCase()
      : "";
    const reference_audio_src_url = has_reference_audio
      ? format_safe_audio_playback_url(reference_audio_file_path)
      : "";

    // WHAT: Checking if this is the fallback "Narrator" profile.
    // WHY: The Narrator profile must never be deleted as it is the absolute default fallback speaker.
    const is_narrator_profile = (character_name_string === "Narrator");
    const is_locked = character_timbre_details.isLocked === true;
    
    // WHAT: Resolving the character entity type (Human, Machine, AI, Alien, Creature, Narrator) decoupled from voice timbre.
    // WHY: Characters like Culture drones or ship minds are machines, but may speak with a masculine, feminine, or asexual voice.
    const character_entity_type = character_timbre_details.characterType ||
      (character_timbre_details.gender === "Machine" ? "Machine" :
      (character_name_string === "Narrator" ? "Narrator" :
      (((character_timbre_details.identityBackground || "").toLowerCase().includes("drone") || (character_timbre_details.identityBackground || "").toLowerCase().includes("machine")) ? "Machine" :
      (((character_timbre_details.identityBackground || "").toLowerCase().includes("mind") || (character_timbre_details.identityBackground || "").toLowerCase().includes("ship")) ? "AI" : "Human"))));

    const entity_badge_icon = character_entity_type === 'Machine' ? '🤖' :
      (character_entity_type === 'AI' ? '🧠' :
      (character_entity_type === 'Alien' ? '👽' :
      (character_entity_type === 'Creature' ? '🐾' :
      (character_entity_type === 'Narrator' ? '📖' : '👤'))));

    // WHAT: Scene appearance badge distinguishing new characters from previously defined characters.
    const scene_status_badge_html = cast_descriptor.appearance_status === "new_in_scene"
      ? `<span class="badge radius-4 p-4-8 text-10 font-semibold" style="background: rgba(16, 185, 129, 0.18); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.5);" title="First appearance in this scene">✨ New in Scene</span>`
      : (cast_descriptor.appearance_status === "returning_in_scene"
        ? `<span class="badge radius-4 p-4-8 text-10 font-semibold" style="background: rgba(99, 102, 241, 0.18); color: #a5b4fc; border: 1px solid rgba(99, 102, 241, 0.5);" title="Previously defined in Scene ${cast_descriptor.first_seen_scene_number}">↩️ Scene ${cast_descriptor.first_seen_scene_number}</span>`
        : (cast_descriptor.appearance_status === "other_scene"
          ? `<span class="badge radius-4 p-4-8 text-10" style="background: rgba(157, 136, 62, 0.14); color: #CBB27B; border: 1px solid rgba(157, 136, 62, 0.32);" title="Does not appear in the selected scene">📖 Other Scene</span>`
          : ""));

    // WHAT: Header buttons container with dynamic lock icon and delete button.
    // WHY: Groups the utility actions on the right side of the card header.
    const header_buttons_html = `
      <div class="d-flex gap-6 align-items-center" style="margin-left: auto;">
        ${scene_status_badge_html}
        <button class="cyber_btn btn_secondary p-6-10 text-12 ${is_locked ? 'border-purple-glow text-purple' : 'border-glass-subtle text-muted'}" onclick="toggle_character_lock('${character_name_string.replace(/'/g, "\\'")}')" title="${is_locked ? 'Unlock Profile' : 'Lock Profile from AI Overwrites'}">
          ${is_locked ? '🔒' : '🔓'}
        </button>
        ${!is_narrator_profile ? `
          <button class="cyber_btn btn_secondary p-6-10 text-12 border-coral-glow text-coral" onclick="trigger_character_deletion('${character_name_string.replace(/'/g, "\\'")}')" title="Delete Cast Profile">
            🗑️
          </button>
        ` : ''}
      </div>
    `;

    // WHAT: Pre-rendering test audio players from saved state.
    // WHY: Ensures the test takes persist visually when the app is reloaded.
    let test_audio_players_html = "";
    if (character_timbre_details.testTakes) {
      const emotions = ["normal"];
      emotions.forEach(emotion => {
        if (character_timbre_details.testTakes[emotion]) {
          const raw_path = character_timbre_details.testTakes[emotion];
          const src_url = format_safe_audio_playback_url(raw_path);
          const is_take_locked = Boolean(
            character_timbre_details.anchorFilePath &&
            (character_timbre_details.lockedTakePath 
              ? character_timbre_details.lockedTakePath === raw_path 
              : (character_timbre_details.lockedTake === emotion || !character_timbre_details.lockedTake))
          );
          test_audio_players_html += `
            <div class="d-flex flex-column p-8 border-radius-4 gap-6 mb-8" style="background: rgba(0,0,0,0.2);">
              <div class="d-flex align-items-center justify-content-between w-100">
                <span class="text-10 text-muted" style="text-transform: capitalize; font-weight: 500;">${emotion} take (${is_auk_clone_mode ? 'AuK Clone' : 'AuK Voice Design'})</span>
                <span id="test_status_${emotion}_${character_name_string}" class="d-none text-10 text-gold"></span>
              </div>
              <audio id="test_player_${emotion}_${character_name_string}" src="${src_url}" controls preload="metadata" class="w-100 d-block" style="height: 24px;"></audio>
              <button id="test_lock_btn_${emotion}_${character_name_string}" class="cyber_btn ${is_take_locked ? 'btn_secondary border-gold-glow text-gold font-semibold' : 'btn_secondary'} text-10 p-4-8 mt-2 w-100" onclick="promote_test_take_to_anchor('${character_name_string.replace(/'/g, "\\'")}', '${emotion}')" title="${is_take_locked ? "This voice take is currently locked in as the character's active master anchor. Click to re-lock." : "Saves this take as the Character Anchor for future AuK dialogue synthesis."}">
                ${is_take_locked ? '🔒 Voice Locked In (Active Anchor)' : '⭐ Lock in character'}
              </button>
            </div>
          `;
        }
      });
    }

    // WHAT: Delegate card inner HTML compilation to pure helper module.
    // WHY: Keeps voiceMatrix.js focused on event coordination and enables zero-reflow fragment batching.
    const format_card_inner_html_function = _voice_matrix_helpers.format_character_timbre_card_inner_html ||
      (typeof window !== "undefined" && window.VoiceMatrixPureHelpers && window.VoiceMatrixPureHelpers.format_character_timbre_card_inner_html);

    if (typeof format_card_inner_html_function === "function") {
      character_timbre_card_element.innerHTML = format_card_inner_html_function({
        character_name_string,
        character_timbre_details,
        is_auk_clone_mode,
        is_auk_design_mode,
        is_drama3_clone_mode,
        is_drama3_tts_mode,
        has_reference_audio,
        reference_audio_file_path,
        reference_audio_filename,
        reference_audio_extension,
        reference_audio_src_url,
        is_narrator_profile,
        is_locked,
        character_entity_type,
        entity_badge_icon,
        human_readable_voice_profile_string,
        human_readable_identity_background_string,
        human_readable_physical_appearance_string,
        human_readable_personality_traits_string,
        human_readable_directorial_notes_string,
        test_audio_players_html
      });
    }

    voice_matrix_cards_fragment.appendChild(character_timbre_card_element);
  }

  // WHAT: Single atomic DOM insertion for all character cards.
  cards_grid_wrapper_element.appendChild(voice_matrix_cards_fragment);
}

// =========================================================================
// CAST MODIFICATION EVENT HANDLERS
// =========================================================================

// WHAT: Toggles the lock state of a character profile to protect it from AI scans.
// WHY: The user can manually lock a hand-edited profile so that Pass 1 doesn't overwrite it.
function toggle_character_lock(character_name_string) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    const is_currently_locked = active_loaded_project_state_object.voiceMapping[character_name_string].isLocked;
    active_loaded_project_state_object.voiceMapping[character_name_string].isLocked = !is_currently_locked;
    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();
  }
}

// WHAT: Completely removes a character profile from the active project state.
// WHY: Allows the user to clean up misidentified or unwanted cast members from the matrix.
function trigger_character_deletion(character_name_string) {
  if (confirm(`Are you sure you want to permanently delete the cast profile for "${character_name_string}"?`)) {
    if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping) {
      delete active_loaded_project_state_object.voiceMapping[character_name_string];
      trigger_project_state_disk_flush();
      populate_voice_matrix_configuration_cards();
    }
  }
}

// WHAT: Updating the assigned ComfyUI voice model template.
// WHY: Binds selected voice characteristics to the targeted speaker profile.
function modify_character_voice_mapping_template(character_name_string, selected_voice_preset_name) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].voice = selected_voice_preset_name;
    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();
  }
}

// WHAT: Modifying the selected voice synthesis engine workflow for the character.
// WHY: Allows assigning AuK Voice Clone, AuK Voice Design, Drama 3 Voice Clone, or Drama 3 TTS as default engine.
function modify_character_workflow_type(character_name_string, selected_workflow_type_identifier) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    const character_profile_object = active_loaded_project_state_object.voiceMapping[character_name_string];
    if (selected_workflow_type_identifier === "drama3_voice_clone" || selected_workflow_type_identifier === "drama3_clone") {
      character_profile_object.workflowType = "drama3_voice_clone";
      character_profile_object.synthesisMode = "drama3_clone";
    } else if (selected_workflow_type_identifier === "drama3_tts" || selected_workflow_type_identifier === "drama3_text_to_speech") {
      character_profile_object.workflowType = "drama3_tts";
      character_profile_object.synthesisMode = "drama3_tts";
    } else if (selected_workflow_type_identifier === "auk_voice_clone" || selected_workflow_type_identifier === "auk_clone") {
      character_profile_object.workflowType = "auk_voice_clone";
      character_profile_object.synthesisMode = "auk_clone";
    } else {
      character_profile_object.workflowType = "auk_instruct_tts";
      character_profile_object.synthesisMode = "auk_design";
    }
    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();
  }
}

// WHAT: Modifying the assigned character entity type (Human, Machine, AI, Alien, Creature, Narrator).
// WHY: Decouples the character's narrative entity/species from their vocal register.
//      Prevents setting a masculine/feminine voice from destroying a character's machine identity.
function modify_character_type(character_name_string, selected_type_value) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].characterType = selected_type_value;
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();
  }
}

// WHAT: Modifying the assigned gender tag for the character.
// WHY: The user can manually change the gender mapping of a character to ensure
//      that future synthesis runs or prompt updates are tailored correctly to the proper gender.
function modify_character_gender(character_name_string, selected_gender_value) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].gender = selected_gender_value;
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();
  }
}

// WHAT: Modifying the assigned age tag for the character.
// WHY: The user can manually adjust the age mapping of a character profile to refine
//      the acoustic pacing and styling parameters that depend on the character's age category.
function modify_character_age(character_name_string, selected_age_value) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].age = selected_age_value;
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();
  }
}

// WHAT: Updating the voice generation seed value.
// WHY: Seed edits change pitch/timbre variations inside the Instruct-TTS engine.
function modify_character_voice_synthesis_seed(character_name_string, updated_seed_numerical_value) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].seed = Number(updated_seed_numerical_value);
    trigger_project_state_disk_flush();
  }
}

// WHAT: Generates a random seed integer for a character and refreshes UI grids.
// WHY: Randomizing seeds lets users explore voice pitch variations easily.
function trigger_randomized_voice_seed_generation(character_name_string) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    const randomized_speech_synthesis_seed = Math.floor(Math.random() * 90000) + 10000;
    active_loaded_project_state_object.voiceMapping[character_name_string].seed = randomized_speech_synthesis_seed;
    
    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();
  }
}

// WHAT: Saves the user's test phrase to the character's state.
// WHY: Ensures the test phrase persists across reloads.
function modify_character_test_phrase(character_name_string, updated_test_phrase_text) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].testPhrase = updated_test_phrase_text;
    active_loaded_project_state_object.voiceMapping[character_name_string].anchorPhrase = updated_test_phrase_text;
    trigger_project_state_disk_flush();
  }
}

// WHAT: Flips the character's voice synthesis mode between AuK Voice Design/Clone and Drama 3 TTS/Clone.
// WHY: Gives the user immediate control on the character card to sculpt with AuK/Drama 3 engines.
function set_character_synthesis_mode(character_name_string, target_mode_string) {
  if (!active_loaded_project_state_object || !active_loaded_project_state_object.voiceMapping) {
    return;
  }
  const character_profile_object = active_loaded_project_state_object.voiceMapping[character_name_string];
  if (!character_profile_object) return;

  if (target_mode_string === "drama3_clone" || target_mode_string === "drama3_voice_clone") {
    character_profile_object.synthesisMode = "drama3_clone";
    character_profile_object.workflowType = "drama3_voice_clone";
  } else if (target_mode_string === "drama3_tts" || target_mode_string === "drama3_text_to_speech") {
    character_profile_object.synthesisMode = "drama3_tts";
    character_profile_object.workflowType = "drama3_tts";
  } else if (target_mode_string === "auk_clone" || target_mode_string === "auk_voice_clone") {
    character_profile_object.synthesisMode = "auk_clone";
    character_profile_object.workflowType = "auk_voice_clone";
  } else {
    character_profile_object.synthesisMode = "auk_design";
    character_profile_object.workflowType = "auk_instruct_tts";
  }

  trigger_project_state_disk_flush();
  populate_voice_matrix_configuration_cards();
}

// WHAT: Opens the native file picker to select an external voice audio file and imports it for AuK cloning.
// WHY: Allows the user to supply a real voice recording (.wav, .mp3, .m4a, .flac) to clone with AuK Zero-Shot TTS.
async function trigger_character_reference_audio_load(character_name_string) {
  if (!window.audiobook_api || typeof window.audiobook_api.select_audio_file !== "function") {
    alert("Audio file selection dialog is not available in this environment.");
    return;
  }

  try {
    const selected_source_file_path = await window.audiobook_api.select_audio_file();
    if (!selected_source_file_path) {
      return; // User cancelled dialog
    }

    if (!active_loaded_project_state_object || !active_loaded_project_state_object.voiceMapping) {
      return;
    }
    const character_profile_object = active_loaded_project_state_object.voiceMapping[character_name_string];
    if (!character_profile_object) return;

    // WHAT: If the import_character_voice_audio IPC handler is available, copy/transcode to project anchors.
    // WHY: Keeps all project audio files contained within the project directory for portability.
    if (typeof window.audiobook_api.import_character_voice_audio === "function" &&
        active_selected_workspace_directory_path &&
        active_loaded_project_state_object.projectName) {
      const import_response_payload = await window.audiobook_api.import_character_voice_audio({
        workspace_directory_path: active_selected_workspace_directory_path,
        project_name: active_loaded_project_state_object.projectName,
        character_name: character_name_string,
        source_audio_file_path: selected_source_file_path,
        current_project_state: active_loaded_project_state_object,
        optional_metadata: {
          workflowType: "auk_voice_clone",
          synthesisMode: "auk_clone"
        }
      });

      if (import_response_payload && import_response_payload.success) {
        character_profile_object.referenceAudioPath = import_response_payload.anchor_file_path;
        character_profile_object.anchorFilePath = import_response_payload.anchor_file_path;
        character_profile_object.originalSourceAudioPath = selected_source_file_path;
        character_profile_object.workflowType = "auk_voice_clone";
        character_profile_object.synthesisMode = "auk_clone";
        character_profile_object.source = "imported_audio";

        trigger_project_state_disk_flush();
        populate_voice_matrix_configuration_cards();
        return;
      }
    }

    // Fallback: save direct file path if import IPC is not wired
    character_profile_object.referenceAudioPath = selected_source_file_path;
    character_profile_object.anchorFilePath = selected_source_file_path;
    character_profile_object.workflowType = "auk_voice_clone";
    character_profile_object.synthesisMode = "auk_clone";

    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();
  } catch (file_selection_error) {
    console.error("[VoiceMatrix] Failed to load reference audio file:", file_selection_error);
    alert(`Failed to load voice audio file: ${file_selection_error.message}`);
  }
}

// WHAT: Removes the imported reference audio from a character profile and reverts to AuK Voice Design.
// WHY: Allows the user to reset a character back to synthetic AuK Instruct-TTS voice design.
function trigger_character_reference_audio_remove(character_name_string) {
  if (!active_loaded_project_state_object || !active_loaded_project_state_object.voiceMapping) {
    return;
  }
  const character_profile_object = active_loaded_project_state_object.voiceMapping[character_name_string];
  if (!character_profile_object) return;

  delete character_profile_object.referenceAudioPath;
  character_profile_object.synthesisMode = "auk_design";
  character_profile_object.workflowType = "auk_instruct_tts";

  trigger_project_state_disk_flush();
  populate_voice_matrix_configuration_cards();
}

// WHAT: Dispatches a test generation task to ComfyUI (either AuK Voice Design or AuK Voice Clone).
// WHY: Allows the user to hear the exact seed/timbre or cloned audio reference before generating chapters.
function trigger_character_voice_test(character_name_string) {
  const seed_input = document.getElementById(`test_seed_${character_name_string}`);
  const phrase_input = document.getElementById(`test_phrase_${character_name_string}`);
  const container = document.getElementById(`test_audio_container_${character_name_string}`);
  
  if (!phrase_input || !container) return;
  
  const raw_test_phrase = phrase_input.value || "This is a test phrase.";
  const test_phrase = raw_test_phrase.replace(
    /singing a remarkably clear tune\s+(singing a remarkably clear and articulate melody)/g,
    "$1"
  );
  if (test_phrase !== raw_test_phrase) {
    phrase_input.value = test_phrase;
  }
  const seed_value = seed_input ? Number(seed_input.value) : (Math.floor(Math.random() * 90000) + 10000);
  
  const character_profile_object = active_loaded_project_state_object?.voiceMapping?.[character_name_string];
  if (character_profile_object) {
    character_profile_object.testPhrase = test_phrase;
    character_profile_object.anchorPhrase = test_phrase;
    if (seed_input) {
      character_profile_object.seed = seed_value;
    }

    // WHAT: Read live values from the card textareas to ensure changes are synced even without blur.
    // WHY: If user typed in Voice Profile and immediately clicked "Test Phrase", onchange might not have fired.
    const voice_profile_textarea = document.getElementById(`voice_profile_textarea_${character_name_string}`);
    if (voice_profile_textarea) {
      character_profile_object.voiceProfile = voice_profile_textarea.value;
    }
    const identity_bg_textarea = document.getElementById(`identity_background_textarea_${character_name_string}`);
    if (identity_bg_textarea) {
      character_profile_object.identityBackground = identity_bg_textarea.value;
    }
    const appearance_textarea = document.getElementById(`physical_appearance_textarea_${character_name_string}`);
    if (appearance_textarea) {
      character_profile_object.physicalAppearance = appearance_textarea.value;
    }
    const traits_textarea = document.getElementById(`personality_traits_textarea_${character_name_string}`);
    if (traits_textarea) {
      character_profile_object.personalityTraits = traits_textarea.value;
    }

    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
  }
  
  const is_drama3_clone_active = character_profile_object && (
    character_profile_object.synthesisMode === "drama3_clone" ||
    character_profile_object.workflowType === "drama3_voice_clone"
  );
  const is_drama3_tts_active = character_profile_object && (
    character_profile_object.synthesisMode === "drama3_tts" ||
    character_profile_object.workflowType === "drama3_tts"
  );
  const is_auk_clone_active = !is_drama3_clone_active && !is_drama3_tts_active && character_profile_object && (
    character_profile_object.synthesisMode === "auk_clone" ||
    character_profile_object.workflowType === "auk_voice_clone"
  );

  let active_test_workflow_type = "auk_instruct_tts";
  let active_test_workflow_label = "AuK Voice Design";
  if (is_drama3_clone_active) {
    active_test_workflow_type = "drama3_voice_clone";
    active_test_workflow_label = "Drama 3 Clone";
  } else if (is_drama3_tts_active) {
    active_test_workflow_type = "drama3_tts";
    active_test_workflow_label = "Drama 3 TTS";
  } else if (is_auk_clone_active) {
    active_test_workflow_type = "auk_voice_clone";
    active_test_workflow_label = "AuK Clone";
  }

  const resolved_reference_audio_path = character_profile_object?.referenceAudioPath ||
    character_profile_object?.anchorFilePath ||
    character_profile_object?.voice?.reference_audio;

  const requires_reference_audio = is_auk_clone_active || is_drama3_clone_active;
  if (requires_reference_audio && !resolved_reference_audio_path) {
    alert(`Please load a voice audio file for "${character_name_string}" first to clone with ${is_drama3_clone_active ? 'Drama 3' : 'AuK'}.`);
    trigger_character_reference_audio_load(character_name_string);
    return;
  }
  
  // Set up UI for 1 player (Normal)
  const emotions = ["normal"];
  container.innerHTML = ""; // Clear existing

  const test_btn = document.getElementById(`test_btn_${character_name_string}`);
  if (test_btn) {
    test_btn.disabled = true;
    test_btn.innerText = `⏳ Synthesizing (${active_test_workflow_label})...`;
  }
  
  emotions.forEach(emotion => {
    const safe_character_dom_id_segment = escape_voice_matrix_html_text(character_name_string);
    const safe_character_js_argument = escape_voice_matrix_html_text(
      character_name_string.replace(/\\/g, "\\\\").replace(/'/g, "\\'")
    );
    const safe_workflow_label = escape_voice_matrix_html_text(active_test_workflow_label);
    container.innerHTML += `
      <div class="d-flex flex-column p-8 border-radius-4 gap-6 mb-8" style="background: rgba(250, 204, 21, 0.08); border: 1px solid rgba(250, 204, 21, 0.35);">
        <div class="d-flex align-items-center justify-content-between w-100 gap-6">
          <div class="d-flex align-items-center gap-6">
            <span id="test_dot_${emotion}_${safe_character_dom_id_segment}" class="status_dot state_processing"></span>
            <span class="text-10 text-muted" style="text-transform: capitalize; font-weight: 500;">${emotion} take (${safe_workflow_label})</span>
          </div>
          <span id="test_status_${emotion}_${safe_character_dom_id_segment}" class="text-11 font-semibold text-gold">Queued in ComfyUI...</span>
        </div>
        <audio id="test_player_${emotion}_${safe_character_dom_id_segment}" controls preload="metadata" class="w-100 d-none" style="height: 24px;"></audio>
        <button id="test_lock_btn_${emotion}_${safe_character_dom_id_segment}" class="cyber_btn btn_secondary text-10 p-4-8 mt-2 w-100 d-none" onclick="promote_test_take_to_anchor('${safe_character_js_argument}', '${emotion}')" title="Saves this take as the Character Anchor and exports it directly to ComfyUI for future generations.">⭐ Lock in character</button>
      </div>
    `;

    update_global_synthesis_activity_banner({
      task_key: `test_${emotion}_${character_name_string}`,
      status: "processing",
      title: `Synthesizing Voice: ${character_name_string}`,
      subtitle: `${active_test_workflow_label} — Queued in ComfyUI...`
    });
    
    // Dispatch to API
    const test_segment_data = {
      index_position: `test_${emotion}_${character_name_string}`,
      speaker: character_name_string,
      text: test_phrase,
      direction: emotion, // This feeds into Qwen's emotion processing
      workflowOverride: {
        seed: seed_value,
        workflowType: active_test_workflow_type,
        accent: character_profile_object?.accent,
        accentStrength: character_profile_object?.accentStrength,
        designPrompt: character_profile_object?.designPrompt,
        referenceAudioPath: requires_reference_audio ? resolved_reference_audio_path : undefined
      }
    };
    
    // Using enqueue_speech_generation_task directly hooks into ComfyUI
    if (window.audiobook_api) {
      // WHAT: Deleting any prior test audio takes (both .mp3 and .wav variants) before starting new generation.
      // WHY: Ensures the user doesn't hear stale cached test results if the new generation queue fails.
      window.audiobook_api.delete_take_file(
        active_selected_workspace_directory_path,
        active_loaded_project_state_object.projectName,
        false,
        `test_${emotion}_${character_name_string}`,
        1,
        ".mp3"
      ).catch(() => {});
      
      window.audiobook_api.delete_take_file(
        active_selected_workspace_directory_path,
        active_loaded_project_state_object.projectName,
        false,
        `test_${emotion}_${character_name_string}`,
        1,
        ".wav"
      ).catch(() => {});

      window.audiobook_api.delete_take_file(
        active_selected_workspace_directory_path,
        active_loaded_project_state_object.projectName,
        false,
        `test_${emotion}_${character_name_string}`,
        1,
        ".flac"
      ).catch(() => {});

      window.audiobook_api.enqueue_speech_generation_task(
        active_selected_workspace_directory_path,
        active_loaded_project_state_object.projectName,
        test_segment_data,
        active_loaded_project_state_object.voiceMapping,
        typeof configuration_comfyui_api_url_address !== 'undefined' ? configuration_comfyui_api_url_address : "http://127.0.0.1:8188",
        1
      );
    }
  });
}

// WHAT: In-memory registry of active synthesis tasks for the global floating notification banner.
const active_global_synthesis_tasks_map = new Map();
let global_synthesis_banner_hide_timer = null;

// WHAT: Updates the global floating synthesis notification banner across all tabs.
// WHY:  Gives the user unmistakable real-time feedback whenever voice tests, anchors, or
//       script lines are queued, actively processing in ComfyUI, completed, or failed.
function update_global_synthesis_activity_banner({ task_key, status, title, subtitle }) {
  const banner_el = document.getElementById("global_synthesis_activity_banner");
  const dot_el = document.getElementById("global_synthesis_status_dot");
  const title_el = document.getElementById("global_synthesis_banner_title");
  const subtitle_el = document.getElementById("global_synthesis_banner_subtitle");
  if (!banner_el || !dot_el || !title_el || !subtitle_el) return;

  if (global_synthesis_banner_hide_timer) {
    clearTimeout(global_synthesis_banner_hide_timer);
    global_synthesis_banner_hide_timer = null;
  }

  const normalized_key = String(task_key || "default");
  if (status === "processing" || status === "queued") {
    active_global_synthesis_tasks_map.set(normalized_key, { title, subtitle });
  } else {
    active_global_synthesis_tasks_map.delete(normalized_key);
  }

  const active_count = active_global_synthesis_tasks_map.size;

  if (active_count > 0) {
    const first_active = Array.from(active_global_synthesis_tasks_map.values())[0];
    banner_el.classList.remove("d-none");
    banner_el.style.borderColor = "rgba(250, 204, 21, 0.7)";
    dot_el.className = "status_dot state_processing";
    title_el.className = "text-12 font-semibold text-gold";
    title_el.textContent = active_count > 1
      ? `${first_active.title} (+${active_count - 1} queued)`
      : (title || first_active.title || "Synthesizing Voice...");
    subtitle_el.textContent = subtitle || first_active.subtitle || "Running in ComfyUI...";
    return;
  }

  if (status === "failed") {
    banner_el.classList.remove("d-none");
    banner_el.style.borderColor = "rgba(248, 113, 113, 0.75)";
    dot_el.className = "status_dot state_failed";
    title_el.className = "text-12 font-semibold text-coral";
    title_el.textContent = title || "Voice Synthesis Failed";
    subtitle_el.textContent = subtitle || "Check ComfyUI connection or logs.";
    return;
  }

  if (status === "completed") {
    banner_el.classList.remove("d-none");
    banner_el.style.borderColor = "rgba(52, 211, 153, 0.7)";
    dot_el.className = "status_dot state_completed";
    title_el.className = "text-12 font-semibold text-emerald";
    title_el.textContent = title || "Voice Synthesis Complete";
    subtitle_el.textContent = subtitle || "Audio clip is ready to play.";
    global_synthesis_banner_hide_timer = setTimeout(() => {
      if (active_global_synthesis_tasks_map.size === 0) {
        banner_el.classList.add("d-none");
      }
    }, 3500);
  }
}

let comfyui_queue_modal_poll_timer = null;

// WHAT: Opens the ComfyUI Queue Manager modal and starts live polling.
function open_comfyui_queue_manager_modal() {
  const modal_el = document.getElementById("comfyui_queue_manager_modal");
  if (!modal_el) return;
  modal_el.classList.remove("d-none");
  refresh_comfyui_queue_manager_view();
  if (comfyui_queue_modal_poll_timer) {
    clearInterval(comfyui_queue_modal_poll_timer);
  }
  comfyui_queue_modal_poll_timer = setInterval(() => {
    // WHAT: Auto-stop polling if the queue modal was hidden externally without calling close.
    // WHY:  Prevents leaked background IPC polling intervals when users dismiss via CSS or tab changes.
    const active_queue_modal_element = document.getElementById("comfyui_queue_manager_modal");
    if (!active_queue_modal_element || active_queue_modal_element.classList.contains("d-none")) {
      clearInterval(comfyui_queue_modal_poll_timer);
      comfyui_queue_modal_poll_timer = null;
      return;
    }
    refresh_comfyui_queue_manager_view();
  }, 1200);
}

// WHAT: Closes the ComfyUI Queue Manager modal and stops polling.
function close_comfyui_queue_manager_modal() {
  const modal_el = document.getElementById("comfyui_queue_manager_modal");
  if (modal_el) {
    modal_el.classList.add("d-none");
  }
  if (comfyui_queue_modal_poll_timer) {
    clearInterval(comfyui_queue_modal_poll_timer);
    comfyui_queue_modal_poll_timer = null;
  }
}

// WHAT: Queries backend queue status and renders active job + pending items list.
async function refresh_comfyui_queue_manager_view() {
  if (!window.audiobook_api || typeof window.audiobook_api.get_queue_status !== "function") return;

  const state_pill = document.getElementById("queue_manager_state_pill");
  const pause_resume_btn = document.getElementById("btn_queue_pause_resume");
  const active_job_box = document.getElementById("queue_manager_active_job_box");
  const pending_count_el = document.getElementById("queue_manager_pending_count");
  const pending_list_el = document.getElementById("queue_manager_pending_list");
  const navbar_badge = document.getElementById("navbar_queue_count_badge");

  try {
    const queue_data = await window.audiobook_api.get_queue_status();
    const is_processing = Boolean(queue_data.is_processing);
    const is_paused = Boolean(queue_data.is_paused);
    const current_task = queue_data.current_task || null;
    const active_items = Array.isArray(queue_data.active_items) ? queue_data.active_items : [];

    if (navbar_badge) {
      const total_count = active_items.length + (current_task ? 1 : 0);
      if (total_count > 0) {
        navbar_badge.textContent = `(${total_count})`;
        navbar_badge.classList.remove("d-none");
      } else {
        navbar_badge.classList.add("d-none");
      }
    }

    if (state_pill) {
      if (is_paused) {
        state_pill.textContent = "⏸️ Paused";
        state_pill.style.background = "rgba(250, 204, 21, 0.2)";
        state_pill.style.color = "#facc15";
      } else if (is_processing || current_task) {
        state_pill.textContent = "🟢 Running";
        state_pill.style.background = "rgba(16, 185, 129, 0.2)";
        state_pill.style.color = "#34d399";
      } else {
        state_pill.textContent = "⚪ Idle";
        state_pill.style.background = "rgba(157, 136, 62, 0.16)";
        state_pill.style.color = "#E4D1CA";
      }
    }

    if (pause_resume_btn) {
      pause_resume_btn.innerHTML = is_paused ? "▶️ Resume Queue" : "⏸️ Pause Queue";
    }

    if (active_job_box) {
      if (current_task) {
        const line_label = typeof current_task.index_position === "number"
          ? `Line #${current_task.index_position + 1}`
          : String(current_task.index_position || "Task");
        const safe_active_speaker = escape_voice_matrix_html_text(current_task.speaker || "Unknown");
        const safe_active_line_label = escape_voice_matrix_html_text(line_label);
        const safe_active_text_preview = escape_voice_matrix_html_text(current_task.text_preview || "...");
        active_job_box.innerHTML = `
          <div class="p-10 radius-6" style="background: rgba(250, 204, 21, 0.08); border: 1px solid rgba(250, 204, 21, 0.45);">
            <div class="d-flex justify-content-between align-items-center gap-8 mb-4">
              <div class="d-flex align-items-center gap-6">
                <span class="status_dot state_processing"></span>
                <span class="text-12 font-semibold text-gold">Running Now: ${safe_active_speaker} (${safe_active_line_label})</span>
              </div>
              <button class="cyber_btn btn_secondary p-4-8 text-10 text-coral border-coral-glow" onclick="trigger_interrupt_active_comfyui_job()" title="Interrupt the currently running ComfyUI GPU job">⏹️ Stop Current</button>
            </div>
            <div class="text-11 text-muted" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">"${safe_active_text_preview}"</div>
          </div>
        `;
      } else {
        active_job_box.innerHTML = `<div class="p-10 radius-6 text-11 text-muted" style="background: rgba(255,255,255,0.03); border: 1px solid var(--border-glass-subtle);">No job is actively running in ComfyUI right now.</div>`;
      }
    }

    if (pending_count_el) {
      pending_count_el.textContent = String(active_items.length);
    }

    if (pending_list_el) {
      if (active_items.length === 0) {
        pending_list_el.innerHTML = `<div class="p-12 text-center text-11 text-muted">Pending queue is empty.</div>`;
      } else {
        pending_list_el.innerHTML = active_items.map((item, idx) => {
          const line_label = typeof item.index === "number" ? `Line #${item.index + 1}` : String(item.index);
          const safe_task_id = escape_voice_matrix_html_text(String(item.task_id || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'"));
          const safe_index_attr = escape_voice_matrix_html_text(String(item.index).replace(/\\/g, "\\\\").replace(/'/g, "\\'"));
          const safe_item_speaker = escape_voice_matrix_html_text(item.speaker || "Unknown");
          const safe_item_line_label = escape_voice_matrix_html_text(line_label);
          const safe_item_preview = escape_voice_matrix_html_text(item.text_preview || "...");
          return `
            <div class="d-flex justify-content-between align-items-center gap-8 p-8 radius-6" style="background: rgba(255,255,255,0.03); border: 1px solid var(--border-glass-subtle);">
              <div style="min-width: 0;">
                <div class="text-11 font-semibold text-high-contrast">#${idx + 1} · ${safe_item_speaker} <span class="text-muted">(${safe_item_line_label})</span></div>
                <div class="text-10 text-muted" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">"${safe_item_preview}"</div>
              </div>
              <button class="cyber_btn btn_secondary p-4-8 text-10 text-coral border-coral-glow" onclick="trigger_remove_queue_item('${safe_task_id}', '${safe_index_attr}')" title="Remove this item from the queue" style="flex-shrink: 0;">✕ Remove</button>
            </div>
          `;
        }).join("");
      }
    }
  } catch (queue_err) {
    console.error("[Queue Manager] Failed to refresh queue status:", queue_err);
  }
}

async function toggle_pause_resume_comfyui_queue() {
  if (!window.audiobook_api) return;
  const queue_data = await window.audiobook_api.get_queue_status();
  if (queue_data.is_paused) {
    await window.audiobook_api.resume_audio_queue();
  } else {
    await window.audiobook_api.pause_audio_queue();
  }
  await refresh_comfyui_queue_manager_view();
}

async function trigger_interrupt_active_comfyui_job() {
  if (!window.audiobook_api || typeof window.audiobook_api.stop_and_clear_audio_queue !== "function") return;
  await window.audiobook_api.stop_and_clear_audio_queue({
    comfyui_api_url_address: typeof configuration_comfyui_api_url_address !== "undefined" ? configuration_comfyui_api_url_address : undefined,
    interrupt_only: true
  });
  await refresh_comfyui_queue_manager_view();
}

async function trigger_remove_queue_item(task_id, index_position) {
  if (!window.audiobook_api || typeof window.audiobook_api.remove_audio_queue_item !== "function") return;
  const parsed_index = /^\d+$/.test(String(index_position)) ? Number(index_position) : index_position;
  await window.audiobook_api.remove_audio_queue_item(task_id || undefined, parsed_index);
  await refresh_comfyui_queue_manager_view();
}

async function trigger_stop_and_clear_comfyui_queue() {
  if (!window.audiobook_api || typeof window.audiobook_api.stop_and_clear_audio_queue !== "function") return;
  await window.audiobook_api.stop_and_clear_audio_queue({
    comfyui_api_url_address: typeof configuration_comfyui_api_url_address !== "undefined" ? configuration_comfyui_api_url_address : undefined,
    workspace_directory_path: typeof active_selected_workspace_directory_path !== "undefined" ? active_selected_workspace_directory_path : undefined,
    project_name: active_loaded_project_state_object ? active_loaded_project_state_object.projectName : undefined,
    interrupt_only: false
  });
  active_global_synthesis_tasks_map.clear();
  const banner_el = document.getElementById("global_synthesis_activity_banner");
  if (banner_el) banner_el.classList.add("d-none");
  await refresh_comfyui_queue_manager_view();
}

// WHAT: Register listener to catch status updates specifically for test voice generation and master anchor saves.
// WHY: We need to know when the audio is ready so we can show the native audio player.
if (window.audiobook_api && window.audiobook_api.subscribe_to_generation_status_updates) {
  window.audiobook_api.subscribe_to_generation_status_updates((status_payload) => {
    const task_identifier = status_payload.index_position;
    if (typeof task_identifier === "number" || (typeof task_identifier === "string" && !task_identifier.startsWith("test_") && !task_identifier.startsWith("anchor_bake_"))) {
      const line_num = typeof task_identifier === "number" ? task_identifier + 1 : task_identifier;
      update_global_synthesis_activity_banner({
        task_key: `line_${task_identifier}`,
        status: status_payload.status,
        title: status_payload.status === "completed"
          ? `Line #${line_num} Ready`
          : (status_payload.status === "failed" ? `Line #${line_num} Failed` : `Synthesizing Line #${line_num}...`),
        subtitle: status_payload.message || (status_payload.status === "processing" ? "Generating audio in ComfyUI..." : "")
      });
    }
    // WHAT: Handling master anchor save status updates.
    // WHY: Updates the master anchor save button, status label, and inline player in real-time
    //      as the backend progresses through the VoiceDesign → FFmpeg → save pipeline.
    if (typeof status_payload.index_position === "string" && status_payload.index_position.startsWith("anchor_bake_")) {
      const anchor_character_name_key = status_payload.index_position.replace("anchor_bake_", "");

      // WHAT: Finding the matching character name in the voice mapping (case-insensitive lookup).
      // WHY: The status update uses the standardized lowercase name, but the voiceMapping keys
      //      use the original casing from cast discovery.
      let resolved_character_display_name = null;
      if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping) {
        const all_character_names = Object.keys(active_loaded_project_state_object.voiceMapping);
        for (let name_index = 0; name_index < all_character_names.length; name_index++) {
          const candidate_name = all_character_names[name_index];
          if (candidate_name.toLowerCase().replace(/\s+/g, "_") === anchor_character_name_key) {
            resolved_character_display_name = candidate_name;
            break;
          }
        }
      }

      if (resolved_character_display_name) {
        update_global_synthesis_activity_banner({
          task_key: `anchor_${resolved_character_display_name}`,
          status: status_payload.status,
          title: status_payload.status === "completed"
            ? `Anchor Ready: ${resolved_character_display_name}`
            : (status_payload.status === "failed" ? `Anchor Failed: ${resolved_character_display_name}` : `Locking Anchor: ${resolved_character_display_name}`),
          subtitle: status_payload.message || (status_payload.status === "processing" ? "Calibrating voice anchor..." : "")
        });

        const anchor_bake_status_element = document.getElementById(`anchor_bake_status_${resolved_character_display_name}`);
        const anchor_bake_button_element = document.getElementById(`anchor_bake_btn_${resolved_character_display_name}`);

        if (status_payload.status === "processing") {
          if (anchor_bake_status_element) {
            anchor_bake_status_element.classList.remove('d-none');
            anchor_bake_status_element.classList.add('d-block');
            anchor_bake_status_element.style.color = "var(--accent-cyber-gold)";
            anchor_bake_status_element.textContent = status_payload.message || "Processing...";
          }
        } else if (status_payload.status === "completed" && status_payload.filePath) {
          // WHAT: The master anchor save completed successfully — update state and refresh UI.
          if (active_loaded_project_state_object.voiceMapping[resolved_character_display_name]) {
            active_loaded_project_state_object.voiceMapping[resolved_character_display_name].anchorFilePath = status_payload.filePath;
            active_loaded_project_state_object.voiceMapping[resolved_character_display_name].anchorBakedAt = Date.now();
            trigger_project_state_disk_flush();
          }
          // WHAT: Full UI refresh to update badge, button text, and player.
          populate_voice_matrix_configuration_cards();
        } else if (status_payload.status === "failed") {
          if (anchor_bake_status_element) {
            anchor_bake_status_element.classList.remove('d-none');
            anchor_bake_status_element.classList.add('d-block');
            anchor_bake_status_element.style.color = "var(--accent-cyber-red, #ff4444)";
            anchor_bake_status_element.textContent = status_payload.message || "Save failed.";
          }
          if (anchor_bake_button_element) {
            anchor_bake_button_element.disabled = false;
            anchor_bake_button_element.textContent = "🎬 Lock in character";
          }
        }
      }
      return;
    }

    if (typeof status_payload.index_position === "string" && status_payload.index_position.startsWith("test_")) {
      const parts = status_payload.index_position.split("_"); 
      if (parts.length >= 3) {
        const emotion = parts[1];
        const character_name = parts.slice(2).join("_");

        let resolved_character_name = character_name;
        if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping) {
          if (!active_loaded_project_state_object.voiceMapping[resolved_character_name]) {
            const matching_key = Object.keys(active_loaded_project_state_object.voiceMapping).find(k => 
              k.toLowerCase() === character_name.toLowerCase() ||
              k.toLowerCase().replace(/\s+/g, "_") === character_name.toLowerCase().replace(/\s+/g, "_")
            );
            if (matching_key) {
              resolved_character_name = matching_key;
            }
          }
        }
        
        const status_el = document.getElementById(`test_status_${emotion}_${resolved_character_name}`) || document.getElementById(`test_status_${emotion}_${character_name}`);
        const player_el = document.getElementById(`test_player_${emotion}_${resolved_character_name}`) || document.getElementById(`test_player_${emotion}_${character_name}`);
        const dot_el = document.getElementById(`test_dot_${emotion}_${resolved_character_name}`) || document.getElementById(`test_dot_${emotion}_${character_name}`);
        const test_btn_el = document.getElementById(`test_btn_${resolved_character_name}`) || document.getElementById(`test_btn_${character_name}`);

        update_global_synthesis_activity_banner({
          task_key: `test_${emotion}_${resolved_character_name}`,
          status: status_payload.status,
          title: status_payload.status === "completed"
            ? `Voice Ready: ${resolved_character_name}`
            : (status_payload.status === "failed" ? `Voice Failed: ${resolved_character_name}` : `Synthesizing Voice: ${resolved_character_name}`),
          subtitle: status_payload.message || (status_payload.status === "processing" ? "Running in ComfyUI..." : "")
        });

        if (dot_el) {
          dot_el.className = status_payload.status === "completed"
            ? "status_dot state_completed"
            : (status_payload.status === "failed" ? "status_dot state_failed" : "status_dot state_processing");
        }

        if (test_btn_el && (status_payload.status === "completed" || status_payload.status === "failed")) {
          test_btn_el.disabled = false;
          test_btn_el.innerText = test_btn_el.getAttribute("data-default-label") || "🎙️ Generate Test Phrase";
        }
        
        if (status_el) {
          if (status_payload.status === "processing") {
            status_el.innerText = "Processing in ComfyUI...";
            status_el.style.color = "var(--accent-cyber-gold)";
          } else if (status_payload.status === "completed") {
            status_el.innerText = "Done";
            status_el.style.color = "#4ade80";
          } else if (status_payload.status === "failed") {
            status_el.innerText = status_payload.message || "Failed";
            status_el.style.color = "var(--accent-coral-red, #ff5555)";
            status_el.title = status_payload.message || "Synthesis failed";
          } else {
            status_el.innerText = status_payload.status;
          }
        }
        
        if (status_payload.status === "completed" && status_payload.filePath) {
          // WHAT: Persist the newly generated test take unconditionally to project state.
          // WHY: Prevents orphaned takes on disk if user flipped tabs or cards re-rendered during synthesis.
          if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping && active_loaded_project_state_object.voiceMapping[resolved_character_name]) {
            if (!active_loaded_project_state_object.voiceMapping[resolved_character_name].testTakes) {
              active_loaded_project_state_object.voiceMapping[resolved_character_name].testTakes = {};
            }
            active_loaded_project_state_object.voiceMapping[resolved_character_name].testTakes[emotion] = status_payload.filePath;
            trigger_project_state_disk_flush();
          }

          const safe_playback_url = format_safe_audio_playback_url(status_payload.filePath);

          if (player_el) {
            player_el.src = safe_playback_url;
            player_el.classList.remove('d-none');
            player_el.classList.add('d-block');
            if (status_el) status_el.classList.add('d-none');
            
            const lock_btn = document.getElementById(`test_lock_btn_${emotion}_${resolved_character_name}`) || document.getElementById(`test_lock_btn_${emotion}_${character_name}`);
            if (lock_btn) {
              lock_btn.classList.remove('d-none');
              const char_state = active_loaded_project_state_object?.voiceMapping?.[resolved_character_name];
              const is_new_take_locked = Boolean(
                char_state?.anchorFilePath &&
                (char_state?.lockedTakePath ? char_state.lockedTakePath === status_payload.filePath : (char_state?.lockedTake === emotion))
              );
              lock_btn.className = `cyber_btn ${is_new_take_locked ? 'btn_secondary border-gold-glow text-gold font-semibold' : 'btn_secondary'} text-10 p-4-8 mt-2 w-100`;
              lock_btn.innerHTML = is_new_take_locked ? "🔒 Voice Locked In (Active Anchor)" : "⭐ Lock in character";
              lock_btn.title = is_new_take_locked ? "This voice take is currently locked in as the character's active master anchor. Click to re-lock or re-export." : "Saves this take as the Character Anchor and exports it directly to ComfyUI for future generations.";
              lock_btn.disabled = false;
            }
          } else {
            // WHAT: Re-populate cards if player was not in DOM when async completion arrived.
            // WHY: Guarantees the player and lock button appear when synthesis finishes in background.
            populate_voice_matrix_configuration_cards();
          }
        }
      }
      return;
    }
  });
}

// WHAT: Updates the visual color code for timeline block rendering.
// WHY: Enables character color-coding in the Post-Production Editor.
function modify_character_color_code(character_name_string, updated_color_code) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].colorCode = updated_color_code;
    trigger_project_state_disk_flush();
    
    if (typeof timeline_clips_data !== 'undefined') {
      timeline_clips_data.forEach(clip => {
        if (clip.speaker === character_name_string) {
          clip.color = updated_color_code;
        }
      });
      if (typeof render_data_driven_timeline === 'function') {
        render_data_driven_timeline();
      }
    }
  }
}

// WHAT: Updates the character's target regional accent or dialect key.
// WHY: Calibrates acoustic token weighting in Qwen3-TTS and AuK synthesis models.
function modify_character_accent(character_name_string, selected_accent_key) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].accent = selected_accent_key;
    const strip_util = resolve_accent_stripper();
    if (selected_accent_key === "none") {
      const current_profile = active_loaded_project_state_object.voiceMapping[character_name_string].voiceProfile || "";
      const clean_base = strip_util ? strip_util(current_profile) : current_profile;
      const restored_base = clean_base || active_loaded_project_state_object.voiceMapping[character_name_string].baseVoice || "A clear, natural speaking voice.";
      active_loaded_project_state_object.voiceMapping[character_name_string].voiceProfile = restored_base;
      const voice_profile_textarea = document.getElementById(`voice_profile_textarea_${character_name_string}`);
      if (voice_profile_textarea) {
        voice_profile_textarea.value = restored_base;
      }
    }
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
    if (selected_accent_key === "none") {
      populate_voice_matrix_configuration_cards();
    }
  }
}

// WHAT: Updates the acoustic strength / prominence of the character's regional accent.
// WHY: Allows fine-tuning between subtle hints (25%) and heavy native-speaker cadence (100%).
function modify_character_accent_strength(character_name_string, selected_accent_strength) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].accentStrength = selected_accent_strength;
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
  }
}

// WHAT: Fine-tunes the character's core voice profile around the selected accent and strength.
// WHY: Automatically rewrites/enriches the voice profile with dialect-specific articulatory phonetics,
//      replaces conflicting tokens (e.g. royal -> regal for French), purges previous accent markers to prevent
//      stacking/appending, and updates the UI and state.
function tune_character_voice_profile_with_accent(character_name_string) {
  if (!active_loaded_project_state_object || !active_loaded_project_state_object.voiceMapping[character_name_string]) {
    return;
  }
  const character_profile_object = active_loaded_project_state_object.voiceMapping[character_name_string];
  const accent_key = character_profile_object.accent || "none";
  const accent_strength = character_profile_object.accentStrength || "pronounced";

  if (accent_key === "none") {
    alert("Please select an accent or dialect first from the dropdown.");
    return;
  }

  const voice_profile_textarea = document.getElementById(`voice_profile_textarea_${character_name_string}`);
  const current_voice_profile = voice_profile_textarea ? voice_profile_textarea.value : (character_profile_object.voiceProfile || "");

  const strip_util = resolve_accent_stripper();
  const tune_builder = resolve_accent_tuning_builder();

  // WHAT: Ensure baseVoice stores the pristine, unaccented timbre characteristics
  const clean_base = strip_util ? strip_util(current_voice_profile) : current_voice_profile;
  const effective_base = clean_base || character_profile_object.baseVoice || "A clear, natural speaking voice.";
  character_profile_object.baseVoice = effective_base;

  if (tune_builder) {
    const tuned_profile = tune_builder({
      base_voice_profile: effective_base,
      accent_key: accent_key,
      accent_strength: accent_strength,
      gender: character_profile_object.gender,
      age: character_profile_object.age
    });

    character_profile_object.voiceProfile = tuned_profile;
    if (voice_profile_textarea) {
      voice_profile_textarea.value = tuned_profile;
    }
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();
  }
}

// WHAT: Updates manual edits made to the character's core voice profile descriptor.
// WHY: Binds the Qwen3 DesignVoice "Voice Profile" field to the persistent memory profile,
//      then recompiles the full designPrompt character card to keep the DesignVoice API node in sync.
function modify_character_voice_profile_text(character_name_string, updated_voice_profile_text) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].voiceProfile = updated_voice_profile_text;
    const strip_util = resolve_accent_stripper();
    if (strip_util) {
      const clean_base = strip_util(updated_voice_profile_text);
      if (clean_base) {
        active_loaded_project_state_object.voiceMapping[character_name_string].baseVoice = clean_base;
      }
    }
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
  }
}

// WHAT: Updates manual edits made to the character's identity and background context.
// WHY: Binds the Qwen3 DesignVoice "Identity & Background" field to the persistent memory profile,
//      then recompiles the full designPrompt character card to keep the DesignVoice API node in sync.
function modify_character_identity_background(character_name_string, updated_identity_background_text) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].identityBackground = updated_identity_background_text;
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
  }
}

// WHAT: Updates manual edits made to the character's physical appearance description.
// WHY: Binds the Qwen3 DesignVoice "Physical Appearance" field to the persistent memory profile,
//      then recompiles the full designPrompt character card to keep the DesignVoice API node in sync.
function modify_character_physical_appearance(character_name_string, updated_physical_appearance_text) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].physicalAppearance = updated_physical_appearance_text;
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
  }
}

// WHAT: Updates manual edits made to the character's personality traits profile.
// WHY: Binds the Qwen3 DesignVoice "Personality Traits" field to the persistent memory profile,
//      then recompiles the full designPrompt character card to keep the DesignVoice API node in sync.
function modify_character_personality_traits(character_name_string, updated_personality_traits_text) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].personalityTraits = updated_personality_traits_text;
    recompile_character_design_prompt(character_name_string);
    trigger_project_state_disk_flush();
  }
}

// WHAT: Updates manual edits made to the character's directorial and performance notes.
// WHY: Persists directorial guidance, psychological intent, vocal delivery nuances, and scene context directly to the character profile.
function modify_character_directorial_notes(character_name_string, updated_directorial_notes_text) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].directorialNotes = updated_directorial_notes_text;
    active_loaded_project_state_object.voiceMapping[character_name_string].notes = updated_directorial_notes_text;
    trigger_project_state_disk_flush();
  }
}

// =========================================================================
// VOICE ANCHOR BAKING UI FUNCTIONS
// =========================================================================

// WHAT: Saves the user's custom anchor phrase to the character's persistent state.
// WHY: The anchor phrase is the neutral, punctuation-balanced script (~12 seconds) spoken in the
//      master anchor WAV. It must be stored so the backend can provide it as the exact transcript
//      reference for the VoiceClone ICL alignment mechanism.
function modify_character_anchor_phrase(character_name_string, updated_anchor_phrase_text) {
  if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
    active_loaded_project_state_object.voiceMapping[character_name_string].anchorPhrase = updated_anchor_phrase_text;
    trigger_project_state_disk_flush();
  }
}

// WHAT: Dispatches the Character Anchor Save request to the backend via the preload bridge.
// WHY: Triggers Step 1 of the Two-Step Voice Cloning pipeline: runs VoiceDesign once with the
//      character's design prompt, seed, and anchor phrase, then converts the output to a 16-bit
//      Mono WAV via FFmpeg and saves it as the character's permanent master anchor file.
// STYLE: Here is a friendly tutorial on how this function works:
//        We gather the character's design prompt (or recompile it from individual fields),
//        the anchor phrase, and the seed value. We then call the preload bridge function
//        which dispatches to the backend IPC handler. The backend runs the VoiceDesign
//        workflow, converts to WAV, and returns the file path. We update the project state
//        and refresh the UI to show the anchor player and status badge.
async function trigger_anchor_bake(character_name_string) {
  if (!active_loaded_project_state_object || !active_selected_workspace_directory_path) {
    alert("Please load a project first.");
    return;
  }

  const character_profile_object = active_loaded_project_state_object.voiceMapping[character_name_string];
  if (!character_profile_object) {
    alert(`Character profile not found: ${character_name_string}`);
    return;
  }

  // WHAT: Gathering the anchor phrase from the shared calibration textarea.
  const anchor_phrase_textarea_element = document.getElementById(`test_phrase_${character_name_string}`);
  const resolved_anchor_phrase_text = anchor_phrase_textarea_element
    ? anchor_phrase_textarea_element.value.trim()
    : (character_profile_object.testPhrase || character_profile_object.anchorPhrase || "The morning sun filtered through the curtains, casting a gentle warmth across the room. She paused by the window, watching the clouds drift slowly against the blue sky, feeling the quiet rhythm of the day begin to unfold.");

  // WHAT: Ensuring the anchor phrase is saved to state before baking.
  // WHY: The backend reads the anchor phrase from the request, but we also persist it
  //      so it survives app restarts and appears pre-filled in the UI on reload.
  character_profile_object.anchorPhrase = resolved_anchor_phrase_text;
  trigger_project_state_disk_flush();

  // WHAT: Resolving the character's design prompt for the VoiceDesign workflow.
  // WHY: If no pre-compiled designPrompt exists, we recompile it from individual fields.
  if (!character_profile_object.designPrompt || !character_profile_object.designPrompt.includes("Voice Profile:")) {
    recompile_character_design_prompt(character_name_string);
  }
  const resolved_design_prompt_string = character_profile_object.designPrompt || "";

  const resolved_seed_value = character_profile_object.seed || Math.floor(Math.random() * 90000) + 10000;

  // WHAT: Updating the UI to show baking-in-progress state.
  const bake_button_element = document.getElementById(`anchor_bake_btn_${character_name_string}`);
  const bake_status_element = document.getElementById(`anchor_bake_status_${character_name_string}`);
  if (bake_button_element) {
    bake_button_element.disabled = true;
    bake_button_element.textContent = "⏳ Saving...";
  }
  if (bake_status_element) {
    bake_status_element.classList.remove('d-none');
    bake_status_element.classList.add('d-block');
    bake_status_element.textContent = "Sending to ComfyUI...";
  }

  try {
    // WHAT: Dispatching the master anchor save request to the backend.
    const bake_result_payload = await window.audiobook_api.bake_voice_anchor(
      active_selected_workspace_directory_path,
      active_loaded_project_state_object.projectName,
      character_name_string,
      resolved_design_prompt_string,
      resolved_anchor_phrase_text,
      resolved_seed_value,
      typeof configuration_comfyui_api_url_address !== 'undefined' ? configuration_comfyui_api_url_address : "http://127.0.0.1:8188"
    );

    if (bake_result_payload && bake_result_payload.success) {
      // WHAT: Persisting the anchor metadata to the character's voice mapping state.
      // WHY: The queue worker checks for the anchor WAV on disk, but we also store the path
      //      and timestamp in state for the UI status badge and player.
      character_profile_object.anchorFilePath = bake_result_payload.anchor_file_path;
      character_profile_object.anchorTranscript = bake_result_payload.anchor_transcript;
      character_profile_object.anchorBakedAt = bake_result_payload.baked_at_timestamp;
      trigger_project_state_disk_flush();

      // WHAT: Refreshing the entire voice matrix to update the status badge and player.
      populate_voice_matrix_configuration_cards();
    } else {
      // WHAT: Displaying the error message if the bake failed.
      if (bake_status_element) {
        bake_status_element.textContent = `Failed: ${bake_result_payload ? bake_result_payload.error : 'Unknown error'}`;
        bake_status_element.style.color = "var(--accent-cyber-red, #ff4444)";
      }
      if (bake_button_element) {
        bake_button_element.disabled = false;
        bake_button_element.textContent = "🎬 Lock in character";
      }
    }
  } catch (anchor_bake_dispatch_exception) {
    console.error("Anchor bake dispatch failed:", anchor_bake_dispatch_exception);
    if (bake_status_element) {
      bake_status_element.textContent = `Error: ${anchor_bake_dispatch_exception.message}`;
      bake_status_element.style.color = "var(--accent-cyber-red, #ff4444)";
    }
    if (bake_button_element) {
      bake_button_element.disabled = false;
      bake_button_element.textContent = "🎬 Lock in character";
    }
  }
}

// WHAT: Recompiles the focused acoustic designPrompt from individual Qwen3 schema fields.
// WHY: When any individual field (voiceProfile, identityBackground, physicalAppearance, personalityTraits)
//      is edited manually in the UI, the designPrompt must be rebuilt as the focused acoustic prompt string
//      sent directly to the VoiceStyle node (ID 43) of the Qwen3-TTS DesignVoice API workflow.
//      Non-acoustic lore (backstory, appearance) is omitted from designPrompt to prevent attention dilution.
function recompile_character_design_prompt(character_name_string) {
  const character_profile_object = active_loaded_project_state_object.voiceMapping[character_name_string];
  if (!character_profile_object) return;

  const strip_util = resolve_accent_stripper();
  const tune_builder = resolve_accent_tuning_builder();

  const accent_key = character_profile_object.accent || "none";
  const accent_strength = character_profile_object.accentStrength || "pronounced";
  const character_type_string = character_profile_object.characterType || "Human";
  const gender_string = character_profile_object.gender || "Unknown";
  const age_string = character_profile_object.age || "Adult";

  // WHAT: Strip any previously injected accent leads to obtain pristine core timbre.
  // WHY: Guarantees that designPrompt never duplicates or stacks accent descriptors.
  const raw_voice_text = (character_profile_object.voiceProfile || character_profile_object.baseVoice || "A clear, natural speaking voice.").trim();
  const unaccented_base = strip_util ? strip_util(raw_voice_text) : raw_voice_text;
  const effective_base = unaccented_base || character_profile_object.baseVoice || "A clear, natural speaking voice.";

  let compiled_voice_profile_section = effective_base;
  if (tune_builder && accent_key && accent_key !== "none") {
    compiled_voice_profile_section = tune_builder({
      base_voice_profile: effective_base,
      accent_key: accent_key,
      accent_strength: accent_strength,
      gender: gender_string,
      age: age_string
    });
  }

  const compiled_personality_traits_section = (character_profile_object.personalityTraits || "").trim();

  let rebuilt_design_prompt_string = `Voice Profile: ${compiled_voice_profile_section}\n`;
  if (character_type_string && character_type_string !== "Human") {
    rebuilt_design_prompt_string += `Character Type: ${character_type_string}\n`;
  }
  if (gender_string && gender_string.toLowerCase() !== "unknown" && gender_string.toLowerCase() !== "neutral") {
    rebuilt_design_prompt_string += `Gender: ${gender_string}\n`;
  }
  if (age_string && age_string.toLowerCase() !== "adult") {
    rebuilt_design_prompt_string += `Age Category: ${age_string}\n`;
  }
  if (compiled_personality_traits_section && compiled_personality_traits_section !== compiled_voice_profile_section) {
    rebuilt_design_prompt_string += `Vocal Demeanor: ${compiled_personality_traits_section}\n`;
  }

  // WHAT: Studio isolation anchoring to prevent neural TTS reverb/echo hallucination.
  // WHY: Without explicit acoustic environment instructions, diffusion models often simulate room reverb,
  //      especially when descriptions mention depth, resonance, or projection.
  rebuilt_design_prompt_string += `Acoustic Environment: Dry studio recording, close-microphone, soundproof vocal booth, zero reverb, zero echo.`;

  character_profile_object.designPrompt = rebuilt_design_prompt_string.trim();
}

// =========================================================================
// PIPELINE WORKER - PASS 1: GLOBAL CAST DISCOVERY
// =========================================================================

// WHAT: Dispatches cast scanning passes using local LLM models (Pass 1).
// WHY: Reads book segments to identify speakers and compiling traits automatically.
async function run_cast_discovery_pass_one() {
  if (!active_loaded_project_state_object || !active_selected_workspace_directory_path) {
    return;
  }

  const raw_book_text_input = document.getElementById("raw_source_book_textarea_editor").value.trim();
  if (!raw_book_text_input) {
    alert("The raw text area is currently empty. Please load or paste content to scan.");
    return;
  }

  // WHAT: Multi-pass chunked strategy.
  // WHY: Discovering all cast profiles requires scanning the entire text, not just the first 3500 chars.
  const target_chunk_size = 3500;
  const total_discovery_chunks = Math.ceil(raw_book_text_input.length / target_chunk_size);
  const cards_grid_wrapper_element = document.getElementById("voice_matrix_cards_grid");

  // WHAT: Iterating through the text in blocks.
  // WHY: Bypasses LLM context window limits to find characters that appear late in the book.
  for (let current_chunk_index = 0; current_chunk_index < total_discovery_chunks; current_chunk_index++) {
    const chunk_start_index = current_chunk_index * target_chunk_size;
    const sample_text_window_block = raw_book_text_input.substring(chunk_start_index, chunk_start_index + target_chunk_size);
    
    cards_grid_wrapper_element.innerHTML = `
      <div class="empty_state_screen grid-col-full vh-50">
        <div class="status_dot state_processing w-40px h-40px"></div>
        <h4 class="empty_state_title">Orchestrating Global Cast Discovery (Pass ${current_chunk_index + 1}/${total_discovery_chunks})...</h4>
        <p class="empty_state_tagline">LLM is scanning content to identify characters, age traits, and personality cues. Please wait...</p>
      </div>
    `;

  try {
    const discovery_response_json = await window.audiobook_api.trigger_global_cast_extraction(
      sample_text_window_block,
      configuration_lm_studio_api_url_address,
      active_selected_workspace_directory_path,
      active_loaded_project_state_object.projectName
    );

    if (discovery_response_json && discovery_response_json.cast) {
      const voice_mapping_matrix = active_loaded_project_state_object.voiceMapping || {};

      for (let cast_index = 0; cast_index < discovery_response_json.cast.length; cast_index++) {
        const discovered_member = discovery_response_json.cast[cast_index];
        
        // WHAT: Merging discovered profiles into the persistent casting database.
        // WHY: Preserves existing mappings but updates traits, gender, and age fields.
        if (discovered_member.name) {
          let character_key = discovered_member.name;

          // WHAT: Resolving short names (e.g. "Miranda") to their full names (e.g. "Miranda Stewart") if they already exist in the matrix.
          // WHY: Subsequent cast scans might only see short names depending on the text chunk, leading to duplicates.
          const existing_cast_keys = Object.keys(voice_mapping_matrix);
          for (let existing_key_counter = 0; existing_key_counter < existing_cast_keys.length; existing_key_counter++) {
            const existing_name = existing_cast_keys[existing_key_counter];
            
            // Ignore common titles to prevent false positive matches
            const ignored_words = ["the", "a", "an", "mr", "mrs", "ms", "miss", "dr", "sir", "madam", "uncle", "aunt"];
            const existing_words = existing_name.toLowerCase().split(/[\s-]+/).filter(word_token => !ignored_words.includes(word_token));
            const resolved_words = character_key.toLowerCase().split(/[\s-]+/).filter(word_token => !ignored_words.includes(word_token));
            
            const has_word_match = existing_words.some(word => resolved_words.includes(word));
            
            if (has_word_match) {
              character_key = existing_name;
              break;
            }
          }

          if (!voice_mapping_matrix[character_key]) {
            // WHAT: Constructing standard initial schema for a newly discovered cast profile.
            // WHY: Registers the new character under the AuK Instruct-TTS descriptive prompt workflow type with a unique static seed and a distinct timeline color.
            const unique_timeline_color = assign_unique_character_timeline_color(voice_mapping_matrix, character_key);
            voice_mapping_matrix[character_key] = {
              voice: "Eric",
              seed: Math.floor(Math.random() * 90000) + 10000,
              isLocked: false,
              workflowType: "auk_instruct_tts",
              designPrompt: "",
              colorCode: unique_timeline_color
            };
          } else {
            // WHAT: Ensure existing characters without an assigned color receive a unique timeline color.
            if (!voice_mapping_matrix[character_key].colorCode) {
              voice_mapping_matrix[character_key].colorCode = assign_unique_character_timeline_color(voice_mapping_matrix, character_key);
            }
            if (voice_mapping_matrix[character_key].isLocked) {
              // WHAT: Skipping updates if the user locked this profile.
              // WHY: Protects manual edits from being overwritten by subsequent AI scans.
              continue;
            }
          }
          // WHAT: Extracting gender and age from the voice_profile string since the cast_discovery prompt
          //        returns them embedded there (e.g., "powerful, commanding middle-aged male voice").
          // WHY: The cast_discovery.txt schema asks for id, name, voice_profile, identity_background,
          //      physical_appearance, and personality_traits — not separate gender/age fields.
          //      We parse gender and age from the voice_profile description string.
          const raw_voice_profile_string = format_general_metadata_field_to_string(
            discovered_member.voice_profile || discovered_member.base_voice || discovered_member.personality_description || ""
          ).toLowerCase();

          // WHAT: Detecting gender from the voice_profile descriptor.
          // WHY: The LLM embeds gender tokens like "male", "female" directly into the voice_profile string.
          let extracted_gender_label = "Unknown";
          if (raw_voice_profile_string.includes("asexual")) {
            extracted_gender_label = "Asexual";
          } else if (raw_voice_profile_string.includes("non-binary") || raw_voice_profile_string.includes("genderless") || raw_voice_profile_string.includes("androgynous")) {
            extracted_gender_label = "Non-Binary";
          } else if (raw_voice_profile_string.includes("female")) {
            extracted_gender_label = "Female";
          } else if (raw_voice_profile_string.includes("male")) {
            extracted_gender_label = "Male";
          }

          // WHAT: Detecting age range from the voice_profile descriptor.
          // WHY: The LLM embeds age tokens like "middle-aged", "young adult", "elderly" directly into the voice_profile string.
          let extracted_age_label = "Adult";
          if (raw_voice_profile_string.includes("child") || raw_voice_profile_string.includes("young girl") || raw_voice_profile_string.includes("young boy")) {
            extracted_age_label = "Child";
          } else if (raw_voice_profile_string.includes("teenager") || raw_voice_profile_string.includes("teen") || raw_voice_profile_string.includes("fourteen") || raw_voice_profile_string.includes("adolescent")) {
            extracted_age_label = "Teenager";
          } else if (raw_voice_profile_string.includes("young adult") || raw_voice_profile_string.includes("young woman") || raw_voice_profile_string.includes("young man")) {
            extracted_age_label = "Young Adult";
          } else if (raw_voice_profile_string.includes("middle-aged") || raw_voice_profile_string.includes("middle aged")) {
            extracted_age_label = "Middle-Aged";
          } else if (raw_voice_profile_string.includes("elderly") || raw_voice_profile_string.includes("old")) {
            extracted_age_label = "Elderly";
          }

          voice_mapping_matrix[character_key].gender = discovered_member.gender || extracted_gender_label;
          voice_mapping_matrix[character_key].age = discovered_member.implied_age || extracted_age_label;
          
          // WHAT: Storing the Qwen3 DesignVoice schema fields extracted by Pass 1 AI.
          // WHY: Each field maps directly to a semantic dimension of the Qwen3-TTS voice synthesis engine:
          //      voice_profile → acoustic texture and register, identity_background → narrative gravity and weight,
          //      physical_appearance → pacing and structural presence, personality_traits → delivery register.
          //      Converts any complex object/array responses from the AI extraction directly into clean
          //      text format, preventing structural pollution or "[object Object]" artifacts in project_state.json.
          const clean_voice_profile_string = format_general_metadata_field_to_string(discovered_member.voice_profile || discovered_member.base_voice || "");
          const clean_identity_background_string = format_general_metadata_field_to_string(discovered_member.identity_background || "");
          const clean_physical_appearance_string = format_general_metadata_field_to_string(discovered_member.physical_appearance || "");
          const clean_personality_traits_string = format_general_metadata_field_to_string(discovered_member.personality_traits || "");

          voice_mapping_matrix[character_key].voiceProfile = clean_voice_profile_string || "Normal physical voice";
          voice_mapping_matrix[character_key].identityBackground = clean_identity_background_string;
          voice_mapping_matrix[character_key].physicalAppearance = clean_physical_appearance_string;
          voice_mapping_matrix[character_key].personalityTraits = clean_personality_traits_string;

          // WHAT: Auto-detect if voice profile describes a regional accent or dialect.
          // WHY: Pre-populates the Accent / Dialect dropdowns automatically during Pass 1 cast discovery.
          const accent_detector = resolve_accent_detector();
          const detected_accent_data = accent_detector
            ? accent_detector(clean_voice_profile_string)
            : { accent_key: "none", accent_strength: "pronounced" };
          voice_mapping_matrix[character_key].accent = detected_accent_data.accent_key || "none";
          voice_mapping_matrix[character_key].accentStrength = detected_accent_data.accent_strength || "pronounced";

          // WHAT: Backward-compatible population of legacy fields.
          // WHY: Other parts of the codebase (e.g., directorial script generation, style prompt compilation)
          //      may still read baseVoice and traits. We keep them populated to prevent regressions.
          voice_mapping_matrix[character_key].baseVoice = clean_voice_profile_string || voice_mapping_matrix[character_key].designPrompt || "Normal physical voice";
          voice_mapping_matrix[character_key].traits = clean_personality_traits_string || clean_voice_profile_string || "Story character";

          // WHAT: Compiling the focused acoustic Qwen3 DesignVoice prompt as the designPrompt.
          // WHY: This prompt is sent directly to the VoiceStyle PrimitiveString node (ID 43)
          //      in the Qwen3-tts-DesignVoice_API.json workflow during synthesis.
          //      Focuses on acoustic dimensions (voice profile, gender, age, vocal demeanor)
          //      while omitting lore/appearance descriptions that distract acoustic conditioning.
          let compiled_design_prompt_character_card = `Voice Profile: ${clean_voice_profile_string || "Normal physical voice"}\n`;
          const character_gender = discovered_member.gender || extracted_gender_label;
          const character_age = discovered_member.implied_age || extracted_age_label;
          if (character_gender && character_gender.toLowerCase() !== "unknown" && character_gender.toLowerCase() !== "neutral") {
            compiled_design_prompt_character_card += `Gender: ${character_gender}\n`;
          }
          if (character_age && character_age.toLowerCase() !== "adult") {
            compiled_design_prompt_character_card += `Age Category: ${character_age}\n`;
          }
          if (clean_personality_traits_string && clean_personality_traits_string !== clean_voice_profile_string) {
            compiled_design_prompt_character_card += `Vocal Demeanor: ${clean_personality_traits_string}`;
          }
          voice_mapping_matrix[character_key].designPrompt = compiled_design_prompt_character_card.trim();

          voice_mapping_matrix[character_key].currentEmotion = "neutral and observant";
        }
      }

      active_loaded_project_state_object.voiceMapping = voice_mapping_matrix;

      // WHAT: Persisting discovered relationships into the active project state as dynamic state timelines.
      // WHY: Preserves character connections and tracks relational evolution across chapters/segments.
      if (Array.isArray(discovery_response_json.relationships) && discovery_response_json.relationships.length > 0) {
        if (!active_loaded_project_state_object.relationships) {
          active_loaded_project_state_object.relationships = [];
        }
        for (let relationship_counter = 0; relationship_counter < discovery_response_json.relationships.length; relationship_counter++) {
          const incoming_relationship_record = discovery_response_json.relationships[relationship_counter];
          const incoming_character_a_name = (incoming_relationship_record.a || incoming_relationship_record.char_a || "").toLowerCase().trim();
          const incoming_character_b_name = (incoming_relationship_record.b || incoming_relationship_record.char_b || "").toLowerCase().trim();

          const existing_relationship_record = active_loaded_project_state_object.relationships.find(existing_candidate => {
            const existing_candidate_character_a = (existing_candidate.a || existing_candidate.char_a || "").toLowerCase().trim();
            const existing_candidate_character_b = (existing_candidate.b || existing_candidate.char_b || "").toLowerCase().trim();
            return (existing_candidate_character_a === incoming_character_a_name && existing_candidate_character_b === incoming_character_b_name) || 
                   (existing_candidate_character_a === incoming_character_b_name && existing_candidate_character_b === incoming_character_a_name);
          });

          if (existing_relationship_record) {
            // WHAT: Merging new timeline states into the existing relationship pair.
            // WHY: Preserves historically identified milestone transitions while appending new discoveries.
            if (Array.isArray(incoming_relationship_record.states) && incoming_relationship_record.states.length > 0) {
              if (!Array.isArray(existing_relationship_record.states)) {
                // WHAT: Migrating legacy flat relationship to initial timeline state.
                // WHY: Upgrades older records into the modern state timeline schema seamlessly.
                existing_relationship_record.states = [{
                  from: { chapter: 1, segment: 1 },
                  relation_type: existing_relationship_record.relation_type || "unknown",
                  relation_tone: existing_relationship_record.relation_tone || "neutral",
                  status: existing_relationship_record.status || "current",
                  power_dynamic: existing_relationship_record.power_dynamic || "equal",
                  trigger: null
                }];
              }
              for (let incoming_state_index = 0; incoming_state_index < incoming_relationship_record.states.length; incoming_state_index++) {
                const incoming_state_record = incoming_relationship_record.states[incoming_state_index];
                const incoming_state_chapter_number = incoming_state_record.from?.chapter || 1;
                const incoming_state_segment_number = incoming_state_record.from?.segment || 1;
                const existing_state_match_index = existing_relationship_record.states.findIndex(existing_state_candidate => 
                  (existing_state_candidate.from?.chapter || 1) === incoming_state_chapter_number && 
                  (existing_state_candidate.from?.segment || 1) === incoming_state_segment_number
                );
                if (existing_state_match_index >= 0) {
                  existing_relationship_record.states[existing_state_match_index] = { 
                    ...existing_relationship_record.states[existing_state_match_index], 
                    ...incoming_state_record 
                  };
                } else {
                  existing_relationship_record.states.push(incoming_state_record);
                }
              }
              // WHAT: Sorting states chronologically across narrative chapter and segment positions.
              // WHY: Ensures state lookups traverse the timeline in strict narrative order.
              existing_relationship_record.states.sort((first_state_sort_candidate, second_state_sort_candidate) => {
                const first_state_chapter_value = first_state_sort_candidate.from?.chapter || 1;
                const second_state_chapter_value = second_state_sort_candidate.from?.chapter || 1;
                if (first_state_chapter_value !== second_state_chapter_value) {
                  return first_state_chapter_value - second_state_chapter_value;
                }
                const first_state_segment_value = first_state_sort_candidate.from?.segment || 1;
                const second_state_segment_value = second_state_sort_candidate.from?.segment || 1;
                return first_state_segment_value - second_state_segment_value;
              });
            }
          } else {
            active_loaded_project_state_object.relationships.push(incoming_relationship_record);
          }
        }
      }

      await trigger_project_state_disk_flush();
    }
  } catch (pass_one_error) {
    console.error(`Global Cast Extraction Pass 1 failed for chunk ${current_chunk_index + 1}.`, pass_one_error);
    alert(`Global Cast Discovery encountered an error: ${pass_one_error.message}`);
  }
  } // End of chunk loop

  // WHAT: Rebuilding lists and visual panels.
  // WHY: Keeps UI views synchronized with updated cast state modifications.
  populate_voice_matrix_configuration_cards();
  if (typeof populate_screenplay_cards_in_editor_view === "function") {
    populate_screenplay_cards_in_editor_view();
  }
}
// =========================================================================
// POST-PRODUCTION - STITCHING & ASSEMBLER CONSOLE (PASS 5)
// =========================================================================

// WHAT: Counts completed syntheses and advances visual tracking gauges.
// WHY: Keeps user updated on generation ratios in the stitching console.
function refresh_synthesis_progress_tracking_meters() {
  // WHAT: Guarding against unitialized project state models.
  // WHY: If no project is currently loaded into active memory, there are no lists to scan.
  if (!active_loaded_project_state_object) {
    return;
  }

  // WHAT: Summing up classic screenplay segments progress.
  // WHY: Displays rendering ratio in the post-production console.
  const classic_segments_list = active_loaded_project_state_object.scriptSegments || [];
  const classic_total_count = classic_segments_list.length;
  let classic_completed_count = 0;
  for (let index_counter = 0; index_counter < classic_total_count; index_counter++) {
    if (classic_segments_list[index_counter].audioPath) {
      classic_completed_count++;
    }
  }

  // WHAT: Summing up directorial segments progress.
  // WHY: Displays rendering ratio in the post-production console.
  const directorial_segments_list = active_loaded_project_state_object.directorialSegments || [];
  const directorial_total_count = directorial_segments_list.length;
  let directorial_completed_count = 0;
  for (let index_counter = 0; index_counter < directorial_total_count; index_counter++) {
    if (directorial_segments_list[index_counter].audioPath) {
      directorial_completed_count++;
    }
  }

  // WHAT: Calculating exact ratios for classic synthesis.
  // WHY: Feeds percentage integers to the visual progress track bars.
  const classic_synthesis_progress_percentage = (classic_total_count > 0) 
    ? Math.floor((classic_completed_count / classic_total_count) * 100) 
    : 0;

  // WHAT: Calculating exact ratios for directorial synthesis.
  // WHY: Feeds percentage integers to the visual progress track bars.
  const directorial_synthesis_progress_percentage = (directorial_total_count > 0) 
    ? Math.floor((directorial_completed_count / directorial_total_count) * 100) 
    : 0;

  // WHAT: Updating Classic Screenplay UI progress labels and fill bars.
  // WHY: Dynamically updates indicators to keep the user visually aligned.
  const label_classic_synthesis = document.getElementById("label_classic_queue_synthesis_ratio");
  const bar_classic_synthesis = document.getElementById("bar_classic_queue_synthesis_progress_fill");
  if (label_classic_synthesis && bar_classic_synthesis) {
    label_classic_synthesis.textContent = `${classic_completed_count} / ${classic_total_count} Lines (${classic_synthesis_progress_percentage}%)`;
    bar_classic_synthesis.style.width = `${classic_synthesis_progress_percentage}%`;
  }

  // WHAT: Updating Directorial Orchestration UI progress labels and fill bars.
  // WHY: Dynamically updates indicators to keep the user visually aligned.
  const label_directorial_synthesis = document.getElementById("label_directorial_queue_synthesis_ratio");
  const bar_directorial_synthesis = document.getElementById("bar_directorial_queue_synthesis_progress_fill");
  if (label_directorial_synthesis && bar_directorial_synthesis) {
    label_directorial_synthesis.textContent = `${directorial_completed_count} / ${directorial_total_count} Lines (${directorial_synthesis_progress_percentage}%)`;
    bar_directorial_synthesis.style.width = `${directorial_synthesis_progress_percentage}%`;
  }
}



// =========================================================================
// WAVEFORM-PLAYLIST INTERACTIVE MULTITRACK EDITOR & TRANSPORT CONTROLS
// =========================================================================

// =========================================================================
// POST-PRODUCTION DATA-DRIVEN TIMELINE EDITOR
// =========================================================================

let timeline_clips_data = [];
let timeline_pixels_per_second = 34;

// WHAT: Updates the horizontal timeline scale zoom level and triggers a visual re-render.
// WHY: Adjusting the pixels-per-second ratio allows audio engineers to inspect dense take sequences closely
//      or zoom out to view an entire chapter's dialogue pacing at a glance.
function update_timeline_zoom(new_zoom_pixels_per_second_number) {
  timeline_pixels_per_second = parseInt(new_zoom_pixels_per_second_number, 10);
  const timeline_zoom_indicator_element = document.getElementById('timeline_zoom_label');
  if (timeline_zoom_indicator_element) timeline_zoom_indicator_element.textContent = `${timeline_pixels_per_second}px/s`;
  render_data_driven_timeline();
}

// WHAT: Imports active takes from the project storyboard into the interactive post-production timeline.
// WHY: Extracts audio duration metadata via backend FFmpeg IPC, calculates sequential timeline offsets,
//      and populates interactive clips for previewing and multi-take mixdown assembly.
async function import_storyboard_takes_to_preview_playlist() {
  if (!active_loaded_project_state_object || !active_selected_workspace_directory_path) {
    alert('Please load an audiobook project first.');
    return;
  }

  const timeline_version_selector_element = document.getElementById('select_import_version');
  const is_directorial_flag = timeline_version_selector_element ? timeline_version_selector_element.value === 'directorial' : false;
  
  const target_script_segments_list = is_directorial_flag
    ? active_loaded_project_state_object.directorialSegments
    : active_loaded_project_state_object.scriptSegments;

  if (!target_script_segments_list || target_script_segments_list.length === 0) {
    alert('There are no segments loaded in the storyboard for this version.');
    return;
  }

  const start_line_input_element = document.getElementById('input_import_start_line');
  const end_line_input_element = document.getElementById('input_import_end_line');

  let import_start_index_boundary = start_line_input_element && start_line_input_element.value !== "" 
    ? parseInt(start_line_input_element.value, 10) 
    : 0;
  let import_end_index_boundary = end_line_input_element && end_line_input_element.value !== "" 
    ? parseInt(end_line_input_element.value, 10) 
    : target_script_segments_list.length - 1;

  if (import_start_index_boundary < 0) import_start_index_boundary = 0;
  if (import_end_index_boundary >= target_script_segments_list.length) import_end_index_boundary = target_script_segments_list.length - 1;
  if (import_start_index_boundary > import_end_index_boundary) {
    alert('Start line must be less than or equal to End line.');
    return;
  }

  const target_file_prefix_label = is_directorial_flag ? 'line_directorial' : 'line';
  
  const post_production_gap_input_element = document.getElementById('input_post_prod_pause_between_lines');
  const pause_gap_duration_seconds = post_production_gap_input_element ? parseFloat(post_production_gap_input_element.value) : 0.6;

  document.getElementById('waveform_sim_status_label').textContent = 'Fetching audio metadata...';

  timeline_clips_data = [];
  let current_start_time = 0;

  for (let segment_index = import_start_index_boundary; segment_index <= import_end_index_boundary; segment_index++) {
    const segment_item = target_script_segments_list[segment_index];
    
    let active_take_number = 1;
    let active_take_absolute_path = null;
    if (segment_item.audioVersions && segment_item.audioVersions.length > 0) {
      for (let version_index = 0; version_index < segment_item.audioVersions.length; version_index++) {
        if (segment_item.audioVersions[version_index].isActive) {
          active_take_number = segment_item.audioVersions[version_index].take;
          active_take_absolute_path = segment_item.audioVersions[version_index].filePath;
          break;
        }
      }
    }

    if (!active_take_absolute_path) {
      active_take_absolute_path = `${active_selected_workspace_directory_path.replace(/\\/g, '/')}/${active_loaded_project_state_object.projectName}/audio/takes/${target_file_prefix_label}_${segment_item.index_position}/take_${active_take_number}.mp3`;
    }

    // Call the fast metadata extractor via IPC
    const extracted_audio_duration_seconds = await window.audiobook_api.get_audio_duration(active_take_absolute_path);
    
    const segment_speaker_name = segment_item.speaker || 'Narrator';
    let timeline_clip_block_color = '#485F86';
    if (active_loaded_project_state_object.voiceMapping && active_loaded_project_state_object.voiceMapping[segment_speaker_name] && active_loaded_project_state_object.voiceMapping[segment_speaker_name].colorCode) {
      timeline_clip_block_color = active_loaded_project_state_object.voiceMapping[segment_speaker_name].colorCode;
    }

    timeline_clips_data.push({
      id: `clip_${segment_item.index_position}`,
      index_position: segment_item.index_position,
      speaker: segment_speaker_name,
      text: segment_item.text || "",
      audioVersions: segment_item.audioVersions || [],
      active_take_number: active_take_number,
      filePath: active_take_absolute_path,
      startTime: current_start_time,
      duration: extracted_audio_duration_seconds,
      color: timeline_clip_block_color,
      gap_before: pause_gap_duration_seconds
    });

    current_start_time += extracted_audio_duration_seconds + pause_gap_duration_seconds;
  }

  document.getElementById('waveform_sim_status_label').textContent = 'Timeline Editor Ready - ' + timeline_clips_data.length + ' tracks loaded';
  render_data_driven_timeline();
}

// WHAT: Renders DOM elements for each storyboard audio take inside the timeline container.
// WHY: Dynamically maps audio duration and inter-sentence pauses to scaled pixel blocks with
//      preview audio event listeners, take-switching modal triggers, and drag-and-drop gap adjustments.
function render_data_driven_timeline() {
  const timeline_track_container_element = document.getElementById('timeline_track');
  if (!timeline_track_container_element) return;
  
  timeline_track_container_element.innerHTML = '';
  
  // WHAT: Sequentially calculate absolute start times based on previous durations and gaps.
  // WHY: Since the UI now uses relative flex wrapping, we must calculate the math manually for the FFmpeg export backend.
  let cumulative_timeline_start_time_seconds = 0;
  timeline_clips_data.forEach(timeline_clip_entry => {
     timeline_clip_entry.startTime = cumulative_timeline_start_time_seconds + timeline_clip_entry.gap_before;
     cumulative_timeline_start_time_seconds = timeline_clip_entry.startTime + timeline_clip_entry.duration;
  });

  for (let clip_index = 0; clip_index < timeline_clips_data.length; clip_index++) {
    const current_timeline_clip = timeline_clips_data[clip_index];
    const timeline_clip_card_element = document.createElement('div');
    timeline_clip_card_element.id = current_timeline_clip.id;
    timeline_clip_card_element.className = 'timeline_clip_block';
    
    const calculated_clip_width_pixels = current_timeline_clip.duration * timeline_pixels_per_second;
    const calculated_margin_left_pixels = current_timeline_clip.gap_before * timeline_pixels_per_second;
    
    timeline_clip_card_element.style.position = 'relative';
    timeline_clip_card_element.style.marginLeft = `${calculated_margin_left_pixels}px`;
    timeline_clip_card_element.style.height = '60px';
    timeline_clip_card_element.style.width = `${calculated_clip_width_pixels}px`;
    timeline_clip_card_element.style.backgroundColor = current_timeline_clip.color;
    timeline_clip_card_element.style.borderRadius = '4px';
    timeline_clip_card_element.style.border = '1px solid rgba(255,255,255,0.3)';
    timeline_clip_card_element.style.cursor = 'grab';
    timeline_clip_card_element.style.display = 'inline-flex';
    timeline_clip_card_element.style.flexShrink = '0';
    timeline_clip_card_element.style.alignItems = 'center';
    timeline_clip_card_element.style.justifyContent = 'center';
    timeline_clip_card_element.style.overflow = 'hidden';
    timeline_clip_card_element.style.boxShadow = '0 4px 6px rgba(0,0,0,0.3)';
    timeline_clip_card_element.setAttribute('data-index', clip_index);
    timeline_clip_card_element.title = `[${current_timeline_clip.speaker}] ${current_timeline_clip.text}`;
    
    // WHAT: Hook right click context menu to audio playback.
    // WHY: Let's the user quickly preview a specific block without building a full playback transport.
    timeline_clip_card_element.addEventListener('contextmenu', (context_menu_mouse_event) => {
      context_menu_mouse_event.preventDefault();
      const clip_preview_audio_element = new Audio(current_timeline_clip.filePath);
      clip_preview_audio_element.play();
    });
    
    // WHAT: Hook double click to open the take selector modal.
    // WHY: Allows the user to switch takes visually from the timeline.
    timeline_clip_card_element.addEventListener('dblclick', (double_click_event) => {
      double_click_event.preventDefault();
      show_take_selector_modal(current_timeline_clip);
    });
    
    const clip_label_span_element = document.createElement('span');
    clip_label_span_element.textContent = `${current_timeline_clip.index_position}: ${current_timeline_clip.speaker}`;
    clip_label_span_element.style.color = '#fff';
    clip_label_span_element.style.fontSize = '10px';
    clip_label_span_element.style.whiteSpace = 'nowrap';
    clip_label_span_element.style.pointerEvents = 'none';
    clip_label_span_element.style.textShadow = '0 1px 2px rgba(0,0,0,0.8)';
    clip_label_span_element.style.padding = '0 4px';
    
    timeline_clip_card_element.appendChild(clip_label_span_element);
    timeline_track_container_element.appendChild(timeline_clip_card_element);
  }
  
  setup_timeline_interactions();
}

// WHAT: Attaches drag gesture handlers to rendered timeline clip elements using interact.js.
// WHY: Enables interactive horizontal dragging so engineers can adjust inter-sentence pauses
//      by dragging clips left or right directly within the visual timeline editor.
function setup_timeline_interactions() {
  if (typeof interact !== 'undefined') {
    interact('.timeline_clip_block')
      .draggable({
        inertia: false,
        modifiers: [
          interact.modifiers.restrictRect({
            restriction: 'parent',
            endOnly: false
          })
        ],
        autoScroll: true,
        listeners: {
          move: dragMoveListener,
          end: dragEndListener
        }
      });
  }
}

// WHAT: Handles real-time horizontal translation while a clip is actively being dragged.
// WHY: Updates the visual CSS transform of the dragged element smoothly during user drag interaction.
function dragMoveListener(interact_drag_move_event) {
  const dragged_target_element = interact_drag_move_event.target;
  const horizontal_translation_pixels = (parseFloat(dragged_target_element.getAttribute('data-x')) || 0) + interact_drag_move_event.dx;
  dragged_target_element.style.transform = `translate(${horizontal_translation_pixels}px, 0)`;
  dragged_target_element.setAttribute('data-x', horizontal_translation_pixels);
}

// WHAT: Commits the final drag displacement as a modified gap duration for the clip.
// WHY: Converts horizontal pixel offset into time shift seconds, updates gap_before,
//      resets the visual transform, and re-renders the timeline with the updated spacing.
function dragEndListener(interact_drag_end_event) {
  const dragged_target_element = interact_drag_end_event.target;
  const target_clip_index_number = parseInt(dragged_target_element.getAttribute('data-index'), 10);
  const target_timeline_clip = timeline_clips_data[target_clip_index_number];
  
  const horizontal_drag_offset_pixels = parseFloat(dragged_target_element.getAttribute('data-x')) || 0;
  dragged_target_element.style.transform = 'translate(0px, 0)';
  dragged_target_element.setAttribute('data-x', 0);
  
  const calculated_time_shift_seconds = horizontal_drag_offset_pixels / timeline_pixels_per_second;
  if (calculated_time_shift_seconds === 0) return;
  
  // WHAT: Adjusting the block's physical margin gap directly.
  // WHY: In a flex wrap layout, absolute left positions don't exist. Gaps are controlled by margin-left.
  target_timeline_clip.gap_before += calculated_time_shift_seconds;
  if (target_timeline_clip.gap_before < 0) target_timeline_clip.gap_before = 0;
  
  render_data_driven_timeline();
}

// WHAT: Generates and displays a glassmorphism modal to select alternate takes.
// WHY: Fulfills the user requirement to switch takes from a dropdown via a double click interaction.
function show_take_selector_modal(timeline_clip_reference) {
  let take_selector_modal_element = document.getElementById('take_selector_modal');
  if (take_selector_modal_element) take_selector_modal_element.remove();
  
  take_selector_modal_element = document.createElement('div');
  take_selector_modal_element.id = 'take_selector_modal';
  take_selector_modal_element.className = 'position-fixed top-50 left-50 translate-middle bg-slate-900-95 border-cyan-glow radius-lg p-20 shadow-lg text-white min-w-400px z-9999';

  let take_options_html_markup = '';
  if (timeline_clip_reference.audioVersions && timeline_clip_reference.audioVersions.length > 0) {
    timeline_clip_reference.audioVersions.forEach(version_entry => {
      const is_selected_attribute_string = version_entry.take === timeline_clip_reference.active_take_number ? 'selected' : '';
      take_options_html_markup += `<option value="${version_entry.take}" ${is_selected_attribute_string}>Take ${version_entry.take}</option>`;
    });
  } else {
    take_options_html_markup = `<option value="1">Take 1 (Default)</option>`;
  }

  take_selector_modal_element.innerHTML = `
    <h3 class="mt-0 text-gold">${timeline_clip_reference.speaker}</h3>
    <p class="font-italic mb-20 text-14">"${timeline_clip_reference.text}"</p>
    <div class="mb-20">
      <label class="d-block mb-5 text-12 text-muted-cyan">Select Take</label>
      <select id="take_selector_dropdown" class="form_select_dropdown w-100">
        ${take_options_html_markup}
      </select>
    </div>
    <div class="d-flex justify-content-end gap-10">
      <button class="cyber_btn btn_secondary" onclick="document.getElementById('take_selector_modal').remove()" title="Close take selection modal without changing active take">Cancel</button>
      <button class="cyber_btn btn_primary" onclick="apply_selected_take(${timeline_clip_reference.index_position})" title="Set selected take as the active playback audio for this line">Apply Take</button>
    </div>
  `;
  
  document.body.appendChild(take_selector_modal_element);
}

// WHAT: Applies the selected take back to the main project state and triggers a timeline reload.
// WHY: We must save the take decision and recalculate the block duration via the import function.
function apply_selected_take(segment_index_position) {
  const take_selector_dropdown_element = document.getElementById('take_selector_dropdown');
  if (!take_selector_dropdown_element) return;
  const selected_take_number = parseInt(take_selector_dropdown_element.value, 10);
  
  if (!active_loaded_project_state_object || !active_loaded_project_state_object.scriptSegments) return;
  
  const project_script_segments_list = active_loaded_project_state_object.scriptSegments;
  const matched_segment_record = project_script_segments_list.find(segment_candidate => segment_candidate.index_position === segment_index_position);
  
  if (matched_segment_record && matched_segment_record.audioVersions) {
    matched_segment_record.audioVersions.forEach(version_candidate => {
      version_candidate.isActive = (version_candidate.take === selected_take_number);
    });
    
    // Push the state to disk so the decision persists
    trigger_project_state_disk_flush();
    
    // Remove the modal
    document.getElementById('take_selector_modal').remove();
    
    // Reload the timeline completely so that duration math updates based on the new file metadata
    import_storyboard_takes_to_preview_playlist();
  }
}

// WHAT: Dispatches a multi-track audio stitching request to the backend FFmpeg process.
// WHY: Assembles all active takes into a continuous master audiobook mixdown file with accurate
//      relative timeline offsets and custom pause intervals between lines.
function trigger_export_mixdown() {
  if (timeline_clips_data.length === 0) {
    alert("No clips loaded in the timeline to export.");
    return;
  }
  
  document.getElementById('waveform_sim_status_label').textContent = 'Rendering mixdown with FFmpeg...';
  
  const timeline_version_selector_element = document.getElementById('select_import_version');
  const is_directorial_flag = timeline_version_selector_element ? timeline_version_selector_element.value === 'directorial' : false;
  
  window.audiobook_api.stitch_timeline(
    active_selected_workspace_directory_path,
    active_loaded_project_state_object.projectName,
    timeline_clips_data,
    is_directorial_flag
  ).then(ffmpeg_mixdown_response => {
    if (ffmpeg_mixdown_response.success) {
      document.getElementById('waveform_sim_status_label').textContent = 'Export Saved: ' + ffmpeg_mixdown_response.mixdownAudioPath;
      const open_master_folder_button_element = document.getElementById('btn_open_master_folder');
      if (open_master_folder_button_element) {
        open_master_folder_button_element.classList.remove('d-none');
        open_master_folder_button_element.setAttribute('data-filepath', ffmpeg_mixdown_response.mixdownAudioPath);
      }
    } else {
      document.getElementById('waveform_sim_status_label').textContent = 'Export Failed: ' + ffmpeg_mixdown_response.error;
    }
  }).catch(export_rejection_error => {
    console.error("Export Error:", export_rejection_error);
    document.getElementById('waveform_sim_status_label').textContent = 'Export Failed. Check console.';
  });
}

// WHAT: Invokes the native file explorer through the IPC bridge to locate the compiled master audio.
// WHY: Simplifies user workflow by bringing them directly to their final exported mixdown file.
function trigger_open_master_folder() {
  const open_btn = document.getElementById('btn_open_master_folder');
  if (open_btn && open_btn.getAttribute('data-filepath')) {
    window.audiobook_api.open_file_folder(open_btn.getAttribute('data-filepath'));
  }
}

// WHAT: Populates the test phrase textarea with a pre-defined calibration script.
// WHY: Delegates script lookup to pure VoiceMatrixPureHelpers module.
function populate_test_phrase_dropdown(character_name_string, selected_option_value) {
  const script_text = (_voice_matrix_helpers && _voice_matrix_helpers.get_calibration_script_by_option_key)
    ? _voice_matrix_helpers.get_calibration_script_by_option_key(selected_option_value)
    : (_voice_matrix_helpers.STANDARD_CALIBRATION_SCRIPTS && _voice_matrix_helpers.STANDARD_CALIBRATION_SCRIPTS[selected_option_value]);

  if (script_text) {
    const textarea = document.getElementById(`test_phrase_${character_name_string}`);
    if (textarea) {
      textarea.value = script_text;
      modify_character_test_phrase(character_name_string, script_text);
    }
  }
}

// WHAT: Promotes a test generation file directly to be the master anchor.
// WHY: Streamlines the workflow so the user doesn't have to re-save an anchor if the test sounds perfect.
async function promote_test_take_to_anchor(character_name_string, emotion) {
  const character_timbre_details = active_loaded_project_state_object.voiceMapping[character_name_string];
  
  // WHAT: Checking if the character mapping or the specific emotional take exists in the project state.
  // WHY: If the file is missing from state, we show an alert and abort early to prevent invoking the API with undefined values.
  if (!character_timbre_details || !character_timbre_details.testTakes || !character_timbre_details.testTakes[emotion]) {
    alert("Test take not found.");
    return;
  }

  const test_take_file_path = character_timbre_details.testTakes[emotion];
  
  // WHAT: Providing immediate visual feedback on the button before the async IPC calls begin.
  // WHY: Tells the user the voice anchor is being locked and exported, preventing accidental repeat clicks.
  const lock_btn = document.getElementById(`test_lock_btn_${emotion}_${character_name_string}`);
  if (lock_btn) {
    lock_btn.disabled = true;
    lock_btn.className = "cyber_btn btn_secondary border-gold-glow text-gold text-10 p-4-8 mt-2 w-100 font-semibold";
    lock_btn.innerHTML = "⏳ Locking in voice...";
  }

  // WHAT: Calling the backend IPC promote function to duplicate the audio take.
  // WHY: We copy the audio take WAV file physically into the persistent anchors directory.
  const response = await window.audiobook_api.promote_test_to_anchor(
    active_selected_workspace_directory_path,
    active_loaded_project_state_object.projectName,
    character_name_string,
    test_take_file_path
  );

  // WHAT: Evaluating the response from the backend promote operation.
  // WHY: If successful, we update the local UI state and persist it to disk; otherwise, we alert the user with the error message.
  if (response && response.success) {
    // WHAT: Updating the master anchor file path and timestamp in the local character state.
    // WHY: Updates the UI representation so the newly promoted anchor WAV is loaded in the player.
    character_timbre_details.anchorFilePath = response.anchor_file_path;
    character_timbre_details.anchorBakedAt = new Date().toISOString();
    character_timbre_details.lockedTake = emotion;
    character_timbre_details.lockedTakePath = test_take_file_path;
    
    // WHAT: Copying the test phrase text over to become the official anchor phrase.
    // WHY: The text used to generate the test take is now the transcript for the master anchor voice.
    const phrase_input = document.getElementById(`test_phrase_${character_name_string}`);
    if (phrase_input && phrase_input.value) {
      character_timbre_details.anchorPhrase = phrase_input.value;
      character_timbre_details.testPhrase = phrase_input.value;
    } else if (character_timbre_details.testPhrase) {
      character_timbre_details.anchorPhrase = character_timbre_details.testPhrase;
    }
    
    // WHAT: Determine whether this character uses AuK or Drama 3 before promoting to clone mode.
    // WHY:  Legacy Qwen3 characters without workflowType must still export a .qvp voice file, while
    //       AuK and Drama 3 characters should automatically switch from instruct/TTS to voice cloning
    //       once an anchor WAV is locked so subsequent synthesis clones the locked voice.
    const active_wf_type = (character_timbre_details.workflowType || "").toLowerCase();
    const active_synth_mode = (character_timbre_details.synthesisMode || "").toLowerCase();
    const is_drama3_character =
      active_wf_type.startsWith("drama3") || active_synth_mode.startsWith("drama3");
    const is_auk_character =
      active_wf_type.startsWith("auk") || active_synth_mode.startsWith("auk");
    const is_auk_or_drama3_character = is_auk_character || is_drama3_character;

    if (is_drama3_character) {
      character_timbre_details.workflowType = "drama3_voice_clone";
      character_timbre_details.synthesisMode = "drama3_clone";
    } else if (is_auk_character) {
      character_timbre_details.workflowType = "auk_voice_clone";
      character_timbre_details.synthesisMode = "auk_clone";
    }

    // WHAT: Saving project state to disk and rendering the UI layout.
    // WHY: Flushes the modified state variables to project_state.json and updates the DOM elements.
    trigger_project_state_disk_flush();
    populate_voice_matrix_configuration_cards();

    if (!is_auk_or_drama3_character) {
      save_custom_voice_to_comfyui(character_name_string);
      alert("Test take successfully saved as Character Anchor and exported to ComfyUI!");
    } else {
      alert("Test take successfully locked as Character Anchor WAV!");
    }
  } else {
    if (lock_btn) {
      lock_btn.disabled = false;
      lock_btn.className = "cyber_btn btn_secondary text-10 p-4-8 mt-2 w-100";
      lock_btn.innerHTML = "⭐ Lock in character";
    }
    // WHAT: Alerting the user of the promotion failure.
    // WHY: Keeps the user informed if there was a backend error during the copy operation.
    alert("Error promoting test take: " + (response ? response.error : "Unknown IPC error"));
  }
}

// WHAT: Saves a character's voice anchor directly into ComfyUI's model folder using the backend workflow.
// WHY: Allows for faster, more consistent custom voice generations in the future via LoadCustomVoice.
async function save_custom_voice_to_comfyui(character_name_string) {
  const character_timbre_details = active_loaded_project_state_object.voiceMapping[character_name_string];
  
  // WHAT: Ensuring that the character's details and active anchor path exist before proceeding.
  // WHY: We cannot execute the custom voice save operation without a valid baked audio file.
  if (!character_timbre_details || !character_timbre_details.anchorFilePath) {
    alert("Please save an anchor first.");
    return;
  }

  const save_button_element = document.getElementById(`save_custom_voice_btn_${character_name_string}`);
  
  // WHAT: Disabling the save button and updating its text during execution.
  // WHY: Prevents the user from double-clicking the button while the background ComfyUI workflow runs.
  if (save_button_element) {
    save_button_element.disabled = true;
    save_button_element.textContent = "⏳ Saving...";
  }

  try {
    // WHAT: Dispatching the custom voice save request to the backend.
    // WHY: Invokes the node-based ComfyUI prompt submission to generate and save the custom voice files.
    const response = await window.audiobook_api.save_custom_voice(
      active_selected_workspace_directory_path,
      active_loaded_project_state_object.projectName,
      character_name_string,
      character_timbre_details.anchorFilePath,
      character_timbre_details.anchorPhrase || (document.getElementById(`test_phrase_${character_name_string}`) ? document.getElementById(`test_phrase_${character_name_string}`).value : "")
    );

    // WHAT: Assessing the custom voice save response.
    // WHY: If successful, we update local state metadata, save to disk, and alert the user. Otherwise, we reset button state and alert error.
    if (response && response.success) {
      // WHAT: Storing the saved voice filename in the character timbre details.
      // WHY: Allows subsequent voice generation workflows to load this voice profile directly.
      character_timbre_details.savedVoiceFilename = response.saved_filename;
      trigger_project_state_disk_flush();
      populate_voice_matrix_configuration_cards();
      alert("Custom voice successfully saved to ComfyUI!\nFilename: " + response.saved_filename);
    } else {
      // WHAT: Re-enabling the save button if the API returned a failure.
      // WHY: Allows the user to try saving again after looking into the ComfyUI server logs.
      alert("Error saving custom voice: " + (response ? response.error : "Unknown error"));
      if (save_button_element) {
        save_button_element.disabled = false;
        save_button_element.textContent = "💾 Save to ComfyUI";
      }
    }
  } catch (comfyui_save_exception_object) {
    // WHAT: Handling unexpected errors from the IPC call itself.
    // WHY: Keeps the frontend UI stable and restores button interactive states on failure.
    console.error("Save to ComfyUI error:", comfyui_save_exception_object);
    alert("Failed to save custom voice.");
    if (save_button_element) {
      save_button_element.disabled = false;
      save_button_element.textContent = "💾 Save to ComfyUI";
    }
  }
}

// WHAT: Resets the character voice mapping to remove the saved Character Anchor.
// WHY: Allows the user to unbind a saved character voice and clear locked audio anchors for fresh generation.
function trigger_character_voice_mapping_reset(character_name_string) {
  if (confirm(`Are you sure you want to unbind the Character Anchor for "${character_name_string}"?`)) {
    if (active_loaded_project_state_object && active_loaded_project_state_object.voiceMapping[character_name_string]) {
      const char_profile = active_loaded_project_state_object.voiceMapping[character_name_string];
      delete char_profile.savedVoiceFilename;
      delete char_profile.anchorFilePath;
      delete char_profile.anchorBakedAt;
      delete char_profile.lockedTake;
      delete char_profile.lockedTakePath;
      recompile_character_design_prompt(character_name_string);
      trigger_project_state_disk_flush();
      populate_voice_matrix_configuration_cards();
    }
  }
}

if (typeof module !== "undefined" && module.exports) {
  const pure_helpers_fallback = typeof DISTINCT_TIMELINE_PALETTE === "undefined"
    ? require("./modules/voice_matrix_pure_helpers")
    : null;

  module.exports = {
    assign_unique_character_timeline_color: pure_helpers_fallback ? pure_helpers_fallback.assign_unique_character_timeline_color : assign_unique_character_timeline_color,
    DISTINCT_TIMELINE_PALETTE: pure_helpers_fallback ? pure_helpers_fallback.DISTINCT_TIMELINE_PALETTE : DISTINCT_TIMELINE_PALETTE,
    hsl_to_hex_color: pure_helpers_fallback ? pure_helpers_fallback.hsl_to_hex_color : hsl_to_hex_color,
    recompile_character_design_prompt,
    modify_character_accent,
    modify_character_accent_strength,
    tune_character_voice_profile_with_accent,
    set_character_synthesis_mode,
    modify_character_workflow_type,
    modify_character_type,
    modify_character_directorial_notes
  };
}
