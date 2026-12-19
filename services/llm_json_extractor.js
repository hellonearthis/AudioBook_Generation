/**
 * WHAT: Pure functional LLM JSON response parser and extractor.
 * WHY:  Large Language Models frequently wrap structured JSON payloads inside markdown code fences
 *       (```json ... ```), precede payloads with conversational preambles ("Here is the extracted cast:"),
 *       or conclude with self-reflective reasoning. A naive JSON.parse or simple slice crashes on such text.
 *       This module scans for balanced braces/brackets to isolate the exact JSON structure regardless of
 *       surrounding commentary or invalid escape sequences.
 */

const filesystem_module = require("fs");
const path_module = require("path");

/**
 * WHAT: Attempts to parse a candidate JSON string using progressively looser repair passes.
 * WHY:  Tries untouched JSON.parse first so valid JSON is never mutated, then repairs common
 *       local-LLM quirks (unescaped backslashes and trailing commas) in one shared helper.
 *
 * @param {string} raw_candidate_text
 * @returns {{ readonly ok: true, readonly value: any } | { readonly ok: false }}
 */
function try_parse_json_with_repairs(raw_candidate_text) {
  const trimmed_candidate = String(raw_candidate_text || "").trim();
  if (!trimmed_candidate) {
    return { ok: false };
  }

  // Pass 1: Strict unmodified JSON parse
  try {
    return { ok: true, value: JSON.parse(trimmed_candidate) };
  } catch {
    // Fall through to repair passes
  }

  // Pass 2: Repair stray backslashes not forming valid JSON escape sequences
  const escaped_backslash_candidate = trimmed_candidate.replace(/\\([^"\\/bfnrtu])/g, "\\\\$1");
  try {
    return { ok: true, value: JSON.parse(escaped_backslash_candidate) };
  } catch {
    // Fall through to trailing-comma repair
  }

  // Pass 3: Strip trailing commas before closing } or ] (common local-LLM syntax slip)
  const trailing_comma_stripped_candidate = escaped_backslash_candidate.replace(/,(\s*[}\]])/g, "$1");
  try {
    return { ok: true, value: JSON.parse(trailing_comma_stripped_candidate) };
  } catch {
    return { ok: false };
  }
}

/**
 * WHAT: Extracts and parses a JSON object or array from raw, potentially noisy LLM completion text.
 * WHY:  Handles multiple markdown code fences, trailing commas, unescaped characters,
 *       leading/trailing commentary, and nested bracket balancing deterministically.
 *
 * @param {string} raw_llm_output_text - Raw string output from the LLM.
 * @param {string|null} [optional_error_log_directory_path=null] - Optional destination directory for debugging unparseable responses.
 * @returns {any} Successfully parsed JavaScript object or array.
 * @throws {Error} Throws when no valid JSON structure can be identified.
 */
function extract_json_from_llm_response_text(raw_llm_output_text, optional_error_log_directory_path = null) {
  const clean_text_content = (raw_llm_output_text || "").trim();
  if (!clean_text_content) {
    throw new Error("No JSON object or array found in LLM response text.");
  }

  // 1. Check ALL markdown code fences (```json ... ```), not only the first one.
  const all_code_fence_matches = clean_text_content.matchAll(/```(?:json)?\s*([\s\S]*?)\s*```/gi);
  for (const fence_match of all_code_fence_matches) {
    const fence_parse_result = try_parse_json_with_repairs(fence_match[1]);
    if (fence_parse_result.ok) {
      return fence_parse_result.value;
    }
  }

  // 2. Direct parse attempt if raw text is already JSON
  const direct_parse_result = try_parse_json_with_repairs(clean_text_content);
  if (direct_parse_result.ok) {
    return direct_parse_result.value;
  }

  // 3. Scan for balanced JSON blocks ({...} or [...]) within the model's textual response
  let text_search_offset_position = 0;
  let first_valid_parsed_structure = null;

  while (text_search_offset_position < clean_text_content.length) {
    let opening_bracket_index = -1;
    for (
      let character_scan_index = text_search_offset_position;
      character_scan_index < clean_text_content.length;
      character_scan_index++
    ) {
      const current_char = clean_text_content[character_scan_index];
      if (current_char === "{" || current_char === "[") {
        opening_bracket_index = character_scan_index;
        break;
      }
    }
    if (opening_bracket_index === -1) break;

    const opening_bracket_character = clean_text_content[opening_bracket_index];
    const closing_bracket_character = opening_bracket_character === "{" ? "}" : "]";
    let bracket_nesting_depth_counter = 0;
    let is_inside_string_literal = false;
    let is_currently_escaping_character = false;
    let matching_closing_bracket_index = -1;

    for (
      let character_evaluation_index = opening_bracket_index;
      character_evaluation_index < clean_text_content.length;
      character_evaluation_index++
    ) {
      const current_evaluated_character = clean_text_content[character_evaluation_index];
      if (is_currently_escaping_character) {
        is_currently_escaping_character = false;
        continue;
      }
      if (current_evaluated_character === "\\") {
        is_currently_escaping_character = true;
        continue;
      }
      if (current_evaluated_character === '"') {
        is_inside_string_literal = !is_inside_string_literal;
        continue;
      }
      if (!is_inside_string_literal) {
        if (current_evaluated_character === opening_bracket_character) {
          bracket_nesting_depth_counter++;
        } else if (current_evaluated_character === closing_bracket_character) {
          bracket_nesting_depth_counter--;
          if (bracket_nesting_depth_counter === 0) {
            matching_closing_bracket_index = character_evaluation_index;
            break;
          }
        }
      }
    }

    if (matching_closing_bracket_index !== -1) {
      const candidate_json_substring = clean_text_content.substring(
        opening_bracket_index,
        matching_closing_bracket_index + 1
      );
      const balanced_parse_result = try_parse_json_with_repairs(candidate_json_substring);
      if (balanced_parse_result.ok) {
        const parsed_structure = balanced_parse_result.value;
        if (typeof parsed_structure === "object" && parsed_structure !== null) {
          if (
            parsed_structure.cast ||
            parsed_structure.script_segments ||
            parsed_structure.spans ||
            parsed_structure.relationships ||
            Array.isArray(parsed_structure)
          ) {
            return parsed_structure;
          }
          if (!first_valid_parsed_structure) {
            first_valid_parsed_structure = parsed_structure;
          }
        }
      }
      text_search_offset_position = matching_closing_bracket_index + 1;
    } else {
      const remainder_parse_result = try_parse_json_with_repairs(
        clean_text_content.substring(opening_bracket_index)
      );
      if (remainder_parse_result.ok) {
        return remainder_parse_result.value;
      }
      break;
    }
  }

  if (first_valid_parsed_structure) {
    return first_valid_parsed_structure;
  }

  if (optional_error_log_directory_path) {
    try {
      const error_log_path = path_module.join(optional_error_log_directory_path, "json_parse_error_log.txt");
      filesystem_module.writeFileSync(error_log_path, clean_text_content, "utf-8");
    } catch (log_write_error) {
      // Non-blocking diagnostic suppression
    }
  }

  throw new Error("No JSON object or array found in LLM response text.");
}

module.exports = {
  try_parse_json_with_repairs,
  extract_json_from_llm_response_text
};

