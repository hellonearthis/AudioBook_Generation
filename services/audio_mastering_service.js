// =========================================================================
// PURE FUNCTIONAL AUDIO MASTERING & ASSEMBLY SERVICE
// =========================================================================
// WHAT: Assembles approved audio takes into a master audiobook with calibrated inter-speaker
//       pauses, EBU R128 loudness normalization (-19 LUFS for Audible/ACX compliance),
//       chapter markers, and multi-format export (WAV / M4B / MP3).
// WHY: Delivers distributor-ready audiobooks without manual digital audio workstation (DAW) editing,
//      strictly avoiding artificial room tone as requested.

const path_library = require("path");
const filesystem_library = require("fs");
const ffmpeg = require("fluent-ffmpeg");
const ffmpegStatic = require("ffmpeg-static");
ffmpeg.setFfmpegPath(ffmpegStatic);

/**
 * WHAT: Standard pause duration configurations in seconds.
 * WHY: Establishes natural human conversational cadence between distinct speech contexts.
 */
const DEFAULT_PAUSE_CONFIGURATIONS = {
  same_speaker_continuation_seconds: 0.25,  // 250ms between consecutive lines by same voice
  speaker_transition_seconds: 0.45,         // 450ms when switching character turns
  scene_heading_break_seconds: 1.0,         // 1000ms at chapter or scene headings
  paragraph_break_seconds: 0.35             // 350ms between paragraph thoughts
};

/**
 * WHAT: Computes the precise pause duration preceding a segment based on conversational context.
 * WHY: Dialogue turns require longer breathing pauses than monologues; scene shifts require deliberate silence.
 * 
 * @param {Readonly<Object>|null} previous_segment 
 * @param {Readonly<Object>} current_segment 
 * @param {Readonly<Object>} custom_pause_config 
 * @returns {number} Pause duration in seconds.
 */
function compute_inter_segment_pause_duration(
  previous_segment,
  current_segment,
  custom_pause_config = DEFAULT_PAUSE_CONFIGURATIONS
) {
  // WHAT: First segment of the timeline requires zero initial pause padding.
  if (!previous_segment) {
    return 0.0;
  }

  // WHAT: Interrupted dialogue cuts. If the previous speaker was interrupted mid-sentence,
  //       the succeeding line begins immediately with zero pause gap.
  if (
    previous_segment.line_is_interrupted ||
    previous_segment.lineIsInterruptedByNextSpeaker ||
    previous_segment.is_interrupted ||
    current_segment.interrupts_previous_speaker
  ) {
    return 0.0;
  }

  // WHAT: Respect explicit director or dramatic pause overrides on the current or previous segment.
  if (typeof current_segment.secondsOfSilenceBeforeLine === "number" && current_segment.secondsOfSilenceBeforeLine >= 0) {
    return current_segment.secondsOfSilenceBeforeLine;
  }
  if (typeof current_segment.pause_before_seconds === "number" && current_segment.pause_before_seconds >= 0) {
    return current_segment.pause_before_seconds;
  }
  if (typeof current_segment.gap_before === "number" && current_segment.gap_before >= 0) {
    return current_segment.gap_before;
  }
  if (typeof current_segment.pause_before === "number" && current_segment.pause_before >= 0) {
    return current_segment.pause_before;
  }
  if (typeof previous_segment.secondsOfSilenceAfterLine === "number" && previous_segment.secondsOfSilenceAfterLine >= 0) {
    return previous_segment.secondsOfSilenceAfterLine;
  }
  if (typeof previous_segment.pause_after_seconds === "number" && previous_segment.pause_after_seconds >= 0) {
    return previous_segment.pause_after_seconds;
  }

  const is_scene_heading = (current_segment.type === "scene_heading") ||
                           Boolean(current_segment.is_scene_break) ||
                           (current_segment.text && current_segment.text.toUpperCase().startsWith("SCENE"));

  if (is_scene_heading) {
    return custom_pause_config.scene_heading_break_seconds;
  }

  const previous_speaker = (previous_segment.speaker || "narrator").trim().toLowerCase();
  const current_speaker = (current_segment.speaker || "narrator").trim().toLowerCase();

  // WHAT: Switching speakers (e.g. Character A -> Character B, or Narrator -> Character).
  if (previous_speaker !== current_speaker) {
    return custom_pause_config.speaker_transition_seconds;
  }

  // WHAT: Same speaker continuing.
  return custom_pause_config.same_speaker_continuation_seconds;
}

/**
 * WHAT: Generates standard FFMETADATA format text containing chapter markers.
 * WHY: Allows players (Apple Books, Audible, Smart AudioBook Player) to jump between chapters with names.
 * 
 * @param {Readonly<{ title: string, author?: string, chapters: ReadonlyArray<{ title: string, start_seconds: number, end_seconds: number }> }>} project_metadata 
 * @returns {string} FFMETADATA formatted string.
 */
/**
 * WHAT: Escapes special FFMETADATA1 characters (`\`, `=`, `;`, `#`, and newlines).
 * WHY:  Unescaped characters in book or chapter titles can split metadata lines or break
 *       M4B chapter parsing in Apple Books, Audible, and VLC.
 *
 * @param {any} raw_metadata_value
 * @returns {string}
 */
function escape_ffmetadata_value(raw_metadata_value) {
  return String(raw_metadata_value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/=/g, "\\=")
    .replace(/;/g, "\\;")
    .replace(/#/g, "\\#")
    .replace(/\r?\n/g, "\\\n");
}

/**
 * WHAT: Validates and clamps an integrated LUFS loudness target into a safe negative dB range.
 * WHY:  Prevents NaN, zero, or out-of-range values from crashing FFmpeg's loudnorm filter.
 *
 * @param {any} raw_target_lufs
 * @returns {number}
 */
function normalize_target_lufs_value(raw_target_lufs) {
  const numeric_lufs_candidate = Number(raw_target_lufs);
  if (!Number.isFinite(numeric_lufs_candidate) || numeric_lufs_candidate >= 0) {
    return -19;
  }
  return Math.max(-36, Math.min(-5, numeric_lufs_candidate));
}

function generate_ffmetadata_file_content(project_metadata) {
  const safe_metadata_title = escape_ffmetadata_value(project_metadata.title || "Audiobook");
  const safe_metadata_author = escape_ffmetadata_value(project_metadata.author || "Author");
  const metadata_lines = [
    ";FFMETADATA1",
    `title=${safe_metadata_title}`,
    `artist=${safe_metadata_author}`,
    `album=${safe_metadata_title}`
  ];

  const chapters_list = project_metadata.chapters || [];
  for (let chapter_index = 0; chapter_index < chapters_list.length; chapter_index++) {
    const chapter_entry = chapters_list[chapter_index];
    const start_time_milliseconds = Math.round((chapter_entry.start_seconds || 0) * 1000);
    const end_time_milliseconds = Math.round((chapter_entry.end_seconds || chapter_entry.start_seconds || 0) * 1000);

    metadata_lines.push(
      "",
      "[CHAPTER]",
      "TIMEBASE=1/1000",
      `START=${start_time_milliseconds}`,
      `END=${end_time_milliseconds}`,
      `title=${escape_ffmetadata_value(chapter_entry.title || `Chapter ${chapter_index + 1}`)}`
    );
  }

  return metadata_lines.join("\n") + "\n";
}

const { resolve_acoustic_filter_chain } = require("./special_content_service");

/**
 * WHAT: Builds the FFmpeg audio filter chain for timeline stitching, acoustic coloring, and EBU R128 loudness normalization.
 * WHY: Applies silence padding (apad) on clips, inserts acoustic transmission filters (phone, radio, wall) per segment,
 *      and passes the concatenated mixdown into loudnorm.
 * 
 * @param {ReadonlyArray<{ filePath: string, pause_duration_seconds: number, acoustic_filter?: string, transmission_context?: string }>} timeline_clips 
 * @param {number} target_lufs_integrated - Target integrated loudness in LUFS (-19 typical).
 * @returns {{ readonly filter_chain_string: string, readonly output_label: string }}
 */
function build_ffmpeg_filter_chain(timeline_clips, target_lufs_integrated = -19) {
  if (!timeline_clips || timeline_clips.length === 0) {
    return { filter_chain_string: "", output_label: "" };
  }

  let filter_steps = "";
  let concatenated_input_labels = "";

  for (let clip_index = 0; clip_index < timeline_clips.length; clip_index++) {
    const pause_seconds = timeline_clips[clip_index].pause_duration_seconds || 0;
    const acoustic_filter_name = timeline_clips[clip_index].acoustic_filter || timeline_clips[clip_index].transmission_context || null;
    const resolved_acoustic_filter = acoustic_filter_name ? resolve_acoustic_filter_chain(acoustic_filter_name) : "anull";
    const has_acoustic_filter = resolved_acoustic_filter !== "anull";

    // WHAT: Build filter chain for this clip stream.
    if (has_acoustic_filter && pause_seconds > 0) {
      filter_steps += `[${clip_index}:a]${resolved_acoustic_filter},apad=pad_dur=${pause_seconds}[processed_${clip_index}];`;
      concatenated_input_labels += `[processed_${clip_index}]`;
    } else if (has_acoustic_filter) {
      filter_steps += `[${clip_index}:a]${resolved_acoustic_filter}[processed_${clip_index}];`;
      concatenated_input_labels += `[processed_${clip_index}]`;
    } else if (pause_seconds > 0) {
      filter_steps += `[${clip_index}:a]apad=pad_dur=${pause_seconds}[processed_${clip_index}];`;
      concatenated_input_labels += `[processed_${clip_index}]`;
    } else {
      concatenated_input_labels += `[${clip_index}:a]`;
    }
  }

  // WHAT: Concatenate all streams, then apply EBU R128 loudnorm filter.
  // loudnorm=I=-19:TP=-1.5:LRA=11 enforces industry distributor standards.
  filter_steps += `${concatenated_input_labels}concat=n=${timeline_clips.length}:v=0:a=1[concatenated_mix];`;
  filter_steps += `[concatenated_mix]loudnorm=I=${target_lufs_integrated}:TP=-1.5:LRA=11[master_audio_out]`;

  return {
    filter_chain_string: filter_steps,
    output_label: "master_audio_out"
  };
}

/**
 * WHAT: Locates the best available audio take file for a given screenplay segment.
 * WHY: Checks for directorial take first if requested, then standard take in order of take numbers.
 * 
 * @param {string} project_root_directory_path 
 * @param {number} segment_index_position 
 * @param {boolean} is_directorial 
 * @returns {string|null} Path to audio take file or null if not synthesized.
 */
function resolve_segment_audio_take_file_path(project_root_directory_path, segment_index_position, is_directorial = false) {
  const target_file_prefix = is_directorial ? "line_directorial" : "line";
  const takes_folder_path = path_library.join(
    project_root_directory_path,
    "audio",
    "takes",
    `${target_file_prefix}_${segment_index_position}`
  );

  if (!filesystem_library.existsSync(takes_folder_path)) {
    // WHAT: Fallback to non-directorial folder if directorial is missing.
    const fallback_folder_path = path_library.join(
      project_root_directory_path,
      "audio",
      "takes",
      `line_${segment_index_position}`
    );
    if (!filesystem_library.existsSync(fallback_folder_path)) {
      return null;
    }
    return get_latest_take_in_directory(fallback_folder_path);
  }

  return get_latest_take_in_directory(takes_folder_path);
}

/**
 * WHAT: Helper resolving the highest take number file in a take folder.
 */
function get_latest_take_in_directory(directory_path) {
  try {
    const files_in_folder = filesystem_library.readdirSync(directory_path);
    const audio_take_files = files_in_folder.filter((filename) =>
      filename.startsWith("take_") && (filename.endsWith(".wav") || filename.endsWith(".mp3") || filename.endsWith(".flac"))
    );

    if (audio_take_files.length === 0) {
      return null;
    }

    // Sort descending by take number
    audio_take_files.sort((a, b) => {
      const num_a = parseInt((a.match(/\d+/) || ["0"])[0], 10);
      const num_b = parseInt((b.match(/\d+/) || ["0"])[0], 10);
      return num_b - num_a;
    });

    return path_library.join(directory_path, audio_take_files[0]);
  } catch (error) {
    return null;
  }
}

/**
 * WHAT: Extracts FFmpeg loudnorm Pass-1 JSON measurements from stderr output.
 * WHY:  Two-pass EBU R128 loudness normalization needs the exact measured integrated LUFS,
 *       true peak, loudness range, threshold, and offset to apply linear gain without pumping.
 *
 * @param {string} ffmpeg_stderr_text
 * @returns {Readonly<{ input_i: string, input_tp: string, input_lra: string, input_thresh: string, target_offset: string }>|null}
 */
function parse_loudnorm_measurement_json(ffmpeg_stderr_text) {
  const safe_stderr = String(ffmpeg_stderr_text || "");
  const json_block_match = safe_stderr.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
  if (!json_block_match) {
    return null;
  }

  try {
    const parsed_measurement = JSON.parse(json_block_match[0]);
    const required_fields = ["input_i", "input_tp", "input_lra", "input_thresh", "target_offset"];
    const has_all_fields = required_fields.every((field_name) => parsed_measurement[field_name] !== undefined);
    if (!has_all_fields) {
      return null;
    }
    return Object.freeze({
      input_i: String(parsed_measurement.input_i),
      input_tp: String(parsed_measurement.input_tp),
      input_lra: String(parsed_measurement.input_lra),
      input_thresh: String(parsed_measurement.input_thresh),
      target_offset: String(parsed_measurement.target_offset)
    });
  } catch (_) {
    return null;
  }
}

/**
 * WHAT: Builds a two-pass linear loudnorm filter string when Pass-1 stats are available.
 * WHY:  Falls back gracefully to single-pass loudnorm if Pass-1 measurement failed.
 *
 * @param {Readonly<Object>|null} measured_loudnorm_stats
 * @param {number} target_lufs_integrated
 * @returns {string}
 */
function build_second_pass_loudnorm_filter(measured_loudnorm_stats, target_lufs_integrated = -19) {
  if (!measured_loudnorm_stats || !measured_loudnorm_stats.input_i) {
    return `loudnorm=I=${target_lufs_integrated}:TP=-1.5:LRA=11`;
  }
  return [
    `loudnorm=I=${target_lufs_integrated}:TP=-1.5:LRA=11`,
    `measured_I=${measured_loudnorm_stats.input_i}`,
    `measured_TP=${measured_loudnorm_stats.input_tp}`,
    `measured_LRA=${measured_loudnorm_stats.input_lra}`,
    `measured_thresh=${measured_loudnorm_stats.input_thresh}`,
    `offset=${measured_loudnorm_stats.target_offset}`,
    "linear=true"
  ].join(":");
}

/**
 * WHAT: Escapes a filesystem path for FFmpeg's concat demuxer list file format.
 * WHY:  Prevents backslashes or apostrophes on Windows paths from breaking `-f concat`.
 *
 * @param {string} absolute_file_path
 * @returns {string}
 */
function escape_ffconcat_file_path(absolute_file_path) {
  return String(absolute_file_path || "").replace(/\\/g, "/").replace(/'/g, "'\\''");
}

/**
 * WHAT: Builds an FFmpeg concat-demuxer manifest for an ordered list of audio files.
 * WHY:  Scales to thousands of clips without hitting OS CLI length or open-file-handle limits.
 *
 * @param {ReadonlyArray<string>} ordered_audio_file_paths
 * @returns {string}
 */
function build_ffconcat_demuxer_manifest(ordered_audio_file_paths) {
  const safe_paths_list = Array.isArray(ordered_audio_file_paths) ? ordered_audio_file_paths : [];
  return safe_paths_list
    .filter(Boolean)
    .map((file_path_entry) => `file '${escape_ffconcat_file_path(file_path_entry)}'`)
    .join("\n") + "\n";
}

/**
 * WHAT: Builds an FFmpeg concat-demuxer manifest holding storyboard images for specified durations.
 * WHY:  Repeats the final image path as required by FFmpeg so the last frame holds for its full duration.
 *
 * @param {ReadonlyArray<{ image_path: string, duration_seconds: number }>} image_duration_entries
 * @returns {string}
 */
function build_storyboard_ffconcat_manifest(image_duration_entries) {
  const safe_entries = (Array.isArray(image_duration_entries) ? image_duration_entries : [])
    .filter((entry) => entry && entry.image_path && Number(entry.duration_seconds) > 0);
  if (safe_entries.length === 0) {
    return "";
  }

  const manifest_lines = [];
  for (const image_entry of safe_entries) {
    const escaped_image_path = escape_ffconcat_file_path(image_entry.image_path);
    const formatted_duration = Math.max(0.1, Number(image_entry.duration_seconds)).toFixed(3);
    manifest_lines.push(`file '${escaped_image_path}'`, `duration ${formatted_duration}`);
  }
  const final_entry = safe_entries[safe_entries.length - 1];
  manifest_lines.push(`file '${escape_ffconcat_file_path(final_entry.image_path)}'`);
  return manifest_lines.join("\n") + "\n";
}

/**
 * WHAT: Measures integrated loudness of an audio file using FFmpeg's loudnorm Pass-1 JSON analysis.
 * WHY:  Feeds accurate measurements into Pass-2 linear loudnorm normalization.
 *
 * @param {string} source_audio_file_path
 * @param {number} target_lufs
 * @returns {Promise<Readonly<Object>|null>}
 */
function measure_audio_loudnorm_stats(source_audio_file_path, target_lufs = -19) {
  return new Promise((resolve_promise) => {
    let accumulated_stderr_text = "";
    ffmpeg(source_audio_file_path)
      .audioFilters([`loudnorm=I=${target_lufs}:TP=-1.5:LRA=11:print_format=json`])
      .outputOptions(["-f null"])
      .output(process.platform === "win32" ? "NUL" : "/dev/null")
      .on("stderr", (stderr_line) => {
        accumulated_stderr_text += `${stderr_line}\n`;
      })
      .on("end", () => {
        resolve_promise(parse_loudnorm_measurement_json(accumulated_stderr_text));
      })
      .on("error", () => {
        resolve_promise(null);
      })
      .run();
  });
}

/**
 * WHAT: Prepares a standardized intermediate 48kHz stereo/mono PCM WAV clip with optional acoustic filter & silence pad.
 * WHY:  Matching codec/sample-rate across every intermediate clip guarantees glitch-free concat-demuxer stitching.
 *
 * @param {string} source_audio_path
 * @param {string} destination_wav_path
 * @param {number} pause_duration_seconds
 * @param {string|null} acoustic_filter_name
 * @returns {Promise<void>}
 */
function render_standardized_intermediate_wav_clip(
  source_audio_path,
  destination_wav_path,
  pause_duration_seconds = 0,
  acoustic_filter_name = null
) {
  const filter_segments = [];
  const resolved_acoustic_filter = acoustic_filter_name ? resolve_acoustic_filter_chain(acoustic_filter_name) : "anull";
  if (resolved_acoustic_filter && resolved_acoustic_filter !== "anull") {
    filter_segments.push(resolved_acoustic_filter);
  }
  if (pause_duration_seconds > 0) {
    filter_segments.push(`apad=pad_dur=${pause_duration_seconds.toFixed(3)}`);
  }

  return new Promise((resolve_promise, reject_promise) => {
    const ffmpeg_clip_job = ffmpeg(source_audio_path)
      .audioCodec("pcm_s16le")
      .audioFrequency(48000)
      .audioChannels(1);

    if (filter_segments.length > 0) {
      ffmpeg_clip_job.audioFilters(filter_segments);
    }

    ffmpeg_clip_job
      .output(destination_wav_path)
      .on("end", () => resolve_promise())
      .on("error", (clip_error) => reject_promise(clip_error))
      .run();
  });
}

/**
 * WHAT: Probes exact audio duration in seconds via ffprobe.
 * WHY:  Builds accurate chapter markers for M4B exports and frame timings for MP4 storyboards.
 *
 * @param {string} audio_file_path
 * @returns {Promise<number>}
 */
function probe_audio_duration_seconds(audio_file_path) {
  return new Promise((resolve_promise) => {
    ffmpeg.ffprobe(audio_file_path, (probe_error, metadata_payload) => {
      if (probe_error || !metadata_payload || !metadata_payload.format) {
        resolve_promise(0);
        return;
      }
      const parsed_duration = Number(metadata_payload.format.duration);
      resolve_promise(Number.isFinite(parsed_duration) && parsed_duration > 0 ? parsed_duration : 0);
    });
  });
}

/**
 * WHAT: Assembles project audio into master normalized files using scalable concat-demuxer
 *       stitching, two-pass EBU R128 loudnorm, and optional M4B chapter metadata + cover art.
 * WHY:  Eliminates OS command-line length and open-file-handle limits on full-novel chapters
 *       while producing distributor-ready WAV/MP3/M4B masters.
 * 
 * @param {Readonly<Object>} assembly_request_payload 
 * @returns {Promise<Object>} Result object with generated master audio paths.
 */
async function assemble_project_audio_master(assembly_request_payload) {
  const {
    workspace_directory_path,
    project_name,
    is_directorial = false,
    target_lufs: raw_target_lufs = -19,
    export_format = "wav", // "wav", "mp3", or "m4b"
    custom_pause_config = DEFAULT_PAUSE_CONFIGURATIONS,
    cover_image_path = null
  } = assembly_request_payload;
  const target_lufs = normalize_target_lufs_value(raw_target_lufs);

  const project_root_directory_path = path_library.join(workspace_directory_path, project_name);
  const master_output_directory_path = path_library.join(project_root_directory_path, "audio", "master");

  if (!filesystem_library.existsSync(master_output_directory_path)) {
    filesystem_library.mkdirSync(master_output_directory_path, { recursive: true });
  }

  const project_state_file_path = path_library.join(project_root_directory_path, "project_state.json");
  if (!filesystem_library.existsSync(project_state_file_path)) {
    throw new Error(`Project state file does not exist at: ${project_state_file_path}`);
  }

  const project_state_payload = JSON.parse(filesystem_library.readFileSync(project_state_file_path, "utf-8"));
  const segments_list = is_directorial
    ? (project_state_payload.directorialSegments || project_state_payload.scriptSegments || [])
    : (project_state_payload.scriptSegments || []);

  if (segments_list.length === 0) {
    throw new Error("No screenplay segments found in project state.");
  }

  const timeline_clips = [];
  const missing_segment_indices = [];

  for (let segment_index = 0; segment_index < segments_list.length; segment_index++) {
    const current_segment = segments_list[segment_index];
    const previous_segment = segment_index > 0 ? segments_list[segment_index - 1] : null;
    const resolved_take_file_path = resolve_segment_audio_take_file_path(
      project_root_directory_path,
      current_segment.index_position ?? segment_index,
      is_directorial
    );

    if (!resolved_take_file_path || !filesystem_library.existsSync(resolved_take_file_path)) {
      missing_segment_indices.push(current_segment.index_position ?? segment_index);
      continue;
    }

    const calculated_pause_duration = compute_inter_segment_pause_duration(
      previous_segment,
      current_segment,
      custom_pause_config
    );

    timeline_clips.push({
      segment_index: current_segment.index_position ?? segment_index,
      speaker: current_segment.speaker,
      filePath: resolved_take_file_path,
      pause_duration_seconds: calculated_pause_duration,
      acoustic_filter: current_segment.acoustic_filter || current_segment.transmission_context || null
    });
  }

  if (timeline_clips.length === 0) {
    throw new Error(`No synthesized audio takes found to assemble. Missing all ${missing_segment_indices.length} segments.`);
  }

  const sanitized_project_name = project_name.replace(/[^a-z0-9]/gi, "_").toLowerCase();
  const normalized_output_filename = `${sanitized_project_name}_master_${target_lufs}lufs.${export_format}`;
  const compiled_master_output_path = path_library.join(master_output_directory_path, normalized_output_filename);

  const temporary_working_directory = path_library.join(master_output_directory_path, `.tmp_master_${Date.now()}`);
  filesystem_library.mkdirSync(temporary_working_directory, { recursive: true });

  try {
    const intermediate_wav_paths = [];
    for (let clip_index = 0; clip_index < timeline_clips.length; clip_index++) {
      const clip_record = timeline_clips[clip_index];
      const intermediate_wav_path = path_library.join(
        temporary_working_directory,
        `clip_${String(clip_index).padStart(5, "0")}.wav`
      );
      await render_standardized_intermediate_wav_clip(
        clip_record.filePath,
        intermediate_wav_path,
        clip_record.pause_duration_seconds,
        clip_record.acoustic_filter
      );
      intermediate_wav_paths.push(intermediate_wav_path);
    }

    const concat_manifest_file_path = path_library.join(temporary_working_directory, "concat_list.txt");
    filesystem_library.writeFileSync(
      concat_manifest_file_path,
      build_ffconcat_demuxer_manifest(intermediate_wav_paths),
      "utf-8"
    );

    const stitched_raw_master_wav_path = path_library.join(temporary_working_directory, "stitched_raw.wav");
    await new Promise((resolve_promise, reject_promise) => {
      ffmpeg()
        .input(concat_manifest_file_path)
        .inputOptions(["-f concat", "-safe 0"])
        .audioCodec("copy")
        .output(stitched_raw_master_wav_path)
        .on("end", () => resolve_promise())
        .on("error", (concat_error) => reject_promise(concat_error))
        .run();
    });

    // Pass 1: measure true integrated loudness for linear two-pass normalization.
    const measured_loudnorm_stats = await measure_audio_loudnorm_stats(stitched_raw_master_wav_path, target_lufs);
    const second_pass_loudnorm_filter = build_second_pass_loudnorm_filter(measured_loudnorm_stats, target_lufs);
    const total_master_duration_seconds = await probe_audio_duration_seconds(stitched_raw_master_wav_path);

    let ffmetadata_file_path = null;
    const valid_cover_image_path = cover_image_path && filesystem_library.existsSync(cover_image_path)
      ? cover_image_path
      : null;

    if (export_format === "m4b") {
      const chapter_title =
        (Array.isArray(project_state_payload.chapters) &&
          project_state_payload.chapters.find((c) => c.chapter_id === project_state_payload.active_chapter_id)?.title) ||
        project_state_payload.projectName ||
        project_name;
      const metadata_content = generate_ffmetadata_file_content({
        title: project_state_payload.projectName || project_name,
        author: project_state_payload.author || "Author",
        chapters: [{
          title: chapter_title,
          start_seconds: 0,
          end_seconds: Math.max(1, total_master_duration_seconds)
        }]
      });
      ffmetadata_file_path = path_library.join(temporary_working_directory, "chapters.ffmetadata");
      filesystem_library.writeFileSync(ffmetadata_file_path, metadata_content, "utf-8");
    }

    await new Promise((resolve_promise, reject_promise) => {
      const final_encode_command = ffmpeg(stitched_raw_master_wav_path);
      if (ffmetadata_file_path) {
        final_encode_command.input(ffmetadata_file_path);
      }
      if (export_format === "m4b" && valid_cover_image_path) {
        final_encode_command.input(valid_cover_image_path);
      }

      final_encode_command.audioFilters([second_pass_loudnorm_filter]);

      if (export_format === "mp3") {
        final_encode_command.audioCodec("libmp3lame").audioBitrate(192);
      } else if (export_format === "m4b") {
        const output_mapping_options = ["-map 0:a", "-map_metadata 1"];
        if (valid_cover_image_path) {
          output_mapping_options.push("-map 2:v", "-c:v copy", "-disposition:v:0 attached_pic");
        }
        final_encode_command
          .audioCodec("aac")
          .audioBitrate(128)
          .outputOptions(output_mapping_options);
      }

      final_encode_command
        .output(compiled_master_output_path)
        .on("end", () => resolve_promise())
        .on("error", (ffmpeg_error) => reject_promise(ffmpeg_error))
        .run();
    });

    return {
      success: true,
      masterAudioPath: compiled_master_output_path,
      clipsAssembledCount: timeline_clips.length,
      missingSegmentsCount: missing_segment_indices.length,
      missingSegmentIndices: missing_segment_indices,
      targetLufs: target_lufs,
      exportFormat: export_format,
      twoPassLoudnormApplied: Boolean(measured_loudnorm_stats),
      chapterMetadataEmbedded: Boolean(ffmetadata_file_path),
      coverArtEmbedded: Boolean(export_format === "m4b" && valid_cover_image_path),
      durationSeconds: total_master_duration_seconds
    };
  } finally {
    if (filesystem_library.existsSync(temporary_working_directory)) {
      try {
        filesystem_library.rmSync(temporary_working_directory, { recursive: true, force: true });
      } catch (_) {}
    }
  }
}

/**
 * WHAT: Generates an illustrated MP4 storyboard preview holding each resolved scene/line image
 *       over its synthesized audio track using FFmpeg's concat demuxer.
 * WHY:  Lets directors visually review pacing, image cuts, and audio sync before exporting to a DAW/NLE.
 *
 * @param {Readonly<Object>} storyboard_request
 * @returns {Promise<Object>}
 */
async function export_storyboard_preview_mp4(storyboard_request) {
  const {
    workspace_directory_path,
    project_name,
    is_directorial = false,
    output_filename = null
  } = storyboard_request;

  const project_root_directory_path = path_library.join(workspace_directory_path, project_name);
  const project_state_file_path = path_library.join(project_root_directory_path, "project_state.json");
  if (!filesystem_library.existsSync(project_state_file_path)) {
    throw new Error(`Project state file does not exist at: ${project_state_file_path}`);
  }

  const project_state_payload = JSON.parse(filesystem_library.readFileSync(project_state_file_path, "utf-8"));
  const active_chapter = Array.isArray(project_state_payload.chapters)
    ? project_state_payload.chapters.find((c) => c.chapter_id === project_state_payload.active_chapter_id)
    : null;
  const scene_visuals = active_chapter ? active_chapter.visuals : project_state_payload.sceneVisuals;
  const segments_list = is_directorial
    ? (project_state_payload.directorialSegments || project_state_payload.scriptSegments || [])
    : (project_state_payload.scriptSegments || []);

  const image_duration_entries = [];
  const audio_clip_paths = [];
  const temp_dir = path_library.join(project_root_directory_path, "audio", "master", `.tmp_storyboard_${Date.now()}`);
  filesystem_library.mkdirSync(temp_dir, { recursive: true });

  try {
    for (let segment_index = 0; segment_index < segments_list.length; segment_index++) {
      const seg = segments_list[segment_index];
      const audio_path = resolve_segment_audio_take_file_path(
        project_root_directory_path,
        seg.index_position ?? segment_index,
        is_directorial
      );
      if (!audio_path || !filesystem_library.existsSync(audio_path)) continue;

      const resolved_image_path =
        (seg.visuals && seg.visuals.image_path) ||
        (scene_visuals && scene_visuals.image_path) ||
        "";
      if (!resolved_image_path || !filesystem_library.existsSync(resolved_image_path)) continue;

      const clip_duration = await probe_audio_duration_seconds(audio_path);
      if (clip_duration <= 0) continue;

      const std_wav = path_library.join(temp_dir, `sb_clip_${String(segment_index).padStart(5, "0")}.wav`);
      await render_standardized_intermediate_wav_clip(audio_path, std_wav, 0, null);
      audio_clip_paths.push(std_wav);
      image_duration_entries.push({ image_path: resolved_image_path, duration_seconds: clip_duration });
    }

    if (image_duration_entries.length === 0) {
      throw new Error("No lines found with both synthesized audio and an existing local image path.");
    }

    const audio_manifest_path = path_library.join(temp_dir, "audio_concat.txt");
    const image_manifest_path = path_library.join(temp_dir, "image_concat.txt");
    filesystem_library.writeFileSync(audio_manifest_path, build_ffconcat_demuxer_manifest(audio_clip_paths), "utf-8");
    filesystem_library.writeFileSync(image_manifest_path, build_storyboard_ffconcat_manifest(image_duration_entries), "utf-8");

    const safe_name = String(output_filename || `${project_name.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_storyboard.mp4`);
    const output_mp4_path = path_library.join(project_root_directory_path, "audio", "master", safe_name);

    await new Promise((resolve_promise, reject_promise) => {
      ffmpeg()
        .input(image_manifest_path)
        .inputOptions(["-f concat", "-safe 0"])
        .input(audio_manifest_path)
        .inputOptions(["-f concat", "-safe 0"])
        .outputOptions([
          "-r 24",
          "-vsync cfr",
          "-c:v libx264",
          "-pix_fmt yuv420p",
          "-vf scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2",
          "-c:a aac",
          "-b:a 128k",
          "-shortest",
          "-movflags +faststart"
        ])
        .output(output_mp4_path)
        .on("end", () => resolve_promise())
        .on("error", (mp4_error) => reject_promise(mp4_error))
        .run();
    });

    return {
      success: true,
      storyboardVideoPath: output_mp4_path,
      framesIncluded: image_duration_entries.length
    };
  } finally {
    if (filesystem_library.existsSync(temp_dir)) {
      try {
        filesystem_library.rmSync(temp_dir, { recursive: true, force: true });
      } catch (_) {}
    }
  }
}

/**
 * WHAT: Normalizes an individual audio file to target integrated LUFS using EBU R128 loudnorm.
 * WHY: Standardizes volume variations across individual takes or character lines without re-synthesis.
 * 
 * @param {string} input_file_path - Path to source audio file.
 * @param {string|null} output_file_path - Optional destination path; if null, overwrites input in-place.
 * @param {number} target_lufs - Target integrated loudness in LUFS (-19 default for Audible/ACX standard).
 * @returns {Promise<{ success: boolean, filePath: string, targetLufs: number }>}
 */
async function normalize_single_audio_file(input_file_path, output_file_path = null, target_lufs = -19) {
  if (!filesystem_library.existsSync(input_file_path)) {
    throw new Error(`Source audio file does not exist: ${input_file_path}`);
  }

  const destination_path = output_file_path || input_file_path;
  const parsed_destination_path = path_library.parse(destination_path);
  const temporary_normalized_path = path_library.join(
    parsed_destination_path.dir,
    `${parsed_destination_path.name}.norm_${Date.now()}_${Math.floor(Math.random() * 10000)}.tmp${parsed_destination_path.ext || ".flac"}`
  );

  return new Promise((resolve, reject) => {
    ffmpeg(input_file_path)
      .audioFilters([`loudnorm=I=${target_lufs}:TP=-1.5:LRA=11`])
      .output(temporary_normalized_path)
      .on("end", () => {
        try {
          if (filesystem_library.existsSync(destination_path)) {
            filesystem_library.unlinkSync(destination_path);
          }
          filesystem_library.renameSync(temporary_normalized_path, destination_path);
          resolve({ success: true, filePath: destination_path, targetLufs: target_lufs });
        } catch (file_system_error) {
          reject(file_system_error);
        }
      })
      .on("error", (normalization_error) => {
        if (filesystem_library.existsSync(temporary_normalized_path)) {
          try { filesystem_library.unlinkSync(temporary_normalized_path); } catch (_) {}
        }
        reject(normalization_error);
      })
      .run();
  });
}

/**
 * WHAT: Batch normalizes all audio take files within a project workspace to target LUFS.
 * WHY: Fixes uneven audio volume across an entire project in seconds without re-generating takes.
 * 
 * @param {string} workspace_directory_path 
 * @param {string} project_name 
 * @param {number} target_lufs 
 * @returns {Promise<{ success: boolean, normalizedCount: number, failedCount: number, targetLufs: number }>}
 */
async function normalize_all_project_takes(workspace_directory_path, project_name, target_lufs = -19) {
  const takes_root_directory_path = path_library.join(workspace_directory_path, project_name, "audio", "takes");
  if (!filesystem_library.existsSync(takes_root_directory_path)) {
    return { success: true, normalizedCount: 0, failedCount: 0, targetLufs: target_lufs, message: "No takes directory found." };
  }

  const line_folders = filesystem_library.readdirSync(takes_root_directory_path);
  let total_normalized_count = 0;
  let total_failed_count = 0;

  for (const line_folder_name of line_folders) {
    const line_folder_full_path = path_library.join(takes_root_directory_path, line_folder_name);
    try {
      const stats = filesystem_library.statSync(line_folder_full_path);
      if (!stats.isDirectory()) continue;

      const take_files = filesystem_library.readdirSync(line_folder_full_path);
      for (const take_filename of take_files) {
        if (
          (take_filename.endsWith(".wav") || take_filename.endsWith(".flac") || take_filename.endsWith(".mp3")) &&
          !take_filename.includes(".tmp") &&
          !take_filename.includes(".norm_")
        ) {
          const full_take_path = path_library.join(line_folder_full_path, take_filename);
          try {
            await normalize_single_audio_file(full_take_path, full_take_path, target_lufs);
            total_normalized_count++;
          } catch (take_normalization_error) {
            console.warn(`[Batch Normalize] Failed to normalize ${take_filename}:`, take_normalization_error.message);
            total_failed_count++;
          }
        }
      }
    } catch (_) {
      // Ignore read errors on individual subfolders
    }
  }

  return {
    success: true,
    normalizedCount: total_normalized_count,
    failedCount: total_failed_count,
    targetLufs: target_lufs
  };
}

/**
 * WHAT: Registers IPC handlers for the audio mastering service.
 * WHY: Bridges Electron IPC calls from the studio frontend to the mastering engine.
 * 
 * @param {Object} ipcMain 
 */
function register_audio_mastering_handlers(ipcMain) {
  ipcMain.handle("mastering:assemble-project-audio", async (ipc_event_context, request_arguments) => {
    try {
      const assembly_result = await assemble_project_audio_master(request_arguments);
      return { success: true, ...assembly_result };
    } catch (assembly_error) {
      console.error("Audio mastering failed:", assembly_error);
      return { success: false, error: assembly_error.message };
    }
  });

  ipcMain.handle("mastering:normalize-single-take", async (ipc_event_context, request_arguments) => {
    try {
      const { file_path, target_lufs } = request_arguments;
      return await normalize_single_audio_file(file_path, null, target_lufs || -19);
    } catch (norm_error) {
      console.error("Single take normalization failed:", norm_error);
      return { success: false, error: norm_error.message };
    }
  });

  ipcMain.handle("mastering:normalize-all-takes", async (ipc_event_context, request_arguments) => {
    try {
      const { workspace_directory_path, project_name, target_lufs } = request_arguments;
      return await normalize_all_project_takes(workspace_directory_path, project_name, target_lufs || -19);
    } catch (batch_norm_error) {
      console.error("Batch take normalization failed:", batch_norm_error);
      return { success: false, error: batch_norm_error.message };
    }
  });

  ipcMain.handle("mastering:export-storyboard-mp4", async (ipc_event_context, request_arguments) => {
    try {
      const storyboard_result = await export_storyboard_preview_mp4(request_arguments);
      return storyboard_result;
    } catch (storyboard_error) {
      console.error("Storyboard MP4 export failed:", storyboard_error);
      return { success: false, error: storyboard_error.message };
    }
  });

  ipcMain.handle("mastering:preview-chapter-timeline", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name, is_directorial, custom_pause_config } = request_arguments;
    const project_root_directory_path = path_library.join(workspace_directory_path, project_name);
    const project_state_file_path = path_library.join(project_root_directory_path, "project_state.json");

    if (!filesystem_library.existsSync(project_state_file_path)) {
      return { success: false, error: "Project state file not found." };
    }

    const state_payload = JSON.parse(filesystem_library.readFileSync(project_state_file_path, "utf-8"));
    const segments = is_directorial ? (state_payload.directorialSegments || []) : (state_payload.scriptSegments || []);

    const timeline_preview_items = [];
    let cumulative_time_seconds = 0;

    for (let index = 0; index < segments.length; index++) {
      const current_seg = segments[index];
      const prev_seg = index > 0 ? segments[index - 1] : null;
      const pause = compute_inter_segment_pause_duration(prev_seg, current_seg, custom_pause_config);
      cumulative_time_seconds += pause;

      timeline_preview_items.push({
        index_position: current_seg.index_position ?? index,
        speaker: current_seg.speaker,
        text_preview: (current_seg.text || "").substring(0, 60),
        pause_before_seconds: pause,
        estimated_start_time_seconds: cumulative_time_seconds
      });

      // Rough duration estimate for preview
      const word_count = (current_seg.text || "").split(/\s+/).filter(Boolean).length;
      cumulative_time_seconds += Math.max(1.5, word_count / 2.5);
    }

    return {
      success: true,
      timeline: timeline_preview_items,
      total_estimated_duration_seconds: cumulative_time_seconds
    };
  });
}

module.exports = {
  DEFAULT_PAUSE_CONFIGURATIONS,
  compute_inter_segment_pause_duration,
  escape_ffmetadata_value,
  normalize_target_lufs_value,
  generate_ffmetadata_file_content,
  build_ffmpeg_filter_chain,
  parse_loudnorm_measurement_json,
  build_second_pass_loudnorm_filter,
  build_ffconcat_demuxer_manifest,
  build_storyboard_ffconcat_manifest,
  resolve_segment_audio_take_file_path,
  assemble_project_audio_master,
  export_storyboard_preview_mp4,
  normalize_single_audio_file,
  normalize_all_project_takes,
  register_audio_mastering_handlers
};

