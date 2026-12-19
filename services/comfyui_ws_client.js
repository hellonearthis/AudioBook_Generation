// =========================================================================
// COMFYUI WEBSOCKET EVENT CLIENT (WITH PURE FRAME PARSER)
// =========================================================================
// WHAT: Parses ComfyUI /ws JSON event frames purely and provides a thin
//       WebSocket subscription adapter for live step-progress updates and
//       instant completion detection.
// WHY:  Replaces blind HTTP polling loops with zero-overhead push updates
//       when WebSocket is available, returning null on connect failure so
//       callers fall back seamlessly to adaptive HTTP polling.

/**
 * WHAT: Converts a ComfyUI HTTP(S) base URL into a WS(S) `/ws?clientId=...` endpoint URL.
 * WHY:  Ensures localhost resolves to IPv4 127.0.0.1 consistently with HTTP requests.
 *
 * @param {string} comfyui_http_base_url
 * @param {string} client_identifier
 * @returns {string}
 */
function build_comfyui_websocket_url(comfyui_http_base_url, client_identifier) {
  const normalized_base_url = String(comfyui_http_base_url || "http://127.0.0.1:8188")
    .trim()
    .replace(/^(https?:\/\/)localhost/i, "$1127.0.0.1")
    .replace(/\/+$/, "");
  const websocket_base_url = normalized_base_url.replace(/^http/i, "ws");
  return `${websocket_base_url}/ws?clientId=${encodeURIComponent(String(client_identifier || "audiobooks"))}`;
}

/**
 * WHAT: Pure parser turning a raw ComfyUI WebSocket JSON frame into a typed event object.
 * WHY:  Isolates protocol interpretation from socket lifecycle so every message type
 *       is deterministically unit-testable in Jest without opening real sockets.
 *
 * @param {string} raw_message_text
 * @param {string} expected_prompt_id
 * @returns {Readonly<Object>}
 */
function parse_comfyui_ws_message(raw_message_text, expected_prompt_id) {
  if (!raw_message_text || typeof raw_message_text !== "string") {
    return Object.freeze({ event: "ignore" });
  }

  let parsed_frame;
  try {
    parsed_frame = JSON.parse(raw_message_text);
  } catch {
    return Object.freeze({ event: "ignore" });
  }

  if (!parsed_frame || typeof parsed_frame !== "object" || !parsed_frame.type) {
    return Object.freeze({ event: "ignore" });
  }

  const frame_data = parsed_frame.data || {};
  const frame_prompt_id = frame_data.prompt_id;
  if (expected_prompt_id && frame_prompt_id && frame_prompt_id !== expected_prompt_id) {
    return Object.freeze({ event: "ignore" });
  }

  if (parsed_frame.type === "progress") {
    const current_step = Number(frame_data.value) || 0;
    const total_steps = Math.max(1, Number(frame_data.max) || 1);
    const percent_complete = Math.max(0, Math.min(100, Math.round((current_step / total_steps) * 100)));
    return Object.freeze({
      event: "progress",
      prompt_id: frame_prompt_id || expected_prompt_id,
      current_step,
      total_steps,
      percent_complete
    });
  }

  if (parsed_frame.type === "executing") {
    // ComfyUI emits `{ node: null, prompt_id }` when graph execution finishes cleanly.
    if (frame_data.node === null) {
      return Object.freeze({
        event: "completed",
        prompt_id: frame_prompt_id || expected_prompt_id
      });
    }
    return Object.freeze({
      event: "executing",
      prompt_id: frame_prompt_id || expected_prompt_id,
      node_id: String(frame_data.node)
    });
  }

  if (parsed_frame.type === "execution_error") {
    return Object.freeze({
      event: "error",
      prompt_id: frame_prompt_id || expected_prompt_id,
      message: String(frame_data.exception_message || "ComfyUI graph execution failed.")
    });
  }

  return Object.freeze({ event: "ignore" });
}

/**
 * WHAT: Opens a transient ComfyUI WebSocket connection for a single synthesis run.
 * WHY:  Provides push progress callbacks and instant completion resolution without polling.
 *       Callers should always close the handle in `finally` and fall back to HTTP polling
 *       if `wait_for_completion` resolves to `false`.
 *
 * @param {string} comfyui_http_base_url
 * @param {string} client_identifier
 * @param {{
 *   on_progress?: (progress_event: Readonly<Object>) => void,
 *   is_cancelled?: () => boolean,
 *   connect_timeout_ms?: number
 * }} [options]
 * @returns {Promise<{
 *   is_connected: boolean,
 *   wait_for_prompt_completion: (prompt_id: string, max_wait_ms?: number) => Promise<{ status: "completed" | "error" | "cancelled" | "fallback", message?: string }>,
 *   close: () => void
 * }>}
 */
function open_comfyui_ws_session(comfyui_http_base_url, client_identifier, options = {}) {
  const WebSocketConstructor = typeof globalThis.WebSocket === "function" ? globalThis.WebSocket : null;
  if (!WebSocketConstructor) {
    return Promise.resolve({
      is_connected: false,
      wait_for_prompt_completion: async () => ({ status: "fallback" }),
      close: () => {}
    });
  }

  const ws_endpoint_url = build_comfyui_websocket_url(comfyui_http_base_url, client_identifier);
  const connect_timeout_ms = Number(options.connect_timeout_ms) || 1500;
  const on_progress_callback = typeof options.on_progress === "function" ? options.on_progress : null;
  const is_cancelled_callback = typeof options.is_cancelled === "function" ? options.is_cancelled : null;

  return new Promise((resolve_session) => {
    let settled_open = false;
    let socket_instance = null;
    let active_prompt_id = null;
    let resolve_active_waiter = null;

    const finish_open = (did_connect) => {
      if (settled_open) return;
      settled_open = true;
      clearTimeout(open_timeout_handle);
      if (!did_connect) {
        if (socket_instance) {
          try { socket_instance.close(); } catch (_) {}
        }
        resolve_session({
          is_connected: false,
          wait_for_prompt_completion: async () => ({ status: "fallback" }),
          close: () => {}
        });
        return;
      }
      resolve_session({
        is_connected: true,
        wait_for_prompt_completion: (prompt_id, max_wait_ms = 300000) => {
          active_prompt_id = prompt_id;
          return new Promise((resolve_wait) => {
            let settled_wait = false;
            const settle_wait = (outcome) => {
              if (settled_wait) return;
              settled_wait = true;
              clearTimeout(wait_timeout_handle);
              clearInterval(cancel_check_interval);
              resolve_active_waiter = null;
              resolve_wait(outcome);
            };
            resolve_active_waiter = settle_wait;

            const wait_timeout_handle = setTimeout(() => settle_wait({ status: "fallback" }), max_wait_ms);
            const cancel_check_interval = setInterval(() => {
              if (is_cancelled_callback && is_cancelled_callback()) {
                settle_wait({ status: "cancelled" });
              }
            }, 250);
          });
        },
        close: () => {
          if (resolve_active_waiter) {
            resolve_active_waiter({ status: "fallback" });
          }
          if (socket_instance) {
            try { socket_instance.close(); } catch (_) {}
          }
        }
      });
    };

    const open_timeout_handle = setTimeout(() => finish_open(false), connect_timeout_ms);

    try {
      socket_instance = new WebSocketConstructor(ws_endpoint_url);
    } catch {
      finish_open(false);
      return;
    }

    socket_instance.addEventListener("open", () => finish_open(true));
    socket_instance.addEventListener("error", () => {
      if (!settled_open) {
        finish_open(false);
      } else if (resolve_active_waiter) {
        resolve_active_waiter({ status: "fallback" });
      }
    });
    socket_instance.addEventListener("close", () => {
      if (!settled_open) {
        finish_open(false);
      } else if (resolve_active_waiter) {
        resolve_active_waiter({ status: "fallback" });
      }
    });
    socket_instance.addEventListener("message", (message_event) => {
      if (!message_event || typeof message_event.data !== "string") {
        return;
      }
      const parsed_event = parse_comfyui_ws_message(message_event.data, active_prompt_id);
      if (parsed_event.event === "progress" && on_progress_callback) {
        on_progress_callback(parsed_event);
      } else if (parsed_event.event === "completed" && resolve_active_waiter) {
        resolve_active_waiter({ status: "completed" });
      } else if (parsed_event.event === "error" && resolve_active_waiter) {
        resolve_active_waiter({ status: "error", message: parsed_event.message });
      }
    });
  });
}

module.exports = {
  build_comfyui_websocket_url,
  parse_comfyui_ws_message,
  open_comfyui_ws_session
};
