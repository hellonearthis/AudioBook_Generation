// =========================================================================
// WORKSPACE PATH SAFETY & CONTAINMENT SERVICE
// =========================================================================
// WHAT: Validates and resolves project directories and nested file paths so
//       they cannot escape an approved workspace directory boundary.
// WHY:  Centralizes path-traversal protection across IPC handlers, MCP tools,
//       and file-writing services instead of duplicating ad-hoc checks.

const path_library = require("path");

/**
 * WHAT: Checks whether a candidate filesystem path resolves strictly inside
 *       a base directory (or optionally equals the base directory).
 * WHY:  Prevents prefix collisions (e.g. "/tmp/work2" matching "/tmp/work")
 *       and blocks ".." escapes or cross-drive absolute paths on Windows.
 *
 * @param {string} base_directory_path
 * @param {string} candidate_target_path
 * @param {boolean} [allow_equal_base=false]
 * @returns {boolean}
 */
function is_path_inside_directory(base_directory_path, candidate_target_path, allow_equal_base = false) {
  if (typeof base_directory_path !== "string" || typeof candidate_target_path !== "string") {
    return false;
  }
  const resolved_base_directory = path_library.resolve(base_directory_path);
  const resolved_candidate_path = path_library.resolve(candidate_target_path);
  const relative_escape_path = path_library.relative(resolved_base_directory, resolved_candidate_path);

  if (relative_escape_path === "") {
    return allow_equal_base === true;
  }
  return (
    !relative_escape_path.startsWith("..") &&
    !path_library.isAbsolute(relative_escape_path)
  );
}

/**
 * WHAT: Validates that a project name is a single safe directory segment.
 * WHY:  Rejects empty strings, ".", "..", and path separators before joining.
 *
 * @param {string} raw_project_name
 * @returns {string}
 */
function validate_project_directory_name(raw_project_name) {
  const safe_project_name = typeof raw_project_name === "string" ? raw_project_name.trim() : "";
  if (!safe_project_name) {
    throw new Error("Project name must be a non-empty string.");
  }
  if (
    safe_project_name === "." ||
    safe_project_name === ".." ||
    safe_project_name.includes("/") ||
    safe_project_name.includes("\\") ||
    safe_project_name.includes("\0") ||
    path_library.isAbsolute(safe_project_name)
  ) {
    throw new Error(`Invalid project name "${safe_project_name}": path escapes workspace directory.`);
  }
  return safe_project_name;
}

/**
 * WHAT: Resolves a project directory inside a workspace root safely.
 * WHY:  Guarantees the returned directory is a direct child inside workspace_directory_path.
 *
 * @param {string} workspace_directory_path
 * @param {string} project_name
 * @returns {string}
 */
function resolve_safe_project_directory(workspace_directory_path, project_name) {
  if (typeof workspace_directory_path !== "string" || workspace_directory_path.trim().length === 0) {
    throw new Error("Workspace directory path must be a non-empty string.");
  }
  const resolved_workspace_directory = path_library.resolve(workspace_directory_path);
  const safe_project_name = validate_project_directory_name(project_name);
  const resolved_project_directory = path_library.resolve(resolved_workspace_directory, safe_project_name);

  if (!is_path_inside_directory(resolved_workspace_directory, resolved_project_directory, false)) {
    throw new Error(`Invalid project name "${safe_project_name}": path escapes workspace directory.`);
  }
  return resolved_project_directory;
}

/**
 * WHAT: Resolves one or more relative path segments strictly inside a project
 *       directory inside a workspace root.
 * WHY:  Protects nested reads/writes such as telemetry_metrics.json, voice
 *       anchors, and calibration profiles from traversal via any segment.
 *
 * @param {string} workspace_directory_path
 * @param {string} project_name
 * @param {...string} relative_segments
 * @returns {string}
 */
function resolve_safe_workspace_path(workspace_directory_path, project_name, ...relative_segments) {
  const safe_project_directory = resolve_safe_project_directory(workspace_directory_path, project_name);
  for (const segment_value of relative_segments) {
    if (typeof segment_value !== "string" || segment_value.includes("\0")) {
      throw new Error("Path segment must be a valid string without null bytes.");
    }
  }
  const resolved_target_path = path_library.resolve(safe_project_directory, ...relative_segments);
  if (!is_path_inside_directory(safe_project_directory, resolved_target_path, relative_segments.length === 0)) {
    throw new Error("Resolved target path escapes project directory.");
  }
  return resolved_target_path;
}

module.exports = {
  is_path_inside_directory,
  validate_project_directory_name,
  resolve_safe_project_directory,
  resolve_safe_workspace_path
};
