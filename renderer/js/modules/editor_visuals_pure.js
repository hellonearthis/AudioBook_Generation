// PURE FUNCTIONAL EDITOR VISUALS & STORYBOARD METADATA HELPERS
// WHAT: Deterministic, side-effect-free helpers for scene/line visual metadata,
//       Scene-to-Line inheritance resolution, safe local image preview URLs,
//       and dynamic Script Editor grid column layouts.
// WHY:  Isolates visual cue state logic from DOM rendering and IPC so every
//       inheritance rule and layout calculation is 100% unit-testable in Jest.

const SUPPORTED_VISUAL_FIELD_KEYS = Object.freeze([
  "location",
  "image_path",
  "visual_cue",
  "camera_note"
]);

/**
 * WHAT: Normalizes raw visual metadata into a frozen canonical record with trimmed strings.
 * WHY:  Guarantees consistent shapes whether loaded from legacy project_state.json files
 *       (where visuals is undefined) or edited via the Visuals column UI.
 *
 * @param {Readonly<Record<string, any>>|null|undefined} raw_visuals_record
 * @returns {Readonly<{ location: string, image_path: string, visual_cue: string, camera_note: string }>}
 */
function normalize_visual_metadata_record(raw_visuals_record) {
  const safe_visuals_source =
    raw_visuals_record && typeof raw_visuals_record === "object"
      ? raw_visuals_record
      : {};

  return Object.freeze({
    location: String(safe_visuals_source.location || "").trim(),
    image_path: String(safe_visuals_source.image_path || "").trim(),
    visual_cue: String(safe_visuals_source.visual_cue || "").trim(),
    camera_note: String(safe_visuals_source.camera_note || "").trim()
  });
}

/**
 * WHAT: Updates a single allowed field on a visual metadata record without mutating the original.
 * WHY:  Preserves immutability across editor state updates and avoids accidental shared references.
 *
 * @param {Readonly<Record<string, any>>|null|undefined} existing_visuals_record
 * @param {string} target_field_key
 * @param {string} updated_field_value
 * @returns {Readonly<{ location: string, image_path: string, visual_cue: string, camera_note: string }>}
 */
function update_visual_field_immutably(
  existing_visuals_record,
  target_field_key,
  updated_field_value
) {
  const normalized_existing_visuals = normalize_visual_metadata_record(existing_visuals_record);
  if (!SUPPORTED_VISUAL_FIELD_KEYS.includes(target_field_key)) {
    return normalized_existing_visuals;
  }

  return Object.freeze({
    ...normalized_existing_visuals,
    [target_field_key]: String(updated_field_value || "").trim()
  });
}

/**
 * WHAT: Resolves the effective visual cue values for a screenplay line by inheriting
 *       missing fields from the active scene's default visual metadata.
 * WHY:  Directors define the setting, establishing image, and base shot once per scene,
 *       and only override specific lines when the visual changes.
 *
 * @param {Readonly<Record<string, any>>|null|undefined} scene_visuals_record
 * @param {Readonly<Record<string, any>>|null|undefined} line_visuals_record
 * @returns {Readonly<Object>}
 */
function resolve_effective_line_visuals(scene_visuals_record, line_visuals_record) {
  const normalized_scene_visuals = normalize_visual_metadata_record(scene_visuals_record);
  const normalized_line_visuals = normalize_visual_metadata_record(line_visuals_record);

  const effective_image_path = normalized_line_visuals.image_path || normalized_scene_visuals.image_path;
  const image_source = normalized_line_visuals.image_path
    ? "line"
    : (normalized_scene_visuals.image_path ? "scene" : "none");

  const effective_visual_cue = normalized_line_visuals.visual_cue || normalized_scene_visuals.visual_cue;
  const visual_cue_source = normalized_line_visuals.visual_cue
    ? "line"
    : (normalized_scene_visuals.visual_cue ? "scene" : "none");

  const effective_camera_note = normalized_line_visuals.camera_note || normalized_scene_visuals.camera_note;
  const camera_note_source = normalized_line_visuals.camera_note
    ? "line"
    : (normalized_scene_visuals.camera_note ? "scene" : "none");

  const has_line_override = Boolean(
    normalized_line_visuals.image_path ||
    normalized_line_visuals.visual_cue ||
    normalized_line_visuals.camera_note
  );

  return Object.freeze({
    scene_location: normalized_scene_visuals.location,
    effective_image_path,
    image_source,
    effective_visual_cue,
    visual_cue_source,
    effective_camera_note,
    camera_note_source,
    has_line_override
  });
}

/**
 * WHAT: Converts a local filesystem image path or URL into a safe renderer preview URL.
 * WHY:  Routes local disk paths through the registered `peaksaudio://` protocol so Electron
 *       can render PNG/JPG/WebP previews reliably without relaxing `file://` security policies.
 *
 * @param {string} raw_image_path
 * @returns {string}
 */
function format_local_image_preview_url(raw_image_path) {
  const trimmed_image_path = String(raw_image_path || "").trim();
  if (!trimmed_image_path) {
    return "";
  }

  if (/^(https?:\/\/|data:image\/|peaksaudio:\/\/|file:\/\/)/i.test(trimmed_image_path)) {
    return trimmed_image_path;
  }

  // WHAT: Normalizing Windows backslashes and URI-encoding path segments while preserving drive colons.
  // WHY:  Prevents spaces, `#`, or `?` in folder/image names from breaking `<img src>` URLs.
  const slash_normalized_path = trimmed_image_path.replace(/\\/g, "/");
  const encoded_path_segments = slash_normalized_path
    .split("/")
    .map((path_segment, segment_index) => {
      if (segment_index === 0 && /^[a-zA-Z]:$/.test(path_segment)) {
        return path_segment;
      }
      return encodeURIComponent(path_segment);
    })
    .join("/");

  return encoded_path_segments.startsWith("/")
    ? `peaksaudio://${encoded_path_segments}`
    : `peaksaudio:///${encoded_path_segments}`;
}

/**
 * WHAT: Computes the CSS `grid-template-columns` value for visible Script Editor panes.
 * WHY:  Keeps pane proportions balanced across all combinations of Raw, Screenplay,
 *       Line Inspector, and the toggleable Visuals column.
 *
 * @param {Readonly<{ show_raw: boolean, show_screenplay: boolean, show_inspector: boolean, show_visuals: boolean }>} column_visibility_flags
 * @returns {string}
 */
function compute_editor_grid_template_columns(column_visibility_flags) {
  const safe_visibility_flags = column_visibility_flags || {};
  const visible_column_tracks = [];

  if (safe_visibility_flags.show_raw) visible_column_tracks.push("0.85fr");
  if (safe_visibility_flags.show_screenplay) visible_column_tracks.push("1.05fr");
  if (safe_visibility_flags.show_inspector) visible_column_tracks.push("1.15fr");
  if (safe_visibility_flags.show_visuals) visible_column_tracks.push("0.95fr");

  return visible_column_tracks.length > 0 ? visible_column_tracks.join(" ") : "1fr";
}

/**
 * WHAT: Builds a flat, resolved storyboard manifest across all scenes and screenplay lines.
 * WHY:  Gives video editors and batch image pipelines a single table combining resolved
 *       Scene-to-Line image paths, visual prompts, camera notes, speakers, and audio paths.
 *
 * @param {Readonly<Object>} project_state_object
 * @returns {ReadonlyArray<Readonly<Object>>}
 */
function build_storyboard_manifest_rows(project_state_object) {
  if (!project_state_object || typeof project_state_object !== "object") {
    return Object.freeze([]);
  }

  const active_chapter_id = project_state_object.active_chapter_id;
  const chapters_list = Array.isArray(project_state_object.chapters) && project_state_object.chapters.length > 0
    ? project_state_object.chapters
    : [{
        chapter_id: "default",
        title: project_state_object.projectName || "Scene 1",
        visuals: project_state_object.sceneVisuals || {},
        scriptSegments: project_state_object.scriptSegments || []
      }];

  const resolved_manifest_rows = [];

  for (let chapter_index = 0; chapter_index < chapters_list.length; chapter_index++) {
    const chapter_record = chapters_list[chapter_index];
    const chapter_segments =
      chapter_record.chapter_id === active_chapter_id && Array.isArray(project_state_object.scriptSegments)
        ? project_state_object.scriptSegments
        : (Array.isArray(chapter_record.scriptSegments) ? chapter_record.scriptSegments : []);

    for (let segment_index = 0; segment_index < chapter_segments.length; segment_index++) {
      const segment_record = chapter_segments[segment_index] || {};
      const resolved_visuals = resolve_effective_line_visuals(chapter_record.visuals, segment_record.visuals);
      const segment_word_count = String(segment_record.text || "").trim().split(/\s+/).filter(Boolean).length;
      const estimated_duration_seconds = segment_word_count > 0
        ? Math.max(1.0, Math.round(((segment_word_count / 2.05) + 0.35) * 10) / 10)
        : 0;

      resolved_manifest_rows.push(
        Object.freeze({
          scene_number: chapter_index + 1,
          scene_id: String(chapter_record.chapter_id || `scene_${chapter_index + 1}`),
          scene_title: String(chapter_record.title || `Scene ${chapter_index + 1}`),
          line_index: segment_record.index_position !== undefined ? segment_record.index_position : segment_index,
          speaker: String(segment_record.speaker || "Narrator"),
          text: String(segment_record.text || ""),
          audio_path: String(segment_record.audioPath || ""),
          estimated_duration_seconds,
          location: resolved_visuals.scene_location,
          image_path: resolved_visuals.effective_image_path,
          image_source: resolved_visuals.image_source,
          visual_cue: resolved_visuals.effective_visual_cue,
          visual_cue_source: resolved_visuals.visual_cue_source,
          camera_note: resolved_visuals.effective_camera_note,
          camera_note_source: resolved_visuals.camera_note_source
        })
      );
    }
  }

  return Object.freeze(resolved_manifest_rows);
}

/**
 * WHAT: Escapes a single cell value according to RFC 4180 CSV rules.
 * WHY:  Prevents commas, quotes, or newlines inside prompts and dialogue from corrupting CSV exports.
 *
 * @param {any} raw_cell_value
 * @returns {string}
 */
function escape_csv_cell_value(raw_cell_value) {
  const stringified_value = String(raw_cell_value ?? "");
  if (/[",\r\n]/.test(stringified_value)) {
    return `"${stringified_value.replace(/"/g, '""')}"`;
  }
  return stringified_value;
}

/**
 * WHAT: Serializes resolved storyboard manifest rows into a CSV document string.
 * WHY:  Lets directors import shot lists and image prompts directly into spreadsheets or video tools.
 *
 * @param {ReadonlyArray<Readonly<Object>>} manifest_rows
 * @returns {string}
 */
function serialize_storyboard_manifest_to_csv(manifest_rows) {
  const csv_column_headers = [
    "scene_number",
    "scene_id",
    "scene_title",
    "line_index",
    "speaker",
    "text",
    "audio_path",
    "estimated_duration_seconds",
    "location",
    "image_path",
    "image_source",
    "visual_cue",
    "visual_cue_source",
    "camera_note",
    "camera_note_source"
  ];
  const safe_rows = Array.isArray(manifest_rows) ? manifest_rows : [];
  const serialized_lines = [csv_column_headers.join(",")];

  for (const manifest_row of safe_rows) {
    serialized_lines.push(
      csv_column_headers.map((column_key) => escape_csv_cell_value(manifest_row[column_key])).join(",")
    );
  }
  return serialized_lines.join("\n") + "\n";
}

/**
 * WHAT: Extracts dynamic, reusable visual prompt chips from the characters present in a scene.
 * WHY:  Hydrates the Visuals column directly from cast metadata (physical_appearance,
 *       current_attire, key_objects from visual_extraction_prompt.txt) so directors
 *       don't have to retype character appearance details on every scene or line.
 *
 * @param {Readonly<Object>} project_state_object
 * @param {ReadonlyArray<Readonly<Object>>} active_scene_segments
 * @returns {ReadonlyArray<Readonly<{ label: string, text: string, character_name: string }>>}
 */
function build_scene_visual_prompt_chips(project_state_object, active_scene_segments = []) {
  if (!project_state_object || typeof project_state_object !== "object") {
    return Object.freeze([]);
  }
  const voice_mapping =
    project_state_object.voiceMapping && typeof project_state_object.voiceMapping === "object"
      ? project_state_object.voiceMapping
      : {};

  const scene_speaker_names = new Set();
  for (const segment_item of Array.isArray(active_scene_segments) ? active_scene_segments : []) {
    const trimmed_speaker = String((segment_item && segment_item.speaker) || "").trim();
    if (trimmed_speaker && trimmed_speaker.toLowerCase() !== "narrator") {
      scene_speaker_names.add(trimmed_speaker);
    }
  }

  const candidate_character_names = scene_speaker_names.size > 0
    ? [...scene_speaker_names]
    : Object.keys(voice_mapping).filter((name) => name.toLowerCase() !== "narrator");

  const extracted_chips = [];
  const seen_chip_texts = new Set();

  const add_chip_if_unique = (character_name, chip_label, raw_text) => {
    const trimmed_text = String(raw_text || "").trim();
    const dedupe_key = `${character_name.toLowerCase()}::${trimmed_text.toLowerCase()}`;
    if (!trimmed_text || seen_chip_texts.has(dedupe_key)) {
      return;
    }
    seen_chip_texts.add(dedupe_key);
    extracted_chips.push(Object.freeze({
      label: chip_label,
      text: trimmed_text,
      character_name
    }));
  };

  for (const character_name of candidate_character_names) {
    const matched_key = Object.keys(voice_mapping).find(
      (key) => key.trim().toLowerCase() === character_name.toLowerCase()
    );
    const profile = matched_key ? voice_mapping[matched_key] : null;
    if (!profile || typeof profile !== "object") continue;

    if (profile.physical_appearance) {
      add_chip_if_unique(character_name, `${character_name}: appearance`, `${character_name} (${profile.physical_appearance})`);
    }
    if (profile.current_attire) {
      add_chip_if_unique(character_name, `${character_name}: attire`, `${character_name} wearing ${profile.current_attire}`);
    }
    if (Array.isArray(profile.key_objects)) {
      for (const object_item of profile.key_objects) {
        if (object_item) {
          add_chip_if_unique(character_name, `${character_name}: ${object_item}`, String(object_item));
        }
      }
    }
  }

  return Object.freeze(extracted_chips);
}

/**
 * WHAT: Appends a visual prompt snippet to an existing prompt string without duplicating it.
 * WHY:  Makes clicking dynamic character visual chips strictly idempotent.
 *
 * @param {string} existing_prompt_text
 * @param {string} snippet_to_append
 * @returns {string}
 */
function append_visual_prompt_snippet_idempotently(existing_prompt_text, snippet_to_append) {
  const trimmed_existing = String(existing_prompt_text || "").trim();
  const trimmed_snippet = String(snippet_to_append || "").trim();
  if (!trimmed_snippet) {
    return trimmed_existing;
  }
  if (trimmed_existing.toLowerCase().includes(trimmed_snippet.toLowerCase())) {
    return trimmed_existing;
  }
  return trimmed_existing ? `${trimmed_existing}, ${trimmed_snippet}` : trimmed_snippet;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    SUPPORTED_VISUAL_FIELD_KEYS,
    normalize_visual_metadata_record,
    update_visual_field_immutably,
    resolve_effective_line_visuals,
    format_local_image_preview_url,
    compute_editor_grid_template_columns,
    build_storyboard_manifest_rows,
    serialize_storyboard_manifest_to_csv,
    build_scene_visual_prompt_chips,
    append_visual_prompt_snippet_idempotently
  };
}

if (typeof window !== "undefined") {
  window.EditorVisualsPure = {
    SUPPORTED_VISUAL_FIELD_KEYS,
    normalize_visual_metadata_record,
    update_visual_field_immutably,
    resolve_effective_line_visuals,
    format_local_image_preview_url,
    compute_editor_grid_template_columns,
    build_storyboard_manifest_rows,
    serialize_storyboard_manifest_to_csv,
    build_scene_visual_prompt_chips,
    append_visual_prompt_snippet_idempotently
  };
}
