// =========================================================================
// SEQUENTIAL GENERATION QUEUE & COMFYUI INTEGRATION SERVICE
// =========================================================================
// WHAT: Manages the sequential background audio generation queue, dynamic ComfyUI workflow
//       parameter injection (Qwen3-TTS, AuK, Custom Voice), anchor baking, custom voice saving,
//       and character reference audio discovery.
// WHY: Protects hardware allocations by enforcing single-thread GPU task execution,
//      preventing CUDA out-of-memory crashes while keeping the UI responsive.

const path_library = require("path");
const filesystem_library = require("fs");
const http_client_library = require("http");
const crypto = require("crypto");
const os_library = require("os");
const child_process_library = require("child_process");
const ffmpeg = require("fluent-ffmpeg");
const ffmpegStatic = require("ffmpeg-static");
ffmpeg.setFfmpegPath(ffmpegStatic);

const { get_resolved_configuration } = require("./config_service");
const {
  release_comfyui_vram,
  ensure_comfyui_ready,
  ensure_llama_vram_released
} = require("./service_health_service");

const {
  dispatch_http_post_request
} = require("./ai_pipeline_service");

const {
  compute_take_content_hash,
  resolve_audio_cache_directory_path,
  find_cached_audio_take_file_path,
  store_audio_take_in_cache
} = require("./audio_cache_service");

const {
  apply_pronunciation_lexicon,
  compile_lexicon_rules,
  load_project_lexicon_from_disk
} = require("./pronunciation_lexicon_service");

const {
  compile_auk_emotional_instruction,
  build_auk_clone_instruction,
  resolve_emotional_intensity_band
} = require("./emotional_arc_service");

const {
  build_accent_tuned_voice_profile
} = require("./accent_tuning_service");

const {
  compute_speech_duration_seconds,
  compute_adaptive_poll_interval_ms
} = require("./audio_duration_estimator");

const {
  format_natural_auk_voice_description,
  transform_simple_emotion_label_into_rich_description_string,
  assemble_directorial_speech_prompt_blocks,
  extract_and_translate_paralinguistic_cues
} = require("./audio_prompt_formatter");

let audio_generation_task_queue = [];
let audio_generation_queue_is_processing = false;
let cached_comfyui_base_directory_path = null;
let last_known_comfyui_endpoint_url = "http://127.0.0.1:8188";
let last_executed_workflow_family = null;
let consecutive_drama3_generation_count = 0;
const DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD = 5;

/**
 * WHAT: Identifies the underlying model family of a workflow type identifier.
 * WHY: Drama 3, AuK, and Qwen utilize distinct model memory layouts; detecting transitions allows targeted VRAM eviction.
 * 
 * @param {string} workflow_type - The workflow identifier string (e.g. "drama3_voice_clone", "auk_instruct_tts").
 * @returns {"drama3" | "auk" | "qwen"} The corresponding workflow family.
 */
function get_workflow_family(workflow_type) {
  if (!workflow_type || typeof workflow_type !== "string") {
    return "auk";
  }
  const normalized_type = workflow_type.toLowerCase();
  if (normalized_type.startsWith("drama3")) {
    return "drama3";
  }
  if (normalized_type.startsWith("qwen")) {
    return "qwen";
  }
  return "auk";
}

// WHAT: In-memory cache for parsed ComfyUI workflow JSON structures.
// WHY: Eliminates synchronous disk reads (fs.readFileSync) and JSON.parse overhead
//      on every single take rendered in the background queue.
const WORKFLOW_JSON_CACHE = new Map();

/**
 * WHAT: Loads and caches a ComfyUI workflow template JSON from disk.
 * WHY: Returns a fresh deep clone via structuredClone with zero filesystem I/O.
 * 
 * @param {string} workflow_template_absolute_path 
 * @returns {Record<string, any>} Cloned workflow payload object.
 */
function get_cloned_workflow_template(workflow_template_absolute_path) {
  if (!WORKFLOW_JSON_CACHE.has(workflow_template_absolute_path)) {
    if (!filesystem_library.existsSync(workflow_template_absolute_path)) {
      throw new Error(`ComfyUI workflow API template not found at: ${workflow_template_absolute_path}`);
    }
    const raw_file_content = filesystem_library.readFileSync(workflow_template_absolute_path, "utf-8");
    const parsed_payload = JSON.parse(raw_file_content);
    WORKFLOW_JSON_CACHE.set(workflow_template_absolute_path, parsed_payload);
  }
  return structuredClone(WORKFLOW_JSON_CACHE.get(workflow_template_absolute_path));
}

// WHAT: In-memory cache for compiled project pronunciation lexicon rules.
// WHY: Prevents reading and compiling lexicon rules on every single line in a queue batch,
//      while automatically invalidating whenever lexicon.json or project_state.json updates.
let cached_project_lexicon_path = null;
let cached_compiled_lexicon_rules = null;
let cached_lexicon_mtime_ms = 0;

function get_compiled_project_lexicon(project_root_directory_path) {
  const lexicon_file_path = path_library.join(project_root_directory_path, "lexicon.json");
  const project_state_file_path = path_library.join(project_root_directory_path, "project_state.json");

  let current_mtime_ms = 0;
  if (filesystem_library.existsSync(lexicon_file_path)) {
    try { current_mtime_ms = Math.max(current_mtime_ms, filesystem_library.statSync(lexicon_file_path).mtimeMs); } catch (_) {}
  }
  if (filesystem_library.existsSync(project_state_file_path)) {
    try { current_mtime_ms = Math.max(current_mtime_ms, filesystem_library.statSync(project_state_file_path).mtimeMs); } catch (_) {}
  }

  if (cached_project_lexicon_path === lexicon_file_path && cached_compiled_lexicon_rules !== null && cached_lexicon_mtime_ms === current_mtime_ms) {
    return cached_compiled_lexicon_rules;
  }

  const loaded_entries = load_project_lexicon_from_disk(project_root_directory_path);
  cached_compiled_lexicon_rules = compile_lexicon_rules(loaded_entries);
  cached_project_lexicon_path = lexicon_file_path;
  cached_lexicon_mtime_ms = current_mtime_ms;
  return cached_compiled_lexicon_rules;
}

/**
 * WHAT: Applies micro-pacing silence padding and EBU R128 loudness normalization via FFmpeg.
 * WHY: Standardizes volume levels across all characters (-19 LUFS default) and ensures realistic sentence boundaries and breath room.
 * 
 * @param {string} input_audio_path - Source audio path from ComfyUI output.
 * @param {string} output_audio_path - Destination audio path.
 * @param {number} pre_pause_ms - Milliseconds of silence to prepend.
 * @param {number} post_pause_ms - Milliseconds of silence to append.
 * @param {number} target_lufs - Target integrated loudness (-19 LUFS standard).
 * @returns {Promise<void>}
 */
async function apply_audio_pacing_padding(input_audio_path, output_audio_path, pre_pause_ms, post_pause_ms, target_lufs = -19) {
  const audio_filters = [];
  if (pre_pause_ms > 0) {
    audio_filters.push(`adelay=${pre_pause_ms}:all=1`);
  }
  if (post_pause_ms > 0) {
    audio_filters.push(`apad=pad_dur=${(post_pause_ms / 1000).toFixed(3)}`);
  }
  if (typeof target_lufs === "number" && target_lufs < 0) {
    audio_filters.push(`loudnorm=I=${target_lufs}:TP=-1.5:LRA=11`);
  }

  if (audio_filters.length === 0) {
    filesystem_library.copyFileSync(input_audio_path, output_audio_path);
    return;
  }

  const temporary_pacing_output_path = `${output_audio_path}.pacing_${Date.now()}.tmp`;
  try {
    await new Promise((resolve, reject) => {
      ffmpeg(input_audio_path)
        .audioFilters(audio_filters)
        .output(temporary_pacing_output_path)
        .on("end", () => resolve())
        .on("error", (filter_error) => reject(filter_error))
        .run();
    });

    if (filesystem_library.existsSync(output_audio_path)) {
      filesystem_library.unlinkSync(output_audio_path);
    }
    filesystem_library.renameSync(temporary_pacing_output_path, output_audio_path);
  } catch (pacing_error) {
    console.warn(`[Audio Pacing] Failed to apply silence padding (${pre_pause_ms}ms pre / ${post_pause_ms}ms post):`, pacing_error.message);
    if (filesystem_library.existsSync(temporary_pacing_output_path)) {
      try { filesystem_library.unlinkSync(temporary_pacing_output_path); } catch (_) {}
    }
    filesystem_library.copyFileSync(input_audio_path, output_audio_path);
  }
}

// WHAT: Persists pending audio queue tasks to `<project>/audio/queue_state.json`.
// WHY: Ensures crash-safe, resumable background generation across system restarts.
function persist_queue_state_to_disk(workspace_directory_path, project_name, queue_items) {
  try {
    if (!workspace_directory_path || !project_name) return;
    const queue_file_path = path_library.join(workspace_directory_path, project_name, "audio", "queue_state.json");
    const parent_dir = path_library.dirname(queue_file_path);
    if (!filesystem_library.existsSync(parent_dir)) {
      filesystem_library.mkdirSync(parent_dir, { recursive: true });
    }
    filesystem_library.writeFileSync(queue_file_path, JSON.stringify({
      saved_at: Date.now(),
      pending_tasks: queue_items
    }, null, 2), "utf-8");
  } catch (error) {
    console.warn("Failed to persist queue state to disk:", error.message);
  }
}

// WHAT: Loads previously persisted queue tasks from disk.
// WHY: Allows resuming unfinished batch tasks if ComfyUI crashed or user closed the app.
function load_persisted_queue_state(workspace_directory_path, project_name) {
  try {
    const queue_file_path = path_library.join(workspace_directory_path, project_name, "audio", "queue_state.json");
    if (!filesystem_library.existsSync(queue_file_path)) return [];
    const payload = JSON.parse(filesystem_library.readFileSync(queue_file_path, "utf-8"));
    return Array.isArray(payload.pending_tasks) ? payload.pending_tasks : [];
  } catch (error) {
    console.warn("Failed to load persisted queue state from disk:", error.message);
    return [];
  }
}

// WHAT: Resolving the absolute base folder path of the ComfyUI installation.
// WHY: We need to stage cloning reference inputs into ComfyUI's 'input/' directory and retrieve completed takes from its 'output/' directory.
//      We check directories in strict order of user preference and structural availability, returning immediately when a valid directory is found.
function resolve_comfyui_base_directory() {
  if (cached_comfyui_base_directory_path) {
    return cached_comfyui_base_directory_path;
  }

  // WHAT: Loading configuration parameters from config service and user environment.
  const config = get_resolved_configuration();
  const explicit_user_installation_path = config.comfyui_path;
  const user_home = os_library.homedir();
  const shortcut_link_absolute_path = config.comfyui_shortcut_path || path_library.join(user_home, "Desktop", "ComfyUI-EZi output.lnk");
  const primary_discovered_hardcoded_fallback_path = "H:\\comfyui\\ComfyUI-Easy-Install-Windows\\ComfyUI-Easy-Install\\ComfyUI";
  const final_resort_fallback_path = path_library.join(__dirname, "..", "..", "comfyui");

  // WHAT: Prioritizing the user's explicit installation directory.
  if (filesystem_library.existsSync(explicit_user_installation_path)) {
    cached_comfyui_base_directory_path = explicit_user_installation_path;
    return cached_comfyui_base_directory_path;
  }

  // WHAT: Secondary check - resolving the target path from the desktop shortcut link.
  if (filesystem_library.existsSync(shortcut_link_absolute_path)) {
    try {
      const powershell_query_command = `powershell -ExecutionPolicy Bypass -Command "(New-Object -ComObject WScript.Shell).CreateShortcut('${shortcut_link_absolute_path}').TargetPath"`;
      const resolved_shortcut_output_buffer = child_process_library.execSync(powershell_query_command);
      const cleaned_shortcut_target_path = resolved_shortcut_output_buffer.toString().trim();

      if (cleaned_shortcut_target_path) {
        if (cleaned_shortcut_target_path.toLowerCase().endsWith("output")) {
          const extracted_parent_base_directory = path_library.dirname(cleaned_shortcut_target_path);
          if (filesystem_library.existsSync(extracted_parent_base_directory)) {
            cached_comfyui_base_directory_path = extracted_parent_base_directory;
            return cached_comfyui_base_directory_path;
          }
        }

        if (filesystem_library.existsSync(cleaned_shortcut_target_path)) {
          cached_comfyui_base_directory_path = cleaned_shortcut_target_path;
          return cached_comfyui_base_directory_path;
        }
      }
    } catch (shortcut_resolution_exception) {
      console.error("Failed to dynamically resolve ComfyUI shortcut target path:", shortcut_resolution_exception);
    }
  }

  // WHAT: Tertiary check - using the discovered external H-drive fallback path.
  if (filesystem_library.existsSync(primary_discovered_hardcoded_fallback_path)) {
    cached_comfyui_base_directory_path = primary_discovered_hardcoded_fallback_path;
    return cached_comfyui_base_directory_path;
  }

  // WHAT: Ultimate fallback.
  cached_comfyui_base_directory_path = final_resort_fallback_path;
  return cached_comfyui_base_directory_path;
}

// WHAT: Local helper to fetch history from ComfyUI REST interface.
// WHY: Confirms when rendering jobs finish.
function fetch_comfyui_queue_history(comfyui_server_endpoint, target_prompt_id) {
  return new Promise((resolve_callback_function) => {
    http_client_library.get(`${comfyui_server_endpoint}/history/${target_prompt_id}`, (native_http_response) => {
      let response_buffer = "";
      native_http_response.on("data", (chunk) => { response_buffer += chunk; });
      native_http_response.on("end", () => {
        try {
          resolve_callback_function(JSON.parse(response_buffer));
        } catch {
          resolve_callback_function(null);
        }
      });
    }).on("error", () => {
      resolve_callback_function(null);
    });
  });
}

// WHAT: Programmatic Refresh of ComfyUI model directories and object definitions.
// WHY: Ensures new saved voices are immediately recognized by ComfyUI without a manual restart.
async function refresh_comfyui_models(comfyui_api_url) {
  return new Promise((resolve_refresh_promise, reject_refresh_promise) => {
    const serialized_payload = JSON.stringify({ unload_models: true, free_memory: true });
    const comfyui_post_request_handle = http_client_library.request(
      `${comfyui_api_url}/free`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(serialized_payload)
        }
      },
      (comfyui_free_response_stream) => {
        http_client_library.get(`${comfyui_api_url}/object_info`, (comfyui_object_info_response_stream) => {
          resolve_refresh_promise(true);
        }).on('error', reject_refresh_promise);
      }
    );
    comfyui_post_request_handle.on('error', reject_refresh_promise);
    comfyui_post_request_handle.write(serialized_payload);
    comfyui_post_request_handle.end();
  });
}

// WHAT: Core worker function that handles the background synthesis queue sequentially.
// WHY: Protects hardware allocations and maintains precise status updates to the UI.
async function execute_sequential_generation_queue(getMainWindow) {
  function notify_renderer(progress_update_payload) {
    const mainWindow = getMainWindow ? getMainWindow() : null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("audio:generation-status-update", progress_update_payload);
    }
  }

  if (audio_generation_task_queue.length === 0) {
    audio_generation_queue_is_processing = false;
    consecutive_drama3_generation_count = 0;
    last_executed_workflow_family = null;
    await release_comfyui_vram();
    return;
  }

  audio_generation_queue_is_processing = true;
  const current_active_task = audio_generation_task_queue.shift();
  
  const segment_index_position = current_active_task.script_segment_data.index_position;
  const target_file_prefix_label = current_active_task.is_directorial_segment_flag ? "line_directorial" : "line";
  const target_take_number = current_active_task.take_number || 1;

  const take_destination_subfolder_path = path_library.join(
    current_active_task.workspace_directory_path,
    current_active_task.project_name,
    "audio",
    "takes",
    `${target_file_prefix_label}_${segment_index_position}`
  );

  if (!filesystem_library.existsSync(take_destination_subfolder_path)) {
    filesystem_library.mkdirSync(take_destination_subfolder_path, { recursive: true });
  }

  const target_file_extension_suffix = ".mp3";
  let destination_audio_file_path = path_library.join(
    take_destination_subfolder_path,
    `take_${target_take_number}${target_file_extension_suffix}`
  );

  notify_renderer({
    index_position: segment_index_position,
    status: "processing",
    is_directorial: current_active_task.is_directorial_segment_flag ? true : false,
    message: `Synthesizing line for: ${current_active_task.script_segment_data.speaker}...`
  });

  let staged_temporary_reference_audio_absolute_path = null;

  try {
    let comfyui_is_reachable = await new Promise((resolve_ping) => {
      const ping_request = http_client_library.get(`${current_active_task.comfyui_api_url_address}/system_stats`, (http_response_object) => {
        resolve_ping(http_response_object.statusCode === 200);
      }).on('error', () => {
        resolve_ping(false);
      });
      ping_request.setTimeout(2500, () => {
        ping_request.destroy();
        resolve_ping(false);
      });
    });

    if (!comfyui_is_reachable) {
      notify_renderer({
        index_position: segment_index_position,
        status: "processing",
        is_directorial: current_active_task.is_directorial_segment_flag ? true : false,
        message: "Starting ComfyUI on demand for speech synthesis..."
      });
      const comfy_started = await ensure_comfyui_ready(current_active_task.comfyui_api_url_address);
      if (!comfy_started) {
        throw new Error(`ComfyUI server is unreachable at ${current_active_task.comfyui_api_url_address}. Launch C:\\cui\\goLow.ps1.`);
      }
    }

    if (current_active_task.comfyui_api_url_address) {
      last_known_comfyui_endpoint_url = current_active_task.comfyui_api_url_address;
    }

    await ensure_llama_vram_released(current_active_task.lm_studio_api_url_address);

    const active_speaker_name = current_active_task.script_segment_data.speaker;
    const global_character_mapping = current_active_task.voice_configuration_mapping[active_speaker_name] || {};
    const cell_override_mapping = current_active_task.script_segment_data.workflowOverride || {};
    const segment_render_block = current_active_task.script_segment_data.render || {};

    let active_workflow_type = cell_override_mapping.workflowType || "inherit";
    if (active_workflow_type === "inherit" || active_workflow_type === "custom" || active_workflow_type === "design") {
      // WHAT: Multi-Engine Workflow Routing:
      // If a reference audio or anchor WAV exists, route to Voice Clone.
      // Otherwise, route to Instruct-TTS or Text-to-Speech.
      const has_reference_or_anchor = Boolean(
        global_character_mapping.anchorFilePath ||
        global_character_mapping.voice?.reference_audio ||
        global_character_mapping.referenceAudioPath ||
        cell_override_mapping.referenceAudioPath
      );

      if (global_character_mapping.workflowType === "drama3_voice_clone" || global_character_mapping.synthesisMode === "drama3_clone") {
        active_workflow_type = "drama3_voice_clone";
      } else if (global_character_mapping.workflowType === "drama3_tts" || global_character_mapping.synthesisMode === "drama3_tts") {
        active_workflow_type = "drama3_tts";
      } else if (global_character_mapping.workflowType === "auk_voice_clone" || global_character_mapping.synthesisMode === "auk_clone") {
        active_workflow_type = "auk_voice_clone";
      } else if (global_character_mapping.workflowType === "auk_instruct_tts" || global_character_mapping.synthesisMode === "auk_design") {
        active_workflow_type = "auk_instruct_tts";
      } else if (has_reference_or_anchor) {
        active_workflow_type = "auk_voice_clone";
      } else {
        active_workflow_type = "auk_instruct_tts";
      }
    }

    // WHAT: Handle generic drama3 alias
    if (active_workflow_type === "drama3") {
      const has_reference_or_anchor = Boolean(
        global_character_mapping.anchorFilePath ||
        global_character_mapping.voice?.reference_audio ||
        global_character_mapping.referenceAudioPath ||
        cell_override_mapping.referenceAudioPath
      );
      active_workflow_type = has_reference_or_anchor ? "drama3_voice_clone" : "drama3_tts";
    }

    // WHAT: Normalize legacy workflow aliases to pure AuK workflows
    if (active_workflow_type === "design" || active_workflow_type === "custom" || active_workflow_type === "seed") {
      const has_reference_or_anchor = Boolean(
        global_character_mapping.anchorFilePath ||
        global_character_mapping.voice?.reference_audio ||
        global_character_mapping.referenceAudioPath ||
        cell_override_mapping.referenceAudioPath
      );
      active_workflow_type = has_reference_or_anchor ? "auk_voice_clone" : "auk_instruct_tts";
    }

    let workflow_filename;
    if (active_workflow_type === "drama3_voice_clone" || active_workflow_type === "drama3_clone") {
      active_workflow_type = "drama3_voice_clone";
      workflow_filename = "drama3_voice_clone_api.json";
    } else if (active_workflow_type === "drama3_tts" || active_workflow_type === "drama3_text_to_speech" || active_workflow_type === "drama3_design") {
      active_workflow_type = "drama3_tts";
      workflow_filename = "drama3_text_to_speech_api.json";
    } else if (active_workflow_type === "auk_voice_clone" || active_workflow_type === "auk_clone" || active_workflow_type === "clone") {
      active_workflow_type = "auk_voice_clone";
      workflow_filename = "AuK-02-Voice-Clone_api.json";
    } else {
      active_workflow_type = "auk_instruct_tts";
      workflow_filename = "AuK-01-Instruct-TTS_api.json";
    }

    const current_workflow_family = get_workflow_family(active_workflow_type);

    // WHAT: Model Family Swap VRAM Cleanup & Drama3 Expert Cache Management.
    // WHY: Drama3 expert cache (~2.6 GiB) and AuK weights cannot coexist comfortably on GPUs with constrained VRAM.
    // Swapping model families or running >5 consecutive Drama3 tasks triggers proactive VRAM release via POST /free.
    if (last_executed_workflow_family && last_executed_workflow_family !== current_workflow_family) {
      console.log(`[VRAM Cleanup] Model family swap detected: ${last_executed_workflow_family} -> ${current_workflow_family}. Evicting idle VRAM...`);
      await release_comfyui_vram(current_active_task.comfyui_api_url_address, true);
      consecutive_drama3_generation_count = 0;
    } else if (current_workflow_family === "drama3") {
      consecutive_drama3_generation_count += 1;
      if (consecutive_drama3_generation_count > DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD) {
        console.log(`[VRAM Cleanup] Drama3 consecutive batch threshold (${DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD}) reached. Evicting expert cache fragmentation...`);
        await release_comfyui_vram(current_active_task.comfyui_api_url_address, true);
        consecutive_drama3_generation_count = 0;
      }
    } else {
      consecutive_drama3_generation_count = 0;
    }
    last_executed_workflow_family = current_workflow_family;
    const workflow_template_absolute_path = path_library.join(__dirname, "..", "comfyui_workflows", workflow_filename);

    const comfyui_workflow_nodes_payload = get_cloned_workflow_template(workflow_template_absolute_path);
    
    const speaker_gender_specification = global_character_mapping.gender || "neutral";
    const speaker_age_specification = global_character_mapping.age || "adult";
    const speaker_personality_traits = global_character_mapping.traits || "clear tone";
    let speaker_voice_profile = (global_character_mapping.voiceProfile || global_character_mapping.baseVoice || "").trim();

    // WHAT: If an accent is configured, dynamically tune the voice profile.
    // WHY: Injects dialect acoustic markers and filters token conflicts for custom preset and auk instruct workflows.
    const character_accent_key = cell_override_mapping.accent || global_character_mapping.accent;
    const character_accent_strength = cell_override_mapping.accentStrength || global_character_mapping.accentStrength || "pronounced";
    if (character_accent_key && character_accent_key !== "none") {
      speaker_voice_profile = build_accent_tuned_voice_profile({
        base_voice_profile: speaker_voice_profile,
        accent_key: character_accent_key,
        accent_strength: character_accent_strength,
        gender: speaker_gender_specification,
        age: speaker_age_specification
      });
    }
    
    let active_pitch_level = "balanced";
    let active_pacing_level = "steady speaking speed";
    let active_volume_level = "normal";
    let active_emotional_state = current_active_task.script_segment_data.emotion || "neutral";
    let active_acting_style = "natural narrator";

    const raw_director_note = (
      current_active_task.script_segment_data.directorNoteFromHuman ||
      current_active_task.script_segment_data.director_notes ||
      current_active_task.script_segment_data.director_note ||
      current_active_task.script_segment_data.delivery?.directorNote ||
      current_active_task.script_segment_data.notes ||
      ""
    ).trim();

    const raw_segment_intent = (
      current_active_task.script_segment_data.intent ||
      raw_director_note ||
      ""
    ).trim();
    const raw_segment_energy = typeof current_active_task.script_segment_data.energy === "number"
      ? current_active_task.script_segment_data.energy
      : 1.0;
    const inject_breath_flag = current_active_task.script_segment_data.inject_breath !== false;
    const pre_pause_ms = typeof current_active_task.script_segment_data.pre_pause_ms === "number"
      ? current_active_task.script_segment_data.pre_pause_ms
      : 0;
    const post_pause_ms = typeof current_active_task.script_segment_data.post_pause_ms === "number"
      ? current_active_task.script_segment_data.post_pause_ms
      : 0;

    let has_rich_qwen_style_metadata = false;
    let rich_qwen_style_texture = "";
    let rich_qwen_style_persona = "";
    let rich_qwen_style_technique = "";
    let rich_qwen_style_emotion = "";

    if (current_active_task.is_directorial_segment_flag && current_active_task.script_segment_data.delivery) {
      const delivery_details = current_active_task.script_segment_data.delivery;
      active_pitch_level = delivery_details.pitch;
      active_pacing_level = `${delivery_details.pacing} pacing`;
      active_volume_level = delivery_details.volume;
      active_emotional_state = delivery_details.style_label;
      active_acting_style = `expressive speaker delivering dialogue at ${active_volume_level} volume`;

      if (delivery_details.qwen_style) {
        has_rich_qwen_style_metadata = true;
        rich_qwen_style_texture = delivery_details.qwen_style.vocal_texture || speaker_personality_traits;
        rich_qwen_style_persona = delivery_details.qwen_style.acting_persona || active_acting_style;
        rich_qwen_style_technique = delivery_details.qwen_style.vocal_technique || "steady cadence and rhythmic speech";
        rich_qwen_style_emotion = delivery_details.qwen_style.rich_emotion || delivery_details.style_label;
      }
    } else if (current_active_task.script_segment_data.direction) {
      const manual_direction_lowercase = current_active_task.script_segment_data.direction.toLowerCase();
      active_emotional_state = current_active_task.script_segment_data.direction;
      if (manual_direction_lowercase.includes("fast") || manual_direction_lowercase.includes("rapid")) {
        active_pacing_level = "rapid-fire pacing";
      } else if (manual_direction_lowercase.includes("slow")) {
        active_pacing_level = "slow and measured pacing";
      }
      if (manual_direction_lowercase.includes("low") || manual_direction_lowercase.includes("deep")) {
        active_pitch_level = "deep";
      } else if (manual_direction_lowercase.includes("high")) {
        active_pitch_level = "high-pitched";
      }
      active_acting_style = `speaker following instructions: ${current_active_task.script_segment_data.direction}`;

      if (current_active_task.script_segment_data.qwen_style) {
        has_rich_qwen_style_metadata = true;
        rich_qwen_style_texture = current_active_task.script_segment_data.qwen_style.vocal_texture || speaker_personality_traits;
        rich_qwen_style_persona = current_active_task.script_segment_data.qwen_style.acting_persona || active_acting_style;
        rich_qwen_style_technique = current_active_task.script_segment_data.qwen_style.vocal_technique || "steady cadence and rhythmic speech";
        rich_qwen_style_emotion = current_active_task.script_segment_data.qwen_style.rich_emotion || active_emotional_state;
      }
    }

    const {
      compiled_voice_quality_block,
      compiled_prosody_block,
      compiled_style_block,
      compiled_emotion_block,
      rich_emotional_description_string,
      generated_qwen3_style_prompt_string
    } = assemble_directorial_speech_prompt_blocks({
      speaker_gender_specification,
      speaker_age_specification,
      speaker_personality_traits,
      speaker_voice_profile,
      active_pitch_level,
      active_pacing_level,
      active_acting_style,
      active_emotional_state,
      has_rich_qwen_style_metadata,
      rich_qwen_style_texture,
      rich_qwen_style_persona,
      rich_qwen_style_technique,
      rich_qwen_style_emotion,
      inline_qwen_style_object: current_active_task.script_segment_data.qwen_style || null,
      raw_segment_intent,
      inject_breath_flag,
      raw_segment_energy
    });

    const character_name_deterministic_hash_value = Array.from(active_speaker_name).reduce(
      (running_hash_accumulator, current_character) =>
        ((running_hash_accumulator << 5) - running_hash_accumulator + current_character.charCodeAt(0)) | 0,
      0
    );
    const deterministic_fallback_seed_value = Math.abs(character_name_deterministic_hash_value) % 90000 + 10000;
    const active_seed_value = Number(cell_override_mapping.seed || global_character_mapping.seed || deterministic_fallback_seed_value);
    const target_dialogue_text = current_active_task.script_segment_data.text;

    const project_root_directory_path = path_library.join(
      current_active_task.workspace_directory_path,
      current_active_task.project_name
    );
    const audio_cache_directory_path = resolve_audio_cache_directory_path(
      current_active_task.workspace_directory_path,
      current_active_task.project_name
    );

    // WHAT: Compute deterministic content hash for this take including Line Inspector parameters.
    // WHY: If an identical take was generated previously, we can skip GPU synthesis entirely.
    //      Any tweak to subtext, phonetics, pause durations, or breath invalidates the hash.
    const take_content_hash_string = compute_take_content_hash({
      text: target_dialogue_text,
      speaker: active_speaker_name,
      voice: cell_override_mapping.voice || global_character_mapping.voice,
      seed: active_seed_value,
      workflowType: active_workflow_type,
      emotion: rich_emotional_description_string,
      instruction: current_active_task.script_segment_data.direction || "",
      speed: current_active_task.script_segment_data.speed || "1.0",
      pitch: active_pitch_level,
      volume: active_volume_level,
      intent: raw_segment_intent,
      phonetic_overrides: current_active_task.script_segment_data.phonetic_overrides,
      pre_pause_ms: pre_pause_ms,
      post_pause_ms: post_pause_ms,
      inject_breath: inject_breath_flag,
      energy: raw_segment_energy
    });

    // WHAT: Check if we have an instant cache hit on disk.
    const cached_audio_file_path = find_cached_audio_take_file_path(
      audio_cache_directory_path,
      take_content_hash_string
    );

    if (cached_audio_file_path) {
      console.log(`[Audio Cache Hit] Restoring segment ${segment_index_position} (take ${target_take_number}) from cache (${take_content_hash_string}).`);
      const cached_extension = path_library.extname(cached_audio_file_path) || ".wav";
      destination_audio_file_path = path_library.join(
        take_destination_subfolder_path,
        `take_${target_take_number}${cached_extension}`
      );
      filesystem_library.copyFileSync(cached_audio_file_path, destination_audio_file_path);

      notify_renderer({
        index_position: segment_index_position,
        status: "completed",
        filePath: destination_audio_file_path,
        is_directorial: current_active_task.is_directorial_segment_flag ? true : false,
        take_number: target_take_number,
        cached: true,
        content_hash: take_content_hash_string,
        message: "Synthesis completed (restored from content cache)."
      });

      // WHAT: Advance to the next item in the queue without blocking GPU.
      execute_sequential_generation_queue(getMainWindow);
      return;
    }

    // WHAT: Apply line-specific phonetic overrides and project pronunciation lexicon before synthesis.
    // WHY: Individual line inspector respellings take precedence over project-wide lexicon rules,
    //      ensuring actor-guided pronunciation overrides fantasy words, names, and acronyms.
    const line_phonetic_overrides = current_active_task.script_segment_data.phonetic_overrides || {};
    const project_lexicon_rules = get_compiled_project_lexicon(project_root_directory_path);

    const { transformed_text: line_phonetically_conditioned_text } = apply_pronunciation_lexicon(
      target_dialogue_text,
      line_phonetic_overrides
    );
    const { transformed_text: phonetically_conditioned_dialogue_text } = apply_pronunciation_lexicon(
      line_phonetically_conditioned_text,
      project_lexicon_rules
    );

    let save_node_id_string = "43";

    if (active_workflow_type === "custom") {
      save_node_id_string = "43";
      if (comfyui_workflow_nodes_payload["41"]) {
        comfyui_workflow_nodes_payload["41"].inputs.value = phonetically_conditioned_dialogue_text;
      }
      if (comfyui_workflow_nodes_payload["42"]) {
        comfyui_workflow_nodes_payload["42"].inputs.value = generated_qwen3_style_prompt_string;
      }
      if (comfyui_workflow_nodes_payload["39"]) {
        const raw_preset_speaker_name = cell_override_mapping.voice || global_character_mapping.voice || "Eric";
        const validated_qwen3_speaker_whitelist = ["Aiden", "Dylan", "Eric", "Ono_anna", "Ryan", "Serena", "Sohee", "Uncle_fu", "Vivian"];
        const preset_speaker_name = validated_qwen3_speaker_whitelist.includes(raw_preset_speaker_name)
          ? raw_preset_speaker_name
          : "Eric";

        if (preset_speaker_name !== raw_preset_speaker_name) {
          console.warn(`[Voice Validation] Speaker "${raw_preset_speaker_name}" is not in the Qwen3-TTS whitelist. Falling back to "Eric".`);
        }

        comfyui_workflow_nodes_payload["39"].inputs.speaker = preset_speaker_name;
        comfyui_workflow_nodes_payload["39"].inputs.seed = active_seed_value;
        comfyui_workflow_nodes_payload["39"].inputs.language = "English";
      }
    } else if (active_workflow_type === "design") {
      save_node_id_string = "41";
      if (comfyui_workflow_nodes_payload["42"]) {
        comfyui_workflow_nodes_payload["42"].inputs.value = (phonetically_conditioned_dialogue_text && phonetically_conditioned_dialogue_text.trim()) 
          || "The direct path through the valley was covered in thick, dark moss.";
      }
      if (comfyui_workflow_nodes_payload["43"]) {
        const precompiled_design_prompt_string = cell_override_mapping.designPrompt || 
          global_character_mapping.designPrompt || "";

        let resolved_voice_profile_section = (global_character_mapping.voiceProfile || 
          global_character_mapping.baseVoice || 
          global_character_mapping.traits || 
          "A clean, clear, and natural speaking voice.").trim();
        const resolved_personality_traits_section = (global_character_mapping.personalityTraits || 
          global_character_mapping.traits || "").trim();

        // WHAT: If an accent is configured, dynamically tune the voice profile.
        // WHY: Focuses Qwen3-TTS VoiceDesign on authentic dialect phonetics while preventing token clashes.
        const character_accent_key = cell_override_mapping.accent || global_character_mapping.accent;
        const character_accent_strength = cell_override_mapping.accentStrength || global_character_mapping.accentStrength || "pronounced";
        if (character_accent_key && character_accent_key !== "none") {
          resolved_voice_profile_section = build_accent_tuned_voice_profile({
            base_voice_profile: resolved_voice_profile_section,
            accent_key: character_accent_key,
            accent_strength: character_accent_strength,
            gender: speaker_gender_specification,
            age: speaker_age_specification
          });
        }

        let structured_custom_voice_style_prompt_string;

        const subtext_intent_suffix = raw_segment_intent ? `\nDramatic Subtext & Intent: ${raw_segment_intent}` : "";
        const breath_suffix = inject_breath_flag ? `\nBreath: Preceded by a natural breath intake` : "";
        const intensity_suffix = raw_segment_energy !== 1.0 ? `\nIntensity: ${raw_segment_energy > 1.3 ? "High dynamic energy" : "Subdued gentle energy"}` : "";

        // WHAT: Check if the segment specifies an active emotional or directorial delivery deviation.
        // WHY: If delivery is normal/neutral, omitting the flattening "Delivery: normal, steady speaking speed"
        //      prevents washing out the speaker's regional accent, distinctive pace, and vocal idiosyncrasies.
        const is_neutral_delivery = (!active_emotional_state || active_emotional_state === "normal" || active_emotional_state === "neutral") &&
          active_pitch_level === "balanced" &&
          active_volume_level === "normal" &&
          (!active_pacing_level || active_pacing_level.includes("steady"));

        const delivery_suffix = !is_neutral_delivery
          ? `\nDelivery: ${active_emotional_state}, ${active_pacing_level}, ${active_pitch_level} pitch, ${active_volume_level} volume`
          : "";

        if (cell_override_mapping.designPrompt) {
          structured_custom_voice_style_prompt_string = 
            cell_override_mapping.designPrompt +
            delivery_suffix +
            subtext_intent_suffix +
            breath_suffix +
            intensity_suffix;
        } else if (precompiled_design_prompt_string && precompiled_design_prompt_string.includes("Voice Profile:")) {
          // WHAT: If precompiled card exists, strip out non-acoustic lore (Identity & Background, Physical Appearance).
          // WHY: Backstory and visual descriptions confuse the TTS acoustic model and trigger unintended regional priors.
          let cleaned_prompt = precompiled_design_prompt_string
            .replace(/Character Name:.*?\n/gi, "")
            .replace(/Identity & Background:.*?(?=\n(?:[A-Z][a-zA-Z\s&]+:|$))/gis, "")
            .replace(/Physical Appearance:.*?(?=\n(?:[A-Z][a-zA-Z\s&]+:|$))/gis, "")
            .trim();

          structured_custom_voice_style_prompt_string = 
            cleaned_prompt +
            delivery_suffix +
            subtext_intent_suffix +
            breath_suffix +
            intensity_suffix;
        } else {
          // WHAT: Assemble focused acoustic instructions for Qwen3-TTS VoiceDesign.
          // WHY: The model requires clean acoustic dimensions (voice profile, gender, age, vocal demeanor).
          let acoustic_prompt_body = `Voice Profile: ${resolved_voice_profile_section}\n`;
          if (speaker_gender_specification && speaker_gender_specification.toLowerCase() !== "neutral" && speaker_gender_specification.toLowerCase() !== "unknown") {
            acoustic_prompt_body += `Gender: ${speaker_gender_specification}\n`;
          }
          if (speaker_age_specification && speaker_age_specification.toLowerCase() !== "adult") {
            acoustic_prompt_body += `Age: ${speaker_age_specification}\n`;
          }
          if (resolved_personality_traits_section && resolved_personality_traits_section !== resolved_voice_profile_section) {
            acoustic_prompt_body += `Vocal Demeanor: ${resolved_personality_traits_section}\n`;
          }

          // WHAT: Anti-reverb studio isolation conditioning.
          // WHY: Diffusion speech models hallucinate ambient room decay and slapback echo unless explicitly grounded in a dead booth.
          acoustic_prompt_body += `Acoustic Environment: Dry studio recording, close-microphone, soundproof vocal booth, zero reverb, zero echo.\n`;

          structured_custom_voice_style_prompt_string = 
            acoustic_prompt_body.trim() +
            delivery_suffix +
            subtext_intent_suffix +
            breath_suffix +
            intensity_suffix;
        }

        if (structured_custom_voice_style_prompt_string && !structured_custom_voice_style_prompt_string.includes("Dry studio")) {
          structured_custom_voice_style_prompt_string += "\nAcoustic Environment: Dry studio recording, close-microphone, soundproof vocal booth, zero reverb, zero echo.";
        }

        comfyui_workflow_nodes_payload["43"].inputs.value = (structured_custom_voice_style_prompt_string && structured_custom_voice_style_prompt_string.trim())
          || `Voice Profile: ${resolved_voice_profile_section}`;
      }
      if (comfyui_workflow_nodes_payload["38"]) {
        comfyui_workflow_nodes_payload["38"].inputs.seed = active_seed_value;
        comfyui_workflow_nodes_payload["38"].inputs.control_after_generate = "fixed";
        comfyui_workflow_nodes_payload["38"].inputs.language = "English";
      }
    } else if (active_workflow_type === "clone") {
      save_node_id_string = "4";
      if (comfyui_workflow_nodes_payload["6"]) {
        comfyui_workflow_nodes_payload["6"].inputs.value = phonetically_conditioned_dialogue_text;
      }

      if (is_anchor_rerouted_to_clone_workflow && resolved_anchor_wav_absolute_path) {
        const standardized_anchor_clone_speaker_name = active_speaker_name.toLowerCase().replace(/\s+/g, "_");
        const anchor_staging_filename = `qwen_anchor_${standardized_anchor_clone_speaker_name}_${Date.now()}.wav`;
        const comfyui_resolved_base_directory_for_anchor = resolve_comfyui_base_directory();
        const absolute_comfyui_anchor_staging_path = path_library.join(
          comfyui_resolved_base_directory_for_anchor, "input", anchor_staging_filename
        );

        const comfyui_anchor_input_parent_directory = path_library.dirname(absolute_comfyui_anchor_staging_path);
        if (!filesystem_library.existsSync(comfyui_anchor_input_parent_directory)) {
          filesystem_library.mkdirSync(comfyui_anchor_input_parent_directory, { recursive: true });
        }

        filesystem_library.copyFileSync(resolved_anchor_wav_absolute_path, absolute_comfyui_anchor_staging_path);
        staged_temporary_reference_audio_absolute_path = absolute_comfyui_anchor_staging_path;

        if (comfyui_workflow_nodes_payload["2"]) {
          comfyui_workflow_nodes_payload["2"].inputs.audio = anchor_staging_filename;
        }
        if (comfyui_workflow_nodes_payload["5"]) {
          comfyui_workflow_nodes_payload["5"].inputs.value = resolved_anchor_transcript_text || "";
        }
        if (comfyui_workflow_nodes_payload["3"]) {
          comfyui_workflow_nodes_payload["3"].inputs.seed = active_seed_value;
          comfyui_workflow_nodes_payload["3"].inputs.control_after_generate = "fixed";
          comfyui_workflow_nodes_payload["3"].inputs.language = "English";
          comfyui_workflow_nodes_payload["3"].inputs.temperature = 0.3;
        }

      } else {
        const standardized_speaker_name = active_speaker_name.toLowerCase().replace(/\s+/g, "_");
        
        let active_emotion_label = "neutral";
        if (current_active_task.is_directorial_segment_flag && current_active_task.script_segment_data.delivery) {
          active_emotion_label = current_active_task.script_segment_data.delivery.style_label.toLowerCase().trim();
        } else if (current_active_task.script_segment_data.direction) {
          const direction_lowercase = current_active_task.script_segment_data.direction.toLowerCase();
          if (direction_lowercase.includes("angry")) active_emotion_label = "angry";
          else if (direction_lowercase.includes("anxious") || direction_lowercase.includes("fear")) active_emotion_label = "anxious";
          else if (direction_lowercase.includes("excited") || direction_lowercase.includes("happy")) active_emotion_label = "excited";
          else if (direction_lowercase.includes("whisper")) active_emotion_label = "whispered";
        }

        const references_subfolder_absolute_path = path_library.join(
          current_active_task.workspace_directory_path,
          current_active_task.project_name,
          "audio",
          "references",
          standardized_speaker_name
        );

        let resolved_reference_audio_filename = "";
        let reference_transcription_text = "The direct path through the valley was covered in thick, dark moss.";

        if (filesystem_library.existsSync(references_subfolder_absolute_path)) {
          const emotional_audio_filename = `${active_emotion_label}.mp3`;
          const baseline_neutral_filename = "neutral.mp3";

          const absolute_path_to_emotional_audio = path_library.join(references_subfolder_absolute_path, emotional_audio_filename);
          const absolute_path_to_neutral_audio = path_library.join(references_subfolder_absolute_path, baseline_neutral_filename);

          let absolute_source_audio_path_to_use = "";
          let selected_audio_emotion_label = active_emotion_label;

          if (filesystem_library.existsSync(absolute_path_to_emotional_audio)) {
            absolute_source_audio_path_to_use = absolute_path_to_emotional_audio;
          } else if (filesystem_library.existsSync(absolute_path_to_neutral_audio)) {
            absolute_source_audio_path_to_use = absolute_path_to_neutral_audio;
            selected_audio_emotion_label = "neutral";
          }

          if (absolute_source_audio_path_to_use) {
            const unique_comfyui_input_filename = `qwen_staging_${standardized_speaker_name}_${selected_audio_emotion_label}_${Date.now()}.mp3`;
            const comfyui_resolved_base_directory = resolve_comfyui_base_directory();
            const absolute_comfyui_input_staging_path = path_library.join(
              comfyui_resolved_base_directory, "input", unique_comfyui_input_filename
            );

            const comfyui_input_directory_parent = path_library.dirname(absolute_comfyui_input_staging_path);
            if (!filesystem_library.existsSync(comfyui_input_directory_parent)) {
              filesystem_library.mkdirSync(comfyui_input_directory_parent, { recursive: true });
            }

            filesystem_library.copyFileSync(absolute_source_audio_path_to_use, absolute_comfyui_input_staging_path);
            resolved_reference_audio_filename = unique_comfyui_input_filename;
            staged_temporary_reference_audio_absolute_path = absolute_comfyui_input_staging_path;

            const transcript_text_filepath = path_library.join(references_subfolder_absolute_path, `${selected_audio_emotion_label}.txt`);
            if (filesystem_library.existsSync(transcript_text_filepath)) {
              reference_transcription_text = filesystem_library.readFileSync(transcript_text_filepath, "utf-8").trim();
            } else {
              console.warn(`[Voice Consistency Warning] No transcript file found at: ${transcript_text_filepath}. Using generic fallback transcript.`);
            }
          }
        }

        if (comfyui_workflow_nodes_payload["2"] && resolved_reference_audio_filename) {
          comfyui_workflow_nodes_payload["2"].inputs.audio = resolved_reference_audio_filename;
        }
        if (comfyui_workflow_nodes_payload["5"]) {
          comfyui_workflow_nodes_payload["5"].inputs.value = reference_transcription_text;
        }
        if (comfyui_workflow_nodes_payload["3"]) {
          comfyui_workflow_nodes_payload["3"].inputs.seed = active_seed_value;
          comfyui_workflow_nodes_payload["3"].inputs.control_after_generate = "fixed";
          comfyui_workflow_nodes_payload["3"].inputs.language = "English";
          comfyui_workflow_nodes_payload["3"].inputs.temperature = 0.3;
          comfyui_workflow_nodes_payload["3"].inputs.top_p = 0.7;
          comfyui_workflow_nodes_payload["3"].inputs.top_k = 15;
          comfyui_workflow_nodes_payload["3"].inputs.repetition_penalty = 1.1;
        }
      }
    } else if (active_workflow_type === "load_custom_voice") {
      save_node_id_string = "99";

      if (comfyui_workflow_nodes_payload["10"]) {
        comfyui_workflow_nodes_payload["10"].inputs.target_text = phonetically_conditioned_dialogue_text;
        comfyui_workflow_nodes_payload["10"].inputs.seed = active_seed_value;
        comfyui_workflow_nodes_payload["10"].inputs.language = "English";
        comfyui_workflow_nodes_payload["10"].inputs.temperature = 0.3;
        comfyui_workflow_nodes_payload["10"].inputs.top_p = 0.7;
        comfyui_workflow_nodes_payload["10"].inputs.top_k = 15;
        comfyui_workflow_nodes_payload["10"].inputs.repetition_penalty = 1.1;
      }

      if (comfyui_workflow_nodes_payload["11"]) {
        comfyui_workflow_nodes_payload["11"].inputs.filename = `${resolved_saved_voice_filename}.wav`;
      }

      comfyui_workflow_nodes_payload[save_node_id_string] = {
        inputs: {
          filename_prefix: "audio/ComfyUI",
          audio: ["10", 0]
        },
        class_type: "SaveAudio",
        _meta: { title: "Save Audio (Injected)" }
      };
    } else if (active_workflow_type === "auk_voice_clone" || active_workflow_type === "auk_clone") {
      save_node_id_string = "5";

      // WHAT: Synthesizing plain-language instruction and duration estimate for AuK.
      // WHY: AuK Zero-Shot Voice Clone uses the reference audio for static character vocal identity,
      //      while the secondary input carries the line-specific instruction (emotion, delivery notes, relationship state, subtext).
      const raw_intensity = segment_render_block.intensity ?? current_active_task.script_segment_data.intensity ?? 0.4;
      const raw_expression = segment_render_block.expression ?? current_active_task.script_segment_data.expression ?? "balanced";
      const adjusted_intensity = Math.min(1.0, Math.max(0.1, raw_intensity * (raw_segment_energy || 1.0)));
      const raw_line_direction = segment_render_block.instruction || 
                                 current_active_task.script_segment_data.direction || 
                                 current_active_task.script_segment_data.delivery?.instruction || 
                                 current_active_task.script_segment_data.qwen_style?.rich_emotion || "";

      // WHAT: Extract inline paralinguistic cues and sanitize dialogue text for AuK.
      // WHY: AuK takes clean spoken text in primary and rich natural language delivery in secondary.
      const paralinguistic_result = extract_and_translate_paralinguistic_cues(phonetically_conditioned_dialogue_text);
      const sanitized_dialogue_text = paralinguistic_result.sanitized_dialogue_text || phonetically_conditioned_dialogue_text;

      const auk_instruction = build_auk_clone_instruction({
        direction: raw_line_direction,
        director_note: raw_director_note,
        emotion: active_emotional_state || "neutral",
        intensity_value: adjusted_intensity,
        expression: raw_expression,
        intent: raw_segment_intent,
        inject_breath: inject_breath_flag,
        dialogue_text: sanitized_dialogue_text,
        additional_cues: paralinguistic_result.descriptive_performance_cues
      });

      // WHAT: Estimating duration from word count or explicit gen_seconds hint via pure calculator.
      // WHY: AuK accepts an explicit generation duration hint to ensure correct speech cadence.
      //      ComfyUI AuK docs require reference + generated audio to fit within 30 seconds total.
      const estimated_seconds = compute_speech_duration_seconds({
        target_dialogue_text: sanitized_dialogue_text,
        explicit_generation_seconds: segment_render_block.gen_seconds
      });

      if (comfyui_workflow_nodes_payload["3"]) {
        comfyui_workflow_nodes_payload["3"].inputs.task = "Zero-Shot TTS (Voice Clone)";
        comfyui_workflow_nodes_payload["3"].inputs.primary = sanitized_dialogue_text;
        comfyui_workflow_nodes_payload["3"].inputs.secondary = auk_instruction;
        comfyui_workflow_nodes_payload["3"].inputs.seed = active_seed_value;
        comfyui_workflow_nodes_payload["3"].inputs.generation_seconds = estimated_seconds;
        comfyui_workflow_nodes_payload["3"].inputs.duration_mode = segment_render_block.gen_seconds ? "Custom Duration (Seconds)" : "Auto Estimate (TTS Recommended)";
      }

      // WHAT: Resolving the character reference audio clip.
      // Checks segment.render.reference_audio -> character voice object -> master anchor WAV -> references subfolder.
      let resolved_reference_audio_file_path = segment_render_block.reference_audio ||
                                              global_character_mapping.voice?.reference_audio ||
                                              cell_override_mapping.referenceAudioPath || 
                                              cell_override_mapping.reference_audio_path || 
                                              global_character_mapping.anchorFilePath ||
                                              global_character_mapping.referenceAudioPath || 
                                              global_character_mapping.reference_audio_path;

      if (!resolved_reference_audio_file_path || !filesystem_library.existsSync(resolved_reference_audio_file_path)) {
        const standardized_speaker_name = active_speaker_name.toLowerCase().replace(/\s+/g, "_");
        const potential_anchor_paths = [
          path_library.join(current_active_task.workspace_directory_path, current_active_task.project_name, "audio", "anchors", `${standardized_speaker_name}_anchor.wav`),
          path_library.join(current_active_task.workspace_directory_path, current_active_task.project_name, "audio", "anchors", `character_voice_${standardized_speaker_name}.wav`),
          path_library.join(current_active_task.workspace_directory_path, current_active_task.project_name, "audio", "anchors", `${standardized_speaker_name}_master.wav`)
        ];
        // WHAT: Checking standard master anchor file locations in priority order.
        // WHY: Looks for character-specific master anchor WAVs generated during initial VoiceDesign bake.
        for (let path_index = 0; path_index < potential_anchor_paths.length; path_index++) {
          const candidate_anchor_file_path = potential_anchor_paths[path_index];
          if (filesystem_library.existsSync(candidate_anchor_file_path)) {
            resolved_reference_audio_file_path = candidate_anchor_file_path;
            break;
          }
        }

        if (!resolved_reference_audio_file_path) {
          const references_subfolder_path = path_library.join(
            current_active_task.workspace_directory_path,
            current_active_task.project_name,
            "audio",
            "references",
            standardized_speaker_name
          );
          if (filesystem_library.existsSync(references_subfolder_path)) {
            const available_reference_files = filesystem_library.readdirSync(references_subfolder_path);
            const matching_audio_filename = available_reference_files.find(filename_candidate =>
              filename_candidate.endsWith(".wav") || filename_candidate.endsWith(".mp3") || filename_candidate.endsWith(".flac")
            );
            if (matching_audio_filename) {
              resolved_reference_audio_file_path = path_library.join(references_subfolder_path, matching_audio_filename);
            }
          }
        }
      }

      if (resolved_reference_audio_file_path && filesystem_library.existsSync(resolved_reference_audio_file_path)) {
        const reference_file_extension = path_library.extname(resolved_reference_audio_file_path) || ".wav";
        const unique_staging_audio_filename = `auk_ref_${Date.now()}${reference_file_extension}`;
        const comfyui_resolved_base_directory = resolve_comfyui_base_directory();
        const absolute_staging_path = path_library.join(comfyui_resolved_base_directory, "input", unique_staging_audio_filename);

        const comfyui_input_parent_directory = path_library.dirname(absolute_staging_path);
        if (!filesystem_library.existsSync(comfyui_input_parent_directory)) {
          filesystem_library.mkdirSync(comfyui_input_parent_directory, { recursive: true });
        }
        filesystem_library.copyFileSync(resolved_reference_audio_file_path, absolute_staging_path);
        staged_temporary_reference_audio_absolute_path = absolute_staging_path;

        if (comfyui_workflow_nodes_payload["2"]) {
          comfyui_workflow_nodes_payload["2"].inputs.audio = unique_staging_audio_filename;
        }
      } else {
        throw new Error(`AuK Voice Clone requires a reference audio file. Please load a voice audio file for character "${active_speaker_name}" first.`);
      }

    } else if (active_workflow_type === "auk_instruct_tts" || active_workflow_type === "auk_instruct") {
      save_node_id_string = "4";

      const raw_auk_design_instruction = cell_override_mapping.designPrompt ||
        global_character_mapping.designPrompt ||
        generated_qwen3_style_prompt_string ||
        global_character_mapping.voiceProfile ||
        global_character_mapping.traits ||
        "A natural, clear, and warm speaking voice";

      // WHAT: Extract inline paralinguistic cues and sanitize dialogue text for AuK Instruct-TTS.
      // WHY: AuK takes clean spoken text in primary and descriptive performance instruction in secondary.
      const paralinguistic_result = extract_and_translate_paralinguistic_cues(phonetically_conditioned_dialogue_text);
      const sanitized_dialogue_text = paralinguistic_result.sanitized_dialogue_text || phonetically_conditioned_dialogue_text;

      let auk_design_secondary_instruction = format_natural_auk_voice_description(raw_auk_design_instruction);
      if (raw_line_direction && raw_line_direction !== "default delivery" && raw_line_direction !== "calm delivery") {
        auk_design_secondary_instruction += ` Direction: ${raw_line_direction}.`;
      }
      if (raw_director_note) {
        auk_design_secondary_instruction += ` [Director: ${raw_director_note}].`;
      }
      if (paralinguistic_result.descriptive_performance_cues.length > 0) {
        auk_design_secondary_instruction += ` Delivered ${paralinguistic_result.descriptive_performance_cues.join(", ")}.`;
      }

      if (comfyui_workflow_nodes_payload["2"]) {
        comfyui_workflow_nodes_payload["2"].inputs.task = "Instruct TTS (Description)";
        comfyui_workflow_nodes_payload["2"].inputs.primary = sanitized_dialogue_text;
        comfyui_workflow_nodes_payload["2"].inputs.secondary = auk_design_secondary_instruction;
        comfyui_workflow_nodes_payload["2"].inputs.seed = active_seed_value;
        comfyui_workflow_nodes_payload["2"].inputs.duration_mode = "Auto Estimate (TTS Recommended)";
      }
    } else if (active_workflow_type === "drama3_voice_clone") {
      save_node_id_string = "8";

      // WHAT: Resolving reference audio clip for Drama 3 Voice Clone.
      let resolved_reference_audio_file_path = segment_render_block.reference_audio ||
                                              global_character_mapping.voice?.reference_audio ||
                                              cell_override_mapping.referenceAudioPath || 
                                              cell_override_mapping.reference_audio_path || 
                                              global_character_mapping.anchorFilePath ||
                                              global_character_mapping.referenceAudioPath || 
                                              global_character_mapping.reference_audio_path;

      if (!resolved_reference_audio_file_path || !filesystem_library.existsSync(resolved_reference_audio_file_path)) {
        const standardized_speaker_name = active_speaker_name.toLowerCase().replace(/\s+/g, "_");
        const potential_anchor_paths = [
          path_library.join(current_active_task.workspace_directory_path, current_active_task.project_name, "audio", "anchors", `${standardized_speaker_name}_anchor.wav`),
          path_library.join(current_active_task.workspace_directory_path, current_active_task.project_name, "audio", "anchors", `character_voice_${standardized_speaker_name}.wav`),
          path_library.join(current_active_task.workspace_directory_path, current_active_task.project_name, "audio", "anchors", `${standardized_speaker_name}_master.wav`)
        ];
        for (let path_index = 0; path_index < potential_anchor_paths.length; path_index++) {
          const candidate_anchor_file_path = potential_anchor_paths[path_index];
          if (filesystem_library.existsSync(candidate_anchor_file_path)) {
            resolved_reference_audio_file_path = candidate_anchor_file_path;
            break;
          }
        }

        if (!resolved_reference_audio_file_path) {
          const references_subfolder_path = path_library.join(
            current_active_task.workspace_directory_path,
            current_active_task.project_name,
            "audio",
            "references",
            standardized_speaker_name
          );
          if (filesystem_library.existsSync(references_subfolder_path)) {
            const available_reference_files = filesystem_library.readdirSync(references_subfolder_path);
            const matching_audio_filename = available_reference_files.find(filename_candidate =>
              filename_candidate.endsWith(".wav") || filename_candidate.endsWith(".mp3") || filename_candidate.endsWith(".flac")
            );
            if (matching_audio_filename) {
              resolved_reference_audio_file_path = path_library.join(references_subfolder_path, matching_audio_filename);
            }
          }
        }
      }

      if (resolved_reference_audio_file_path && filesystem_library.existsSync(resolved_reference_audio_file_path)) {
        const reference_file_extension = path_library.extname(resolved_reference_audio_file_path) || ".wav";
        const unique_staging_audio_filename = `drama3_ref_${Date.now()}${reference_file_extension}`;
        const comfyui_resolved_base_directory = resolve_comfyui_base_directory();
        const absolute_staging_path = path_library.join(comfyui_resolved_base_directory, "input", unique_staging_audio_filename);

        const comfyui_input_parent_directory = path_library.dirname(absolute_staging_path);
        if (!filesystem_library.existsSync(comfyui_input_parent_directory)) {
          filesystem_library.mkdirSync(comfyui_input_parent_directory, { recursive: true });
        }
        filesystem_library.copyFileSync(resolved_reference_audio_file_path, absolute_staging_path);
        staged_temporary_reference_audio_absolute_path = absolute_staging_path;

        if (comfyui_workflow_nodes_payload["4"]) {
          comfyui_workflow_nodes_payload["4"].inputs.audio = unique_staging_audio_filename;
        }
      } else {
        throw new Error(`Drama 3 Voice Clone requires a reference audio file. Please load a voice audio file for character "${active_speaker_name}" first.`);
      }

      if (comfyui_workflow_nodes_payload["6"]) {
        comfyui_workflow_nodes_payload["6"].inputs.text = phonetically_conditioned_dialogue_text;
        comfyui_workflow_nodes_payload["6"].inputs.seed = active_seed_value;
        comfyui_workflow_nodes_payload["6"].inputs.split_long_text = true;
        comfyui_workflow_nodes_payload["6"].inputs.speakers = "one take per line";
        if (typeof cell_override_mapping.temperature === "number") {
          comfyui_workflow_nodes_payload["6"].inputs.temperature = cell_override_mapping.temperature;
        }
        if (typeof cell_override_mapping.top_p === "number") {
          comfyui_workflow_nodes_payload["6"].inputs.top_p = cell_override_mapping.top_p;
        }
        if (typeof cell_override_mapping.top_k === "number") {
          comfyui_workflow_nodes_payload["6"].inputs.top_k = cell_override_mapping.top_k;
        }
        if (typeof cell_override_mapping.max_frames === "number") {
          comfyui_workflow_nodes_payload["6"].inputs.max_frames = cell_override_mapping.max_frames;
        }
      }

    } else if (active_workflow_type === "drama3_tts") {
      save_node_id_string = "6";

      if (comfyui_workflow_nodes_payload["4"]) {
        comfyui_workflow_nodes_payload["4"].inputs.text = phonetically_conditioned_dialogue_text;
        comfyui_workflow_nodes_payload["4"].inputs.seed = active_seed_value;
        comfyui_workflow_nodes_payload["4"].inputs.split_long_text = true;
        comfyui_workflow_nodes_payload["4"].inputs.speakers = "one take per line";
        if (typeof cell_override_mapping.temperature === "number") {
          comfyui_workflow_nodes_payload["4"].inputs.temperature = cell_override_mapping.temperature;
        }
        if (typeof cell_override_mapping.top_p === "number") {
          comfyui_workflow_nodes_payload["4"].inputs.top_p = cell_override_mapping.top_p;
        }
        if (typeof cell_override_mapping.top_k === "number") {
          comfyui_workflow_nodes_payload["4"].inputs.top_k = cell_override_mapping.top_k;
        }
        if (typeof cell_override_mapping.max_frames === "number") {
          comfyui_workflow_nodes_payload["4"].inputs.max_frames = cell_override_mapping.max_frames;
        }
      }
    }

    if (comfyui_workflow_nodes_payload[save_node_id_string]) {
      comfyui_workflow_nodes_payload[save_node_id_string].inputs.filename_prefix = `take/${target_file_prefix_label}_${segment_index_position}_take_${target_take_number}`;
    }

    const comfyui_response = await dispatch_http_post_request(`${current_active_task.comfyui_api_url_address}/prompt`, { prompt: comfyui_workflow_nodes_payload });
    const prompt_execution_id = comfyui_response.prompt_id;

    let rendering_is_active = true;
    let check_iterations_limit = 0;

    while (rendering_is_active && check_iterations_limit < 600) {
      const adaptive_poll_delay_ms = compute_adaptive_poll_interval_ms(check_iterations_limit);
      await new Promise((resolve_delay) => setTimeout(resolve_delay, adaptive_poll_delay_ms));
      
      const queue_status_payload = await fetch_comfyui_queue_history(current_active_task.comfyui_api_url_address, prompt_execution_id);
      if (queue_status_payload && queue_status_payload[prompt_execution_id]) {
        rendering_is_active = false;
        
        const comfyui_history_entry = queue_status_payload[prompt_execution_id];
        let target_output_node_entry = comfyui_history_entry.outputs ? comfyui_history_entry.outputs[save_node_id_string] : null;
        if (!target_output_node_entry || !target_output_node_entry.audio || target_output_node_entry.audio.length === 0) {
          for (const output_node_identifier of Object.keys(comfyui_history_entry.outputs || {})) {
            const candidate_output_node = comfyui_history_entry.outputs[output_node_identifier];
            if (candidate_output_node && candidate_output_node.audio && candidate_output_node.audio.length > 0) {
              target_output_node_entry = candidate_output_node;
              break;
            }
          }
        }

        if (!target_output_node_entry || !target_output_node_entry.audio || target_output_node_entry.audio.length === 0) {
          throw new Error(`ComfyUI workflow finished but no audio output was found for execution ${prompt_execution_id}.`);
        }
        
        const audio_output_entry = target_output_node_entry.audio[0];
        const relative_rendered_audio_path = path_library.join(
          audio_output_entry.subfolder || "",
          audio_output_entry.filename
        );

        const comfyui_resolved_base_directory = resolve_comfyui_base_directory();
        const absolute_comfyui_output_wav_path = path_library.join(
          comfyui_resolved_base_directory, "output", relative_rendered_audio_path
        );

        if (filesystem_library.existsSync(absolute_comfyui_output_wav_path)) {
          const actual_rendered_extension = path_library.extname(relative_rendered_audio_path);
          destination_audio_file_path = path_library.join(
            take_destination_subfolder_path,
            `take_${target_take_number}${actual_rendered_extension}`
          );

          // WHAT: Apply Line Inspector micro-pacing silence padding (pre-pause & post-pause).
          // WHY: Inserts millisecond-precise lead-in silence and trailing silence directly onto the audio track.
          await apply_audio_pacing_padding(
            absolute_comfyui_output_wav_path,
            destination_audio_file_path,
            pre_pause_ms,
            post_pause_ms
          );

          // WHAT: Storing newly synthesized take in project content cache.
          // WHY: Enables instant restoration on subsequent runs with matching parameters.
          store_audio_take_in_cache(audio_cache_directory_path, take_content_hash_string, destination_audio_file_path);
        } else {
          throw new Error(`Synthesized file was not found in ComfyUI output at: ${absolute_comfyui_output_wav_path}`);
        }
      }
      check_iterations_limit++;
    }

    if (rendering_is_active) {
      throw new Error("ComfyUI synthesis timed out.");
    }

    notify_renderer({
      index_position: current_active_task.script_segment_data.index_position,
      status: "completed",
      filePath: destination_audio_file_path,
      is_directorial: current_active_task.is_directorial_segment_flag ? true : false,
      take_number: current_active_task.take_number || 1,
      message: "Synthesis completed."
    });

  } catch (synthesis_failure_exception) {
    console.error("Queue item synthesis failed.", synthesis_failure_exception);
    notify_renderer({
      index_position: current_active_task.script_segment_data.index_position,
      status: "failed",
      is_directorial: current_active_task.is_directorial_segment_flag ? true : false,
      message: `Failed: ${synthesis_failure_exception.message}`
    });
  } finally {
    if (staged_temporary_reference_audio_absolute_path && filesystem_library.existsSync(staged_temporary_reference_audio_absolute_path)) {
      try {
        filesystem_library.unlinkSync(staged_temporary_reference_audio_absolute_path);
      } catch (cleanup_error) {
        console.error("Failed to clean up staged reference audio file.", cleanup_error);
      }
    }

    execute_sequential_generation_queue(getMainWindow);
  }
}

function register_audio_queue_handlers(ipcMain, getMainWindow) {
  function notify_renderer(progress_update_payload) {
    const mainWindow = getMainWindow ? getMainWindow() : null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("audio:generation-status-update", progress_update_payload);
    }
  }

  // WHAT: Discovery of character emotional reference clips.
  ipcMain.handle("references:get-character-references", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name, character_name } = request_arguments;
    const standardized_character_name_string = character_name.toLowerCase().replace(/\s+/g, "_");

    const character_reference_subfolder_absolute_path = path_library.join(
      workspace_directory_path,
      project_name,
      "audio",
      "references",
      standardized_character_name_string
    );

    const compiled_list_of_detected_references = [];

    try {
      if (filesystem_library.existsSync(character_reference_subfolder_absolute_path)) {
        const list_of_folder_contents = filesystem_library.readdirSync(character_reference_subfolder_absolute_path);

        for (let file_counter = 0; file_counter < list_of_folder_contents.length; file_counter++) {
          const file_name_item = list_of_folder_contents[file_counter];
          const file_extension_name = path_library.extname(file_name_item).toLowerCase();

          if (file_extension_name === ".mp3" || file_extension_name === ".wav") {
            const emotion_style_name_label = path_library.basename(file_name_item, file_extension_name);
            const corresponding_transcription_text_filename = `${emotion_style_name_label}.txt`;
            const corresponding_transcription_text_absolute_path = path_library.join(
              character_reference_subfolder_absolute_path,
              corresponding_transcription_text_filename
            );

            let loaded_transcription_text_content = "";
            if (filesystem_library.existsSync(corresponding_transcription_text_absolute_path)) {
              loaded_transcription_text_content = filesystem_library.readFileSync(
                corresponding_transcription_text_absolute_path,
                "utf-8"
              ).trim();
            }

            compiled_list_of_detected_references.push({
              emotion: emotion_style_name_label,
              fileName: file_name_item,
              transcript: loaded_transcription_text_content
            });
          }
        }
      }
    } catch (filesystem_read_error) {
      console.error("Failed to read character references directory.", filesystem_read_error);
    }

    return { references: compiled_list_of_detected_references };
  });

  // WHAT: Appending a synthesis task into the background generation list.
  ipcMain.handle("audio:enqueue-generation", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name, script_segment_data, voice_configuration_mapping, comfyui_api_url_address, take_number } = request_arguments;

    const task_item_descriptor = {
      workspace_directory_path: workspace_directory_path,
      project_name: project_name,
      script_segment_data: script_segment_data,
      voice_configuration_mapping: voice_configuration_mapping,
      comfyui_api_url_address: comfyui_api_url_address,
      take_number: Number(take_number || 1)
    };

    audio_generation_task_queue.push(task_item_descriptor);

    if (!audio_generation_queue_is_processing) {
      execute_sequential_generation_queue(getMainWindow);
    }

    return { queued: true, queueLength: audio_generation_task_queue.length };
  });

  // WHAT: Registering the Directorial Speech Synthesis Enqueuer IPC handler.
  ipcMain.handle("audio:enqueue-directorial-generation", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name, script_segment_data, voice_configuration_mapping, comfyui_api_url_address, take_number } = request_arguments;

    const task_item_descriptor = {
      workspace_directory_path: workspace_directory_path,
      project_name: project_name,
      script_segment_data: script_segment_data,
      voice_configuration_mapping: voice_configuration_mapping,
      comfyui_api_url_address: comfyui_api_url_address,
      is_directorial_segment_flag: true,
      take_number: Number(take_number || 1)
    };

    audio_generation_task_queue.push(task_item_descriptor);

    if (!audio_generation_queue_is_processing) {
      execute_sequential_generation_queue(getMainWindow);
    }

    return { queued: true, queueLength: audio_generation_task_queue.length };
  });

  // WHAT: Retrieves the current status and length of the background audio synthesis queue.
  ipcMain.handle("audio:get-queue-status", async () => {
    return {
      is_processing: audio_generation_queue_is_processing,
      queue_length: audio_generation_task_queue.length,
      active_items: audio_generation_task_queue.map(task => ({
        index: task.script_segment_data.index_position,
        speaker: task.script_segment_data.speaker,
        is_directorial: task.is_directorial_segment_flag ? true : false
      }))
    };
  });

  // WHAT: Forcefully clears the background synthesis queue and resets processing flags.
  ipcMain.handle("audio:reset-queue", async (ipc_event_context, request_arguments = {}) => {
    const { workspace_directory_path, project_name } = request_arguments;
    audio_generation_task_queue = [];
    audio_generation_queue_is_processing = false;
    consecutive_drama3_generation_count = 0;
    last_executed_workflow_family = null;
    if (workspace_directory_path && project_name) {
      persist_queue_state_to_disk(workspace_directory_path, project_name, []);
    }
    await release_comfyui_vram();
    console.log("[Queue Reset] Main process audio generation queue has been manually flushed.");
    return { success: true, message: "Queue flushed and reset." };
  });

  // WHAT: Restores unfinished tasks from disk into the live audio generation queue.
  // WHY: Resumes batch jobs safely after unexpected crashes or application restart.
  ipcMain.handle("audio:restore-queue", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name } = request_arguments;
    const restored_tasks = load_persisted_queue_state(workspace_directory_path, project_name);
    if (restored_tasks.length > 0) {
      audio_generation_task_queue = [...audio_generation_task_queue, ...restored_tasks];
      if (!audio_generation_queue_is_processing) {
        execute_sequential_generation_queue(getMainWindow);
      }
    }
    return {
      success: true,
      restoredCount: restored_tasks.length,
      currentQueueLength: audio_generation_task_queue.length
    };
  });

  // WHAT: Registering the Voice Anchor Bake IPC handler.
  ipcMain.handle("audio:bake-voice-anchor", async (ipc_event_context, request_arguments) => {
    const {
      workspace_directory_path,
      project_name,
      character_name,
      design_prompt,
      anchor_phrase,
      seed_value,
      comfyui_api_url_address
    } = request_arguments;

    const standardized_character_name_string = character_name.toLowerCase().replace(/\s+/g, "_");
    const anchors_directory_absolute_path = path_library.join(
      workspace_directory_path, project_name, "audio", "anchors"
    );

    if (!filesystem_library.existsSync(anchors_directory_absolute_path)) {
      filesystem_library.mkdirSync(anchors_directory_absolute_path, { recursive: true });
    }

    notify_renderer({
      index_position: `anchor_bake_${standardized_character_name_string}`,
      status: "processing",
      is_directorial: false,
      message: `Baking master anchor clip for ${character_name}...`
    });

    let staged_anchor_bake_output_path = null;

    try {
      const comfyui_anchor_bake_is_reachable = await new Promise((resolve_ping) => {
        const ping_request = http_client_library.get(`${comfyui_api_url_address}/system_stats`, (response) => {
          resolve_ping(response.statusCode === 200);
        }).on('error', () => {
          resolve_ping(false);
        });
        ping_request.setTimeout(2500, () => {
          ping_request.destroy();
          resolve_ping(false);
        });
      });

      if (!comfyui_anchor_bake_is_reachable) {
        throw new Error(`ComfyUI server is unreachable at ${comfyui_api_url_address}. Please ensure the server is running.`);
      }

      const voice_design_workflow_template_path = path_library.join(__dirname, "..", "comfyui_workflows", "Qwen3-tts-DesignVoice_API.json");
      const anchor_bake_workflow_nodes_payload = get_cloned_workflow_template(voice_design_workflow_template_path);

      if (anchor_bake_workflow_nodes_payload["42"]) {
        anchor_bake_workflow_nodes_payload["42"].inputs.value = anchor_phrase;
      }

      if (anchor_bake_workflow_nodes_payload["43"]) {
        anchor_bake_workflow_nodes_payload["43"].inputs.value = design_prompt;
      }

      if (anchor_bake_workflow_nodes_payload["38"]) {
        anchor_bake_workflow_nodes_payload["38"].inputs.seed = Number(seed_value);
        anchor_bake_workflow_nodes_payload["38"].inputs.control_after_generate = "fixed";
        anchor_bake_workflow_nodes_payload["38"].inputs.language = "English";
      }

      const anchor_bake_output_prefix = `anchor_bake/${standardized_character_name_string}_anchor`;
      if (anchor_bake_workflow_nodes_payload["41"]) {
        anchor_bake_workflow_nodes_payload["41"].inputs.filename_prefix = anchor_bake_output_prefix;
      }

      const comfyui_anchor_bake_response = await dispatch_http_post_request(
        `${comfyui_api_url_address}/prompt`,
        { prompt: anchor_bake_workflow_nodes_payload }
      );
      const anchor_bake_prompt_execution_id = comfyui_anchor_bake_response.prompt_id;

      let anchor_bake_rendering_is_active = true;
      let anchor_bake_poll_iterations = 0;

      while (anchor_bake_rendering_is_active && anchor_bake_poll_iterations < 600) {
        const adaptive_bake_delay_ms = compute_adaptive_poll_interval_ms(anchor_bake_poll_iterations);
        await new Promise((resolve_delay) => setTimeout(resolve_delay, adaptive_bake_delay_ms));

        const anchor_bake_history_payload = await fetch_comfyui_queue_history(
          comfyui_api_url_address, anchor_bake_prompt_execution_id
        );

        if (anchor_bake_history_payload && anchor_bake_history_payload[anchor_bake_prompt_execution_id]) {
          anchor_bake_rendering_is_active = false;

          const anchor_bake_history_entry = anchor_bake_history_payload[anchor_bake_prompt_execution_id];
          const anchor_bake_audio_output_entry = anchor_bake_history_entry.outputs["41"].audio[0];
          const anchor_bake_relative_rendered_path = path_library.join(
            anchor_bake_audio_output_entry.subfolder || "",
            anchor_bake_audio_output_entry.filename
          );

          const comfyui_resolved_base_directory_for_anchor_bake = resolve_comfyui_base_directory();
          const absolute_comfyui_anchor_bake_output_path = path_library.join(
            comfyui_resolved_base_directory_for_anchor_bake, "output", anchor_bake_relative_rendered_path
          );

          if (!filesystem_library.existsSync(absolute_comfyui_anchor_bake_output_path)) {
            throw new Error(`Baked anchor file was not found in ComfyUI output at: ${absolute_comfyui_anchor_bake_output_path}`);
          }

          staged_anchor_bake_output_path = absolute_comfyui_anchor_bake_output_path;

          const final_anchor_wav_absolute_path = path_library.join(
            anchors_directory_absolute_path,
            `${standardized_character_name_string}_anchor.wav`
          );

          await new Promise((resolve_ffmpeg, reject_ffmpeg) => {
            ffmpeg(absolute_comfyui_anchor_bake_output_path)
              .audioChannels(1)
              .audioFrequency(24000)
              .audioCodec("pcm_s16le")
              .format("wav")
              .audioFilters("apad=pad_dur=0.2")
              .output(final_anchor_wav_absolute_path)
              .on("end", () => {
                console.log(`[Anchor Bake] Successfully converted anchor to WAV: ${final_anchor_wav_absolute_path}`);
                resolve_ffmpeg();
              })
              .on("error", (ffmpeg_conversion_error) => {
                console.error("[Anchor Bake] FFmpeg conversion failed:", ffmpeg_conversion_error);
                reject_ffmpeg(ffmpeg_conversion_error);
              })
              .run();
          });

          const anchor_transcript_file_absolute_path = path_library.join(
            anchors_directory_absolute_path,
            `${standardized_character_name_string}_anchor_transcript.txt`
          );
          filesystem_library.writeFileSync(anchor_transcript_file_absolute_path, anchor_phrase, "utf-8");

          notify_renderer({
            index_position: `anchor_bake_${standardized_character_name_string}`,
            status: "completed",
            is_directorial: false,
            filePath: final_anchor_wav_absolute_path,
            message: `Anchor baked successfully for ${character_name}.`
          });

          return {
            success: true,
            anchor_file_path: final_anchor_wav_absolute_path,
            anchor_transcript: anchor_phrase,
            baked_at_timestamp: Date.now()
          };
        }

        anchor_bake_poll_iterations++;
      }

      if (anchor_bake_rendering_is_active) {
        throw new Error("ComfyUI anchor bake synthesis timed out after 10 minutes.");
      }

    } catch (anchor_bake_failure_exception) {
      console.error("[Anchor Bake] Voice anchor baking failed:", anchor_bake_failure_exception);

      notify_renderer({
        index_position: `anchor_bake_${standardized_character_name_string}`,
        status: "failed",
        is_directorial: false,
        message: `Anchor bake failed: ${anchor_bake_failure_exception.message}`
      });

      return {
        success: false,
        error: anchor_bake_failure_exception.message
      };
    }
  });

  // WHAT: Registering the promote test to anchor IPC handler.
  ipcMain.handle("audio:promote-test-to-anchor", async (ipc_event_context, request_arguments) => {
    const {
      workspace_directory_path,
      project_name,
      character_name,
      test_take_file_path
    } = request_arguments;

    const standardized_character_name_string = character_name.toLowerCase().replace(/\s+/g, "_");
    const anchors_directory_absolute_path = path_library.join(
      workspace_directory_path, project_name, "audio", "anchors"
    );

    if (!filesystem_library.existsSync(anchors_directory_absolute_path)) {
      filesystem_library.mkdirSync(anchors_directory_absolute_path, { recursive: true });
    }

    const destination_anchor_file_path = path_library.join(
      anchors_directory_absolute_path, `character_voice_${standardized_character_name_string}.wav`
    );

    try {
      const source_extension = path_library.extname(test_take_file_path).toLowerCase();
      if (source_extension === ".wav") {
        filesystem_library.copyFileSync(test_take_file_path, destination_anchor_file_path);
      } else {
        // WHAT: Transcodes non-WAV test takes (e.g. FLAC) to genuine 24kHz 16-bit PCM WAV.
        // WHY: Guarantees that subsequent ComfyUI speaker loaders and audio elements read valid WAV RIFF headers.
        await new Promise((resolve_transcode, reject_transcode) => {
          ffmpeg(test_take_file_path)
            .audioCodec("pcm_s16le")
            .audioFrequency(24000)
            .toFormat("wav")
            .on("end", resolve_transcode)
            .on("error", reject_transcode)
            .save(destination_anchor_file_path);
        });
      }
      return { success: true, anchor_file_path: destination_anchor_file_path };
    } catch (promote_operation_error) {
      console.error("Failed to promote test take to anchor:", promote_operation_error);
      return { success: false, error: promote_operation_error.message };
    }
  });

  // WHAT: Registering the Save Custom Voice IPC handler.
  ipcMain.handle("audio:save-custom-voice", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name, character_name, anchor_file_path, anchor_phrase } = request_arguments;
    const comfyui_api_url_address = "http://127.0.0.1:8188";

    try {
      const workflow_template_absolute_path = path_library.join(__dirname, "..", "comfyui_workflows", "QWEN3-TTS-saveCustomVoice_api.json");
      
      const comfyui_workflow_nodes_payload = get_cloned_workflow_template(workflow_template_absolute_path);
      const uuid_string = crypto.randomUUID().substring(0, 8);
      const standardized_character_name_string = character_name.toLowerCase().replace(/\s+/g, "_");
      const standardized_project_name_string = project_name.toLowerCase().replace(/\s+/g, "_");
      const target_filename = `${standardized_project_name_string}_${standardized_character_name_string}_${uuid_string}`;

      const comfyui_base_directory = resolve_comfyui_base_directory();
      const comfyui_input_folder = path_library.join(comfyui_base_directory, "input");
      
      if (!filesystem_library.existsSync(comfyui_input_folder)) {
        filesystem_library.mkdirSync(comfyui_input_folder, { recursive: true });
      }
      
      const staging_filename = `anchor_save_${uuid_string}.wav`;
      const destination_path = path_library.join(comfyui_input_folder, staging_filename);
      filesystem_library.copyFileSync(anchor_file_path, destination_path);

      if (comfyui_workflow_nodes_payload["1"]) {
        comfyui_workflow_nodes_payload["1"].inputs.audio = staging_filename;
      }
      
      if (comfyui_workflow_nodes_payload["2"]) {
        comfyui_workflow_nodes_payload["2"].inputs.ref_text = anchor_phrase || "";
      }
      
      if (comfyui_workflow_nodes_payload["3"]) {
        comfyui_workflow_nodes_payload["3"].inputs.target_text = anchor_phrase;
        comfyui_workflow_nodes_payload["3"].inputs.ref_text = anchor_phrase;
        comfyui_workflow_nodes_payload["3"].inputs.seed = Math.floor(Math.random() * 90000) + 10000;
      }

      delete comfyui_workflow_nodes_payload["3"];
      delete comfyui_workflow_nodes_payload["4"];
      
      if (comfyui_workflow_nodes_payload["5"]) {
        comfyui_workflow_nodes_payload["5"].inputs.filename = target_filename;
        comfyui_workflow_nodes_payload["5"].inputs.ref_text = anchor_phrase || "";
      }

      const payload_data_string = JSON.stringify({
        prompt: comfyui_workflow_nodes_payload,
        client_id: "audiobooks_save_voice_client"
      });

      const execution_response = await new Promise((resolve_request, reject_request) => {
        const post_request = http_client_library.request(`${comfyui_api_url_address}/prompt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload_data_string) }
        }, (comfyui_prompt_response_stream) => {
          let comfyui_prompt_response_body = '';
          comfyui_prompt_response_stream.on('data', (response_data_chunk) => {
            comfyui_prompt_response_body += response_data_chunk;
          });
          comfyui_prompt_response_stream.on('end', () => {
            resolve_request(JSON.parse(comfyui_prompt_response_body));
          });
        });
        
        post_request.on('error', reject_request);
        post_request.write(payload_data_string);
        post_request.end();
      });

      if (execution_response.error) {
        console.error("ComfyUI Prompt Validation Error Details:", JSON.stringify(execution_response.error, null, 2));
        throw new Error(`ComfyUI rejected prompt: ${execution_response.error.message || execution_response.error.type}`);
      }

      const prompt_execution_id = execution_response.prompt_id;
      let is_execution_completed = false;
      let polling_loop_limit_counter = 0;

      while (!is_execution_completed && polling_loop_limit_counter < 60) {
        await new Promise((resolve_wait_timeout_promise) => {
          setTimeout(resolve_wait_timeout_promise, 2000);
        });
        
        const queue_history = await fetch_comfyui_queue_history(comfyui_api_url_address, prompt_execution_id);
        if (queue_history && queue_history[prompt_execution_id]) {
          is_execution_completed = true;
        }
        polling_loop_limit_counter++;
      }

      if (!is_execution_completed) {
        throw new Error("ComfyUI timed out while saving custom voice.");
      }

      await refresh_comfyui_models(comfyui_api_url_address);

      return { success: true, saved_filename: target_filename };
    } catch (voice_saving_execution_error) {
      console.error("Save custom voice failed:", voice_saving_execution_error);
      return { success: false, error: voice_saving_execution_error.message };
    }
  });
}

module.exports = {
  register_audio_queue_handlers,
  resolve_comfyui_base_directory,
  fetch_comfyui_queue_history,
  compute_adaptive_poll_interval_ms,
  persist_queue_state_to_disk,
  load_persisted_queue_state,
  apply_audio_pacing_padding,
  format_natural_auk_voice_description,
  get_workflow_family,
  DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD
};
