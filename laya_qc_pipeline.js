const filesystem_module = require('fs');
const path_module = require('path');
const crypto_module = require('crypto');
const {
  RELATION_TYPES,
  RELATION_TONES
} = require('./constants/relationship_taxonomy');
const { write_file_atomically } = require('./services/atomic_file_service');

const LAYA_QUERY_TIMEOUT_MS = 30000;

function resolve_max_options_ceiling(raw_value, fallback = 32) {
  const parsed_value = typeof raw_value === 'number' ? raw_value : parseInt(raw_value, 10);
  return Number.isInteger(parsed_value) && parsed_value > 0 ? parsed_value : fallback;
}

/**
 * Laya Quality Control (QC) Pipeline
 * 
 * Pure Functional Core + Imperative Shell Architecture:
 * - Functional Core: Pure deterministic transformations for question formatting,
 *   candidate selection, mathematical temperature scaling, log-odds transformation,
 *   and verdict evaluation with zero side effects.
 * - Imperative Shell: Isolated file I/O (JSONL append, config load) and network dispatch.
 * - Backwards Compatibility: LayaQCPipeline class acts as a thin delegation façade.
 */

const DEFAULT_LOG_PATH = path_module.join(__dirname, 'benchmarks', 'qc_calibration_log.jsonl');
const DEFAULT_CONFIG_PATH = path_module.join(__dirname, 'benchmarks', 'calibrated_qc_config.json');

// =========================================================================
// SECTION 1: PURE FUNCTIONAL CORE (MATHEMATICAL TRANSFORMATIONS & LOGIC)
// =========================================================================

/**
 * WHAT: Deterministic mathematical scaling from raw probability to calibrated probability via temperature scaling.
 * WHY:  Pure functional calculation isolating temperature scaling, epsilon clamping, log-odds transformation, and threshold gating.
 *
 * @param {Readonly<Object>|null} task_calibration_configuration - Calibration config for the specific question type.
 * @param {number} raw_input_probability_value - Raw uncalibrated output probability from Laya.
 * @returns {Readonly<Object>} Calibrated metrics and quality gate decision.
 */
function compute_calibrated_probability_and_gate(task_calibration_configuration, raw_input_probability_value) {
  const safe_raw_probability = Number.isFinite(raw_input_probability_value) ? raw_input_probability_value : 0.5;
  const raw_fitted_temperature_scalar = task_calibration_configuration && task_calibration_configuration.fitted_temperature;
  if (!task_calibration_configuration || !Number.isFinite(raw_fitted_temperature_scalar) || raw_fitted_temperature_scalar <= 0) {
    return {
      calibrated_probability: safe_raw_probability,
      is_calibrated: false,
      is_provisional: true,
      boundary_pegged: false,
      effective_temperature: 1.0,
      gate_status: 'needs_review'
    };
  }

  const is_provisional_sample = Boolean(task_calibration_configuration.is_provisional);
  const has_hit_search_boundary = Boolean(task_calibration_configuration.boundary_pegged);

  let effective_calibration_temperature_scalar = raw_fitted_temperature_scalar;
  if (has_hit_search_boundary && is_provisional_sample) {
    effective_calibration_temperature_scalar = Math.max(0.5, Math.min(2.0, raw_fitted_temperature_scalar));
  }

  const numerical_stability_epsilon = 1e-6;
  const clamped_probability_value = Math.max(
    numerical_stability_epsilon,
    Math.min(1 - numerical_stability_epsilon, safe_raw_probability)
  );
  const calculated_log_odds_logit = Math.log(clamped_probability_value / (1 - clamped_probability_value));
  const calibrated_scaled_probability = 1 / (1 + Math.exp(-calculated_log_odds_logit / effective_calibration_temperature_scalar));

  const auto_approve_minimum_threshold = Number.isFinite(task_calibration_configuration.auto_approve_threshold)
    ? task_calibration_configuration.auto_approve_threshold
    : 0.90;
  const human_review_warning_threshold = Number.isFinite(task_calibration_configuration.review_threshold)
    ? task_calibration_configuration.review_threshold
    : 0.50;

  let evaluated_quality_gate_status = 'needs_review';
  if (calibrated_scaled_probability >= auto_approve_minimum_threshold) {
    evaluated_quality_gate_status = 'auto_approved';
  } else if (calibrated_scaled_probability < human_review_warning_threshold) {
    evaluated_quality_gate_status = 'flagged_disagreement';
  }

  return {
    calibrated_probability: Number(calibrated_scaled_probability.toFixed(4)),
    is_calibrated: true,
    is_provisional: is_provisional_sample,
    boundary_pegged: has_hit_search_boundary,
    effective_temperature: effective_calibration_temperature_scalar,
    gate_status: evaluated_quality_gate_status
  };
}

/**
 * WHAT: Clamps candidate characters to at most 32 choices to stay within Laya NPU static graph limits (KMAX=32).
 * WHY:  Pure functional selection guaranteeing that qwenSpeaker and Narrator are prioritized,
 *       context-mentioned characters are favored, and candidates never exceed maximum_options_ceiling.
 *
 * @param {readonly string[]} candidate_characters_list - Full list of candidate names.
 * @param {string|null} claimed_speaker_name - Speaker predicted by LLM.
 * @param {string} surrounding_context_string - Text surrounding dialogue.
 * @param {number} maximum_options_ceiling - NPU graph capacity limit (defaults to LAYA_MAX_OPTIONS env or 32).
 * @returns {readonly string[]} Clamped candidate array with length <= maximum_options_ceiling.
 */
function prune_candidate_characters_for_npu(
  candidate_characters_list = [],
  claimed_speaker_name = null,
  surrounding_context_string = '',
  maximum_options_ceiling = (typeof process !== "undefined" && process.env ? process.env.LAYA_MAX_OPTIONS : 32)
) {
  const safe_ceiling = resolve_max_options_ceiling(maximum_options_ceiling, 32);
  const safe_candidates = Array.isArray(candidate_characters_list)
    ? candidate_characters_list.filter(single_name => typeof single_name === 'string' && single_name.length > 0)
    : [];
  if (safe_candidates.length <= safe_ceiling) {
    return [...safe_candidates];
  }

  const selected_candidate_name_set = new Set();

  // 1. Always retain claimed speaker so agreement check remains valid
  if (typeof claimed_speaker_name === 'string' && safe_candidates.includes(claimed_speaker_name)) {
    selected_candidate_name_set.add(claimed_speaker_name);
  }

  // 2. Always retain Narrator if present in the candidate pool
  const narrator_candidate_name = safe_candidates.find(
    single_name => single_name.toLowerCase() === 'narrator'
  );
  if (narrator_candidate_name && selected_candidate_name_set.size < safe_ceiling) {
    selected_candidate_name_set.add(narrator_candidate_name);
  }

  // 3. Prioritize characters mentioned in the surrounding context or spoken line
  const lower_case_context_string = String(surrounding_context_string || '').toLowerCase();
  for (const single_character_name of safe_candidates) {
    if (selected_candidate_name_set.size >= safe_ceiling) break;
    if (lower_case_context_string.includes(single_character_name.toLowerCase())) {
      selected_candidate_name_set.add(single_character_name);
    }
  }

  // 4. Fill remaining slots from the general candidate list
  for (const single_character_name of safe_candidates) {
    if (selected_candidate_name_set.size >= safe_ceiling) break;
    selected_candidate_name_set.add(single_character_name);
  }

  return Array.from(selected_candidate_name_set);
}

/**
 * WHAT: Pure constructor for immutable QC decision log records.
 * WHY:  Standardizes record creation across all 4 gates matching Phase 0 exact JSONL schema.
 */
function format_qc_decision_record({
  decision_identifier = crypto_module.randomUUID(),
  iso_timestamp_string = new Date().toISOString(),
  question_type,
  qwen_claim = null,
  laya_state = '',
  laya_criteria = {},
  laya_raw_probability = 0.5,
  laya_choice = null,
  human_verdict = null,
  book_id = 'default_book',
  notes = null,
  elapsed_ms = 0,
  is_agreement = null
}) {
  return Object.freeze({
    id: decision_identifier,
    timestamp: iso_timestamp_string,
    question_type,
    qwen_claim: qwen_claim !== undefined ? qwen_claim : null,
    laya_state: laya_state || '',
    laya_criteria: laya_criteria || {},
    laya_raw_probability: typeof laya_raw_probability === 'number' ? laya_raw_probability : 0.5,
    laya_choice: laya_choice || null,
    human_verdict: human_verdict !== undefined ? human_verdict : null,
    book_id: book_id || 'default_book',
    notes: notes || null,
    elapsed_ms: elapsed_ms || 0,
    is_agreement: is_agreement !== undefined ? is_agreement : null
  });
}

// =========================================================================
// SECTION 2: IMPERATIVE SHELL (ISOLATED DISK & NETWORK OPERATIONS)
// =========================================================================

/**
 * WHAT: Reads calibration configuration from disk safely.
 * WHY:  Encapsulates file system reading and JSON parsing with structured fallbacks.
 */
function read_calibration_configuration_file(configuration_file_path = DEFAULT_CONFIG_PATH) {
  if (filesystem_module.existsSync(configuration_file_path)) {
    try {
      const raw_file_content_string = filesystem_module.readFileSync(configuration_file_path, 'utf8');
      return JSON.parse(raw_file_content_string);
    } catch (file_read_exception) {
      console.warn('LayaQCPipeline: Failed to load calibration config, using uncalibrated defaults.', file_read_exception.message);
    }
  }
  return { tasks: {} };
}

/**
 * WHAT: Appends an immutable decision record to the calibration log file.
 * WHY:  Maintains append-only audit trail for Phase 0 logging without mutating existing records.
 */
function append_qc_log_record_to_file(destination_log_file_path, log_record_object) {
  const destination_directory_path = path_module.dirname(destination_log_file_path);
  if (!filesystem_module.existsSync(destination_directory_path)) {
    try {
      filesystem_module.mkdirSync(destination_directory_path, { recursive: true });
    } catch (directory_creation_exception) {
      console.warn('LayaQCPipeline: Could not create log directory', directory_creation_exception.message);
    }
  }

  try {
    filesystem_module.appendFileSync(destination_log_file_path, JSON.stringify(log_record_object) + '\n', 'utf8');
  } catch (file_append_exception) {
    console.warn('LayaQCPipeline: Failed to append to calibration log', file_append_exception.message);
  }
}

/**
 * WHAT: Reads logged decision lines from disk and parses them into records.
 * WHY:  Provides clean input stream for calibration curve fitting scripts.
 */
function read_logged_decisions_from_file(log_file_path) {
  if (!filesystem_module.existsSync(log_file_path)) return [];
  try {
    const file_contents_string = filesystem_module.readFileSync(log_file_path, 'utf8');
    const parsed_records = [];
    for (const raw_line of file_contents_string.split('\n')) {
      const trimmed_line = raw_line.trim();
      if (!trimmed_line) continue;
      try {
        parsed_records.push(JSON.parse(trimmed_line));
      } catch (line_parse_error) {
        console.warn('LayaQCPipeline: Skipping corrupt JSONL line', line_parse_error.message);
      }
    }
    return parsed_records;
  } catch (file_read_exception) {
    console.warn('LayaQCPipeline: Failed to read calibration log', file_read_exception.message);
    return [];
  }
}

/**
 * WHAT: Retroactively updates a logged decision with human ground truth verdict atomically.
 * WHY:  Supports Phase 2 user review feedback loops without corrupting the log on crash or single bad line.
 */
function update_human_verdict_in_log_file(log_file_path, record_identifier, verdict_boolean, notes_string = null) {
  if (!filesystem_module.existsSync(log_file_path)) return false;
  try {
    const raw_lines_list = filesystem_module.readFileSync(log_file_path, 'utf8').split('\n').filter(Boolean);
    let was_record_updated = false;

    const transformed_lines_list = raw_lines_list.map(single_line_string => {
      try {
        const parsed_record = JSON.parse(single_line_string);
        if (parsed_record && parsed_record.id === record_identifier) {
          was_record_updated = true;
          const updated_record = {
            ...parsed_record,
            human_verdict: verdict_boolean,
            ...(notes_string ? { notes: notes_string } : {})
          };
          return JSON.stringify(updated_record);
        }
        return single_line_string;
      } catch (_) {
        return single_line_string;
      }
    });

    if (was_record_updated) {
      write_file_atomically(log_file_path, transformed_lines_list.join('\n') + '\n');
    }
    return was_record_updated;
  } catch (file_write_exception) {
    console.warn('LayaQCPipeline: Failed to record human verdict', file_write_exception.message);
    return false;
  }
}

/**
 * WHAT: Dispatches a question payload to Laya /decide endpoint over HTTP with an explicit timeout.
 * WHY:  Encapsulates network request latency measurement and prevents hung endpoints from stalling callers.
 */
async function dispatch_laya_query_request(endpoint_base_url, state_payload, questions_payload, timeout_ms = LAYA_QUERY_TIMEOUT_MS) {
  const start_timestamp_ms = performance.now();
  try {
    const clean_endpoint_string = String(endpoint_base_url || '').replace(/\/+$/, '');
    let is_port_8700 = false;
    try {
      is_port_8700 = new URL(clean_endpoint_string).port === '8700';
    } catch (_) {
      is_port_8700 = false;
    }

    const target_request_url = clean_endpoint_string.endsWith('/v1/systemone') || clean_endpoint_string.endsWith('/decide')
      ? clean_endpoint_string
      : (is_port_8700 || clean_endpoint_string.endsWith('/v1')
          ? (clean_endpoint_string.endsWith('/v1') ? `${clean_endpoint_string}/systemone` : `${clean_endpoint_string}/v1/systemone`)
          : `${clean_endpoint_string}/decide`);

    const network_response = await fetch(target_request_url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: state_payload, questions: questions_payload }),
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(timeout_ms)
        : undefined
    });

    if (!network_response.ok) {
      throw new Error(`Laya HTTP ${network_response.status}: ${network_response.statusText}`);
    }

    const response_json_data = await network_response.json();
    const elapsed_milliseconds = performance.now() - start_timestamp_ms;
    return {
      answers: response_json_data.answers || {},
      elapsed_ms: elapsed_milliseconds,
      usage: response_json_data.usage || null,
      error: null
    };
  } catch (network_query_exception) {
    const elapsed_milliseconds = performance.now() - start_timestamp_ms;
    return {
      answers: {},
      elapsed_ms: elapsed_milliseconds,
      usage: null,
      error: network_query_exception.message
    };
  }
}

// =========================================================================
// SECTION 3: BACKWARDS-COMPATIBLE FAÇADE CLASS
// =========================================================================

/**
 * WHAT: Backwards-compatible facade class delegating to the Pure Functional Core.
 * WHY:  Preserves full compatibility with existing services and tests while ensuring
 *       underlying logic is pure and modular.
 */
class LayaQCPipeline {
  constructor(pipeline_options = {}) {
    this.layaEndpoint = (pipeline_options.layaEndpoint || 'http://127.0.0.1:8765').replace(/\/+$/, '');
    this.logFilePath = pipeline_options.logFilePath || DEFAULT_LOG_PATH;
    this.configFilePath = pipeline_options.configFilePath || DEFAULT_CONFIG_PATH;
    this.mode = pipeline_options.mode || 'log_only';

    const log_directory_path = path_module.dirname(this.logFilePath);
    if (!filesystem_module.existsSync(log_directory_path)) {
      try {
        filesystem_module.mkdirSync(log_directory_path, { recursive: true });
      } catch (file_system_exception) {
        console.warn('LayaQCPipeline: Could not create log directory', file_system_exception.message);
      }
    }

    this.calibrationConfig = this.loadCalibrationConfig();
  }

  loadCalibrationConfig() {
    return read_calibration_configuration_file(this.configFilePath);
  }

  logDecision(entry_data) {
    const formatted_record = format_qc_decision_record(entry_data);
    append_qc_log_record_to_file(this.logFilePath, formatted_record);
    return formatted_record;
  }

  loadLoggedDecisions() {
    return read_logged_decisions_from_file(this.logFilePath);
  }

  recordHumanVerdict(record_identifier, verdict_boolean, notes_string = null) {
    return update_human_verdict_in_log_file(this.logFilePath, record_identifier, verdict_boolean, notes_string);
  }

  async _queryLaya(state_payload, questions_payload) {
    return dispatch_laya_query_request(this.layaEndpoint, state_payload, questions_payload);
  }

  _applyCalibration(task_question_type_identifier, raw_input_probability_value) {
    const task_calibration_configuration = this.calibrationConfig.tasks?.[task_question_type_identifier];
    return compute_calibrated_probability_and_gate(task_calibration_configuration, raw_input_probability_value);
  }

  _pruneCandidatesForNpu(candidate_list, claimed_speaker, surrounding_context, maximum_options = (typeof process !== "undefined" && process.env && process.env.LAYA_MAX_OPTIONS ? parseInt(process.env.LAYA_MAX_OPTIONS, 10) : 32)) {
    return prune_candidate_characters_for_npu(candidate_list, claimed_speaker, surrounding_context, maximum_options);
  }

  // GATE 1: Character Existence Verification (Pass 1A)
  async verifyCharacterPresence({ characterName, citedIntro, bookId = 'default_book', humanVerdict = null }) {
    const question_key = 'is_character_present';
    const instructions = `Does this passage feature, introduce, or mention a character named ${characterName}?`;
    const questions_payload = {
      [question_key]: {
        type: 'noul',
        instructions
      }
    };

    const laya_response = await this._queryLaya(citedIntro, questions_payload);
    const answer_object = laya_response.answers[question_key] || {};
    const raw_noul_probability = typeof answer_object.noul === 'number' ? answer_object.noul : 0.5;

    const calibration_result = this._applyCalibration('character_existence', raw_noul_probability);

    const log_entry = this.logDecision({
      question_type: 'character_existence',
      qwen_claim: characterName,
      laya_state: citedIntro,
      laya_criteria: { instructions },
      laya_raw_probability: raw_noul_probability,
      laya_choice: raw_noul_probability >= 0.5 ? 'present' : 'absent',
      human_verdict: humanVerdict,
      book_id: bookId,
      elapsed_ms: laya_response.elapsed_ms
    });

    return {
      id: log_entry.id,
      question_type: 'character_existence',
      character_name: characterName,
      raw_probability: raw_noul_probability,
      calibrated_probability: calibration_result.calibrated_probability,
      is_provisional: calibration_result.is_provisional,
      boundary_pegged: calibration_result.boundary_pegged,
      decision: raw_noul_probability >= 0.5 ? 'verified' : 'unverified',
      calibrated_gate_status: calibration_result.gate_status,
      gate_status: this.mode === 'log_only' ? 'needs_review' : calibration_result.gate_status,
      pipeline_mode: this.mode,
      elapsed_ms: laya_response.elapsed_ms,
      error: laya_response.error
    };
  }

  // GATE 2: Relationship Evidence Citation Verification (Pass 1B)
  async verifyRelationshipCitation({ charA, charB, relationType, relationTone = null, citedEvidence, bookId = 'default_book', humanVerdict = null }) {
    const normalized_relation_type_candidate = (relationType || '').toLowerCase().trim();
    const normalized_type = RELATION_TYPES.includes(normalized_relation_type_candidate)
      ? normalized_relation_type_candidate
      : 'unknown';

    const normalized_tone = (relationTone && RELATION_TONES.includes(relationTone.toLowerCase().trim()))
      ? relationTone.toLowerCase().trim()
      : null;

    const question_key = 'evidence_supports_relation';
    const tone_description = normalized_tone ? ` with a ${normalized_tone} tone` : '';
    const instructions = `Does this cited passage provide direct evidence of a ${normalized_type} relationship${tone_description} between ${charA} and ${charB}?`;
    const questions_payload = {
      [question_key]: {
        type: 'noul',
        instructions
      }
    };

    const laya_response = await this._queryLaya(citedEvidence, questions_payload);
    const answer_object = laya_response.answers[question_key] || {};
    const raw_noul_probability = typeof answer_object.noul === 'number' ? answer_object.noul : 0.5;

    const calibration_result = this._applyCalibration('relationship_evidence', raw_noul_probability);

    const log_entry = this.logDecision({
      question_type: 'relationship_evidence',
      qwen_claim: `${charA} <-> ${charB}: ${normalized_type}${normalized_tone ? ` (${normalized_tone})` : ''}`,
      laya_state: citedEvidence,
      laya_criteria: { instructions },
      laya_raw_probability: raw_noul_probability,
      laya_choice: raw_noul_probability >= 0.5 ? 'supported' : 'unsupported',
      human_verdict: humanVerdict,
      book_id: bookId,
      elapsed_ms: laya_response.elapsed_ms
    });

    return {
      id: log_entry.id,
      question_type: 'relationship_evidence',
      char_a: charA,
      char_b: charB,
      relation_type: normalized_type,
      relation_tone: normalized_tone,
      raw_probability: raw_noul_probability,
      calibrated_probability: calibration_result.calibrated_probability,
      is_provisional: calibration_result.is_provisional,
      boundary_pegged: calibration_result.boundary_pegged,
      decision: raw_noul_probability >= 0.5 ? 'citation_supported' : 'citation_unsupported',
      alert_status: raw_noul_probability >= 0.5 ? 'ok' : 'unsupported_citation',
      calibrated_gate_status: calibration_result.gate_status,
      gate_status: this.mode === 'log_only' ? 'needs_review' : calibration_result.gate_status,
      pipeline_mode: this.mode,
      elapsed_ms: laya_response.elapsed_ms,
      error: laya_response.error
    };
  }

  // GATE 3: Narrow-Window Dialogue Attribution Verification (Pass 2)
  async verifySpeakerAttribution({ spokenText, precedingText, candidateCharacters, qwenSpeaker, bookId = 'default_book', humanVerdict = null }) {
    const question_key = 'speaker_choice';
    const safe_candidates_list = prune_candidate_characters_for_npu(
      candidateCharacters,
      qwenSpeaker,
      `${precedingText || ''} ${spokenText || ''}`,
      resolve_max_options_ceiling(typeof process !== "undefined" && process.env ? process.env.LAYA_MAX_OPTIONS : 32, 32)
    );

    const criteria_map = Object.create(null);
    for (const single_character_name of safe_candidates_list) {
      if (single_character_name.toLowerCase() === 'narrator') {
        criteria_map[single_character_name] = 'narrative exposition, scene description, setting, third-person commentary';
      } else {
        criteria_map[single_character_name] = `Spoken words spoken by ${single_character_name}`;
      }
    }

    const narrow_state_string = `Preceding: ${precedingText || '(start of scene)'}\nSpoken: "${spokenText}"`;
    const instructions = `Who speaks the line "${spokenText}"?`;
    const questions_payload = {
      [question_key]: {
        type: 'choice',
        instructions,
        criteria: criteria_map
      }
    };

    const laya_response = await this._queryLaya(narrow_state_string, questions_payload);
    const answer_object = laya_response.answers[question_key] || {};
    const laya_choice = answer_object.choice || safe_candidates_list[0] || 'Narrator';
    const raw_confidence_probability = typeof answer_object.confidence === 'number' && Number.isFinite(answer_object.confidence)
      ? answer_object.confidence
      : 0.5;

    const is_agreement = Boolean(
      typeof qwenSpeaker === 'string' &&
      typeof laya_choice === 'string' &&
      qwenSpeaker.trim().toLowerCase() === laya_choice.trim().toLowerCase()
    );

    const calibration_result = this._applyCalibration('speaker_attribution', raw_confidence_probability);

    const log_entry = this.logDecision({
      question_type: 'speaker_attribution',
      qwen_claim: qwenSpeaker,
      laya_state: narrow_state_string,
      laya_criteria: criteria_map,
      laya_raw_probability: raw_confidence_probability,
      laya_choice,
      is_agreement,
      human_verdict: humanVerdict,
      book_id: bookId,
      elapsed_ms: laya_response.elapsed_ms
    });

    return {
      id: log_entry.id,
      question_type: 'speaker_attribution',
      spoken_text: spokenText,
      qwen_speaker: qwenSpeaker,
      laya_choice,
      raw_probability: raw_confidence_probability,
      calibrated_probability: calibration_result.calibrated_probability,
      is_provisional: calibration_result.is_provisional,
      boundary_pegged: calibration_result.boundary_pegged,
      is_agreement,
      calibrated_gate_status: calibration_result.gate_status,
      gate_status: this.mode === 'log_only' ? 'needs_review' : calibration_result.gate_status,
      pipeline_mode: this.mode,
      elapsed_ms: laya_response.elapsed_ms,
      error: laya_response.error
    };
  }

  // GATE 4: Decomposed Binary Emotion Verification (Pass 3)
  async verifyEmotion({ spokenText, contextText, qwenEmotion, bookId = 'default_book', humanVerdict = null }) {
    const question_key = 'emotion_check';
    const clean_emotion_string = (qwenEmotion || 'calm').trim().toLowerCase();
    const instructions = `Does the speaker deliver the line "${spokenText}" with a ${clean_emotion_string} tone or delivery?`;

    const questions_payload = {
      [question_key]: {
        type: 'noul',
        instructions
      }
    };

    const state_string = `${contextText || ''}\nLine: "${spokenText}"`.trim();
    const laya_response = await this._queryLaya(state_string, questions_payload);
    const answer_object = laya_response.answers[question_key] || {};
    const raw_noul_probability = typeof answer_object.noul === 'number' ? answer_object.noul : 0.5;

    const calibration_result = this._applyCalibration('emotion', raw_noul_probability);

    const log_entry = this.logDecision({
      question_type: 'emotion',
      qwen_claim: clean_emotion_string,
      laya_state: state_string,
      laya_criteria: { instructions },
      laya_raw_probability: raw_noul_probability,
      laya_choice: raw_noul_probability >= 0.5 ? clean_emotion_string : 'other_tone',
      human_verdict: humanVerdict,
      book_id: bookId,
      elapsed_ms: laya_response.elapsed_ms
    });

    return {
      id: log_entry.id,
      question_type: 'emotion',
      spoken_text: spokenText,
      qwen_emotion: clean_emotion_string,
      raw_probability: raw_noul_probability,
      calibrated_probability: calibration_result.calibrated_probability,
      is_provisional: calibration_result.is_provisional,
      boundary_pegged: calibration_result.boundary_pegged,
      decision: raw_noul_probability >= 0.5 ? 'verified' : 'unverified',
      calibrated_gate_status: calibration_result.gate_status,
      gate_status: this.mode === 'log_only' ? 'needs_review' : calibration_result.gate_status,
      pipeline_mode: this.mode,
      elapsed_ms: laya_response.elapsed_ms,
      error: laya_response.error
    };
  }
}

module.exports = {
  LayaQCPipeline,
  compute_calibrated_probability_and_gate,
  prune_candidate_characters_for_npu,
  format_qc_decision_record,
  read_calibration_configuration_file,
  append_qc_log_record_to_file,
  read_logged_decisions_from_file,
  update_human_verdict_in_log_file,
  dispatch_laya_query_request,
  DEFAULT_LOG_PATH,
  DEFAULT_CONFIG_PATH
};
