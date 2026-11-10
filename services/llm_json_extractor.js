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
 * WHAT: Extracts and parses a JSON object or array from raw, potentially noisy LLM completion text.
 * WHY:  Handles markdown code fences, unescaped characters, leading/trailing conversational text,
 *       and nested bracket balancing in a pure deterministic pipeline.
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

  // 1. Attempt extracting from markdown code fences first (```json ... ```)
  const code_fence_match = clean_text_content.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (code_fence_match) {
    try {
      const sanitized_fence_content = code_fence_match[1].trim().replace(/\\([^"\\/bfnrtu])/g, "\\\\$1");
      return JSON.parse(sanitized_fence_content);
    } catch (fence_parse_error) {
      // Continue to bracket scan on fence parse failure
    }
  }

  // 2. Direct parse attempt if raw text is already clean pure JSON
  try {
    const sanitized_direct_content = clean_text_content.replace(/\\([^"\\/bfnrtu])/g, "\\\\$1");
    return JSON.parse(sanitized_direct_content);
  } catch (direct_parse_error) {
    // Continue to bracket scan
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
      const sanitized_json_substring = candidate_json_substring.replace(/\\([^"\\/bfnrtu])/g, "\\\\$1");
      try {
        const parsed_structure = JSON.parse(sanitized_json_substring);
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
      } catch (balanced_parse_error) {
        // Continue searching further in the text stream
      }
      text_search_offset_position = matching_closing_bracket_index + 1;
    } else {
      const candidate_remainder_substring = clean_text_content.substring(opening_bracket_index);
      const sanitized_remainder_substring = candidate_remainder_substring.replace(/\\([^"\\/bfnrtu])/g, "\\\\$1");
      try {
        return JSON.parse(sanitized_remainder_substring);
      } catch (remainder_parse_error) {
        // Parsing exhausted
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
  extract_json_from_llm_response_text
};

