// =========================================================================
// AI AUDIOBOOK SCREENPLAY GENERATOR & SYNTHESIZER - MAIN PROCESS
// =========================================================================
// WHAT: Electron root orchestrator. Manages application window lifecycle,
//       registers privileged media streaming protocols (peaksaudio://), and delegates
//       IPC domains to modular service handlers.
// WHY: Decomposed from a monolithic architecture into specialized service modules:
//      - services/workspace_service.js: Project lifecycle, file dialogs, context menus
//      - services/audio_ffmpeg_service.js: Native timeline stitching, metadata, peaks markers
//      - services/laya_service.js: Sub-25ms fast attribution, Laya Decision Engine, QC calibration
//      - services/ai_pipeline_service.js: LLM extraction, screenplay formatting, style merging
//      - services/audio_queue_service.js: Sequential ComfyUI queue, voice cloning, anchor baking
//      - services/auk_postprod_service.js: AuK audio editing suite (whisper, pitch, denoise)
//      - services/service_health_service.js: On-demand AI server lifecycle & VRAM arbitration

const { app, BrowserWindow, ipcMain, protocol } = require("electron");
const path_library = require("path");
const filesystem_library = require("fs");

// WHAT: Registering the custom "peaksaudio" protocol scheme as privileged before app is ready.
// WHY: Peaks.js needs to fetch() audio files for Web Audio API decoding, and HTML5 audio players
//      require streaming protocol privileges to seek and stream local takes in sandboxed renderers.
protocol.registerSchemesAsPrivileged([
  {
    scheme: "peaksaudio",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      bypassCSP: true
    }
  }
]);

// WHAT: Importing service registrars.
const { register_workspace_handlers } = require("./services/workspace_service");
const { register_audio_ffmpeg_handlers } = require("./services/audio_ffmpeg_service");
const { register_laya_handlers } = require("./services/laya_service");
const { register_ai_pipeline_handlers, detect_unmarked_spans, detect_unmarked_spans_joint } = require("./services/ai_pipeline_service");
const { register_audio_queue_handlers } = require("./services/audio_queue_service");
const { register_auk_postprod_handlers } = require("./services/auk_postprod_service");
const { register_fountain_handlers } = require("./services/fountain_service");
const { register_whistle_validator_handlers } = require("./services/whistle_validator_service");
const { register_pronunciation_lexicon_handlers } = require("./services/pronunciation_lexicon_service");
const { register_audio_mastering_handlers } = require("./services/audio_mastering_service");
const { register_voice_calibration_handlers } = require("./services/voice_calibration_service");
const { register_chapter_handlers } = require("./services/chapter_service");
const { register_voice_import_handlers } = require("./services/voice_import_service");

// WHAT: Primary desktop window reference.
let primary_application_window = null;

function get_primary_window() {
  return primary_application_window;
}

// WHAT: Creating the main desktop application window.
// WHY: This initiates the visual environment for the user, pointing to index.html in the renderer.
function create_primary_desktop_window() {
  primary_application_window = new BrowserWindow({
    width: 1920,
    height: 1080,
    minWidth: 1000,
    minHeight: 700,
    title: "AI Audiobook Screenplay Generator & Synthesizer",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path_library.join(__dirname, "preload.js")
    }
  });

  primary_application_window.loadFile(path_library.join(__dirname, "renderer", "index.html"));

  primary_application_window.on("closed", () => {
    primary_application_window = null;
  });
}

// WHAT: Handling application boot lifecycle.
app.whenReady().then(() => {
  // WHAT: Registering the peaksaudio:// protocol handler to serve local audio files to the renderer.
  // WHY: Serves audio bytes to Peaks.js fetch() and supports HTTP byte-range requests (206 Partial Content)
  //      so HTML5 <audio> players can stream, inspect FLAC/WAV/MP3 metadata, and seek without decoder crashes.
  protocol.handle("peaksaudio", (incoming_protocol_request) => {
    const requested_url_object = new URL(incoming_protocol_request.url);
    let decoded_file_system_path = decodeURIComponent(requested_url_object.pathname);

    if (process.platform === "win32" && requested_url_object.hostname && requested_url_object.hostname.length === 1) {
      decoded_file_system_path = `${requested_url_object.hostname}:${decoded_file_system_path}`;
    }

    if (process.platform === "win32" && decoded_file_system_path.startsWith("/")) {
      decoded_file_system_path = decoded_file_system_path.substring(1);
    }

    if (!filesystem_library.existsSync(decoded_file_system_path)) {
      return new Response("Audio file not found on disk.", { status: 404 });
    }

    const file_stats = filesystem_library.statSync(decoded_file_system_path);
    const file_size = file_stats.size;

    // Detect MIME type with magic byte verification to avoid extension mismatch errors
    let resolved_content_type_string = "application/octet-stream";
    const file_extension_lowercase = path_library.extname(decoded_file_system_path).toLowerCase();
    const mime_type_lookup_table = {
      ".wav": "audio/wav",
      ".mp3": "audio/mpeg",
      ".ogg": "audio/ogg",
      ".flac": "audio/flac",
      ".m4a": "audio/mp4",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
      ".bmp": "image/bmp"
    };
    resolved_content_type_string = mime_type_lookup_table[file_extension_lowercase] || "application/octet-stream";

    try {
      const header_sample_buffer = Buffer.alloc(4);
      const fd = filesystem_library.openSync(decoded_file_system_path, "r");
      filesystem_library.readSync(fd, header_sample_buffer, 0, 4, 0);
      filesystem_library.closeSync(fd);
      if (header_sample_buffer[0] === 0x66 && header_sample_buffer[1] === 0x4c && header_sample_buffer[2] === 0x61 && header_sample_buffer[3] === 0x43) {
        resolved_content_type_string = "audio/flac";
      } else if (header_sample_buffer[0] === 0x52 && header_sample_buffer[1] === 0x49 && header_sample_buffer[2] === 0x46 && header_sample_buffer[3] === 0x46) {
        resolved_content_type_string = "audio/wav";
      }
    } catch (_) {}

    // Support HTTP Range requests (206 Partial Content) for seeking & HTML5 audio tags
    const range_header_value = incoming_protocol_request.headers.get("range");
    if (range_header_value) {
      const byte_range_matches = range_header_value.match(/bytes=(\d+)-(\d*)/);
      if (byte_range_matches) {
        const start_byte_position = parseInt(byte_range_matches[1], 10);
        const end_byte_position = byte_range_matches[2] ? parseInt(byte_range_matches[2], 10) : file_size - 1;
        const bounded_end_position = Math.min(end_byte_position, file_size - 1);
        const chunk_byte_length = (bounded_end_position - start_byte_position) + 1;

        if (start_byte_position >= file_size || start_byte_position > bounded_end_position) {
          return new Response(null, {
            status: 416,
            headers: {
              "Content-Range": `bytes */${file_size}`
            }
          });
        }

        const file_descriptor = filesystem_library.openSync(decoded_file_system_path, "r");
        const range_chunk_buffer = Buffer.alloc(chunk_byte_length);
        filesystem_library.readSync(file_descriptor, range_chunk_buffer, 0, chunk_byte_length, start_byte_position);
        filesystem_library.closeSync(file_descriptor);

        return new Response(range_chunk_buffer, {
          status: 206,
          headers: {
            "Content-Type": resolved_content_type_string,
            "Content-Range": `bytes ${start_byte_position}-${bounded_end_position}/${file_size}`,
            "Accept-Ranges": "bytes",
            "Content-Length": String(chunk_byte_length)
          }
        });
      }
    }

    const audio_file_raw_buffer = filesystem_library.readFileSync(decoded_file_system_path);
    return new Response(audio_file_raw_buffer, {
      status: 200,
      headers: {
        "Content-Type": resolved_content_type_string,
        "Accept-Ranges": "bytes",
        "Content-Length": String(file_size)
      }
    });
  });

  // WHAT: Registering modular IPC handlers across all domain services.
  register_workspace_handlers(ipcMain, get_primary_window);
  register_audio_ffmpeg_handlers(ipcMain);
  register_laya_handlers(ipcMain, () => detect_unmarked_spans, () => detect_unmarked_spans_joint);
  register_ai_pipeline_handlers(ipcMain, get_primary_window);
  register_audio_queue_handlers(ipcMain, get_primary_window);
  register_auk_postprod_handlers(ipcMain);
  register_fountain_handlers(ipcMain, get_primary_window);
  register_whistle_validator_handlers(ipcMain);
  register_pronunciation_lexicon_handlers(ipcMain);
  register_audio_mastering_handlers(ipcMain);
  register_voice_calibration_handlers(ipcMain);
  register_chapter_handlers(ipcMain);
  register_voice_import_handlers(ipcMain);

  create_primary_desktop_window();

  // WHAT: Testing if Laya NPU service is running on startup, and automatically launching it if offline.
  // WHY: Ensures zero-friction fast dialogue attribution and QC verification powered by Intel AI Boost NPU.
  const { ensure_laya_ready } = require("./services/service_health_service");
  const { get_resolved_configuration } = require("./services/config_service");
  const resolved_app_configuration = get_resolved_configuration();
  ensure_laya_ready(resolved_app_configuration.laya_url, 90, get_primary_window).catch((startup_laya_error) => {
    console.error("[Startup] Laya NPU service verification/startup error:", startup_laya_error.message);
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      create_primary_desktop_window();
    }
  });
});

// WHAT: Handling standard application close events across all platforms.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

module.exports = {
  create_primary_desktop_window,
  get_primary_window
};
