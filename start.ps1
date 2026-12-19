<#
.SYNOPSIS
    Easy-start launcher for the AI Audiobook Screenplay Generator & Synthesizer desktop app.

.DESCRIPTION
    WHAT: Checks dependencies, tests connectivity to local AI endpoints (ComfyUI, llama.cpp, and Laya NPU),
          and launches the Electron application in either production or hot-reloading dev mode.
    WHY: Eliminates the friction of remembering npm commands or diagnosing silent connection
         failures with ComfyUI, LLM, and Laya NPU before the Electron window loads.

.PARAMETER Dev
    WHAT: Switch parameter to launch the app using nodemon hot-reload.
    WHY: Lets developers edit UI or renderer scripts and see changes reload immediately.

.PARAMETER NoAutoStart
    WHAT: Switch parameter to disable automatic launching of offline AI servers.
    WHY: Keeps start.ps1 in probe-only check mode if you prefer managing processes manually.

.PARAMETER Kimi
    WHAT: Switch parameter to explicitly run or switch to Qwen 3.5 9B Kimi-k3 Distilled (32k context).
    WHY: Kimi provides 32,768 tokens of context, 67+ t/s generation speed, and fits comfortably in 9GB VRAM without memory thrashing.

.PARAMETER RestartLLM
    WHAT: Switch parameter to restart the llama.cpp server even if port 8081 is already active.
    WHY: Allows hot-swapping model weights or reloading server settings without manually hunting down the llama-server process.

.EXAMPLE
    .\start.ps1
    Auto-starts missing AI services (prioritizing Kimi 9B 32k for llama-server) and launches the application.

.EXAMPLE
    .\start.ps1 -Kimi
    Ensures Qwen 3.5 9B Kimi-k3 Distilled is active (stopping any other model currently occupying port 8081) and launches the app.

.EXAMPLE
    .\start.ps1 -Dev
    Auto-starts missing AI services and launches the application in dev mode.

.EXAMPLE
    .\start.ps1 -NoAutoStart
    Probes connectivity without automatically launching offline services.
#>

[CmdletBinding()]
param (
    [switch]$Dev,
    [switch]$NoAutoStart,
    [switch]$StartComfyUI,
    [switch]$StartLaya,
    [switch]$RestartLaya,
    [switch]$Kimi,
    [switch]$RestartLLM
)

# WHAT: Set strict error handling and resolve the script directory path.
# WHY: Ensures relative paths resolve correctly regardless of where the terminal was launched from.
$ErrorActionPreference = "Continue"
$project_root_directory_path = $PSScriptRoot

# WHAT: Unset ELECTRON_RUN_AS_NODE if present in the caller's environment.
# WHY: When ELECTRON_RUN_AS_NODE is active, Electron behaves as standard Node.js instead of a desktop GUI runtime,
#      which breaks require("electron") protocol, BrowserWindow, and app lifecycle bindings.
if (Test-Path Env:ELECTRON_RUN_AS_NODE) {
    Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  AI Audiobook Screenplay Generator & Synthesizer Launcher " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

# WHAT: Verify Node.js and npm availability in the environment path.
# WHY: Electron and runtime packages depend on a functioning Node.js environment.
$node_version_information = node --version 2>$null
if (-not $node_version_information) {
    Write-Host "[ERROR] Node.js was not detected in your PATH." -ForegroundColor Red
    Write-Host "Please install Node.js (v18+ recommended) from https://nodejs.org/" -ForegroundColor Yellow
    exit 1
}
Write-Host "[OK] Node.js runtime detected: $node_version_information" -ForegroundColor Green

# WHAT: Verify that project node_modules have been installed.
# WHY: Without local dependencies (Electron, fluent-ffmpeg, etc.), the application will fail on boot.
$node_modules_directory_path = Join-Path -Path $project_root_directory_path -ChildPath "node_modules"
if (-not (Test-Path -Path $node_modules_directory_path)) {
    Write-Host "[NOTICE] node_modules not found. Running npm install..." -ForegroundColor Yellow
    Push-Location $project_root_directory_path
    npm install
    Pop-Location
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERROR] npm install encountered an error." -ForegroundColor Red
        exit $LASTEXITCODE
    }
}
else {
    Write-Host "[OK] Local dependencies installed." -ForegroundColor Green
}

# WHAT: Load user configuration from config.json or environment variables if present.
# WHY: Eliminates hardcoded paths and supports customized endpoints and model folders.
$config_file_path = Join-Path -Path $project_root_directory_path -ChildPath "config.json"
$user_config = $null
if (Test-Path -Path $config_file_path) {
    try {
        $user_config = Get-Content -Path $config_file_path -Raw | ConvertFrom-Json
        Write-Host "[INFO] Configuration loaded from config.json" -ForegroundColor DarkGray
    }
    catch {
        Write-Host "[WARN] Could not parse config.json, using dynamic defaults." -ForegroundColor DarkYellow
    }
}

$user_home_dir = if ($env:USERPROFILE) { $env:USERPROFILE } elseif ($HOME) { $HOME } else { "." }

function Resolve-CandidatePath {
    param ([string[]]$CandidatePaths)
    foreach ($cand in $CandidatePaths) {
        if ($cand -and (Test-Path -Path $cand)) {
            return (Resolve-Path $cand).Path
        }
    }
    return $null
}

# -------------------------------------------------------------------------
# 1. ComfyUI (Audio TTS Engine - Port 8188)
# -------------------------------------------------------------------------
$comfyui_base_url = if ($user_config -and $user_config.comfyui_url) { $user_config.comfyui_url } elseif ($env:COMFYUI_URL) { $env:COMFYUI_URL } else { "http://127.0.0.1:8188" }
$comfyui_endpoint_address = "$($comfyui_base_url.TrimEnd('/'))/system_stats"
$comfyui_is_running = $false

try {
    $comfyui_connection_probe = Invoke-WebRequest -Uri $comfyui_endpoint_address -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
    if ($comfyui_connection_probe.StatusCode -eq 200) {
        Write-Host "[OK] ComfyUI server is reachable at $comfyui_base_url" -ForegroundColor Green
        $comfyui_is_running = $true
    }
}
catch {}

$comfyui_candidates = @(
    $(if ($user_config) { $user_config.comfyui_path }),
    $env:COMFYUI_PATH,
    "C:\cui",
    (Join-Path $user_home_dir "ComfyUI"),
    (Join-Path $user_home_dir "Desktop\ComfyUI"),
    (Join-Path $user_home_dir "AI_Models\ComfyUI")
)
$comfyui_dir = Resolve-CandidatePath $comfyui_candidates
$comfyui_launcher_script = if ($comfyui_dir) {
    Resolve-CandidatePath @(
        (Join-Path $comfyui_dir "goLow.ps1"),
        (Join-Path $comfyui_dir "run_nvidia_gpu.bat"),
        (Join-Path $comfyui_dir "main.py")
    )
}
else { $null }

if ($comfyui_is_running) {
    if (-not $StartComfyUI) {
        Write-Host "[INFO] ComfyUI is running on port 8188. Evicting loaded models from VRAM to preserve 100% GPU memory for llama-server..." -ForegroundColor Yellow
        try {
            Invoke-RestMethod -Uri "$($comfyui_base_url.TrimEnd('/'))/free" -Method Post -Body '{"unload_models":true,"free_memory":true}' -ContentType "application/json" -TimeoutSec 3 -ErrorAction SilentlyContinue | Out-Null
            Write-Host "[OK] ComfyUI models evicted from VRAM." -ForegroundColor Green
        }
        catch {}
    }
}
else {
    if ($StartComfyUI -and $comfyui_launcher_script) {
        Write-Host "[NOTICE] Auto-launching ComfyUI ($comfyui_launcher_script) in a new window..." -ForegroundColor Yellow
        Start-Process -FilePath "powershell.exe" -ArgumentList "-ExecutionPolicy Bypass -File `"$comfyui_launcher_script`"" -WorkingDirectory $comfyui_dir
        Start-Sleep -Seconds 3
        try {
            $probe_after_cui = Invoke-WebRequest -Uri $comfyui_endpoint_address -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
            if ($probe_after_cui.StatusCode -eq 200) {
                Write-Host "[OK] ComfyUI server initialized at $comfyui_base_url" -ForegroundColor Green
                $comfyui_is_running = $true
            }
        }
        catch {
            Write-Host "[INFO] ComfyUI launched in a separate window; initializing models..." -ForegroundColor Yellow
        }
    }
    else {
        Write-Host "[INFO] ComfyUI is offline ($comfyui_base_url). Preserving GPU VRAM for llama-server. (Pass -StartComfyUI or launch your ComfyUI runner when synthesizing audio)." -ForegroundColor DarkGray
    }
}

# -------------------------------------------------------------------------
# 2. llama.cpp (Attribution & Staging Engine - Port 8081)
# -------------------------------------------------------------------------
$llama_base_url = if ($user_config -and $user_config.llama_url) { $user_config.llama_url } elseif ($env:LLAMA_URL) { $env:LLAMA_URL } else { "http://127.0.0.1:8081" }
$llama_endpoint_address = "$($llama_base_url.TrimEnd('/'))/v1/models"
$llama_is_running = $false
$running_model_id = ""
$running_model_ctx = 0

try {
    $llama_connection_probe = Invoke-WebRequest -Uri $llama_endpoint_address -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
    if ($llama_connection_probe.StatusCode -eq 200) {
        $llama_is_running = $true
        try {
            $probe_json = $llama_connection_probe.Content | ConvertFrom-Json
            if ($probe_json.data -and $probe_json.data.Count -gt 0) {
                $running_model_id = $probe_json.data[0].id
                if ($probe_json.data[0].meta -and $probe_json.data[0].meta.n_ctx) {
                    $running_model_ctx = $probe_json.data[0].meta.n_ctx
                }
            }
        }
        catch {}
    }
}
catch {}

if ($llama_is_running) {
    if ($RestartLLM -or ($Kimi -and ($running_model_id -notmatch "kimi"))) {
        Write-Host "[NOTICE] Stopping existing llama-server ($running_model_id) to start Qwen 3.5 9B Kimi-k3 (32k context)..." -ForegroundColor Yellow
        Get-Process -Name "llama-server" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 2
        $llama_is_running = $false
    }
    else {
        $model_info_str = if ($running_model_id) { " (Model: $running_model_id, Context: ${running_model_ctx} tokens)" } else { "" }
        Write-Host "[OK] llama.cpp server is reachable at $llama_base_url$model_info_str" -ForegroundColor Green
        if ($running_model_id -and ($running_model_id -notmatch "kimi")) {
            Write-Host "[TIP] To switch to Qwen 3.5 9B Kimi (32k context, fits in VRAM), run: .\start.ps1 -Kimi" -ForegroundColor DarkCyan
        }
    }
}

if (-not $llama_is_running) {
    $llama_candidates = @(
        $(if ($user_config) { $user_config.llama_path }),
        $env:LLAMA_PATH,
        "I:\llamaCPP",
        (Join-Path $user_home_dir "llama.cpp"),
        (Join-Path $user_home_dir "Desktop\llamaCPP"),
        (Join-Path $user_home_dir "AI_Models\llama.cpp")
    )
    $llama_dir = Resolve-CandidatePath $llama_candidates

    $preferred_script = if ($user_config -and $user_config.llama_script -and $llama_dir) {
        Join-Path $llama_dir $user_config.llama_script
    }
    else { $null }

    $llama_launcher_path = if ($llama_dir) {
        Resolve-CandidatePath @(
            $preferred_script,
            (Join-Path $llama_dir "start_qwen_kimi_8081.ps1"),
            (Join-Path $llama_dir "start_webui_qwen3.5-9b-kimi-k3_8081.bat"),
            (Join-Path $llama_dir "start_webui_qwen3_8-27b-abliterated_8081.bat"),
            (Join-Path $llama_dir "start_webui_8081.bat"),
            (Join-Path $llama_dir "start.bat"),
            (Join-Path $llama_dir "llama-server.exe")
        )
    }
    else { $null }

    if (-not $NoAutoStart -and $llama_launcher_path) {
        $launcher_file_name = Split-Path -Leaf $llama_launcher_path
        Write-Host "[NOTICE] llama-server is offline. Auto-launching $launcher_file_name in a new window..." -ForegroundColor Yellow

        if ($llama_launcher_path.EndsWith(".ps1", [System.StringComparison]::OrdinalIgnoreCase)) {
            Start-Process -FilePath "powershell.exe" -ArgumentList "-ExecutionPolicy Bypass -NoExit -File `"$llama_launcher_path`"" -WorkingDirectory $llama_dir
        }
        elseif ($llama_launcher_path.EndsWith("llama-server.exe", [System.StringComparison]::OrdinalIgnoreCase)) {
            $direct_llama_args = "-ngl 99 -c 32768 -ctk f8_e4m3 -ctv f8_e4m3 --flash-attn on --spec-type ngram-simple --spec-ngram-simple-size-n 4 --spec-ngram-simple-size-m 16 --cache-reuse 256 --host 127.0.0.1 --port 8081 --sleep-idle-seconds 10"
            Start-Process -FilePath "cmd.exe" -ArgumentList "/k `"`"$llama_launcher_path`" $direct_llama_args`"" -WorkingDirectory $llama_dir
        }
        else {
            Start-Process -FilePath "cmd.exe" -ArgumentList "/k `"$llama_launcher_path`"" -WorkingDirectory $llama_dir
        }

        Write-Host "[INFO] Loading model weights into VRAM (warmup takes ~5-15 seconds)..." -ForegroundColor Yellow

        $llama_wait_seconds = 0
        $llama_max_wait = 30
        while (-not $llama_is_running -and ($llama_wait_seconds -lt $llama_max_wait)) {
            Start-Sleep -Seconds 2
            $llama_wait_seconds += 2
            try {
                $probe_after_llama = Invoke-WebRequest -Uri $llama_endpoint_address -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
                if ($probe_after_llama.StatusCode -eq 200) {
                    $new_model_id = ""
                    try {
                        $new_probe_json = $probe_after_llama.Content | ConvertFrom-Json
                        if ($new_probe_json.data -and $new_probe_json.data.Count -gt 0) {
                            $new_model_id = " (Model: " + $new_probe_json.data[0].id + ")"
                        }
                    }
                    catch {}
                    Write-Host "[OK] llama.cpp server initialized at $llama_base_url$new_model_id (loaded in ${llama_wait_seconds}s)" -ForegroundColor Green
                    $llama_is_running = $true
                    break
                }
            }
            catch {}
        }
        if (-not $llama_is_running) {
            Write-Host "[INFO] llama-server is still loading weights in the background; will be ready shortly." -ForegroundColor Yellow
        }
    }
    else {
        # Check if LLM is running as fallback on 1234
        $fallback_llm_endpoint_address = "http://127.0.0.1:1234/v1/models"
        $fallback_llm_is_running = $false
        try {
            $fallback_llm_connection_probe = Invoke-WebRequest -Uri $fallback_llm_endpoint_address -UseBasicParsing -TimeoutSec 1 -ErrorAction Stop
            if ($fallback_llm_connection_probe.StatusCode -eq 200) {
                Write-Host "[OK] LLM server detected at 127.0.0.1:1234" -ForegroundColor Green
                $fallback_llm_is_running = $true
            }
        }
        catch {}

        if (-not $fallback_llm_is_running) {
            Write-Host "[INFO] llama.cpp server is offline ($llama_base_url). Set llama_path in config.json or start your local LLM server. Fallback regex parsing will be used if needed." -ForegroundColor DarkGray
        }
    }
}

# -------------------------------------------------------------------------
# 3. Laya Decision Engine (Fast Attribution & Staging - Port 8765)
# -------------------------------------------------------------------------
$laya_base_url = if ($user_config -and $user_config.laya_url) { $user_config.laya_url } elseif ($env:LAYA_URL) { $env:LAYA_URL } else { "http://127.0.0.1:8765" }
$laya_endpoint_address = "$($laya_base_url.TrimEnd('/'))/health"
$laya_is_running = $false

# WHAT: Resolves the target ONNX model path (prefers k32 model if present, otherwise k16).
# WHY: Supports static NPU graph expansion up to 32 candidate options for complex literary casts.
$target_laya_onnx_path = if ($user_config -and $user_config.laya_onnx_path) {
    $user_config.laya_onnx_path
} elseif ($env:LAYA_ONNX_PATH) {
    $env:LAYA_ONNX_PATH
} elseif (Test-Path (Join-Path $user_home_dir "Desktop\Laya_npu\laya_eager_b1_s512_k32.onnx")) {
    (Join-Path $user_home_dir "Desktop\Laya_npu\laya_eager_b1_s512_k32.onnx")
} else {
    $null
}

if ($target_laya_onnx_path) {
    $env:LAYA_ONNX_PATH = $target_laya_onnx_path
    $env:LAYA_MAX_OPTIONS = "32"
}

try {
    $laya_connection_probe = Invoke-WebRequest -Uri $laya_endpoint_address -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
    if ($laya_connection_probe.StatusCode -eq 200) {
        $laya_device_label = "CPU"
        $running_onnx_path = $null
        try {
            $probe_json = $laya_connection_probe.Content | ConvertFrom-Json
            if ($probe_json.device -eq "NPU" -or $probe_json.npu_attached) {
                $laya_device_label = "Intel AI Boost NPU"
            }
            if ($probe_json.onnx_path) {
                $running_onnx_path = $probe_json.onnx_path
            }
        }
        catch {}

        $running_model_leaf = if ($running_onnx_path) { Split-Path $running_onnx_path -Leaf } else { "default" }
        $target_model_leaf = if ($target_laya_onnx_path) { Split-Path $target_laya_onnx_path -Leaf } else { $null }

        $model_mismatch = $target_model_leaf -and ($running_model_leaf.ToLower() -ne $target_model_leaf.ToLower())

        if ($RestartLaya -or $model_mismatch) {
            if ($model_mismatch) {
                Write-Host "[NOTICE] Running Laya service is using $running_model_leaf, but target model is $target_model_leaf. Restarting Laya to reload ONNX graph..." -ForegroundColor Yellow
            } else {
                Write-Host "[NOTICE] -RestartLaya requested. Restarting Laya Classifier Service..." -ForegroundColor Yellow
            }

            try {
                $laya_tcp_conn = Get-NetTCPConnection -LocalPort 8765 -ErrorAction SilentlyContinue | Select-Object -First 1
                if ($laya_tcp_conn -and $laya_tcp_conn.OwningProcess) {
                    Stop-Process -Id $laya_tcp_conn.OwningProcess -Force -ErrorAction SilentlyContinue
                    Start-Sleep -Seconds 1
                }
            } catch {}
            $laya_is_running = $false
        } else {
            Write-Host "[OK] Laya NPU Classifier Service is reachable at $laya_base_url ($laya_device_label, Model: $running_model_leaf)" -ForegroundColor Green
            $laya_is_running = $true
        }
    }
}
catch {}

if (-not $laya_is_running) {
    $laya_candidates = @(
        $(if ($user_config) { $user_config.laya_path }),
        $env:LAYA_PATH,
        (Join-Path $user_home_dir "Desktop\Laya_npu"),
        (Join-Path $user_home_dir "AI_Models\Laya_npu"),
        (Join-Path $user_home_dir "Desktop\Laya"),
        (Join-Path $user_home_dir "AI_Models\Laya"),
        (Join-Path $user_home_dir "Laya")
    )
    $laya_dir = Resolve-CandidatePath $laya_candidates
    $laya_script_path = if ($laya_dir) {
        Resolve-CandidatePath @(
            (Join-Path $laya_dir "start_server.ps1"),
            (Join-Path $laya_dir "start_server.sh"),
            (Join-Path $laya_dir "server.py")
        )
    }
    else { $null }

    if (-not $NoAutoStart -and $laya_script_path) {
        $model_display_name = if ($target_laya_onnx_path) { Split-Path $target_laya_onnx_path -Leaf } else { "default ONNX" }
        Write-Host "[NOTICE] Laya NPU Classifier Service is offline. Auto-launching with $model_display_name in a new window..." -ForegroundColor Yellow

        $launch_command = if ($target_laya_onnx_path) {
            "-ExecutionPolicy Bypass -Command `"`$env:LAYA_ONNX_PATH = '$target_laya_onnx_path'; `$env:LAYA_MAX_OPTIONS = '32'; & '$laya_script_path'`""
        } else {
            "-ExecutionPolicy Bypass -File `"$laya_script_path`""
        }
        Start-Process -FilePath "powershell.exe" -ArgumentList $launch_command -WorkingDirectory $laya_dir
        Write-Host "[INFO] Initializing OpenVINO Intel AI Boost NPU runtime (warmup takes ~15-25 seconds on cold boot)..." -ForegroundColor Yellow

        $laya_wait_seconds = 0
        $laya_max_wait = 35
        while (-not $laya_is_running -and ($laya_wait_seconds -lt $laya_max_wait)) {
            Start-Sleep -Seconds 2
            $laya_wait_seconds += 2
            try {
                $probe_after_laya = Invoke-WebRequest -Uri $laya_endpoint_address -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
                if ($probe_after_laya.StatusCode -eq 200) {
                    $laya_device_label = "CPU"
                    $loaded_onnx_leaf = ""
                    try {
                        $probe_json = $probe_after_laya.Content | ConvertFrom-Json
                        if ($probe_json.device -eq "NPU" -or $probe_json.npu_attached) {
                            $laya_device_label = "Intel AI Boost NPU"
                        }
                        if ($probe_json.onnx_path) {
                            $loaded_onnx_leaf = ", Model: $(Split-Path $probe_json.onnx_path -Leaf)"
                        }
                    }
                    catch {}
                    Write-Host "[OK] Laya NPU Classifier Service initialized at $laya_base_url ($laya_device_label$loaded_onnx_leaf in ${laya_wait_seconds}s)" -ForegroundColor Green
                    $laya_is_running = $true
                    break
                }
            }
            catch {}
        }
        if (-not $laya_is_running) {
            Write-Host "[INFO] Laya NPU Classifier Service is still initializing in the background; will be ready shortly." -ForegroundColor Yellow
        }
    }
    else {
        Write-Host "[INFO] Laya NPU is offline ($laya_base_url). Preserving resources; will load on-demand when fast attribution is selected." -ForegroundColor DarkGray
    }
}

Write-Host ""

# WHAT: Launching the Electron application.
# WHY: Spawns the desktop GUI via npm scripts. If -Dev is passed, nodemon hot-reloads on file changes.
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
Push-Location $project_root_directory_path
if ($Dev) {
    Write-Host ">>> Launching application in DEV MODE (hot-reloading enabled)..." -ForegroundColor Cyan
    npm run dev
}
else {
    Write-Host ">>> Launching application in STANDARD MODE..." -ForegroundColor Cyan
    npm start
}
Pop-Location
