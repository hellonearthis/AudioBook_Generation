// =========================================================================
// TEST SUITE: P0 & P1 COVERAGE (SECURITY, PARSERS, WINDOWING, WS, CONFIG)
// =========================================================================
// WHAT: Closes the highest-risk untested gaps identified by the test-gap audit:
//       llm_json_extractor, text_windowing_service, workspace_service image guards,
//       open_comfyui_ws_session lifecycle/fallback, and config_service guards.

const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  try_parse_json_with_repairs,
  extract_json_from_llm_response_text
} = require("../services/llm_json_extractor");

const {
  divide_text_into_sliding_overlapping_windows,
  generate_rule_based_directorial_fallback
} = require("../services/text_windowing_service");

const {
  open_comfyui_ws_session
} = require("../services/comfyui_ws_client");

const {
  find_first_existing_directory,
  save_user_configuration
} = require("../services/config_service");

const {
  write_file_atomically,
  write_json_file_atomically
} = require("../services/atomic_file_service");

const {
  resolve_safe_workspace_path
} = require("../services/path_safety_service");

const {
  split_manuscript_into_chapters
} = require("../services/chapter_service");

const {
  assign_minor_character_voice_pool,
  resolve_acoustic_filter_chain
} = require("../services/special_content_service");

const {
  export_epub3_smil_media_overlay
} = require("../services/forced_alignment_service");

const {
  compute_speech_duration_seconds
} = require("../services/audio_duration_estimator");

const {
  build_character_alias_index,
  resolve_speaker_alias,
  discover_potential_character_aliases
} = require("../services/character_alias_service");

const {
  sanitize_book_manuscript_text,
  normalize_british_dialogue_quotes
} = require("../services/text_sanitizer_service");

const {
  compute_segment_risk_score,
  build_risk_prioritized_review_queue
} = require("../services/triage_risk_service");

const {
  compute_composite_acoustic_health_score
} = require("../services/voice_drift_qc_service");

const {
  resolve_active_relationship_state_at_segment,
  merge_relationship_state_deltas
} = require("../services/relationship_state_service");

const {
  split_segment_at_quote_boundaries
} = require("../renderer/js/modules/editor_cell_splitting");

const {
  create_initial_undo_history_state,
  transition_script_undo_history
} = require("../renderer/js/modules/editor_undo_history");

describe("P0: LLM JSON Extractor Boundary Matrix", () => {
  test("throws cleanly on empty, whitespace, or unparseable output and writes optional diagnostic log", () => {
    expect(() => extract_json_from_llm_response_text("")).toThrow("No JSON object or array found");
    expect(() => extract_json_from_llm_response_text("   \n\t  ")).toThrow("No JSON object or array found");

    const temporaryLogDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "audiobooks-json-err-"));
    try {
      expect(() =>
        extract_json_from_llm_response_text("Just conversational prose with no JSON.", temporaryLogDirectory)
      ).toThrow("No JSON object or array found");
      const logFilePath = path.join(temporaryLogDirectory, "json_parse_error_log.txt");
      expect(fs.existsSync(logFilePath)).toBe(true);
      expect(fs.readFileSync(logFilePath, "utf-8")).toContain("Just conversational prose");
    } finally {
      fs.rmSync(temporaryLogDirectory, { recursive: true, force: true });
    }
  });

  test("handles nested braces and escaped quotes inside strings during balanced scan", () => {
    const noisyOutput =
      'Sure! Here you go: {"note": "ignore } and ] here"} and the real payload is ' +
      '{"cast": [{"name": "Gurgeh", "quote": "He said \\"hello {world}\\""}]} done.';
    const parsedPayload = extract_json_from_llm_response_text(noisyOutput);
    expect(parsedPayload).toEqual({
      cast: [{ name: "Gurgeh", quote: 'He said "hello {world}"' }]
    });
  });

  test("try_parse_json_with_repairs handles strict JSON, stray backslashes, and trailing commas", () => {
    expect(try_parse_json_with_repairs("")).toEqual({ ok: false });
    expect(try_parse_json_with_repairs('{"a": 1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(try_parse_json_with_repairs('{"dir": "C:\\art\\scene.png"}')).toEqual({
      ok: true,
      value: { dir: "C:\\art\\scene.png" }
    });
    expect(try_parse_json_with_repairs('{"items": [1, 2, ], }')).toEqual({
      ok: true,
      value: { items: [1, 2] }
    });
  });

  test("rescues valid JSON in a second code fence and throws on truncated JSON", () => {
    const twoFenceText = "```text\nexample {broken\n```\n```json\n{\"script_segments\": [{\"text\": \"Hi\"}]}\n```";
    expect(extract_json_from_llm_response_text(twoFenceText)).toEqual({
      script_segments: [{ text: "Hi" }]
    });
    expect(() => extract_json_from_llm_response_text('{"cast": [{"name": "Gurgeh"')).toThrow();
  });
});

describe("P1: Text Windowing & Rule-Based Fallback", () => {
  test("handles empty input, single window fast path, and sliding overlap across sentences", () => {
    expect(divide_text_into_sliding_overlapping_windows("")).toEqual([]);
    expect(divide_text_into_sliding_overlapping_windows(null)).toEqual([]);
    expect(divide_text_into_sliding_overlapping_windows("Short line.", 100, 10)).toEqual(["Short line."]);

    const manuscript = [
      "Alpha beta gamma delta.",
      "Epsilon zeta eta theta.",
      "Iota kappa lambda mu.",
      "Trailing heading without punctuation"
    ].join(" ");

    const windows = divide_text_into_sliding_overlapping_windows(manuscript, 8, 4);
    expect(windows.length).toBeGreaterThanOrEqual(2);
    expect(windows[windows.length - 1]).toContain("Trailing heading without punctuation");
    // Verify overlap repeats at least one sentence between window 0 and window 1
    expect(windows[1]).toContain("Epsilon zeta eta theta.");
  });

  test("generate_rule_based_directorial_fallback splits narrator and quoted dialogue deterministically", () => {
    expect(generate_rule_based_directorial_fallback("")).toEqual([]);
    const fallbackSegments = generate_rule_based_directorial_fallback(
      'She paused. "Wait for me," she whispered.'
    );
    expect(fallbackSegments.map((segment) => ({ type: segment.type, text: segment.text }))).toEqual([
      { type: "narrator", text: "She paused." },
      { type: "dialogue", text: "Wait for me," },
      { type: "narrator", text: "she whispered." }
    ]);
  });
});

describe("P0: Workspace Visuals IPC Guards & ComfyUI Fetch", () => {
  const registeredIpcHandlers = new Map();
  const mockDialog = {
    showOpenDialog: jest.fn(),
    showSaveDialog: jest.fn()
  };

  beforeAll(() => {
    jest.resetModules();
    jest.doMock("electron", () => ({
      dialog: mockDialog,
      shell: { showItemInFolder: jest.fn(), openExternal: jest.fn() },
      Menu: { buildFromTemplate: jest.fn(() => ({ popup: jest.fn() })) },
      BrowserWindow: { fromWebContents: jest.fn(() => null) }
    }));
    const { register_workspace_handlers } = require("../services/workspace_service");
    register_workspace_handlers(
      {
        handle: (channelName, handlerFn) => registeredIpcHandlers.set(channelName, handlerFn)
      },
      () => null
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
    mockDialog.showSaveDialog.mockReset();
  });

  afterAll(() => {
    jest.dontMock("electron");
  });

  test("visuals:generate-comfyui-image validates prompt, project, and URL scheme", async () => {
    const handler = registeredIpcHandlers.get("visuals:generate-comfyui-image");
    expect(typeof handler).toBe("function");

    const missingPrompt = await handler({}, { workspace_directory_path: "/w", project_name: "p", prompt_text: "  " });
    expect(missingPrompt.success).toBe(false);

    const missingProject = await handler({}, { prompt_text: "Dusk terrace" });
    expect(missingProject.success).toBe(false);

    const temporaryWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), "audiobooks-vis-url-"));
    try {
      const badProtocol = await handler(
        {},
        {
          workspace_directory_path: temporaryWorkspace,
          project_name: "book",
          prompt_text: "Dusk terrace",
          comfyui_api_url_address: "file:///etc/passwd"
        }
      );
      expect(badProtocol.success).toBe(false);
      expect(badProtocol.error).toContain("http:// or https://");
    } finally {
      fs.rmSync(temporaryWorkspace, { recursive: true, force: true });
    }
  });

  test("visuals:generate-comfyui-image snaps dimensions to multiples of 8, passes timeout signal, and saves PNG", async () => {
    const handler = registeredIpcHandlers.get("visuals:generate-comfyui-image");
    const temporaryWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), "audiobooks-vis-ok-"));
    const capturedPromptBodies = [];

    const mockFetch = jest.fn(async (url, initOptions = {}) => {
      expect(initOptions.signal).toBeDefined();
      if (url.endsWith("/object_info/CheckpointLoaderSimple")) {
        return {
          ok: true,
          json: async () => ({
            CheckpointLoaderSimple: { input: { required: { ckpt_name: [["sdxl_base.safetensors"]] } } }
          })
        };
      }
      if (url.endsWith("/prompt")) {
        capturedPromptBodies.push(JSON.parse(initOptions.body));
        return { ok: true, json: async () => ({ prompt_id: "vis-123" }) };
      }
      if (url.includes("/history/vis-123")) {
        return {
          ok: true,
          json: async () => ({
            "vis-123": { outputs: { "9": { images: [{ filename: "scene.png", subfolder: "", type: "output" }] } } }
          })
        };
      }
      if (url.includes("/view?")) {
        return {
          ok: true,
          arrayBuffer: async () => Uint8Array.from([137, 80, 78, 71]).buffer
        };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const savedGlobalFetch = global.fetch;
    global.fetch = mockFetch;
    try {
      const result = await handler(
        {},
        {
          workspace_directory_path: temporaryWorkspace,
          project_name: "azad",
          prompt_text: "Orbital terrace at dusk",
          width: 1003,
          height: 571,
          comfyui_api_url_address: "http://127.0.0.1:8188"
        }
      );

      expect(result.success).toBe(true);
      expect(fs.existsSync(result.filePath)).toBe(true);
      const latentInputs = capturedPromptBodies[0].prompt["5"].inputs;
      expect(latentInputs.width % 8).toBe(0);
      expect(latentInputs.height % 8).toBe(0);
    } finally {
      global.fetch = savedGlobalFetch;
      fs.rmSync(temporaryWorkspace, { recursive: true, force: true });
    }
  });

  test("visuals:export-manifest handles cancel cleanly", async () => {
    const handler = registeredIpcHandlers.get("visuals:export-manifest");
    mockDialog.showSaveDialog.mockResolvedValue({ canceled: true });
    const result = await handler({}, { project_name: "azad", format: "csv", content: "a,b\n" });
    expect(result).toEqual({ success: false, canceled: true });
  });
});

describe("P1: ComfyUI WebSocket Session Lifecycle & Fallback", () => {
  const originalWebSocket = globalThis.WebSocket;

  function installFakeWebSocketClass(behavior) {
    class FakeWebSocket {
      constructor(url) {
        this.url = url;
        this.listeners = new Map();
        this.closed = false;
        behavior.onConstruct(this);
      }
      addEventListener(type, fn) {
        const list = this.listeners.get(type) || [];
        list.push(fn);
        this.listeners.set(type, list);
      }
      emit(type, payload = {}) {
        const list = this.listeners.get(type) || [];
        for (const listener of list) listener(payload);
      }
      close() {
        this.closed = true;
      }
    }
    globalThis.WebSocket = FakeWebSocket;
  }

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket;
  });

  test("returns fallback session when WebSocket fails to open", async () => {
    installFakeWebSocketClass({
      onConstruct: (ws) => setImmediate(() => ws.emit("error"))
    });
    const session = await open_comfyui_ws_session("http://127.0.0.1:8188", "cid-fail", { connect_timeout_ms: 200 });
    expect(session.is_connected).toBe(false);
    expect(await session.wait_for_prompt_completion("p1")).toEqual({ status: "fallback" });
  });

  test("emits live progress and resolves completed on executing node=null", async () => {
    let activeSocket = null;
    const progressEvents = [];
    installFakeWebSocketClass({
      onConstruct: (ws) => {
        activeSocket = ws;
        setImmediate(() => ws.emit("open"));
      }
    });

    const session = await open_comfyui_ws_session("http://127.0.0.1:8188", "cid-ok", {
      on_progress: (event) => progressEvents.push(event)
    });
    expect(session.is_connected).toBe(true);

    const waitPromise = session.wait_for_prompt_completion("prompt-1", 2000);
    setImmediate(() => {
      activeSocket.emit("message", {
        data: JSON.stringify({ type: "progress", data: { prompt_id: "prompt-1", value: 2, max: 4 } })
      });
      activeSocket.emit("message", {
        data: JSON.stringify({ type: "executing", data: { prompt_id: "prompt-1", node: null } })
      });
    });

    const outcome = await waitPromise;
    session.close();
    expect(outcome).toEqual({ status: "completed" });
    expect(progressEvents).toHaveLength(1);
    expect(progressEvents[0].percent_complete).toBe(50);
  });

  test("falls back cleanly on mid-run disconnect and reports execution_error", async () => {
    let activeSocket = null;
    installFakeWebSocketClass({
      onConstruct: (ws) => {
        activeSocket = ws;
        setImmediate(() => ws.emit("open"));
      }
    });

    const session = await open_comfyui_ws_session("http://127.0.0.1:8188", "cid-drop");
    const disconnectPromise = session.wait_for_prompt_completion("prompt-drop", 2000);
    setImmediate(() => activeSocket.emit("close"));
    expect(await disconnectPromise).toEqual({ status: "fallback" });

    const errorPromise = session.wait_for_prompt_completion("prompt-err", 2000);
    setImmediate(() =>
      activeSocket.emit("message", {
        data: JSON.stringify({ type: "execution_error", data: { prompt_id: "prompt-err", exception_message: "CUDA OOM" } })
      })
    );
    expect(await errorPromise).toEqual({ status: "error", message: "CUDA OOM" });
    session.close();
  });

  test("resolves cancelled when is_cancelled callback flips true", async () => {
    let cancelledFlag = false;
    installFakeWebSocketClass({
      onConstruct: (ws) => setImmediate(() => ws.emit("open"))
    });

    const session = await open_comfyui_ws_session("http://127.0.0.1:8188", "cid-cancel", {
      is_cancelled: () => cancelledFlag
    });
    const waitPromise = session.wait_for_prompt_completion("prompt-c", 2000);
    cancelledFlag = true;
    expect(await waitPromise).toEqual({ status: "cancelled" });
    session.close();
  });
});

describe("P3: Config Service Guards", () => {
  test("find_first_existing_directory locates existing folder or returns null", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "audiobooks-cfg-"));
    try {
      expect(find_first_existing_directory([path.join(tempDir, "missing"), tempDir])).toBe(path.resolve(tempDir));
      expect(find_first_existing_directory([path.join(tempDir, "nope")])).toBeNull();
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test("save_user_configuration rejects non-object payloads", () => {
    expect(() => save_user_configuration(null)).toThrow("plain object");
    expect(() => save_user_configuration(["invalid"])).toThrow("plain object");
    expect(() => save_user_configuration("bad")).toThrow("plain object");
  });
});

describe("P3: Atomic File Write Service", () => {
  test("creates missing parent directories, writes formatted JSON, and leaves no temp files", () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "audiobooks-atomic-"));
    try {
      const nestedTarget = path.join(tempRoot, "nested", "project", "project_state.json");
      const samplePayload = { projectName: "atomic-test", count: 3 };
      const serialized = write_json_file_atomically(nestedTarget, samplePayload, 2);

      expect(fs.existsSync(nestedTarget)).toBe(true);
      expect(fs.readFileSync(nestedTarget, "utf-8")).toBe(serialized);
      expect(JSON.parse(serialized)).toEqual(samplePayload);

      const directoryEntries = fs.readdirSync(path.dirname(nestedTarget));
      expect(directoryEntries).toEqual(["project_state.json"]);
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  test("rejects empty destination paths and non-serializable payloads without leaving temp files", () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "audiobooks-atomic-err-"));
    try {
      expect(() => write_file_atomically("", "hello")).toThrow("non-empty string");
      expect(() => write_json_file_atomically(path.join(tempRoot, "bad.json"), undefined)).toThrow(TypeError);

      const circularRecord = {};
      circularRecord.self = circularRecord;
      expect(() => write_json_file_atomically(path.join(tempRoot, "circular.json"), circularRecord)).toThrow();
      expect(fs.readdirSync(tempRoot)).toEqual([]);
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  test("cleans up temporary file and rethrows when rename target is an existing directory", () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "audiobooks-atomic-dir-"));
    const blockingDirectoryPath = path.join(tempRoot, "existing_dir");
    fs.mkdirSync(blockingDirectoryPath);
    try {
      expect(() => write_file_atomically(blockingDirectoryPath, "payload")).toThrow();
      expect(fs.readdirSync(tempRoot)).toEqual(["existing_dir"]);
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});

describe("P0 Regression Suite: Cross-Module Security & Correctness Fixes", () => {
  test("resolve_safe_workspace_path blocks traversal, separators, and null bytes", () => {
    const base = path.join(os.tmpdir(), "audiobooks-safe-ws");
    expect(() => resolve_safe_workspace_path(base, "../escape", "file.json")).toThrow("escapes workspace");
    expect(() => resolve_safe_workspace_path(base, "proj", "..", "..", "evil.json")).toThrow("escapes project");
    expect(() => resolve_safe_workspace_path(base, "a/b", "file.json")).toThrow("escapes workspace");
    expect(resolve_safe_workspace_path(base, "demo", "audio", "telemetry_metrics.json")).toBe(
      path.resolve(base, "demo", "audio", "telemetry_metrics.json")
    );
  });

  test("chapter_service preserves opening paragraphs, avoids duplicate subtitles, and deduplicates chapter IDs", () => {
    const text = "Chapter 1\nThe wind howled.\nMore text.\n\nChapter 1: The Return\nNext scene.";
    const chapters = split_manuscript_into_chapters(text);
    expect(chapters).toHaveLength(2);
    expect(chapters[0].raw_text).toContain("The wind howled.");
    expect(chapters[1].chapter_title).toBe("Chapter 1: The Return");
    expect(chapters[0].chapter_id).not.toBe(chapters[1].chapter_id);
  });

  test("special_content_service filters male walk-ons cleanly and guards Object.prototype keys", () => {
    expect(resolve_acoustic_filter_chain("toString")).toBe("anull");
    for (let idx = 0; idx < 15; idx++) {
      const assigned = assign_minor_character_voice_pool(`Guard_${idx}`, "Male");
      expect(assigned.pool_id).toContain("_male_");
      expect(assigned.pool_id).not.toContain("_female_");
    }
  });

  test("forced_alignment_service XML-escapes EPUB3 SMIL attributes", () => {
    const xml = export_epub3_smil_media_overlay({
      chapter_id: 'ch"1&<x>',
      xhtml_content_document_path: 'a&b.xhtml',
      audio_file_relative_path: 'audio/"1".mp3',
      word_intervals: [{ word: "hello", start_seconds: 0, end_seconds: 0.5 }]
    });
    expect(xml).toContain('ch&quot;1&amp;&lt;x&gt;_overlay');
    expect(xml).toContain('a&amp;b.xhtml');
    expect(xml).toContain('audio/&quot;1&quot;.mp3');
  });

  test("audio_duration_estimator ignores blank strings and booleans for explicit override", () => {
    const estimated = compute_speech_duration_seconds({
      target_dialogue_text: "One two three four five six seven eight.",
      explicit_generation_seconds: "   "
    });
    expect(estimated).toBeGreaterThan(2.0);
    expect(
      compute_speech_duration_seconds({
        target_dialogue_text: "One two three four five six seven eight.",
        explicit_generation_seconds: false
      })
    ).toBeGreaterThan(2.0);
  });

  test("character_alias_service blocks prototype keys and escapes regex metacharacters", () => {
    const index = build_character_alias_index([{ name: "Maren Hale" }]);
    expect(resolve_speaker_alias("constructor", index)).toBe("constructor");
    expect(resolve_speaker_alias("toString", index)).toBe("toString");
    expect(() => discover_potential_character_aliases("Dry Hale stood there.", ["Dr. Hale(1)"])).not.toThrow();
    expect(discover_potential_character_aliases("Dry Hale stood there.", ["Maren Hale"])).toEqual([]);
  });

  test("text_sanitizer_service preserves capitalized chapter lines and chained contractions", () => {
    const cleaned = sanitize_book_manuscript_text("Chapter 1: Dawn\nKvothe woke up.");
    expect(cleaned).toBe("Chapter 1: Dawn\nKvothe woke up.");
    const british = normalize_british_dialogue_quotes("'I'd've seen the girls' room,' he said.");
    expect(british).toBe("\"I'd've seen the girls' room,\" he said.");
  });

  test("triage_risk_service escalates Unknown case-insensitively and guards NaN similarity", () => {
    const assessment = compute_segment_risk_score({
      speaker: "Unknown",
      timbre: { drift_distance: 0.4 }
    });
    expect(assessment.risk_tier).toBe("critical");
    expect(assessment.triage_reasons.join(" ")).not.toContain("NaN%");

    const queue = build_risk_prioritized_review_queue([{ speaker: "Maren", confidence: 0.99 }], {
      minimum_risk_tier: "constructor"
    });
    expect(queue).toHaveLength(1);
  });

  test("voice_drift_qc_service marks NaN acoustic signals as critical instead of low", () => {
    expect(compute_composite_acoustic_health_score({ stt_match_pct: NaN })).toEqual({
      combined_acoustic_score: 0,
      risk_level: "critical"
    });
  });

  test("relationship_state_service handles empty states[] and merges without mutating inputs", () => {
    const resolved = resolve_active_relationship_state_at_segment({
      relationships_list: [{ a: "Josh", b: "Maren", states: [] }],
      first_character_name: "Josh",
      second_character_name: "Maren",
      current_segment_index_number: 5
    });
    expect(resolved.relation_type).toBe("unknown");

    const original = [{ id: "josh_maren", a: "Josh", b: "Maren", states: [{ from_segment: 0, relation_tone: "warm" }] }];
    const merged = merge_relationship_state_deltas({
      existing_relationships_list: original,
      incoming_relationship_changes_list: [{ a: "Josh", b: "Maren", from_segment: 10, relation_tone: "tense" }]
    });
    expect(original[0].states).toHaveLength(1);
    expect(merged[0].states).toHaveLength(2);
  });

  test("editor_cell_splitting preserves metadata & visuals and editor_undo_history isolates clones", () => {
    const split = split_segment_at_quote_boundaries({
      id: "seg_7",
      index_position: 7,
      speaker: "Maren",
      text: '"Stop," she said.',
      direction: "urgent whisper",
      visuals: { image_path: "shots/a.png" }
    });
    expect(split).toHaveLength(2);
    expect(split[0].visuals.image_path).toBe("shots/a.png");
    expect(split[0].index_position).toBe(7);
    expect(split[1].index_position).toBe(8);
    expect(split[1].direction).toBe("neutral attribution tone");

    const s1 = transition_script_undo_history(create_initial_undo_history_state(), {
      type: "PUSH_SNAPSHOT",
      snapshot: [{ text: "original" }]
    });
    const undone = transition_script_undo_history(s1, {
      type: "UNDO",
      current_snapshot: [{ text: "edited" }]
    });
    undone.restored_snapshot[0].text = "mutated_after_undo";
    const s2 = transition_script_undo_history(
      { past: s1.past, future: [] },
      { type: "UNDO", current_snapshot: [{ text: "edited2" }] }
    );
    expect(s2.restored_snapshot[0].text).toBe("original");
  });
});
