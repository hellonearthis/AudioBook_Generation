/**
 * WHAT: Pure functional conversational turn history, speech tag rules, and NPU criteria pruning module.
 * WHY:  Isolates attribution domain heuristics, vocative penalty calculations, and NPU tensor clamping
 *       from FastAPI/Uvicorn network requests and llama.cpp HTTP escalation.
 */

// WHAT: Confidence threshold below which Laya predictions are considered borderline and eligible for QC / llama.cpp escalation.
const LAYA_ESCALATION_CONFIDENCE_THRESHOLD = 0.85;

// WHAT: Canonical speech verbs used to detect adjacent dialogue tags around a quote.
const SPEECH_TAG_VERBS_PATTERN = "said|says|asked|asks|replied|replies|whispered|shouted|muttered|snapped|answered|called|cried|murmured|growled|sighed|laughed|added|demanded|yelled|told|continued|insisted|stammered|hissed|breathed|snarled";

/**
 * WHAT: Pure function injecting explicit resolved speaker turn history into Laya's state payload.
 * WHY:  ModernBERT is a bidirectional cross-encoder; giving it previous_speaker_1 and previous_speaker_2
 *       turns untagged multi-turn A -> B -> A banter into an explicit pattern-matching task (>90% confidence).
 *
 * @param {Readonly<Object>} raw_context_state - Original quote, preceding, following, and paragraph context.
 * @param {readonly string[]} recent_speaker_turns_list - Chronological list of recently attributed speakers.
 * @returns {Readonly<Object>} Turn-aware context state record.
 */
function build_turn_aware_laya_state_payload(raw_context_state, recent_speaker_turns_list) {
  const safe_history = Array.isArray(recent_speaker_turns_list) ? recent_speaker_turns_list : [];
  const previous_speaker_1 = safe_history.length >= 1 ? safe_history[safe_history.length - 1] : null;
  const previous_speaker_2 = safe_history.length >= 2 ? safe_history[safe_history.length - 2] : null;

  return Object.freeze({
    ...(raw_context_state || {}),
    last_speaker: previous_speaker_1,
    previous_speaker_1: previous_speaker_1,
    previous_speaker_2: previous_speaker_2
  });
}

/**
 * WHAT: Pure function applying speech-tag rules, vocative listener penalties, and conversational turn-taking
 *       alternation bonuses on top of Laya's raw speaker probabilities.
 * WHY:  Closes the accuracy gap on untagged literary banter without needing a separate 8B contrastive model.
 *
 * @param {Readonly<Object>} speaker_answer_object - Raw answer from Laya decide.
 * @param {Readonly<Object>} turn_aware_state_object - State containing quote and surrounding text.
 * @param {readonly string[]} cast_names_list - Known character names.
 * @param {readonly string[]} recent_speaker_turns_list - Recent speaker turns history.
 * @param {boolean} is_first_quote_in_paragraph - True if this is the opening quote of the paragraph.
 * @returns {Readonly<Object>} Heuristically calibrated choice, confidence, scores, and evidence tag.
 */
function apply_turn_history_and_domain_heuristics_to_laya_speaker(
  speaker_answer_object,
  turn_aware_state_object,
  cast_names_list,
  recent_speaker_turns_list,
  is_first_quote_in_paragraph
) {
  const raw_choice = (speaker_answer_object && speaker_answer_object.choice) || "Character";
  const raw_confidence_value = typeof (speaker_answer_object && speaker_answer_object.confidence) === "number" &&
    Number.isFinite(speaker_answer_object.confidence)
    ? speaker_answer_object.confidence
    : 0.5;
  const raw_confidence = Math.max(0, Math.min(1, raw_confidence_value));
  const raw_scores = (speaker_answer_object && speaker_answer_object.scores && typeof speaker_answer_object.scores === "object")
    ? speaker_answer_object.scores
    : {};

  const active_cast = Array.isArray(cast_names_list)
    ? Array.from(new Set(cast_names_list.filter((name) => typeof name === "string" && name && name.toLowerCase() !== "narrator")))
    : [];
  if (active_cast.length === 0) {
    return Object.freeze({
      choice: raw_choice,
      confidence: raw_confidence,
      scores: Object.freeze({ ...raw_scores }),
      evidence: "laya_raw"
    });
  }

  const quote_text = String((turn_aware_state_object && turn_aware_state_object.quote) || "");
  const preceding_context = String((turn_aware_state_object && turn_aware_state_object.preceding_context) || "");
  const following_context = String((turn_aware_state_object && turn_aware_state_object.following_context) || "");

  // 1. Check for explicit adjacent speech tag ("said Maren", "Josh whispered")
  const matched_tag_cast = active_cast.filter((character_name) => {
    const escaped_name = character_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const leading_boundary = /^\w/.test(character_name) ? "\\b" : "";
    const trailing_boundary = /\w$/.test(character_name) ? "\\b" : "(?=\\W|$)";
    const tag_regex = new RegExp(
      `${leading_boundary}(?:${escaped_name})${trailing_boundary}\\W+(?:\\w+ly\\s+)?(?:${SPEECH_TAG_VERBS_PATTERN})\\b|\\b(?:${SPEECH_TAG_VERBS_PATTERN})\\W+${leading_boundary}(?:${escaped_name})${trailing_boundary}`,
      "i"
    );
    return tag_regex.test(preceding_context) || tag_regex.test(following_context);
  });

  if (matched_tag_cast.length === 1) {
    const tagged_speaker = matched_tag_cast[0];
    const boosted_confidence = Math.max(raw_confidence, 0.95);
    const remainder = active_cast.length > 1 ? (1.0 - boosted_confidence) / (active_cast.length - 1) : 0;
    const tag_scores = Object.fromEntries(
      active_cast.map((name) => [name, name === tagged_speaker ? boosted_confidence : Number(remainder.toFixed(4))])
    );
    return Object.freeze({
      choice: tagged_speaker,
      confidence: boosted_confidence,
      scores: Object.freeze(tag_scores),
      evidence: "speech_tag"
    });
  }

  // 2. Initialize working score distribution over active cast (null-prototype avoids Object.prototype collisions)
  const initial_scores = Object.create(null);
  const has_explicit_scores = active_cast.some(
    (name) => Object.hasOwn(raw_scores, name) && typeof raw_scores[name] === "number" && Number.isFinite(raw_scores[name])
  );
  if (has_explicit_scores) {
    active_cast.forEach((name) => {
      initial_scores[name] = Object.hasOwn(raw_scores, name) ? Math.max(0, Number(raw_scores[name]) || 0) : 0;
    });
  } else {
    const chosen_in_cast = active_cast.includes(raw_choice);
    const primary_share = chosen_in_cast ? raw_confidence : (1.0 / active_cast.length);
    const remainder_share = active_cast.length > 1 ? (1.0 - primary_share) / (active_cast.length - 1) : 0;
    active_cast.forEach((name) => {
      initial_scores[name] = (chosen_in_cast && name === raw_choice) ? primary_share : remainder_share;
    });
  }

  const adjusted_scores = Object.assign(Object.create(null), initial_scores);

  // 3. Vocative listener penalty (-0.15): direct address inside the quote identifies the listener, not the speaker
  active_cast.forEach((character_name) => {
    const escaped_name = character_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const vocative_regex = new RegExp(
      `^\\s*(?:${escaped_name})\\s*[,!:]|,\\s*(?:${escaped_name})\\s*[.!?]*\\s*$`,
      "i"
    );
    if (vocative_regex.test(quote_text)) {
      adjusted_scores[character_name] = Math.max(0.01, adjusted_scores[character_name] - 0.15);
    }
  });

  // 4. Conversational Turn-Taking Alternation (A -> B -> A bonus +0.10, same-speaker new-paragraph penalty -0.08)
  const safe_history = Array.isArray(recent_speaker_turns_list) ? recent_speaker_turns_list : [];
  const previous_speaker_1 = safe_history.length >= 1 ? safe_history[safe_history.length - 1] : null;
  const previous_speaker_2 = safe_history.length >= 2 ? safe_history[safe_history.length - 2] : null;

  if (is_first_quote_in_paragraph && active_cast.length >= 2) {
    if (
      previous_speaker_1 &&
      previous_speaker_2 &&
      previous_speaker_1 !== previous_speaker_2 &&
      Object.hasOwn(adjusted_scores, previous_speaker_2)
    ) {
      adjusted_scores[previous_speaker_2] += 0.10;
    }

    if (previous_speaker_1 && Object.hasOwn(adjusted_scores, previous_speaker_1)) {
      adjusted_scores[previous_speaker_1] = Math.max(0.01, adjusted_scores[previous_speaker_1] - 0.08);
    }
  }

  // 5. Normalize and rank candidates
  const total_sum = Object.values(adjusted_scores).reduce((acc, val) => acc + val, 0);
  const normalized_scores = Object.fromEntries(
    Object.entries(adjusted_scores).map(([name, val]) => [
      name,
      total_sum > 0 ? Number((val / total_sum).toFixed(4)) : Number((1 / active_cast.length).toFixed(4))
    ])
  );

  const sorted_entries = Object.entries(normalized_scores).sort((a, b) => b[1] - a[1]);
  const [top_speaker_name, top_speaker_score] = sorted_entries[0] || [raw_choice, raw_confidence];

  return Object.freeze({
    choice: top_speaker_name,
    confidence: top_speaker_score,
    scores: Object.freeze(normalized_scores),
    evidence: "laya_turn_enriched"
  });
}

/**
 * WHAT: Prunes and prioritizes candidate speaker criteria so that it never exceeds Laya NPU's static limit (KMAX = 32).
 * WHY:  The static NPU graph compiled for Intel AI Boost NPU requires options <= 32 (with laya_eager_b1_s512_k32.onnx).
 *       This function ensures Narrator is always included, prioritizes characters appearing in the local context
 *       or recent turns, and caps the criteria strictly at maximum_options_ceiling.
 *
 * @param {Readonly<Record<string, string>>} all_candidate_criteria - Full candidate criteria dictionary.
 * @param {string} local_context_text - Surrounding text (full paragraph or quote).
 * @param {readonly string[]} recent_speaker_turns - List of recent speakers from dialogue turn history.
 * @param {number} maximum_options_ceiling - Hard limit for NPU graph compatibility (defaults to LAYA_MAX_OPTIONS env or 32).
 * @returns {Readonly<Record<string, string>>} Clamped criteria object with <= maximum_options_ceiling keys.
 */
function prune_speaker_criteria_for_npu(
  all_candidate_criteria,
  local_context_text = "",
  recent_speaker_turns = [],
  maximum_options_ceiling = (typeof process !== "undefined" && process.env && process.env.LAYA_MAX_OPTIONS ? parseInt(process.env.LAYA_MAX_OPTIONS, 10) : 32)
) {
  const safe_criteria = all_candidate_criteria && typeof all_candidate_criteria === "object" ? all_candidate_criteria : {};
  const safe_ceiling = Number.isInteger(maximum_options_ceiling) && maximum_options_ceiling > 0 ? maximum_options_ceiling : 32;
  const all_character_names = Object.keys(safe_criteria);
  if (all_character_names.length <= safe_ceiling) {
    return Object.freeze({ ...safe_criteria });
  }

  const selected_candidate_names_set = new Set();

  // 1. Always retain Narrator
  if (Object.hasOwn(safe_criteria, "Narrator") && safe_criteria["Narrator"]) {
    selected_candidate_names_set.add("Narrator");
  }

  // 2. Prioritize recent speakers from turn history
  const safe_recent_turns = Array.isArray(recent_speaker_turns) ? recent_speaker_turns : [];
  for (const recent_speaker_name of safe_recent_turns) {
    if (
      typeof recent_speaker_name === "string" &&
      Object.hasOwn(safe_criteria, recent_speaker_name) &&
      safe_criteria[recent_speaker_name] &&
      selected_candidate_names_set.size < safe_ceiling
    ) {
      selected_candidate_names_set.add(recent_speaker_name);
    }
  }

  // 3. Prioritize characters mentioned in the local context
  const lower_case_context_string = String(local_context_text || "").toLowerCase();
  for (const candidate_name of all_character_names) {
    if (selected_candidate_names_set.size >= safe_ceiling) break;
    if (candidate_name !== "Narrator" && lower_case_context_string.includes(candidate_name.toLowerCase())) {
      selected_candidate_names_set.add(candidate_name);
    }
  }

  // 4. Fill remaining slots from the general cast until safe_ceiling is reached
  for (const candidate_name of all_character_names) {
    if (selected_candidate_names_set.size >= safe_ceiling) break;
    selected_candidate_names_set.add(candidate_name);
  }

  const pruned_criteria_object = Object.create(null);
  for (const selected_name of selected_candidate_names_set) {
    pruned_criteria_object[selected_name] = safe_criteria[selected_name];
  }

  return Object.freeze(pruned_criteria_object);
}

module.exports = {
  LAYA_ESCALATION_CONFIDENCE_THRESHOLD,
  SPEECH_TAG_VERBS_PATTERN,
  build_turn_aware_laya_state_payload,
  apply_turn_history_and_domain_heuristics_to_laya_speaker,
  prune_speaker_criteria_for_npu
};

