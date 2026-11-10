/**
 * WHAT: Pure functional evaluation module for screenplay line triage and confidence classification.
 * WHY:  Isolates doubt scoring, next-doubtful search heuristics, and minimap classification from DOM side effects.
 */

const CONFIDENCE_HIGH_THRESHOLD = 0.85;
const CONFIDENCE_DOUBT_THRESHOLD = 0.70;

/**
 * WHAT: Determines whether a script segment requires director attention.
 * WHY:  Pure assessment based on review flags, confidence thresholds, and speaker ambiguity.
 *
 * @param {Readonly<Object>|null} script_segment_record - Segment to inspect.
 * @returns {boolean} True if the line is doubtful or flagged.
 */
function is_segment_doubtful(script_segment_record) {
  if (!script_segment_record) return false;
  if (Boolean(script_segment_record.is_flagged)) return true;
  if (typeof script_segment_record.confidence === 'number' && script_segment_record.confidence < CONFIDENCE_DOUBT_THRESHOLD) return true;
  if (!script_segment_record.speaker) return true;

  const lower_speaker_name = script_segment_record.speaker.toLowerCase().trim();
  if (lower_speaker_name === 'unknown' || lower_speaker_name === 'character') return true;

  return false;
}

/**
 * WHAT: Counts the total number of doubtful lines in a segments list.
 * WHY:  Pure calculation for header badge counters.
 *
 * @param {ReadonlyArray<Object>} segments_list - Chapter script segments.
 * @returns {number} Number of doubtful segments.
 */
function count_doubtful_segments(segments_list = []) {
  if (!Array.isArray(segments_list)) return 0;
  return segments_list.filter(is_segment_doubtful).length;
}

/**
 * WHAT: Finds the index of the next doubtful segment in a specified direction.
 * WHY:  Pure circular index calculation for rapid director jump navigation without DOM queries.
 *
 * @param {ReadonlyArray<Object>} segments_list - Chapter script segments.
 * @param {number} starting_index_position - Current active segment index.
 * @param {number} step_direction_integer - Step direction (1 for next, -1 for previous).
 * @returns {number} Index of the next doubtful segment, or -1 if none found.
 */
function find_next_doubtful_segment_index(segments_list = [], starting_index_position = 0, step_direction_integer = 1) {
  if (!Array.isArray(segments_list) || segments_list.length === 0) return -1;

  const total_segments_count = segments_list.length;
  const normalized_start_index = Math.max(0, starting_index_position);

  for (let offset = 1; offset <= total_segments_count; offset++) {
    const candidate_index = (normalized_start_index + (offset * step_direction_integer) + (total_segments_count * 10)) % total_segments_count;
    if (is_segment_doubtful(segments_list[candidate_index])) {
      return candidate_index;
    }
  }

  return -1;
}

/**
 * WHAT: Classifies a segment's confidence level into a discrete tier for visual rendering.
 * WHY:  Pure deterministic color mapping for minimap and inspector bulbs.
 *
 * @param {Readonly<Object>|null} script_segment_record - Segment to classify.
 * @returns {'red'|'yellow'|'green'} Discrete confidence tier.
 */
function classify_segment_confidence_tier(script_segment_record) {
  if (is_segment_doubtful(script_segment_record)) {
    return 'red';
  }
  if (script_segment_record && typeof script_segment_record.confidence === 'number' && script_segment_record.confidence < CONFIDENCE_HIGH_THRESHOLD) {
    return 'yellow';
  }
  return 'green';
}

// Universal Module Definition
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CONFIDENCE_HIGH_THRESHOLD,
    CONFIDENCE_DOUBT_THRESHOLD,
    is_segment_doubtful,
    count_doubtful_segments,
    find_next_doubtful_segment_index,
    classify_segment_confidence_tier
  };
} else if (typeof window !== 'undefined') {
  window.EditorTriagePure = {
    CONFIDENCE_HIGH_THRESHOLD,
    CONFIDENCE_DOUBT_THRESHOLD,
    is_segment_doubtful,
    count_doubtful_segments,
    find_next_doubtful_segment_index,
    classify_segment_confidence_tier
  };
}

