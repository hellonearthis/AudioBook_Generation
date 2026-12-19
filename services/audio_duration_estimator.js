/**
 * WHAT: Pure functional audio duration and polling interval calculation module.
 * WHY:  Isolates mathematical calculation of generation durations, speech rate estimation,
 *       and polling backoff heuristics from queue side effects and ComfyUI networking.
 */

// WHAT: Default parameters for speech duration calculation.
// WHY: Calibrated against natural audiobook narration cadence (~2.05 words/sec + 0.3s per punctuation mark)
//      with a 0.9s floor so 1-2 word lines don't pad out and cause diffusion repetition.
const DEFAULT_WORDS_PER_SECOND = 2.05;
const DEFAULT_PUNCTUATION_PAUSE_WEIGHT = 0.3;
const DEFAULT_BASE_DURATION_OFFSET = 0.35;
const DEFAULT_MINIMUM_DURATION_SECONDS = 0.9;
const DEFAULT_MAXIMUM_DURATION_SECONDS = 28.0;

/**
 * WHAT: Computes speech duration in seconds from dialogue text or an explicit override.
 * WHY:  AuK requires explicit duration hints to maintain rhythm and avoid trailing silence or truncation.
 *       Reference audio + generated line must stay within ComfyUI's 30-second budget.
 *
 * @param {Object} options
 * @param {string} options.target_dialogue_text - Spoken line to measure.
 * @param {number|string|null} [options.explicit_generation_seconds] - User-supplied duration override.
 * @param {number} [options.words_per_second=2.3] - Average speaking rate.
 * @param {number} [options.punctuation_pause_weight=0.3] - Extra seconds per clause boundary.
 * @param {number} [options.base_offset=0.5] - Base acoustic headroom.
 * @param {number} [options.minimum_seconds=1.5] - Clamping floor.
 * @param {number} [options.maximum_seconds=28.0] - Clamping ceiling.
 * @returns {number} Estimated duration in seconds rounded to 1 decimal place.
 */
function compute_speech_duration_seconds(options = {}) {
  const {
    target_dialogue_text = "",
    explicit_generation_seconds = null,
    words_per_second = DEFAULT_WORDS_PER_SECOND,
    punctuation_pause_weight = DEFAULT_PUNCTUATION_PAUSE_WEIGHT,
    base_offset = DEFAULT_BASE_DURATION_OFFSET,
    minimum_seconds = DEFAULT_MINIMUM_DURATION_SECONDS,
    maximum_seconds = DEFAULT_MAXIMUM_DURATION_SECONDS
  } = options || {};

  const is_blank_string = typeof explicit_generation_seconds === "string" && explicit_generation_seconds.trim() === "";
  if (
    explicit_generation_seconds !== null &&
    explicit_generation_seconds !== undefined &&
    typeof explicit_generation_seconds !== "boolean" &&
    !is_blank_string
  ) {
    const parsed_explicit_seconds = Number(explicit_generation_seconds);
    if (Number.isFinite(parsed_explicit_seconds)) {
      return Math.max(1.0, Math.min(maximum_seconds, Math.round(parsed_explicit_seconds * 10) / 10));
    }
  }

  const sanitized_text_string = typeof target_dialogue_text === "string" ? target_dialogue_text.trim() : "";
  if (!sanitized_text_string) {
    return minimum_seconds;
  }

  const safe_words_per_second = Number.isFinite(words_per_second) && words_per_second > 0
    ? words_per_second
    : DEFAULT_WORDS_PER_SECOND;
  const calculated_word_count = sanitized_text_string.split(/\s+/).filter(Boolean).length;
  const punctuation_matches = sanitized_text_string.match(/[,.?!;:]/g) || [];
  const calculated_punctuation_count = punctuation_matches.length;

  const raw_calculated_duration_seconds =
    (calculated_word_count / safe_words_per_second) +
    (calculated_punctuation_count * punctuation_pause_weight) +
    base_offset;

  const clamped_duration_seconds = Math.max(
    minimum_seconds,
    Math.min(maximum_seconds, Math.round(raw_calculated_duration_seconds * 10) / 10)
  );

  return clamped_duration_seconds;
}

/**
 * WHAT: Computes adaptive polling interval with exponential backoff for queue status checks.
 * WHY:  Reduces local HTTP/WebSocket thrashing against ComfyUI while maintaining responsive completion notifications.
 *
 * @param {number} elapsed_iteration_count - Number of polling cycles executed so far.
 * @returns {number} Milliseconds to wait before next poll.
 */
function compute_adaptive_poll_interval_ms(elapsed_iteration_count) {
  if (elapsed_iteration_count < 5) {
    return 200; // First second: fast response for completed takes
  } else if (elapsed_iteration_count < 15) {
    return 400; // Seconds 2-6: normal generation window
  } else {
    return 800; // Long renders: check every 800ms
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    compute_speech_duration_seconds,
    compute_adaptive_poll_interval_ms,
    DEFAULT_WORDS_PER_SECOND,
    DEFAULT_PUNCTUATION_PAUSE_WEIGHT,
    DEFAULT_BASE_DURATION_OFFSET,
    DEFAULT_MINIMUM_DURATION_SECONDS,
    DEFAULT_MAXIMUM_DURATION_SECONDS
  };
}

if (typeof window !== "undefined") {
  window.compute_speech_duration_seconds = compute_speech_duration_seconds;
  window.compute_adaptive_poll_interval_ms = compute_adaptive_poll_interval_ms;
}
