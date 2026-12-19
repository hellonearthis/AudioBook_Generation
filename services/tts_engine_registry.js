// =========================================================================
// PURE DATA-DRIVEN TTS ENGINE REGISTRY
// =========================================================================
// WHAT: Single source of truth defining every supported ComfyUI TTS engine's
//       metadata, workflow template filename, model family, save node, aliases,
//       and deterministic routing resolution rules.
// WHY:  Replaces duplicated if/else routing chains across audio_queue_service.js
//       and editor_card_templates.js. Adding a new engine becomes a single
//       registry entry rather than editing multiple branching code paths.

const TTS_ENGINE_REGISTRY = Object.freeze({
  auk_voice_clone: Object.freeze({
    id: "auk_voice_clone",
    family: "auk",
    label: "AuK-02 Voice Clone",
    workflow_filename: "AuK-02-Voice-Clone_api.json",
    save_node_id: "5",
    requires_reference_audio: true,
    supports_pass2_edits: true,
    inline_tags_native: false,
    clone_upgrade_target: null
  }),
  auk_instruct_tts: Object.freeze({
    id: "auk_instruct_tts",
    family: "auk",
    label: "AuK-01 Instruct-TTS",
    workflow_filename: "AuK-01-Instruct-TTS_api.json",
    save_node_id: "4",
    requires_reference_audio: false,
    supports_pass2_edits: false,
    inline_tags_native: false,
    clone_upgrade_target: "auk_voice_clone"
  }),
  drama3_voice_clone: Object.freeze({
    id: "drama3_voice_clone",
    family: "drama3",
    label: "Drama 3 Voice Clone",
    workflow_filename: "drama3_voice_clone_api.json",
    save_node_id: "8",
    requires_reference_audio: true,
    supports_pass2_edits: false,
    inline_tags_native: true,
    clone_upgrade_target: null
  }),
  drama3_tts: Object.freeze({
    id: "drama3_tts",
    family: "drama3",
    label: "Drama 3 TTS",
    workflow_filename: "drama3_text_to_speech_api.json",
    save_node_id: "6",
    requires_reference_audio: false,
    supports_pass2_edits: false,
    inline_tags_native: true,
    clone_upgrade_target: "drama3_voice_clone"
  })
});

const TTS_ENGINE_ALIAS_MAP = Object.freeze({
  auk_voice_clone: "auk_voice_clone",
  auk_clone: "auk_voice_clone",
  clone: "auk_voice_clone",
  auk_instruct_tts: "auk_instruct_tts",
  auk_instruct: "auk_instruct_tts",
  drama3_voice_clone: "drama3_voice_clone",
  drama3_clone: "drama3_voice_clone",
  drama3_tts: "drama3_tts",
  drama3_text_to_speech: "drama3_tts",
  drama3_design: "drama3_tts"
});

const LEGACY_INHERIT_WORKFLOW_ALIASES = new Set(["inherit", "custom", "design", "seed", ""]);

/**
 * WHAT: Checks whether either a segment override or character profile supplies reference audio.
 * WHY:  Centralizes reference-detection priority so the Card Back Inspector and backend queue
 *       agree on when to auto-upgrade text-only workflows to voice cloning.
 *
 * @param {Readonly<Object>} cell_override_mapping
 * @param {Readonly<Object>} character_profile_mapping
 * @param {Readonly<Object>} [segment_render_block]
 * @returns {boolean}
 */
function has_reference_or_anchor_audio(
  cell_override_mapping = {},
  character_profile_mapping = {},
  segment_render_block = {}
) {
  return Boolean(
    (cell_override_mapping && (cell_override_mapping.referenceAudioPath || cell_override_mapping.reference_audio_path)) ||
    (segment_render_block && segment_render_block.reference_audio) ||
    (character_profile_mapping && (
      character_profile_mapping.anchorFilePath ||
      character_profile_mapping.referenceAudioPath ||
      character_profile_mapping.reference_audio_path ||
      (character_profile_mapping.voice && character_profile_mapping.voice.reference_audio)
    ))
  );
}

/**
 * WHAT: Resolves the canonical TTS engine descriptor from segment override + character profile.
 * WHY:  Guarantees deterministic, identical routing in both backend synthesis and frontend previews.
 *
 * @param {Readonly<Object>} cell_override_mapping
 * @param {Readonly<Object>} character_profile_mapping
 * @param {Readonly<Object>} [segment_render_block]
 * @returns {Readonly<Object>} Canonical entry from TTS_ENGINE_REGISTRY.
 */
function resolve_active_tts_engine_route(
  cell_override_mapping = {},
  character_profile_mapping = {},
  segment_render_block = {}
) {
  const safe_override = cell_override_mapping || {};
  const safe_profile = character_profile_mapping || {};
  const has_reference_audio = has_reference_or_anchor_audio(safe_override, safe_profile, segment_render_block);

  const raw_override_type = String(safe_override.workflowType || "inherit").trim().toLowerCase();
  const is_explicit_override = !LEGACY_INHERIT_WORKFLOW_ALIASES.has(raw_override_type);

  if (is_explicit_override) {
    if (raw_override_type === "drama3") {
      return TTS_ENGINE_REGISTRY[has_reference_audio ? "drama3_voice_clone" : "drama3_tts"];
    }
    const mapped_override_id = TTS_ENGINE_ALIAS_MAP[raw_override_type];
    if (mapped_override_id) {
      return TTS_ENGINE_REGISTRY[mapped_override_id];
    }
  }

  const raw_profile_type = String(safe_profile.workflowType || safe_profile.synthesisMode || "").trim().toLowerCase();
  const mapped_profile_id = TTS_ENGINE_ALIAS_MAP[raw_profile_type];

  if (mapped_profile_id) {
    const profile_engine_entry = TTS_ENGINE_REGISTRY[mapped_profile_id];
    if (has_reference_audio && profile_engine_entry.clone_upgrade_target) {
      return TTS_ENGINE_REGISTRY[profile_engine_entry.clone_upgrade_target];
    }
    return profile_engine_entry;
  }

  return TTS_ENGINE_REGISTRY[has_reference_audio ? "auk_voice_clone" : "auk_instruct_tts"];
}

/**
 * WHAT: Looks up the model family ("auk" | "drama3" | "qwen") for any engine ID or alias.
 * WHY:  Powers VRAM eviction on model family switches without string prefix assumptions.
 *
 * @param {string} workflow_type_identifier
 * @returns {"auk" | "drama3" | "qwen"}
 */
function resolve_tts_engine_family(workflow_type_identifier) {
  const normalized_identifier = String(workflow_type_identifier || "").trim().toLowerCase();
  const mapped_engine_id = TTS_ENGINE_ALIAS_MAP[normalized_identifier];
  if (mapped_engine_id && TTS_ENGINE_REGISTRY[mapped_engine_id]) {
    return TTS_ENGINE_REGISTRY[mapped_engine_id].family;
  }
  if (normalized_identifier.startsWith("drama3")) return "drama3";
  if (normalized_identifier.startsWith("qwen")) return "qwen";
  return "auk";
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    TTS_ENGINE_REGISTRY,
    TTS_ENGINE_ALIAS_MAP,
    has_reference_or_anchor_audio,
    resolve_active_tts_engine_route,
    resolve_tts_engine_family
  };
}

if (typeof window !== "undefined") {
  window.TtsEngineRegistry = {
    TTS_ENGINE_REGISTRY,
    TTS_ENGINE_ALIAS_MAP,
    has_reference_or_anchor_audio,
    resolve_active_tts_engine_route,
    resolve_tts_engine_family
  };
}
