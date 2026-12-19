// =========================================================================
// WORKSPACE & PROJECT FILE MANAGEMENT SERVICE
// =========================================================================
// WHAT: Handles workspace directory selection, project lifecycle (create, load, save),
//       take file deletion, directory opening, external URL launching, and UI context menus.
// WHY: Isolates local disk I/O and OS dialogs into a modular service while maintaining strict
//      path boundary checks against directory traversal.

const path_library = require("path");
const filesystem_library = require("fs");
const { dialog, shell, Menu, BrowserWindow } = require("electron");
const { write_json_file_atomically } = require("./atomic_file_service");

function register_workspace_handlers(ipcMain, getMainWindow) {
  // WHAT: Registering native open folder dialog IPC service.
  // WHY: Allows the front-end to request the user to select their main project storage folder.
  ipcMain.handle("dialog:select-workspace-directory", async () => {
    const parent_window = typeof getMainWindow === "function" ? getMainWindow() : null;
    const dialog_selection_result = await dialog.showOpenDialog(parent_window, {
      properties: ["openDirectory"]
    });

    if (dialog_selection_result.canceled) {
      return null;
    } else {
      return dialog_selection_result.filePaths[0];
    }
  });

  // WHAT: Native open audio file dialog IPC service.
  // WHY: Allows the user to select an existing voice recording (.wav, .mp3, .m4a, .flac, .ogg)
  //      to use as a direct reference voice clone, skipping 100% synthetic voice generation.
  ipcMain.handle("dialog:select-audio-file", async () => {
    const parent_window = typeof getMainWindow === "function" ? getMainWindow() : null;
    const dialog_selection_result = await dialog.showOpenDialog(parent_window, {
      title: "Select Reference Voice Audio File",
      properties: ["openFile"],
      filters: [
        { name: "Audio Files", extensions: ["wav", "mp3", "m4a", "flac", "ogg"] },
        { name: "All Files", extensions: ["*"] }
      ]
    });

    if (dialog_selection_result.canceled || dialog_selection_result.filePaths.length === 0) {
      return null;
    } else {
      return dialog_selection_result.filePaths[0];
    }
  });

  // WHAT: Native open image file dialog IPC service.
  // WHY: Allows the user to browse for scene establishing art or line-specific storyboard images
  //      inside the Script Editor Visuals column.
  ipcMain.handle("dialog:select-image-file", async () => {
    const parent_window = typeof getMainWindow === "function" ? getMainWindow() : null;
    const dialog_selection_result = await dialog.showOpenDialog(parent_window, {
      title: "Select Scene or Line Visual Image",
      properties: ["openFile"],
      filters: [
        { name: "Image Files", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] },
        { name: "All Files", extensions: ["*"] }
      ]
    });

    if (dialog_selection_result.canceled || dialog_selection_result.filePaths.length === 0) {
      return null;
    }
    return dialog_selection_result.filePaths[0];
  });

  // WHAT: Writes a resolved storyboard visual manifest (JSON or CSV) to a user-chosen file path.
  // WHY:  Lets directors export scene/line visual cues, image paths, and audio timings directly
  //       to spreadsheets, video editors, or external ComfyUI batch generators.
  ipcMain.handle("visuals:export-manifest", async (ipc_event_context, request_arguments = {}) => {
    const { project_name, format = "json", content = "" } = request_arguments;
    const normalized_format = format === "csv" ? "csv" : "json";
    const safe_project_slug = String(project_name || "audiobook").replace(/[^a-z0-9_-]/gi, "_").toLowerCase();
    const parent_window = typeof getMainWindow === "function" ? getMainWindow() : null;

    const save_dialog_result = await dialog.showSaveDialog(parent_window, {
      title: `Export Storyboard Visual Manifest (${normalized_format.toUpperCase()})`,
      defaultPath: `${safe_project_slug}_storyboard.${normalized_format}`,
      filters: [
        normalized_format === "csv"
          ? { name: "CSV Files", extensions: ["csv"] }
          : { name: "JSON Files", extensions: ["json"] }
      ]
    });

    if (save_dialog_result.canceled || !save_dialog_result.filePath) {
      return { success: false, canceled: true };
    }

    filesystem_library.writeFileSync(save_dialog_result.filePath, String(content), "utf-8");
    return { success: true, filePath: save_dialog_result.filePath, format: normalized_format };
  });

  // WHAT: Sends a visual cue/prompt to a running ComfyUI server to render a PNG establishing image.
  // WHY:  Saves generated art into `<project>/visuals/` so the Visuals column auto-fills image_path.
  ipcMain.handle("visuals:generate-comfyui-image", async (ipc_event_context, request_arguments = {}) => {
    const {
      workspace_directory_path,
      project_name,
      prompt_text,
      filename_stem = "scene_visual",
      comfyui_api_url_address = "http://127.0.0.1:8188",
      width = 1024,
      height = 576
    } = request_arguments;

    const trimmed_prompt = String(prompt_text || "").trim();
    if (!trimmed_prompt) {
      return { success: false, error: "Enter a Visual Cue / Prompt before sending to ComfyUI." };
    }
    if (!workspace_directory_path || !project_name) {
      return { success: false, error: "Open a book project before generating visual assets." };
    }

    const endpoint_url = String(comfyui_api_url_address || "http://127.0.0.1:8188").replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(endpoint_url)) {
      return { success: false, error: "ComfyUI API URL must start with http:// or https://." };
    }

    // WHAT: Clamp image dimensions and snap to multiples of 8.
    // WHY:  Diffusion latent encoders require dimensions divisible by 8 to avoid tensor shape crashes.
    const safe_image_width = Math.max(256, Math.min(2048, Math.round((Number(width) || 1024) / 8) * 8));
    const safe_image_height = Math.max(256, Math.min(2048, Math.round((Number(height) || 576) / 8) * 8));

    const project_visuals_dir = path_library.join(workspace_directory_path, project_name, "visuals");
    if (!filesystem_library.existsSync(project_visuals_dir)) {
      filesystem_library.mkdirSync(project_visuals_dir, { recursive: true });
    }

    try {
      const object_info_response = await fetch(`${endpoint_url}/object_info/CheckpointLoaderSimple`, {
        signal: AbortSignal.timeout(15000)
      });
      if (!object_info_response.ok) {
        throw new Error(`ComfyUI responded with HTTP ${object_info_response.status}`);
      }
      const object_info_payload = await object_info_response.json();
      const available_checkpoints =
        object_info_payload?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] || [];

      if (!Array.isArray(available_checkpoints) || available_checkpoints.length === 0) {
        return {
          success: false,
          error: "ComfyUI is reachable, but no image checkpoint was found in CheckpointLoaderSimple."
        };
      }

      const safe_stem = String(filename_stem).replace(/[^a-z0-9_-]/gi, "_").toLowerCase();
      const workflow_payload = {
        "3": {
          class_type: "KSampler",
          inputs: {
            seed: Math.floor(Math.random() * 100000000),
            steps: 20,
            cfg: 7,
            sampler_name: "euler",
            scheduler: "normal",
            denoise: 1,
            model: ["4", 0],
            positive: ["6", 0],
            negative: ["7", 0],
            latent_image: ["5", 0]
          }
        },
        "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: available_checkpoints[0] } },
        "5": { class_type: "EmptyLatentImage", inputs: { width: safe_image_width, height: safe_image_height, batch_size: 1 } },
        "6": { class_type: "CLIPTextEncode", inputs: { text: trimmed_prompt, clip: ["4", 1] } },
        "7": { class_type: "CLIPTextEncode", inputs: { text: "blurry, watermark, text, low quality", clip: ["4", 1] } },
        "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
        "9": { class_type: "SaveImage", inputs: { filename_prefix: `audiobook_visuals/${safe_stem}`, images: ["8", 0] } }
      };

      const enqueue_response = await fetch(`${endpoint_url}/prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: workflow_payload }),
        signal: AbortSignal.timeout(15000)
      });
      if (!enqueue_response.ok) {
        throw new Error(`ComfyUI /prompt returned HTTP ${enqueue_response.status}`);
      }
      const { prompt_id } = await enqueue_response.json();

      for (let poll_attempt = 0; poll_attempt < 120; poll_attempt++) {
        await new Promise((resolve_wait) => setTimeout(resolve_wait, 1000));
        const history_response = await fetch(`${endpoint_url}/history/${prompt_id}`, {
          signal: AbortSignal.timeout(10000)
        });
        if (!history_response.ok) continue;
        const history_data = await history_response.json();
        const image_entry = history_data?.[prompt_id]?.outputs?.["9"]?.images?.[0];
        if (image_entry && image_entry.filename) {
          const view_params = new URLSearchParams({
            filename: image_entry.filename,
            subfolder: image_entry.subfolder || "",
            type: image_entry.type || "output"
          });
          const image_fetch = await fetch(`${endpoint_url}/view?${view_params.toString()}`, {
            signal: AbortSignal.timeout(15000)
          });
          if (!image_fetch.ok) {
            throw new Error(`Failed to fetch rendered image from ComfyUI /view (${image_fetch.status})`);
          }
          const image_buffer = Buffer.from(await image_fetch.arrayBuffer());
          const local_output_path = path_library.join(project_visuals_dir, `${safe_stem}_${Date.now()}.png`);
          filesystem_library.writeFileSync(local_output_path, image_buffer);
          return { success: true, filePath: local_output_path, checkpoint: available_checkpoints[0] };
        }
      }
      return { success: false, error: "Timed out waiting for ComfyUI image render." };
    } catch (comfyui_visual_error) {
      return { success: false, error: `ComfyUI visual generation failed: ${comfyui_visual_error.message}` };
    }
  });

  // WHAT: Handler to list all audiobook projects in a designated workspace.
  // WHY: Reads folder names representing existing books to display inside the project list view.
  ipcMain.handle("project:list-projects", async (ipc_event_context, workspace_directory_path) => {
    if (!filesystem_library.existsSync(workspace_directory_path)) {
      return [];
    }

    const workspace_contents = filesystem_library.readdirSync(workspace_directory_path, { withFileTypes: true });
    const list_of_project_folder_names = [];

    for (let index_counter = 0; index_counter < workspace_contents.length; index_counter++) {
      const active_file_system_node = workspace_contents[index_counter];
      if (active_file_system_node.isDirectory()) {
        const state_file_path = path_library.join(workspace_directory_path, active_file_system_node.name, "project_state.json");
        if (filesystem_library.existsSync(state_file_path)) {
          list_of_project_folder_names.push(active_file_system_node.name);
        }
      }
    }

    return list_of_project_folder_names;
  });

  // WHAT: Creating and initializing folder structures for a new book project.
  // WHY: We separate text, states, and audios inside unique subdirectories to ensure organized local storage.
  ipcMain.handle("project:create-project", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name, raw_book_text_content } = request_arguments;
    const project_root_directory = path_library.join(workspace_directory_path, project_name);
    const project_audio_directory = path_library.join(project_root_directory, "audio");
    const project_anchors_directory = path_library.join(project_audio_directory, "anchors");

    if (!filesystem_library.existsSync(project_root_directory)) {
      filesystem_library.mkdirSync(project_root_directory, { recursive: true });
    }
    if (!filesystem_library.existsSync(project_audio_directory)) {
      filesystem_library.mkdirSync(project_audio_directory, { recursive: true });
    }
    if (!filesystem_library.existsSync(project_anchors_directory)) {
      filesystem_library.mkdirSync(project_anchors_directory, { recursive: true });
    }

    const book_raw_text_storage_path = path_library.join(project_root_directory, "book.txt");
    filesystem_library.writeFileSync(book_raw_text_storage_path, raw_book_text_content, "utf-8");

    const initial_project_state_schema = {
      projectName: project_name,
      createdTimestamp: Date.now(),
      voiceMapping: {},
      scriptSegments: [],
      directorialSegments: [],
      rawBookText: raw_book_text_content
    };

    const project_state_file_path = path_library.join(project_root_directory, "project_state.json");
    write_json_file_atomically(project_state_file_path, initial_project_state_schema, 2);

    return initial_project_state_schema;
  });

  // WHAT: Reading a project's state from disk.
  // WHY: Allows the user to load previously saved configurations and screenplay segments.
  ipcMain.handle("project:load-state", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name } = request_arguments;
    const project_state_file_path = path_library.join(workspace_directory_path, project_name, "project_state.json");

    if (!filesystem_library.existsSync(project_state_file_path)) {
      throw new Error("Project state file does not exist on disk.");
    }

    const raw_serialized_state_data = filesystem_library.readFileSync(project_state_file_path, "utf-8");
    return JSON.parse(raw_serialized_state_data);
  });

  // WHAT: Writing updated state parameters back into the persistent project file on disk.
  // WHY: When changes are made, we maintain up-to-date states in case the application restarts.
  ipcMain.handle("project:save-state", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name, project_state_data } = request_arguments;
    const project_state_file_path = path_library.join(workspace_directory_path, project_name, "project_state.json");

    write_json_file_atomically(project_state_file_path, project_state_data, 2);

    return true;
  });

  // WHAT: Registering the dynamic take file deletion IPC service.
  // WHY: Gives the UI a secure, sandbox-compliant mechanism to delete a specific audio take from the filesystem.
  ipcMain.handle("project:delete-take", async (ipc_event_context, request_arguments) => {
    const { workspace_directory_path, project_name, is_directorial, index_position, take_number, extension } = request_arguments;
    
    const target_file_prefix_label = is_directorial ? "line_directorial" : "line";
    const project_root_directory = path_library.resolve(workspace_directory_path, project_name);
    const target_take_file_path = path_library.resolve(
      project_root_directory,
      "audio",
      "takes",
      `${target_file_prefix_label}_${index_position}`,
      `take_${take_number}${extension}`
    );

    // WHAT: Verifies containment using a trailing path separator so sibling folders sharing
    //       a name prefix (e.g. "book" vs "book_other") cannot bypass the boundary check.
    const project_root_boundary_prefix = project_root_directory.endsWith(path_library.sep)
      ? project_root_directory
      : `${project_root_directory}${path_library.sep}`;
    if (!target_take_file_path.startsWith(project_root_boundary_prefix)) {
      return { success: false, error: "Target take audio file access is restricted." };
    }

    if (!filesystem_library.existsSync(target_take_file_path)) {
      return { success: true, message: "File already missing from disk, but state cleared." };
    }

    try {
      filesystem_library.unlinkSync(target_take_file_path);
      return { success: true };
    } catch (filesystem_deletion_exception) {
      console.error("Failed to delete active take file:", filesystem_deletion_exception);
      return { success: false, error: filesystem_deletion_exception.message };
    }
  });

  // WHAT: Opens a local file's parent directory in the native OS file explorer.
  // WHY: Allows the user to quickly navigate to exported mixdown audio files.
  ipcMain.handle("system:open-file-folder", async (ipc_event_context, request_arguments) => {
    const { file_path } = request_arguments;
    if (filesystem_library.existsSync(file_path)) {
      shell.showItemInFolder(file_path);
      return { success: true };
    } else {
      return { success: false, error: "File not found on disk." };
    }
  });

  // WHAT: Opens external URLs (e.g. llama-server Web UI, Laya/CLM docs) safely in default browser.
  // WHY: Gives the user a one-click way to view and inspect active AI server operations.
  ipcMain.handle("system:open-external-url", async (ipc_event_context, request_arguments) => {
    const { url } = request_arguments;
    if (url && (url.startsWith("http://") || url.startsWith("https://"))) {
      await shell.openExternal(url);
      return { success: true };
    }
    return { success: false, error: "Invalid URL scheme" };
  });

  // WHAT: Handle native OS context menus for cell manipulation.
  // WHY: Provides a native, reliable popup menu overlaying the Electron window.
  ipcMain.handle("ui:show-context-menu", (event) => {
    return new Promise((resolve) => {
      const template = [
        { label: 'Combine with cell above', click: () => resolve('above') },
        { label: 'Combine with cell below', click: () => resolve('below') },
        { type: 'separator' },
        { label: 'Insert cell above', click: () => resolve('insert_above') },
        { label: 'Insert cell below', click: () => resolve('insert_below') },
        { type: 'separator' },
        { label: 'Split cell at quote (quick)', click: () => resolve('split_at_quote') }
      ];
      
      const menu = Menu.buildFromTemplate(template);
      const window_instance = BrowserWindow.fromWebContents(event.sender);
      
      menu.popup({
        window: window_instance,
        callback: () => {
          setTimeout(() => resolve(null), 50);
        }
      });
    });
  });
}

module.exports = {
  register_workspace_handlers
};
