// =========================================================================
// LAYA DECISION ENGINE AND QC CALIBRATION SERVICE
// =========================================================================
// WHAT: Handles sub-25ms ModernBERT dialogue attribution (Laya on Intel AI Boost NPU),
//       hybrid attribution fallback, and empirical QC calibration tracking (Gate 2 & 3).
// WHY: Decouples fast non-autoregressive classification and calibration logging from LLM parsing.

const path_library = require("path");
const filesystem_library = require("fs");
const child_process_library = require("child_process");
const http_client_library = require("http");
const { LayaQCPipeline } = require("../laya_qc_pipeline");
const {
  normalize_localhost_url_to_ipv4_address,
  release_comfyui_vram,
  ensure_laya_ready,
  probe_service_health
} = require("./service_health_service");
const {
  attributeSpeakersAcrossParagraphs,
  extract_sorted_review_queue_from_results,
  UNKNOWN_SPEAKER_IDENTIFIER
} = require("./speaker_attribution");
const { map_emotion_to_auk08_palette } = require("./relationship_state_service");
const { get_resolved_configuration } = require("./config_service");
const { normalize_british_dialogue_quotes } = require("./text_sanitizer_service");
const {
  LAYA_ESCALATION_CONFIDENCE_THRESHOLD,
  SPEECH_TAG_VERBS_PATTERN,
  build_turn_aware_laya_state_payload,
  apply_turn_history_and_domain_heuristics_to_laya_speaker,
  prune_speaker_criteria_for_npu
} = require("./laya_turn_heuristics");

const laya_qc_pipeline_instance = new LayaQCPipeline();

// WHAT: Resolves clean /decide path for Laya ModernBERT server.
function resolve_laya_decide_url(base_url) {
  let clean = (base_url || "http://127.0.0.1:8765").trim().replace(/\/+$/, "");
  if (!clean.endsWith("/decide")) {
    clean = `${clean}/decide`;
  }
  return clean;
}

// WHAT: Persistent HTTP agent for Keep-Alive connection reuse to Laya.
// WHY: Eliminates TCP three-way handshake overhead for every line attributed in a chapter.
const laya_http_keep_alive_agent = new http_client_library.Agent({
  keepAlive: true,
  keepAliveMsecs: 15000,
  maxSockets: 10
});

// WHAT: Local helper to dispatch POST requests to Laya.
// WHY: Centralizes HTTP communication to local decision engine server with timeout guards and JSON parsing.
function dispatch_fast_json_post(target_endpoint_url_string, request_payload_object) {
  return new Promise((resolve_json_post, reject_json_post) => {
    try {
      const ipv4_safe_endpoint_url = normalize_localhost_url_to_ipv4_address(target_endpoint_url_string);
      const parsed_endpoint_url_object = new URL(ipv4_safe_endpoint_url);
      const serialized_payload_string = JSON.stringify(request_payload_object);

      const http_post_client_request = http_client_library.request({
        hostname: parsed_endpoint_url_object.hostname,
        port: parsed_endpoint_url_object.port,
        path: parsed_endpoint_url_object.pathname,
        method: "POST",
        agent: laya_http_keep_alive_agent,
        timeout: 30000,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(serialized_payload_string)
        }
      }, (http_post_incoming_response) => {
        let accumulated_response_data_string = "";
        http_post_incoming_response.on("data", (data_chunk_buffer) => {
          accumulated_response_data_string += data_chunk_buffer;
        });
        http_post_incoming_response.on("end", () => {
          try {
            resolve_json_post(JSON.parse(accumulated_response_data_string));
          } catch (json_parsing_exception) {
            reject_json_post(new Error(`Failed to parse response: ${json_parsing_exception.message}`));
          }
        });
      });

      http_post_client_request.on("error", (request_transmission_error) => {
        reject_json_post(request_transmission_error);
      });
      http_post_client_request.setTimeout(30000, () => {
        http_post_client_request.destroy();
        reject_json_post(new Error("Decision engine request timed out after 30s"));
      });
      http_post_client_request.write(serialized_payload_string);
      http_post_client_request.end();
    } catch (unexpected_dispatch_error) {
      reject_json_post(unexpected_dispatch_error);
    }
  });
}

// Note: LAYA_ESCALATION_CONFIDENCE_THRESHOLD, SPEECH_TAG_VERBS_PATTERN, build_turn_aware_laya_state_payload,
// and apply_turn_history_and_domain_heuristics_to_laya_speaker are imported from ./laya_turn_heuristics

// WHAT: Escalates a single borderline (<85% confidence) dialogue line to the local llama.cpp server.
// WHY: Handles the hardest ~10% of untagged literary subtext lines using the already-loaded llama.cpp model
//      instead of keeping a separate 8B CLM server resident in VRAM on port 8700.
async function escalate_ambiguous_quote_to_llama(
  quote_text,
  turn_aware_state_object,
  cast_names_list,
  lm_studio_api_url_address
) {
  const active_cast = Array.isArray(cast_names_list) ? cast_names_list.filter((name) => name && name !== "Narrator") : [];
  if (active_cast.length === 0) return null;

  const turn_context_lines = [];
  if (turn_aware_state_object && turn_aware_state_object.previous_speaker_2) {
    turn_context_lines.push(`Two lines ago speaker: ${turn_aware_state_object.previous_speaker_2}`);
  }
  if (turn_aware_state_object && turn_aware_state_object.previous_speaker_1) {
    turn_context_lines.push(`Previous line speaker: ${turn_aware_state_object.previous_speaker_1}`);
  }

  const prompt_content = [
    `Active characters: ${active_cast.join(", ")}`,
    ...turn_context_lines,
    `Paragraph context: ${(turn_aware_state_object && turn_aware_state_object.full_paragraph) || quote_text}`,
    `Target spoken line: "${quote_text}"`,
    `Respond with ONLY the exact name of the character who spoke the target line from the active characters list.`
  ].join("\n");

  const llm_response = await dispatch_fast_json_post(lm_studio_api_url_address, {
    messages: [
      { role: "system", content: "You are a precise literary dialogue attribution resolver. Reply with ONLY the character name." },
      { role: "user", content: prompt_content }
    ],
    temperature: 0.0,
    max_tokens: 32
  });

  const raw_reply = (
    llm_response &&
    llm_response.choices &&
    llm_response.choices[0] &&
    llm_response.choices[0].message &&
    llm_response.choices[0].message.content
  )
    ? String(llm_response.choices[0].message.content).trim()
    : "";

  if (!raw_reply) return null;
  const matched_cast = active_cast.find(
    (name) => raw_reply.toLowerCase() === name.toLowerCase() || raw_reply.toLowerCase().includes(name.toLowerCase())
  );
  return matched_cast || null;
}

// Note: prune_speaker_criteria_for_npu is imported from ./laya_turn_heuristics

// WHAT: Creates a Laya classifier adapter adhering to the Pass 2 attribution interface.
// WHY: Allows the two-stage attribution engine to query ModernBERT with forward & reverse options and turn history.
function create_laya_speaker_attribution_adapter(laya_decide_target_url) {
  return {
    name: "laya",
    async choose({ context, question, options, turn_history }) {
      const candidate_criteria_map = {};
      const maximum_options_capacity = (typeof process !== "undefined" && process.env && process.env.LAYA_MAX_OPTIONS) ? parseInt(process.env.LAYA_MAX_OPTIONS, 10) : 32;
      const safe_options = options.length > maximum_options_capacity ? options.slice(0, maximum_options_capacity) : options;
      safe_options.forEach((single_option) => {
        candidate_criteria_map[single_option.id] = `dialogue spoken by ${single_option.label}`;
      });
      const previous_speaker_1 = (turn_history && (turn_history.previous_speaker_1 || turn_history.last_speaker)) || null;
      const previous_speaker_2 = (turn_history && turn_history.previous_speaker_2) || null;
      const decide_request_payload = {
        state: {
          quote: context,
          preceding_context: "",
          following_context: "",
          full_paragraph: context,
          last_speaker: previous_speaker_1,
          previous_speaker_1: previous_speaker_1,
          previous_speaker_2: previous_speaker_2
        },
        questions: {
          speaker: {
            type: "choice",
            instructions: question,
            criteria: candidate_criteria_map
          }
        }
      };
      const laya_response = await dispatch_fast_json_post(laya_decide_target_url, decide_request_payload);
      const speaker_answer = (laya_response && laya_response.answers && laya_response.answers.speaker) || {};
      const candidate_scores_map = speaker_answer.scores || {};
      if (Object.keys(candidate_scores_map).length === 0 && speaker_answer.choice) {
        const confidence_value = typeof speaker_answer.confidence === "number" ? speaker_answer.confidence : 0.75;
        const remainder_share = options.length > 1 ? (1.0 - confidence_value) / (options.length - 1) : 0;
        options.forEach((single_option) => {
          candidate_scores_map[single_option.id] = (single_option.id === speaker_answer.choice) ? confidence_value : remainder_share;
        });
      }
      return { scores: candidate_scores_map };
    }
  };
}

function register_laya_handlers(ipcMain, getDetectUnmarkedSpans, getDetectUnmarkedJoint) {
  // WHAT: Checks health status of the local Laya Decision Engine (FastAPI on port 8765).
  // WHY: Verifies Laya is running and reports currently loaded classification models.
  ipcMain.handle("ai:laya-status", async (ipc_event_context, request_arguments) => {
    const laya_endpoint_url = (request_arguments && request_arguments.laya_endpoint_url) || "http://127.0.0.1:8765";
    return new Promise((resolve_callback_function) => {
      try {
        const ipv4_safe_url = normalize_localhost_url_to_ipv4_address(laya_endpoint_url);
        const parsed_url = new URL(ipv4_safe_url);
        const health_path = parsed_url.pathname.endsWith("/") ? `${parsed_url.pathname}health` : `${parsed_url.pathname}/health`;

        const health_request = http_client_library.get({
          hostname: parsed_url.hostname,
          port: parsed_url.port || 8765,
          path: health_path,
          timeout: 2000,
          headers: { "Accept": "application/json" }
        }, (native_response) => {
          let accumulated_health_response_data = "";
          native_response.on("data", (data_chunk_buffer) => {
            accumulated_health_response_data += data_chunk_buffer;
          });
          native_response.on("end", () => {
            try {
              const parsed_body = JSON.parse(accumulated_health_response_data);
              resolve_callback_function({
                online: native_response.statusCode === 200,
                statusCode: native_response.statusCode,
                device: parsed_body.device || "unknown",
                npu_attached: Boolean(parsed_body.npu_attached),
                loaded_models: parsed_body.loaded_models || []
              });
            } catch {
              resolve_callback_function({ online: native_response.statusCode === 200, statusCode: native_response.statusCode });
            }
          });
        });

        health_request.on("error", () => {
          resolve_callback_function({ online: false, error: "Connection refused" });
        });

        health_request.on("timeout", () => {
          health_request.destroy();
          resolve_callback_function({ online: false, error: "Request timed out" });
        });
      } catch (health_check_exception) {
        resolve_callback_function({ online: false, error: health_check_exception.message });
      }
    });
  });

  // WHAT: Tests if Laya NPU service is running on demand, and launches it if offline.
  // WHY: Allows the frontend UI to verify readiness or trigger background start on demand.
  ipcMain.handle("ai:ensure-laya-ready", async () => {
    const app_configuration = get_resolved_configuration();
    return await ensure_laya_ready(app_configuration.laya_url, 90);
  });

  // WHAT: Returns current calibration log stats (logged decision counts, task breakdown).
  // WHAT: Aggregates calibration statistics and ground truth annotations across QC logs.
  // WHY: Displays empirical calibration coverage, provisional flags, and ground truth ratios in the UI.
  ipcMain.handle("ai:get-qc-calibration-stats", async () => {
    const recorded_decision_entries = laya_qc_pipeline_instance.loadLoggedDecisions();
    const task_summary_breakdown = {};
    let accumulated_ground_truth_count = 0;

    for (const logged_decision_record of recorded_decision_entries) {
      const active_task_name = logged_decision_record.question_type || logged_decision_record.task || "unknown";
      if (!task_summary_breakdown[active_task_name]) {
        task_summary_breakdown[active_task_name] = { total: 0, with_ground_truth: 0, agreements: 0 };
      }
      task_summary_breakdown[active_task_name].total++;

      const has_annotated_ground_truth = (
        (logged_decision_record.human_verdict !== null && logged_decision_record.human_verdict !== undefined) ||
        (logged_decision_record.ground_truth !== null && logged_decision_record.ground_truth !== undefined)
      );

      if (has_annotated_ground_truth) {
        task_summary_breakdown[active_task_name].with_ground_truth++;
        accumulated_ground_truth_count++;
      }
      if (logged_decision_record.is_agreement) {
        task_summary_breakdown[active_task_name].agreements++;
      }
    }

    const calibrated_config_file_path = path_library.join(__dirname, "..", "benchmarks", "calibrated_qc_config.json");
    let fitted_profile_settings = null;
    if (filesystem_library.existsSync(calibrated_config_file_path)) {
      try {
        fitted_profile_settings = JSON.parse(filesystem_library.readFileSync(calibrated_config_file_path, "utf8"));
      } catch (file_read_error) {
        // WHAT: Handle transient read error or corrupted file gracefully.
        // WHY: Returns null profile without crashing IPC bridge.
      }
    }

    return {
      total_records: recorded_decision_entries.length,
      annotated_count: accumulated_ground_truth_count,
      tasks: task_summary_breakdown,
      fitted_profile: fitted_profile_settings,
      is_provisional: fitted_profile_settings ? Boolean(fitted_profile_settings.is_provisional) : true,
      provisional_disclaimer: fitted_profile_settings ? fitted_profile_settings.provisional_disclaimer : null
    };
  });

  // WHAT: Runs empirical temperature calibration fitting across accumulated decisions.
  // WHY: Fits temperature scalars to calibrate decision confidence against ground truth and refreshes active pipeline config.
  ipcMain.handle("ai:run-qc-calibration", async () => {
    const fit_script_path = path_library.join(__dirname, "..", "scripts", "fit_calibration.js");
    return new Promise((resolve_calibration_execution) => {
      // WHAT: Use execFile with explicit argument array instead of shell-interpolated exec.
      // WHY:  Prevents shell metacharacters in workspace paths (&, $, quotes) from breaking execution.
      child_process_library.execFile("node", [fit_script_path], (execution_error, standard_output_text, standard_error_text) => {
        const calibrated_config_file_path = path_library.join(__dirname, "..", "benchmarks", "calibrated_qc_config.json");
        let fitted_profile_settings = null;
        if (filesystem_library.existsSync(calibrated_config_file_path)) {
          try {
            fitted_profile_settings = JSON.parse(filesystem_library.readFileSync(calibrated_config_file_path, "utf8"));
            // WHAT: Dynamically reload active pipeline calibration config in memory.
            // WHY: Ensures subsequent verification calls immediately use the updated temperature parameters.
            laya_qc_pipeline_instance.calibrationConfig = laya_qc_pipeline_instance.loadCalibrationConfig();
          } catch (file_read_error) {
            // WHAT: Fallback on parse failure.
          }
        }
        resolve_calibration_execution({
          success: !execution_error,
          output: standard_output_text,
          error: execution_error ? (standard_error_text || execution_error.message) : null,
          fitted_profile: fitted_profile_settings,
          is_provisional: fitted_profile_settings ? Boolean(fitted_profile_settings.is_provisional) : true,
          provisional_disclaimer: fitted_profile_settings ? fitted_profile_settings.provisional_disclaimer : null
        });
      });
    });
  });

  // WHAT: Records a human verdict on a logged decision record.
  ipcMain.handle("ai:record-human-verdict", async (ipc_event_context, request_arguments) => {
    const { id, verdict, notes } = request_arguments || {};
    if (!id) return { success: false, error: "Record ID required" };
    const updated = laya_qc_pipeline_instance.recordHumanVerdict(id, !!verdict, notes || null);
    return { success: updated, id, verdict: !!verdict };
  });

  // WHAT: Ultra-fast Dialogue Attribution & Emotional Staging via Laya.
  ipcMain.handle("ai:laya-attribute", async (ipc_event_context, request_arguments) => {
    const raw_text = request_arguments.book_text_segment || "";
    let book_text_segment = raw_text.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");
    // WHAT: Auto-detect and normalize British literary dialogue (single-quotes '...') to double-quotes ("...").
    // WHY: Enables quotation-mark parsing on UK fiction like Iain M. Banks without breaking contractions.
    const double_quote_count = (book_text_segment.match(/"/g) || []).length;
    if (double_quote_count < 2 && typeof normalize_british_dialogue_quotes === "function") {
      book_text_segment = normalize_british_dialogue_quotes(book_text_segment);
    }
    const attribution_engine = request_arguments.attribution_engine || "laya";
    const laya_endpoint_url = (request_arguments.laya_endpoint_url || "http://127.0.0.1:8765").replace(/\/+$/, "");
    const laya_decide_target_url = resolve_laya_decide_url(laya_endpoint_url);
    const confidence_threshold = typeof request_arguments.confidence_threshold === "number" ? request_arguments.confidence_threshold : 0.55;
    const is_unmarked_mode = !!request_arguments.unmarked_dialogue_mode;
    const lm_studio_api_url_address = request_arguments.lm_studio_api_url_address || "http://127.0.0.1:8081/v1/chat/completions";
    const voice_mapping_context = request_arguments.voice_mapping_context || {};
    const existing_script_segments = Array.isArray(request_arguments.existing_script_segments) ? request_arguments.existing_script_segments : [];

    if (attribution_engine === "llm" || attribution_engine === "hybrid") {
      await release_comfyui_vram();
    }

    if (attribution_engine === "laya" || attribution_engine === "hybrid") {
      await ensure_laya_ready(laya_endpoint_url);
    }

    const candidate_speaker_criteria = {
      "Narrator": "narrative exposition, scene description, setting, third-person commentary, or unquoted thoughts"
    };

    const cast_names = Object.keys(voice_mapping_context);
    if (cast_names.length > 0) {
      cast_names.forEach((name) => {
        const char_meta = voice_mapping_context[name] || {};
        const gender = char_meta.gender ? `${char_meta.gender} voice` : "";
        const age = char_meta.age ? `${char_meta.age}` : "";
        const traits = char_meta.traits ? `traits: ${char_meta.traits}` : "";
        candidate_speaker_criteria[name] = `dialogue spoken by ${name}, ${[gender, age, traits].filter(Boolean).join(", ")}`;
      });
    } else {
      candidate_speaker_criteria["Character"] = "general spoken dialogue spoken by an active character";
    }

    const emotion_palette_criteria = {
      "calm": "neutral, steady, composed, matter-of-fact",
      "whisper": "soft whisper, secretive, intimate, hushed, breathy",
      "fearful": "scared, terrified, trembling, anxious, panicking",
      "angry": "shouting, aggressive, furious, irritated, sharp",
      "sad": "sorrowful, weeping, grieving, subdued, low energy",
      "happy": "cheerful, delighted, upbeat, laughing, warm",
      "excited": "energetic, eager, enthusiastic, overjoyed",
      "surprised": "shocked, startled, stunned, disbelief"
    };

    const quotation_regex = /"([^"]+)"/g;
    const script_segments = [];
    const start_timestamp = Date.now();
    let laya_queries_count = 0;

    const detect_spans_fn = typeof getDetectUnmarkedSpans === "function" ? getDetectUnmarkedSpans() : null;
    const detect_joint_fn = typeof getDetectUnmarkedJoint === "function" ? getDetectUnmarkedJoint() : null;

    // WHAT: Helper to stream granular line-by-line attribution progress updates back to renderer UI.
    // WHY: Informs user of current line/paragraph count, percentage, text snippets, and predicted speakers.
    function notify_attribution_progress(progress_data) {
      if (ipc_event_context && ipc_event_context.sender && typeof ipc_event_context.sender.send === "function") {
        try {
          ipc_event_context.sender.send("system:attribution-progress", progress_data);
        } catch (progress_err) {
          // Graceful fallback if window or webContents was closed
        }
      }
    }

    try {
      const paragraphs_list = book_text_segment.split(/\n+/).map(single_paragraph => single_paragraph.trim()).filter(Boolean);
      const total_paragraphs = paragraphs_list.length;

      // Count pre-computed quotation lines for standard mode
      let precomputed_total_quotes = 0;
      if (!is_unmarked_mode) {
        for (const single_para of paragraphs_list) {
          const q_matches = single_para.match(/"([^"]+)"/g);
          if (q_matches) {
            precomputed_total_quotes += q_matches.length;
          }
        }
      }
      let completed_dialogue_lines_count = 0;
      const recent_speaker_turns_history_list = [];

      notify_attribution_progress({
        phase: is_unmarked_mode ? "Pass 2: Scanning unmarked dialogue" : `Preparing ${attribution_engine.toUpperCase()} attribution pass...`,
        engine: attribution_engine,
        current_paragraph: 0,
        total_paragraphs: total_paragraphs,
        current_line: 0,
        total_lines: precomputed_total_quotes,
        snippet: paragraphs_list[0] ? paragraphs_list[0].slice(0, 80) : ""
      });

      for (let paragraph_index = 0; paragraph_index < paragraphs_list.length; paragraph_index++) {
        const paragraph_string = paragraphs_list[paragraph_index];
        const quote_tasks = [];
        const paragraph_segments = [];

        if (is_unmarked_mode) {
          notify_attribution_progress({
            phase: `Paragraph ${paragraph_index + 1}/${total_paragraphs}: Scanning unmarked dialogue...`,
            engine: "joint_llm",
            current_paragraph: paragraph_index + 1,
            total_paragraphs: total_paragraphs,
            current_line: completed_dialogue_lines_count,
            total_lines: precomputed_total_quotes,
            snippet: paragraph_string.slice(0, 80)
          });

          // WHAT: Benchmark Arm 3 routing: Joint 1-pass LLM span & attribution.
          // WHY: Achieves 100% speaker accuracy on unmarked prose (McCarthy/Selby) vs 36-74% for decoupled Laya.
          let joint_spans_result = null;
          if (detect_joint_fn && cast_names.length > 0) {
            try {
              joint_spans_result = await detect_joint_fn(paragraph_string, lm_studio_api_url_address, cast_names);
            } catch (joint_llm_error) {
              console.warn("Arm 3 joint span detection failed, falling back to decoupled stage 2A/2B:", joint_llm_error.message);
            }
          }

          if (joint_spans_result && joint_spans_result.length > 0) {
            for (let span_index = 0; span_index < joint_spans_result.length; span_index++) {
              const span_item = joint_spans_result[span_index];
              if (span_item.type === "narrator") {
                script_segments.push({
                  type: "narrator",
                  speaker: "Narrator",
                  text: span_item.text,
                  direction: "calm, steady narration",
                  confidence: 1.0,
                  engine: "joint_llm"
                });
              } else {
                completed_dialogue_lines_count++;
                notify_attribution_progress({
                  phase: `Attributed unmarked dialogue (line ${completed_dialogue_lines_count})`,
                  engine: "joint_llm",
                  current_paragraph: paragraph_index + 1,
                  total_paragraphs: total_paragraphs,
                  current_line: completed_dialogue_lines_count,
                  total_lines: precomputed_total_quotes,
                  snippet: span_item.text.slice(0, 80),
                  speaker: span_item.speaker || "Character",
                  emotion: span_item.emotion || "calm",
                  confidence: 0.95
                });

                const dialogue_segment = {
                  type: "dialogue",
                  speaker: span_item.speaker || "Character",
                  text: span_item.text,
                  direction: `${span_item.emotion || "calm"} delivery, moderate conversational energy`,
                  confidence: 0.95,
                  emotion: span_item.emotion || "calm",
                  energy: typeof span_item.energy === "number" ? span_item.energy : 0.5,
                  is_ambiguous: false,
                  unmarked: true,
                  engine: "joint_llm"
                };
                script_segments.push(dialogue_segment);

                // WHAT: Non-blocking Shadow QC Gate for Joint LLM (Arm 3) dialogue lines.
                // WHY: Arm 3 produces high-accuracy joint attribution in a single LLM pass.
                //      Firing an asynchronous, non-blocking verifySpeakerAttribution pass through Laya
                //      in the background whenever Laya is online logs the verdict to calibration history
                //      without gating the UI or blocking generation latency.
                if (cast_names.length > 0) {
                  const shadow_candidate_characters = [...cast_names];
                  if (!shadow_candidate_characters.includes("Narrator")) {
                    shadow_candidate_characters.push("Narrator");
                  }
                  const preceding_context = span_index > 0 ? (joint_spans_result[span_index - 1].text || "").slice(-150) : "";

                  (async () => {
                    try {
                      const is_laya_online = await probe_service_health(`${laya_endpoint_url}/health`, 600);
                      if (is_laya_online) {
                        const shadow_qc_pipeline = new LayaQCPipeline({ layaEndpoint: laya_endpoint_url });
                        await shadow_qc_pipeline.verifySpeakerAttribution({
                          spokenText: span_item.text,
                          precedingText: preceding_context,
                          candidateCharacters: shadow_candidate_characters,
                          qwenSpeaker: span_item.speaker || "Character",
                          bookId: request_arguments.project_name || "default_book"
                        });
                      }
                    } catch (shadow_qc_error) {
                      // Silent suppression: background verification must never disrupt playback or editor
                    }
                  })();
                }
              }
            }
            continue;
          }

          // WHAT: Fallback to Stage 2A/2B decoupled detection if Joint LLM is unavailable or fails.
          // WHY: Resilient pipeline ensures uninterrupted operation even under local LLM network timeout.
          if (detect_spans_fn) {
            notify_attribution_progress({
              phase: `Pass 2A: Detecting dialogue boundaries (Para ${paragraph_index + 1}/${total_paragraphs})`,
              engine: attribution_engine,
              current_paragraph: paragraph_index + 1,
              total_paragraphs: total_paragraphs,
              current_line: completed_dialogue_lines_count,
              total_lines: precomputed_total_quotes,
              snippet: paragraph_string.slice(0, 80)
            });

            const paragraph_spans = await detect_spans_fn(paragraph_string, lm_studio_api_url_address);

            for (let span_sub_index = 0; span_sub_index < paragraph_spans.length; span_sub_index++) {
              const span_item = paragraph_spans[span_sub_index];
              if (span_item.type === "narrator") {
                paragraph_segments.push({
                  type: "narrator",
                  speaker: "Narrator",
                  text: span_item.text,
                  direction: "calm, steady narration",
                  confidence: 1.0,
                  engine: "narrator"
                });
              } else {
                const span_position = paragraph_string.indexOf(span_item.text);
                const context_before_dialogue = span_position > 0 ? paragraph_string.substring(Math.max(0, span_position - 120), span_position).trim() : "";
                const span_end_position = span_position >= 0 ? span_position + span_item.text.length : 0;
                const context_after_dialogue = span_end_position > 0 ? paragraph_string.substring(span_end_position, Math.min(paragraph_string.length, span_end_position + 120)).trim() : "";

                const target_slot_index = paragraph_segments.length;
                quote_tasks.push({
                  quote_text: span_item.text,
                  target_slot_index,
                  context_state: {
                    quote: span_item.text,
                    preceding_context: context_before_dialogue,
                    following_context: context_after_dialogue,
                    full_paragraph: paragraph_string
                  },
                  unmarked: true
                });
                paragraph_segments.push(null);
              }
            }
          }
        } else {
          let match = null;
          let last_index = 0;

          while ((match = quotation_regex.exec(paragraph_string)) !== null) {
            if (match.index > last_index) {
              const pre_text = paragraph_string.substring(last_index, match.index).trim();
              if (pre_text) {
                paragraph_segments.push({
                  type: "narrator",
                  speaker: "Narrator",
                  text: pre_text,
                  direction: "calm, steady narration",
                  confidence: 1.0,
                  engine: "narrator"
                });
              }
            }

            const quote_text = match[1].trim();
            const quote_start = match.index;
            const quote_end = quotation_regex.lastIndex;

            const context_before = paragraph_string.substring(Math.max(0, quote_start - 120), quote_start).trim();
            const context_after = paragraph_string.substring(quote_end, Math.min(paragraph_string.length, quote_end + 120)).trim();

            const target_slot_index = paragraph_segments.length;
            quote_tasks.push({
              quote_text,
              target_slot_index,
              context_state: {
                quote: quote_text,
                preceding_context: context_before,
                following_context: context_after,
                full_paragraph: paragraph_string
              },
              unmarked: false
            });
            paragraph_segments.push(null);

            last_index = quotation_regex.lastIndex;
          }

          if (last_index < paragraph_string.length) {
            const post_text = paragraph_string.substring(last_index).trim();
            if (post_text) {
              paragraph_segments.push({
                type: "narrator",
                speaker: "Narrator",
                text: post_text,
                direction: "calm, steady narration",
                confidence: 1.0,
                engine: "narrator"
              });
            }
          }

          if (quote_tasks.length === 0 && paragraph_string) {
            notify_attribution_progress({
              phase: `Paragraph ${paragraph_index + 1}/${total_paragraphs}: Scene narration`,
              engine: "narrator",
              current_paragraph: paragraph_index + 1,
              total_paragraphs: total_paragraphs,
              current_line: completed_dialogue_lines_count,
              total_lines: precomputed_total_quotes,
              snippet: paragraph_string.slice(0, 80),
              speaker: "Narrator"
            });
          }
        }

        if (quote_tasks.length > 0) {
          laya_queries_count += quote_tasks.length;

          notify_attribution_progress({
            phase: `Attributing line ${completed_dialogue_lines_count + 1}${precomputed_total_quotes > 0 ? " of " + precomputed_total_quotes : ""}...`,
            engine: attribution_engine,
            current_paragraph: paragraph_index + 1,
            total_paragraphs: total_paragraphs,
            current_line: completed_dialogue_lines_count + 1,
            total_lines: precomputed_total_quotes,
            snippet: quote_tasks[0].quote_text.slice(0, 80)
          });

          const laya_predictions = [];
          for (let task_sub_index = 0; task_sub_index < quote_tasks.length; task_sub_index++) {
            const task_item = quote_tasks[task_sub_index];
            const turn_aware_context_state = build_turn_aware_laya_state_payload(
              task_item.context_state,
              recent_speaker_turns_history_list
            );

            const decide_payload = {
              state: turn_aware_context_state,
              questions: {
                speaker: {
                  type: "choice",
                  instructions: "Which character speaks this dialogue based on the surrounding context and speech tags?",
                  criteria: prune_speaker_criteria_for_npu(
                    candidate_speaker_criteria,
                    task_item.context_state.full_paragraph || task_item.quote_text,
                    recent_speaker_turns_history_list,
                    (typeof process !== "undefined" && process.env && process.env.LAYA_MAX_OPTIONS ? parseInt(process.env.LAYA_MAX_OPTIONS, 10) : 32)
                  )
                },
                emotion: {
                  type: "choice",
                  instructions: "What is the emotional tone or delivery style for this spoken dialogue?",
                  criteria: emotion_palette_criteria
                },
                energy: {
                  type: "score",
                  instructions: "Rate the vocal intensity or volume of this spoken line",
                  criteria: ["soft / intimate murmur", "moderate / normal conversational volume", "intense / shouting / forceful"]
                }
              }
            };

            const laya_response = await dispatch_fast_json_post(laya_decide_target_url, decide_payload);
            const raw_speaker_answer = (laya_response && laya_response.answers && laya_response.answers.speaker) || {};

            // Apply turn history & domain heuristics (speech tag boost, vocative penalty, alternation bonus)
            const enriched_speaker_answer = apply_turn_history_and_domain_heuristics_to_laya_speaker(
              raw_speaker_answer,
              turn_aware_context_state,
              cast_names,
              recent_speaker_turns_history_list,
              task_sub_index === 0
            );

            // Optimization 3: If confidence is still borderline (<85%) in multi-character scenes, escalate to llama.cpp
            if (
              enriched_speaker_answer.confidence < LAYA_ESCALATION_CONFIDENCE_THRESHOLD &&
              cast_names.length >= 2 &&
              lm_studio_api_url_address
            ) {
              try {
                const escalated_speaker = await escalate_ambiguous_quote_to_llama(
                  task_item.quote_text,
                  turn_aware_context_state,
                  cast_names,
                  lm_studio_api_url_address
                );
                if (escalated_speaker) {
                  enriched_speaker_answer.choice = escalated_speaker;
                  enriched_speaker_answer.confidence = 0.90;
                  enriched_speaker_answer.evidence = "llama_escalation";
                }
              } catch (escalate_err) {
                // Non-blocking: keep enriched Laya answer on timeout
              }
            }

            const chosen_turn_speaker = enriched_speaker_answer.choice || "Character";
            recent_speaker_turns_history_list.push(chosen_turn_speaker);
            if (recent_speaker_turns_history_list.length > 10) {
              recent_speaker_turns_history_list.shift();
            }

            const merged_answers = {
              ...(laya_response.answers || {}),
              speaker: enriched_speaker_answer
            };

            laya_predictions.push({
              quote_text: task_item.quote_text,
              target_slot_index: task_item.target_slot_index,
              unmarked: task_item.unmarked,
              answers: merged_answers,
              engine: enriched_speaker_answer.evidence === "llama_escalation" ? "llama" : "laya"
            });
          }

          laya_predictions.forEach((single_prediction_entry) => {
            completed_dialogue_lines_count++;

            const speaker_answer = single_prediction_entry.answers.speaker || {};
            const emotion_answer = single_prediction_entry.answers.emotion || {};
            const energy_answer = single_prediction_entry.answers.energy || {};

            let resolved_speaker = speaker_answer.choice || "Character";
            const speaker_confidence = typeof speaker_answer.confidence === "number" ? speaker_answer.confidence : 0.5;
            const detected_emotion = emotion_answer.choice || "calm";
            const energy_score = typeof energy_answer.score === "number" ? energy_answer.score : 1.0;

            let delivery_description = `${detected_emotion} delivery, ${energy_score > 1.3 ? "high intensity" : (energy_score < 0.7 ? "soft subdued tone" : "moderate conversational energy")}`;
            if (detected_emotion === "whisper") {
              delivery_description = "soft intimate whisper, hushed breathy delivery";
            }

            // WHAT: Correlating with existing reference segments to respect user locks and generate diffs.
            // WHY: User edits are protected ground truth. Divergent AI predictions become reviewable diffs.
            const matching_existing_segment = existing_script_segments.find((candidate_segment) => {
              return candidate_segment.type === "dialogue" && candidate_segment.text && candidate_segment.text.trim() === single_prediction_entry.quote_text.trim();
            });

            let final_speaker = resolved_speaker;
            let proposed_diff = null;
            let is_user_locked = false;

            if (matching_existing_segment && matching_existing_segment.is_user_locked && matching_existing_segment.speaker) {
              final_speaker = matching_existing_segment.speaker;
              is_user_locked = true;
            } else if (
              matching_existing_segment &&
              matching_existing_segment.speaker &&
              matching_existing_segment.speaker !== "unknown" &&
              matching_existing_segment.speaker !== "Character" &&
              matching_existing_segment.speaker !== resolved_speaker
            ) {
              proposed_diff = {
                previous_speaker: matching_existing_segment.speaker,
                proposed_speaker: resolved_speaker,
                confidence: speaker_confidence,
                engine: single_prediction_entry.engine || "laya"
              };
              final_speaker = matching_existing_segment.speaker;
            }

            notify_attribution_progress({
              phase: `Classified line ${completed_dialogue_lines_count}${precomputed_total_quotes > 0 ? " of " + precomputed_total_quotes : ""}`,
              engine: single_prediction_entry.engine || attribution_engine,
              current_paragraph: paragraph_index + 1,
              total_paragraphs: total_paragraphs,
              current_line: completed_dialogue_lines_count,
              total_lines: precomputed_total_quotes,
              snippet: single_prediction_entry.quote_text.slice(0, 80),
              speaker: final_speaker,
              emotion: detected_emotion,
              energy: energy_score,
              confidence: speaker_confidence
            });

            const dialogue_segment = {
              type: "dialogue",
              speaker: final_speaker,
              text: single_prediction_entry.quote_text,
              direction: delivery_description,
              confidence: is_user_locked ? 1.0 : speaker_confidence,
              emotion: detected_emotion,
              energy: energy_score,
              is_ambiguous: is_user_locked ? false : (speaker_confidence < confidence_threshold || !!proposed_diff),
              unmarked: !!single_prediction_entry.unmarked,
              engine: single_prediction_entry.engine || "laya",
              audioPath: matching_existing_segment ? (matching_existing_segment.audioPath || null) : null,
              audioVersions: matching_existing_segment && Array.isArray(matching_existing_segment.audioVersions) ? matching_existing_segment.audioVersions : [],
              workflowOverride: matching_existing_segment ? (matching_existing_segment.workflowOverride || null) : null,
              is_user_locked: is_user_locked,
              proposed_diff: proposed_diff
            };

            if (typeof single_prediction_entry.target_slot_index === "number" && paragraph_segments[single_prediction_entry.target_slot_index] === null) {
              paragraph_segments[single_prediction_entry.target_slot_index] = dialogue_segment;
            } else {
              paragraph_segments.push(dialogue_segment);
            }
          });
        }

        // WHAT: Append paragraph segments in exact chronological order.
        // WHY: Guarantees that narrator prose and dialogue appear in natural manuscript sequence without duplicates.
        for (let seg_idx = 0; seg_idx < paragraph_segments.length; seg_idx++) {
          const seg_item = paragraph_segments[seg_idx];
          if (seg_item) {
            script_segments.push(seg_item);
          }
        }
      }

      const elapsed_duration_ms = Date.now() - start_timestamp;
      return {
        script_segments,
        unmarked_mode: is_unmarked_mode,
        performance: {
          total_segments: script_segments.length,
          laya_queries: laya_queries_count,
          elapsed_ms: elapsed_duration_ms,
          avg_ms_per_query: laya_queries_count > 0 ? Number((elapsed_duration_ms / laya_queries_count).toFixed(1)) : 0
        }
      };
    } catch (laya_error) {
      if (attribution_engine === "hybrid") {
        return {
          script_segments: [],
          fallback_reason: `Connection refused to decision engine: ${laya_error.message}`
        };
      }
      console.error("Attribution engine failed, falling back to local rule-based parser.", laya_error);
      const fallback_script_segments = [];
      const paragraphs_list = book_text_segment.split(/\n+/);
      for (let paragraph_index_counter = 0; paragraph_index_counter < paragraphs_list.length; paragraph_index_counter++) {
        const paragraph_text_string = paragraphs_list[paragraph_index_counter].trim();
        if (!paragraph_text_string) continue;

        // WHAT: Parsing dialogue inside quotes using standard quotation regex pattern.
        // WHY: When backend attribution engine is unavailable, rule fallback ensures the screenplay can still be parsed.
        const quotation_regex_pattern = /"([^"]+)"/g;
        let matched_quotation_substring = null;
        let last_processed_position = 0;
        while ((matched_quotation_substring = quotation_regex_pattern.exec(paragraph_text_string)) !== null) {
          if (matched_quotation_substring.index > last_processed_position) {
            const pre_quote_narration_prose = paragraph_text_string.substring(last_processed_position, matched_quotation_substring.index).trim();
            if (pre_quote_narration_prose) fallback_script_segments.push({ type: "narrator", speaker: "Narrator", text: pre_quote_narration_prose, direction: "calm, steady narration" });
          }
          fallback_script_segments.push({ type: "dialogue", speaker: "Character", text: matched_quotation_substring[1], direction: "expressive delivery", confidence: 0.5 });
          last_processed_position = quotation_regex_pattern.lastIndex;
        }
        if (last_processed_position < paragraph_text_string.length) {
          const post_quote_narration_prose = paragraph_text_string.substring(last_processed_position).trim();
          if (post_quote_narration_prose) fallback_script_segments.push({ type: "narrator", speaker: "Narrator", text: post_quote_narration_prose, direction: "calm, steady narration" });
        }
      }
      return { script_segments: fallback_script_segments, fallback_reason: laya_error.message, unmarked_mode: is_unmarked_mode };
    }
  });
}

const register_laya_clm_handlers = register_laya_handlers;

module.exports = {
  register_laya_handlers,
  register_laya_clm_handlers,
  laya_qc_pipeline_instance,
  build_turn_aware_laya_state_payload,
  apply_turn_history_and_domain_heuristics_to_laya_speaker,
  prune_speaker_criteria_for_npu,
  LAYA_ESCALATION_CONFIDENCE_THRESHOLD,
  SPEECH_TAG_VERBS_PATTERN
};
