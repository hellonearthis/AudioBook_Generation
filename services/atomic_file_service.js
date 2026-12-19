// =========================================================================
// ATOMIC FILE WRITE SERVICE
// =========================================================================
// WHAT: Provides crash-safe atomic file and JSON write helpers using a sibling
//       temporary file followed by an atomic filesystem rename.
// WHY:  Prevents partial or truncated writes from corrupting persistent state
//       files (project_state.json, lexicon.json, config.json) during crashes,
//       power loss, or forced application closes.

const crypto_library = require("crypto");
const filesystem_library = require("fs");
const path_library = require("path");

/**
 * WHAT: Computes a unique sibling temporary file path for an atomic write.
 * WHY:  Keeping the temp file in the same directory ensures renameSync stays
 *       on the same filesystem (atomic rename), while pid/time/random bytes
 *       prevent collisions across rapid concurrent writes.
 *
 * @param {string} destination_file_path
 * @returns {string}
 */
function build_sibling_temporary_file_path(destination_file_path) {
  const unique_nonce_hex = crypto_library.randomBytes(4).toString("hex");
  return `${destination_file_path}.tmp_${process.pid}_${Date.now()}_${unique_nonce_hex}`;
}

/**
 * WHAT: Writes UTF-8 text content to disk atomically, auto-creating missing
 *       parent directories and cleaning up temporary files if anything fails.
 * WHY:  Isolates crash-safe persistence into one shared helper so every service
 *       gets identical durability guarantees without duplicating temp/rename logic.
 *
 * @param {string} destination_file_path
 * @param {string} utf8_content
 * @returns {void}
 */
function write_file_atomically(destination_file_path, utf8_content) {
  if (typeof destination_file_path !== "string" || destination_file_path.trim().length === 0) {
    throw new Error("Destination file path must be a non-empty string.");
  }

  const parent_directory_path = path_library.dirname(destination_file_path);
  // WHAT: Ensure the target directory exists before writing the sibling temp file.
  // WHY:  Avoids ENOENT failures when saving state into a freshly created project path.
  if (!filesystem_library.existsSync(parent_directory_path)) {
    filesystem_library.mkdirSync(parent_directory_path, { recursive: true });
  }

  const temporary_file_path = build_sibling_temporary_file_path(destination_file_path);
  try {
    filesystem_library.writeFileSync(temporary_file_path, utf8_content, "utf-8");
    filesystem_library.renameSync(temporary_file_path, destination_file_path);
  } catch (atomic_write_error) {
    // WHAT: Remove the orphaned temp file before rethrowing the original error.
    // WHY:  Keeps project directories clean while preserving the true failure cause.
    if (filesystem_library.existsSync(temporary_file_path)) {
      try {
        filesystem_library.unlinkSync(temporary_file_path);
      } catch (temporary_cleanup_error) {
        // Best-effort cleanup only; never mask atomic_write_error.
        void temporary_cleanup_error;
      }
    }
    throw atomic_write_error;
  }
}

/**
 * WHAT: Serializes a payload to JSON and writes it atomically to disk.
 * WHY:  Serializes before touching the filesystem so circular references or
 *       non-serializable values fail cleanly without leaving temp files behind.
 *
 * @param {string} destination_file_path
 * @param {unknown} json_payload
 * @param {number} [indentation_spaces=2]
 * @returns {string} The serialized JSON string written to disk.
 */
function write_json_file_atomically(destination_file_path, json_payload, indentation_spaces = 2) {
  const serialized_json_content = JSON.stringify(json_payload, null, indentation_spaces);
  if (typeof serialized_json_content !== "string") {
    throw new TypeError("JSON payload must be serializable to a string.");
  }

  write_file_atomically(destination_file_path, serialized_json_content);
  return serialized_json_content;
}

module.exports = {
  build_sibling_temporary_file_path,
  write_file_atomically,
  write_json_file_atomically
};
