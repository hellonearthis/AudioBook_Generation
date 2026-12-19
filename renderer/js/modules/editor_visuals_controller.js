// =========================================================================
// SCENE & LINE VISUALS COLUMN CONTROLLER
// =========================================================================
// WHAT: Focused renderer UI/IPC controller for Column 4 (Visuals), storyboard
//       manifest export (JSON/CSV), ComfyUI cue rendering, MP4 preview export,
//       and applying narrative non-verbal vocalizations across the active scene.
// WHY:  Extracted out of editor.js to keep editor.js maintainable and allow
//       visuals features to evolve independently without touching eval-based tests.

// WHAT: Delegates HTML escaping to the canonical shared helper loaded by editor_card_templates.js.
function escape_visuals_panel_html_value(raw_value) {
  if (typeof window !== "undefined" && typeof window.escape_shared_html_value === "function") {
    return window.escape_shared_html_value(raw_value);
  }
  return String(raw_value ?? "");
}

// WHAT: Finds the currently active chapter object inside project state, if chapters exist.
function get_active_chapter_record_for_visuals() {
  if (typeof active_loaded_project_state_object === "undefined" || !active_loaded_project_state_object) {
    return null;
  }
  const chapters_list = active_loaded_project_state_object.chapters;
  const active_chapter_id = active_loaded_project_state_object.active_chapter_id;
  if (!Array.isArray(chapters_list) || !active_chapter_id) {
    return null;
  }
  return chapters_list.find((chapter_entry) => chapter_entry.chapter_id === active_chapter_id) || null;
}

// WHAT: Returns normalized scene-level visual metadata from the active chapter or single-scene fallback.
function read_active_scene_visuals_record() {
  const active_chapter_record = get_active_chapter_record_for_visuals();
  const raw_scene_visuals_source = active_chapter_record
    ? active_chapter_record.visuals
    : (typeof active_loaded_project_state_object !== "undefined" && active_loaded_project_state_object
        ? active_loaded_project_state_object.sceneVisuals
        : null);

  if (window.EditorVisualsPure && typeof window.EditorVisualsPure.normalize_visual_metadata_record === "function") {
    return window.EditorVisualsPure.normalize_visual_metadata_record(raw_scene_visuals_source);
  }
  return {
    location: String((raw_scene_visuals_source && raw_scene_visuals_source.location) || "").trim(),
    image_path: String((raw_scene_visuals_source && raw_scene_visuals_source.image_path) || "").trim(),
    visual_cue: String((raw_scene_visuals_source && raw_scene_visuals_source.visual_cue) || "").trim(),
    camera_note: String((raw_scene_visuals_source && raw_scene_visuals_source.camera_note) || "").trim()
  };
}

// WHAT: Renders Scene Defaults and active Line Override inside Column 4 (Visuals).
function render_editor_visuals_panel(target_line_index) {
  const visuals_panel_container = document.getElementById("editor_visuals_panel_container");
  if (!visuals_panel_container) {
    return;
  }

  if (typeof active_loaded_project_state_object === "undefined" || !active_loaded_project_state_object) {
    visuals_panel_container.innerHTML = `<div class="text-12 text-muted">Open a project to edit scene and line visuals.</div>`;
    return;
  }

  const scene_visuals_record = read_active_scene_visuals_record();
  const active_chapter_record = get_active_chapter_record_for_visuals();
  const active_scene_heading_label = active_chapter_record && active_chapter_record.title
    ? active_chapter_record.title
    : "Current Scene";

  const script_segments_list = Array.isArray(active_loaded_project_state_object.scriptSegments)
    ? active_loaded_project_state_object.scriptSegments
    : [];
  const has_script_segments = script_segments_list.length > 0;
  const clamped_line_index = has_script_segments
    ? Math.max(0, Math.min(script_segments_list.length - 1, Number(target_line_index) || 0))
    : 0;
  const active_line_segment = has_script_segments ? script_segments_list[clamped_line_index] : null;
  const normalized_line_visuals = window.EditorVisualsPure
    ? window.EditorVisualsPure.normalize_visual_metadata_record(active_line_segment && active_line_segment.visuals)
    : { location: "", image_path: "", visual_cue: "", camera_note: "" };
  const resolved_effective_visuals = window.EditorVisualsPure
    ? window.EditorVisualsPure.resolve_effective_line_visuals(scene_visuals_record, normalized_line_visuals)
    : {
        effective_image_path: normalized_line_visuals.image_path || scene_visuals_record.image_path,
        image_source: normalized_line_visuals.image_path ? "line" : (scene_visuals_record.image_path ? "scene" : "none"),
        has_line_override: Boolean(normalized_line_visuals.image_path || normalized_line_visuals.visual_cue || normalized_line_visuals.camera_note)
      };

  const visuals_header_badge = document.getElementById("visuals_active_line_badge");
  if (visuals_header_badge) {
    visuals_header_badge.textContent = active_line_segment
      ? `Line ${clamped_line_index}`
      : active_scene_heading_label;
  }

  const format_preview_fn = (window.EditorVisualsPure && window.EditorVisualsPure.format_local_image_preview_url)
    ? window.EditorVisualsPure.format_local_image_preview_url
    : () => "";

  const scene_preview_url = format_preview_fn(scene_visuals_record.image_path);
  const line_preview_url = format_preview_fn(resolved_effective_visuals.effective_image_path);
  const scene_preview_html = scene_preview_url
    ? `<img class="visuals_preview_image" src="${escape_visuals_panel_html_value(scene_preview_url)}" alt="Scene establishing preview" onerror="this.style.display='none'" />`
    : "";
  const line_preview_html = line_preview_url
    ? `<img class="visuals_preview_image" src="${escape_visuals_panel_html_value(line_preview_url)}" alt="Line visual preview" onerror="this.style.display='none'" />`
    : "";

  const line_image_source_tag = resolved_effective_visuals.image_source === "line"
    ? `<span class="visuals_source_label is_override">Override</span>`
    : (resolved_effective_visuals.image_source === "scene"
      ? `<span class="visuals_source_label">Inherited</span>`
      : "");

  const line_visual_override_section_html = active_line_segment
    ? `
      <div class="visuals_section_group">
        <div class="visuals_section_heading">
          <span>Line ${clamped_line_index} Override</span>
          ${resolved_effective_visuals.has_line_override
            ? `<button type="button" class="cyber_btn btn_secondary p-4-8 text-10" onclick="reset_line_visual_overrides(${clamped_line_index})">Reset</button>`
            : `<span class="visuals_source_label">Inherits scene</span>`}
        </div>

        <div class="form_input_group mb-0">
          <div class="d-flex justify-content-between align-items-center mb-4">
            <label class="form_input_label mb-0" for="line_visual_image_path_input">Image Location</label>
            ${line_image_source_tag}
          </div>
          <div class="d-flex gap-6 align-items-center">
            <input
              id="line_visual_image_path_input"
              type="text"
              class="form_text_field flex-grow-1"
              value="${escape_visuals_panel_html_value(normalized_line_visuals.image_path)}"
              placeholder="${escape_visuals_panel_html_value(scene_visuals_record.image_path || "Optional path override")}"
              onchange="handle_line_visual_field_change(${clamped_line_index}, 'image_path', this.value)"
            />
            <button type="button" class="cyber_btn btn_secondary p-6-10 text-11" onclick="browse_visual_image_file('line', ${clamped_line_index})">Browse</button>
          </div>
        </div>
        ${line_preview_html}

        <div class="form_input_group mb-0">
          <label class="form_input_label" for="line_visual_cue_textarea">Visual Cue / Prompt</label>
          <textarea
            id="line_visual_cue_textarea"
            class="form_text_area h-60px"
            placeholder="${escape_visuals_panel_html_value(scene_visuals_record.visual_cue || "Override visual cue or image prompt for this line")}"
            onchange="handle_line_visual_field_change(${clamped_line_index}, 'visual_cue', this.value)"
          >${escape_visuals_panel_html_value(normalized_line_visuals.visual_cue)}</textarea>
        </div>

        <div class="form_input_group mb-0">
          <label class="form_input_label" for="line_visual_camera_input">Camera / Shot Note</label>
          <input
            id="line_visual_camera_input"
            type="text"
            class="form_text_field"
            value="${escape_visuals_panel_html_value(normalized_line_visuals.camera_note)}"
            placeholder="${escape_visuals_panel_html_value(scene_visuals_record.camera_note || "e.g. Close-up, slow push-in")}"
            onchange="handle_line_visual_field_change(${clamped_line_index}, 'camera_note', this.value)"
          />
        </div>

        <button type="button" class="cyber_btn btn_secondary p-6-10 text-11" id="btn_generate_line_visual" onclick="trigger_send_visual_cue_to_comfyui('line', ${clamped_line_index})">Send Cue to ComfyUI</button>
      </div>
    `
    : `<div class="text-12 text-muted">Select a parsed screenplay line to add line-level visual overrides.</div>`;

  const dynamic_visual_prompt_chips = (
    window.EditorVisualsPure &&
    typeof window.EditorVisualsPure.build_scene_visual_prompt_chips === "function"
  )
    ? window.EditorVisualsPure.build_scene_visual_prompt_chips(active_loaded_project_state_object, script_segments_list)
    : [];
  const dynamic_chips_section_html = dynamic_visual_prompt_chips.length > 0
    ? `
      <div class="visuals_section_group">
        <div class="visuals_section_heading">
          <span>Cast Prompt Chips</span>
        </div>
        <div class="d-flex flex-wrap gap-6">
          ${dynamic_visual_prompt_chips.map((chip_entry) => {
            const safe_label = escape_visuals_panel_html_value(chip_entry.label);
            const safe_text = escape_visuals_panel_html_value(chip_entry.text);
            return `<button type="button" class="cyber_btn btn_secondary p-4-8 text-10" data-prompt-snippet="${safe_text}" onclick="handle_visual_prompt_chip_click(this, ${active_line_segment ? clamped_line_index : -1})" title="${safe_text}">${safe_label}</button>`;
          }).join("")}
        </div>
      </div>
    `
    : "";

  visuals_panel_container.innerHTML = `
    <div class="visuals_section_group">
      <div class="visuals_section_heading">
        <span>Export</span>
      </div>
      <div class="d-flex gap-6 flex-wrap">
        <button type="button" class="cyber_btn btn_secondary p-4-8 text-10" onclick="trigger_export_storyboard_manifest('json')">Manifest JSON</button>
        <button type="button" class="cyber_btn btn_secondary p-4-8 text-10" onclick="trigger_export_storyboard_manifest('csv')">Manifest CSV</button>
        <button type="button" class="cyber_btn btn_secondary p-4-8 text-10" onclick="trigger_export_storyboard_mp4()">Preview MP4</button>
      </div>
    </div>

    ${dynamic_chips_section_html}

    <div class="visuals_section_group">
      <div class="visuals_section_heading">
        <span>Scene Defaults</span>
        <span class="visuals_source_label">${escape_visuals_panel_html_value(active_scene_heading_label)}</span>
      </div>

      <div class="form_input_group mb-0">
        <label class="form_input_label" for="scene_visual_location_input">Location</label>
        <input
          id="scene_visual_location_input"
          type="text"
          class="form_text_field"
          value="${escape_visuals_panel_html_value(scene_visuals_record.location)}"
          placeholder="e.g. Chiark orbital terrace, dusk"
          onchange="handle_scene_visual_field_change('location', this.value)"
        />
      </div>

      <div class="form_input_group mb-0">
        <label class="form_input_label" for="scene_visual_image_path_input">Image Location</label>
        <div class="d-flex gap-6 align-items-center">
          <input
            id="scene_visual_image_path_input"
            type="text"
            class="form_text_field flex-grow-1"
            value="${escape_visuals_panel_html_value(scene_visuals_record.image_path)}"
            placeholder="Path or URL to establishing image"
            onchange="handle_scene_visual_field_change('image_path', this.value)"
          />
          <button type="button" class="cyber_btn btn_secondary p-6-10 text-11" onclick="browse_visual_image_file('scene', -1)">Browse</button>
        </div>
      </div>
      ${scene_preview_html}

      <div class="form_input_group mb-0">
        <label class="form_input_label" for="scene_visual_cue_textarea">Visual Cue / Prompt</label>
        <textarea
          id="scene_visual_cue_textarea"
          class="form_text_area h-60px"
          placeholder="Lighting, palette, mood, or image generation prompt"
          onchange="handle_scene_visual_field_change('visual_cue', this.value)"
        >${escape_visuals_panel_html_value(scene_visuals_record.visual_cue)}</textarea>
      </div>

      <div class="form_input_group mb-0">
        <label class="form_input_label" for="scene_visual_camera_input">Camera / Shot Note</label>
        <input
          id="scene_visual_camera_input"
          type="text"
          class="form_text_field"
          value="${escape_visuals_panel_html_value(scene_visuals_record.camera_note)}"
          placeholder="e.g. Wide establishing, static"
          onchange="handle_scene_visual_field_change('camera_note', this.value)"
        />
      </div>

      <button type="button" class="cyber_btn btn_secondary p-6-10 text-11" id="btn_generate_scene_visual" onclick="trigger_send_visual_cue_to_comfyui('scene', -1)">Send Cue to ComfyUI</button>
    </div>

    ${line_visual_override_section_html}
  `;
}

// WHAT: Appends a cast visual prompt chip snippet into the active Scene (or Line if selected) cue field.
async function handle_visual_prompt_chip_click(button_element, segment_index) {
  if (!button_element || !window.EditorVisualsPure) {
    return;
  }
  const snippet_text = button_element.getAttribute("data-prompt-snippet") || "";
  if (!snippet_text) {
    return;
  }

  const scene_visuals = read_active_scene_visuals_record();
  if (segment_index >= 0 && active_loaded_project_state_object?.scriptSegments?.[segment_index]) {
    const existing_line_visuals = window.EditorVisualsPure.normalize_visual_metadata_record(
      active_loaded_project_state_object.scriptSegments[segment_index].visuals
    );
    const updated_cue = window.EditorVisualsPure.append_visual_prompt_snippet_idempotently(
      existing_line_visuals.visual_cue,
      snippet_text
    );
    const line_textarea = document.getElementById("line_visual_cue_textarea");
    if (line_textarea) line_textarea.value = updated_cue;
    await handle_line_visual_field_change(segment_index, "visual_cue", updated_cue);
  } else {
    const updated_scene_cue = window.EditorVisualsPure.append_visual_prompt_snippet_idempotently(
      scene_visuals.visual_cue,
      snippet_text
    );
    const scene_textarea = document.getElementById("scene_visual_cue_textarea");
    if (scene_textarea) scene_textarea.value = updated_scene_cue;
    await handle_scene_visual_field_change("visual_cue", updated_scene_cue);
  }
}

// WHAT: Opens Column 4 (Visuals) if hidden and focuses a specific screenplay line.
function open_visuals_column_for_line(segment_index) {
  if (typeof show_editor_col_4 !== "undefined" && !show_editor_col_4 && typeof toggle_editor_column === "function") {
    toggle_editor_column(4);
  }
  if (typeof select_and_inspect_segment === "function") {
    select_and_inspect_segment(segment_index);
  }
  render_editor_visuals_panel(segment_index);
}

// WHAT: Persists an updated scene-level visual metadata field onto the active chapter and flushes to disk.
async function handle_scene_visual_field_change(field_name, field_value) {
  if (!active_loaded_project_state_object || !window.EditorVisualsPure) {
    return;
  }

  const updated_scene_visuals = window.EditorVisualsPure.update_visual_field_immutably(
    read_active_scene_visuals_record(),
    field_name,
    field_value
  );

  const active_chapter_id = active_loaded_project_state_object.active_chapter_id;
  if (Array.isArray(active_loaded_project_state_object.chapters) && active_chapter_id) {
    active_loaded_project_state_object.chapters = active_loaded_project_state_object.chapters.map((chapter_entry) =>
      chapter_entry.chapter_id === active_chapter_id
        ? { ...chapter_entry, visuals: updated_scene_visuals }
        : chapter_entry
    );
  } else {
    active_loaded_project_state_object.sceneVisuals = updated_scene_visuals;
  }

  // WHAT: Only rebuild the panel DOM when image_path changes so clicking directly from a text
  //       input onto "Send Cue to ComfyUI" never gets swallowed by an innerHTML replacement.
  if (show_editor_col_4 && field_name === "image_path") {
    render_editor_visuals_panel(active_inspected_segment_index);
  }
  if (typeof trigger_project_state_disk_flush === "function") {
    await trigger_project_state_disk_flush();
  }
}

// WHAT: Persists an updated line-level visual override field on a screenplay segment.
async function handle_line_visual_field_change(segment_index, field_name, field_value) {
  if (
    !active_loaded_project_state_object ||
    !Array.isArray(active_loaded_project_state_object.scriptSegments) ||
    !window.EditorVisualsPure
  ) {
    return;
  }

  const target_segment_record = active_loaded_project_state_object.scriptSegments[segment_index];
  if (!target_segment_record) {
    return;
  }

  const updated_line_visuals = window.EditorVisualsPure.update_visual_field_immutably(
    target_segment_record.visuals,
    field_name,
    field_value
  );
  active_loaded_project_state_object.scriptSegments[segment_index] = {
    ...target_segment_record,
    visuals: updated_line_visuals
  };

  if (show_editor_col_4 && field_name === "image_path") {
    render_editor_visuals_panel(segment_index);
  }
  if (typeof update_single_screenplay_card_in_view === "function") {
    update_single_screenplay_card_in_view(segment_index, false);
  }
  if (typeof trigger_project_state_disk_flush === "function") {
    await trigger_project_state_disk_flush();
  }
}

// WHAT: Opens the OS file dialog to choose a local image for either the scene or active line.
async function browse_visual_image_file(target_scope, segment_index) {
  if (!window.audiobook_api || typeof window.audiobook_api.select_image_file !== "function") {
    return;
  }
  const selected_image_path = await window.audiobook_api.select_image_file();
  if (!selected_image_path) {
    return;
  }
  if (target_scope === "line") {
    await handle_line_visual_field_change(segment_index, "image_path", selected_image_path);
  } else {
    await handle_scene_visual_field_change("image_path", selected_image_path);
  }
}

// WHAT: Clears all line-level visual overrides so the line reverts completely to scene defaults.
async function reset_line_visual_overrides(segment_index) {
  if (
    !active_loaded_project_state_object ||
    !Array.isArray(active_loaded_project_state_object.scriptSegments)
  ) {
    return;
  }
  const target_segment_record = active_loaded_project_state_object.scriptSegments[segment_index];
  if (!target_segment_record) {
    return;
  }

  const { visuals: _removed_visuals, ...segment_without_visuals } = target_segment_record;
  active_loaded_project_state_object.scriptSegments[segment_index] = segment_without_visuals;

  if (show_editor_col_4) {
    render_editor_visuals_panel(segment_index);
  }
  if (typeof update_single_screenplay_card_in_view === "function") {
    update_single_screenplay_card_in_view(segment_index, false);
  }
  if (typeof trigger_project_state_disk_flush === "function") {
    await trigger_project_state_disk_flush();
  }
}

// WHAT: Sends the current scene or line visual cue prompt to ComfyUI and stores the saved PNG path.
async function trigger_send_visual_cue_to_comfyui(target_scope, segment_index) {
  if (!window.audiobook_api || typeof window.audiobook_api.generate_comfyui_visual_image !== "function") {
    return;
  }
  if (!active_loaded_project_state_object) {
    return;
  }

  const scene_visuals = read_active_scene_visuals_record();
  const active_segment =
    target_scope === "line" && Array.isArray(active_loaded_project_state_object.scriptSegments)
      ? active_loaded_project_state_object.scriptSegments[segment_index]
      : null;
  const line_visuals = active_segment && window.EditorVisualsPure
    ? window.EditorVisualsPure.normalize_visual_metadata_record(active_segment.visuals)
    : { location: "", image_path: "", visual_cue: "", camera_note: "" };

  const prompt_parts = target_scope === "line"
    ? [scene_visuals.location, line_visuals.visual_cue || scene_visuals.visual_cue, line_visuals.camera_note || scene_visuals.camera_note]
    : [scene_visuals.location, scene_visuals.visual_cue, scene_visuals.camera_note];
  const combined_prompt = prompt_parts.filter(Boolean).join(", ");

  if (!combined_prompt) {
    alert("Add a Location, Visual Cue / Prompt, or Camera Note first.");
    return;
  }

  const trigger_button = document.getElementById(
    target_scope === "line" ? "btn_generate_line_visual" : "btn_generate_scene_visual"
  );
  if (trigger_button) {
    trigger_button.disabled = true;
    trigger_button.textContent = "Generating...";
  }

  try {
    const active_chapter = get_active_chapter_record_for_visuals();
    const filename_stem = target_scope === "line"
      ? `line_${segment_index}`
      : `${(active_chapter && active_chapter.chapter_id) || "scene"}_establishing`;
    const result = await window.audiobook_api.generate_comfyui_visual_image({
      workspace_directory_path: active_selected_workspace_directory_path,
      project_name: active_loaded_project_state_object.projectName,
      prompt_text: combined_prompt,
      filename_stem,
      comfyui_api_url_address: typeof configuration_comfyui_api_url_address !== "undefined"
        ? configuration_comfyui_api_url_address
        : "http://127.0.0.1:8188"
    });

    if (result && result.success && result.filePath) {
      if (target_scope === "line") {
        await handle_line_visual_field_change(segment_index, "image_path", result.filePath);
      } else {
        await handle_scene_visual_field_change("image_path", result.filePath);
      }
    } else {
      alert((result && result.error) || "Failed to generate visual image from ComfyUI.");
    }
  } finally {
    if (trigger_button) {
      trigger_button.disabled = false;
      trigger_button.textContent = "Send Cue to ComfyUI";
    }
  }
}

// WHAT: Exports resolved Scene→Line storyboard metadata as JSON or CSV.
async function trigger_export_storyboard_manifest(format = "json") {
  if (
    !active_loaded_project_state_object ||
    !window.EditorVisualsPure ||
    !window.audiobook_api ||
    typeof window.audiobook_api.export_storyboard_manifest !== "function"
  ) {
    return;
  }

  const manifest_rows = window.EditorVisualsPure.build_storyboard_manifest_rows(active_loaded_project_state_object);
  const serialized_content = format === "csv"
    ? window.EditorVisualsPure.serialize_storyboard_manifest_to_csv(manifest_rows)
    : JSON.stringify(manifest_rows, null, 2);

  const export_result = await window.audiobook_api.export_storyboard_manifest({
    project_name: active_loaded_project_state_object.projectName,
    format,
    content: serialized_content
  });

  if (export_result && export_result.success) {
    alert(`Exported ${manifest_rows.length} storyboard rows to:\n${export_result.filePath}`);
  }
}

// WHAT: Exports an illustrated MP4 storyboard preview via the mastering service.
async function trigger_export_storyboard_mp4() {
  if (
    !active_loaded_project_state_object ||
    !window.audiobook_api ||
    typeof window.audiobook_api.export_storyboard_mp4 !== "function"
  ) {
    return;
  }

  const export_result = await window.audiobook_api.export_storyboard_mp4({
    workspace_directory_path: active_selected_workspace_directory_path,
    project_name: active_loaded_project_state_object.projectName,
    is_directorial: false
  });

  if (export_result && export_result.success) {
    alert(`MP4 storyboard preview ready (${export_result.framesIncluded} frames):\n${export_result.storyboardVideoPath}`);
  } else {
    alert((export_result && export_result.error) || "Storyboard MP4 export failed.");
  }
}

// WHAT: Applies non-verbal vocalization detection across the active scene's screenplay segments.
async function trigger_apply_narrative_vocalizations() {
  if (
    !active_loaded_project_state_object ||
    !Array.isArray(active_loaded_project_state_object.scriptSegments) ||
    !window.NarrativeVocalizationService
  ) {
    alert("Open a scene with parsed screenplay lines first.");
    return;
  }

  const known_character_names = active_loaded_project_state_object.voiceMapping
    ? Object.keys(active_loaded_project_state_object.voiceMapping)
    : [];

  // WHAT: Use the real editor undo hook so Ctrl+Z cleanly reverses vocalization edits.
  if (typeof push_undo_history_snapshot === "function") {
    push_undo_history_snapshot("Apply Narrative Vocalizations");
  }

  const vocalization_result = window.NarrativeVocalizationService.apply_narrative_vocalizations_to_script(
    active_loaded_project_state_object.scriptSegments,
    known_character_names,
    { inject_dialogue_tags: true, spawn_standalone_beats: true }
  );

  if (vocalization_result.dialogue_tags_injected === 0 && vocalization_result.standalone_beats_inserted === 0) {
    alert("No new narrative vocalizations detected in this scene.");
    return;
  }

  active_loaded_project_state_object.scriptSegments = [...vocalization_result.updated_segments];
  if (typeof populate_screenplay_cards_in_editor_view === "function") {
    populate_screenplay_cards_in_editor_view();
  }
  if (typeof trigger_project_state_disk_flush === "function") {
    await trigger_project_state_disk_flush();
  }
  alert(
    `Applied vocalizations: ${vocalization_result.dialogue_tags_injected} dialogue tag(s) injected, ${vocalization_result.standalone_beats_inserted} standalone beat(s) inserted.`
  );
}

// WHAT: Auto-closes open Screenplay "Tools" popovers when an item is clicked or focus leaves.
// WHY:  Native <details> elements stay open after button clicks unless dismissed explicitly.
if (typeof document !== "undefined") {
  document.addEventListener("click", (click_event) => {
    const open_tools_menus = document.querySelectorAll("details.toolbar_tools_menu[open]");
    if (open_tools_menus.length === 0) {
      return;
    }
    open_tools_menus.forEach((menu_element) => {
      const clicked_inside_menu = menu_element.contains(click_event.target);
      const clicked_popover_button = clicked_inside_menu && Boolean(click_event.target.closest(".toolbar_tools_popover button"));
      if (!clicked_inside_menu || clicked_popover_button) {
        menu_element.open = false;
      }
    });
  });
}
