// =========================================================================
// PURE FUNCTIONAL AUDIO CONTENT-HASH CACHING SERVICE
// =========================================================================
// WHAT: Generates deterministic SHA-256 content hashes from take rendering parameters
//       (text, speaker, voice ID/preset, seed, workflow type, emotion, directorial instruction)
//       and provides pure cache lookup and storage functions.
// WHY: Prevents redundant, expensive ComfyUI synthesis runs when tweaking individual lines,
//      allowing unchanged audio takes across the manuscript to be restored instantly.

const crypto = require("crypto");
const path_library = require("path");
const filesystem_library = require("fs");

/**
 * WHAT: Generates a deterministic SHA-256 fingerprint for a specific audio synthesis task.
 * WHY: Any change to the dialogue text, voice preset, seed, emotional delivery, acting instruction,
 *      line subtext/intent, pacing silences, breath injection, or phonetic overrides
 *      must produce a different hash, while identical parameters produce an identical hash.
 * 
 * @param {Readonly<Object>} task_parameters - The synthesis parameters.
 * @returns {string} 16-character hexadecimal content hash fingerprint.
 */
function compute_take_content_hash(task_parameters) {
  const normalized_text_content = (task_parameters.text || "").trim().toLowerCase();
  const normalized_speaker_name = (task_parameters.speaker || "").trim().toLowerCase();
  const normalized_voice_identifier = (task_parameters.voice || "").trim().toLowerCase();
  const normalized_seed_value = String(task_parameters.seed || "default");
  const normalized_workflow_type = (task_parameters.workflowType || "inherit").trim().toLowerCase();
  const normalized_emotion_label = (task_parameters.emotion || "neutral").trim().toLowerCase();
  const normalized_instruction_text = (task_parameters.instruction || "").trim().toLowerCase();
  const normalized_speed_ratio = String(task_parameters.speed || "1.0");
  const normalized_pitch_level = (task_parameters.pitch || "medium").trim().toLowerCase();
  const normalized_volume_level = (task_parameters.volume || "medium").trim().toLowerCase();
  const normalized_intensity_band = String(task_parameters.intensity_band || task_parameters.band || "");
  const normalized_expression_axis = (task_parameters.expression_axis || task_parameters.expression || "").trim().toLowerCase();
  const normalized_intent_text = (task_parameters.intent || "").trim().toLowerCase();
  const normalized_pre_pause = String(task_parameters.pre_pause_ms ?? "");
  const normalized_post_pause = String(task_parameters.post_pause_ms ?? "");
  const normalized_inject_breath = String(task_parameters.inject_breath ?? "");
  const normalized_energy_level = String(task_parameters.energy ?? "");
  const normalized_phonetics = task_parameters.phonetic_overrides && typeof task_parameters.phonetic_overrides === "object"
    ? Object.keys(task_parameters.phonetic_overrides)
        .sort()
        .map((key_string) => `${key_string.toLowerCase()}:${String(task_parameters.phonetic_overrides[key_string]).toLowerCase()}`)
        .join(";")
    : "";
  const normalized_director_note = (task_parameters.director_note || "").trim().toLowerCase();
  const normalized_anchor_path = (task_parameters.anchor_path || "").trim().toLowerCase();
  const normalized_pipeline_rev = (task_parameters.pipeline_rev || "").trim().toLowerCase();
  const normalized_is_whisper = task_parameters.is_whisper ? "1" : "";
  const normalized_auk08_emotion = (task_parameters.auk08_emotion || "").trim().toLowerCase();
  const normalized_is_narrator = task_parameters.is_narrator ? "1" : "";
  const normalized_generation_seconds =
    typeof task_parameters.gen_seconds === "number" && task_parameters.gen_seconds > 0
      ? String(task_parameters.gen_seconds)
      : "";

  // WHAT: Appending optional directorial, anchor, and AuK Pass 2 parameters only when non-empty.
  // WHY:  Prevents stale cache hits when toggling whisper, AuK emotion, narrator flag, or manual
  //       duration while keeping legacy cache hashes 100% identical when those fields are unset.
  const optional_extension_fields = [
    normalized_director_note,
    normalized_anchor_path,
    normalized_pipeline_rev,
    normalized_is_whisper,
    normalized_auk08_emotion,
    normalized_is_narrator,
    normalized_generation_seconds
  ];
  const extra_suffix = optional_extension_fields.some(Boolean)
    ? `|${optional_extension_fields.join("|")}`
    : "";

  const canonical_payload_representation = [
    normalized_text_content,
    normalized_speaker_name,
    normalized_voice_identifier,
    normalized_seed_value,
    normalized_workflow_type,
    normalized_emotion_label,
    normalized_instruction_text,
    normalized_speed_ratio,
    normalized_pitch_level,
    normalized_volume_level,
    normalized_intensity_band,
    normalized_expression_axis,
    normalized_intent_text,
    normalized_pre_pause,
    normalized_post_pause,
    normalized_inject_breath,
    normalized_energy_level,
    normalized_phonetics
  ].join("|") + extra_suffix;

  return crypto
    .createHash("sha256")
    .update(canonical_payload_representation, "utf-8")
    .digest("hex")
    .substring(0, 16);
}

/**
 * WHAT: Resolves the canonical cache folder path for a project.
 * WHY: Centralizes cached takes under `<workspace>/<project>/audio/cache`.
 * 
 * @param {string} workspace_directory_path 
 * @param {string} project_name 
 * @returns {string} Absolute path to the cache directory.
 */
function resolve_audio_cache_directory_path(workspace_directory_path, project_name) {
  return path_library.join(workspace_directory_path, project_name, "audio", "cache");
}

/**
 * WHAT: Locates an existing cached audio file by its content hash.
 * WHY: Checks for `.wav` or `.mp3` matches in the project's audio cache directory.
 * 
 * @param {string} cache_directory_path 
 * @param {string} content_hash_string 
 * @returns {string|null} Absolute path to cached audio file if found, otherwise null.
 */
function find_cached_audio_take_file_path(cache_directory_path, content_hash_string) {
  if (!filesystem_library.existsSync(cache_directory_path)) {
    return null;
  }

  const supported_audio_extensions = [".wav", ".mp3", ".flac"];
  for (let extension_index = 0; extension_index < supported_audio_extensions.length; extension_index++) {
    const candidate_cached_file_path = path_library.join(
      cache_directory_path,
      `${content_hash_string}${supported_audio_extensions[extension_index]}`
    );
    if (filesystem_library.existsSync(candidate_cached_file_path)) {
      return candidate_cached_file_path;
    }
  }

  return null;
}

/**
 * WHAT: Stores a completed synthesized audio file into the project cache directory.
 * WHY: Enables instant future hits when the same text and settings are requested.
 * 
 * @param {string} cache_directory_path 
 * @param {string} content_hash_string 
 * @param {string} source_audio_file_path 
 * @returns {string|null} Destination path in cache, or null on failure.
 */
function store_audio_take_in_cache(cache_directory_path, content_hash_string, source_audio_file_path) {
  try {
    if (!filesystem_library.existsSync(source_audio_file_path)) {
      return null;
    }

    if (!filesystem_library.existsSync(cache_directory_path)) {
      filesystem_library.mkdirSync(cache_directory_path, { recursive: true });
    }

    const file_extension_suffix = path_library.extname(source_audio_file_path) || ".wav";
    const destination_cached_file_path = path_library.join(
      cache_directory_path,
      `${content_hash_string}${file_extension_suffix}`
    );

    filesystem_library.copyFileSync(source_audio_file_path, destination_cached_file_path);
    return destination_cached_file_path;
  } catch (cache_storage_exception) {
    console.error("Failed to store audio take in cache:", cache_storage_exception);
    return null;
  }
}

module.exports = {
  compute_take_content_hash,
  resolve_audio_cache_directory_path,
  find_cached_audio_take_file_path,
  store_audio_take_in_cache
};

