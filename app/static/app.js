const form = document.getElementById("caption-form");
const sourceRadios = document.querySelectorAll('input[name="source_mode"]');
const cameraPanel = document.getElementById("camera-panel");
const uploadPanel = document.getElementById("upload-panel");
const urlPanel = document.getElementById("url-panel");

const startCameraBtn = document.getElementById("start-camera-btn");
const stopCameraBtn = document.getElementById("stop-camera-btn");
const switchCameraBtn = document.getElementById("switch-camera-btn");
const captureBtn = document.getElementById("capture-btn");
const cameraIdle = document.getElementById("camera-idle");
const cameraActive = document.getElementById("camera-active");
const cameraVideo = document.getElementById("camera-video");
const cameraCanvas = document.getElementById("camera-canvas");

const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("image-file");
const selectedFileName = document.getElementById("selected-file-name");
const urlInput = document.getElementById("image-url");
const promptInput = document.getElementById("prompt-input");
const numBeamsInput = document.getElementById("num-beams");
const beamsValue = document.getElementById("beams-value");
const maxLengthInput = document.getElementById("max-length");
const maxLengthValue = document.getElementById("max-length-value");

const generateBtn = document.getElementById("generate-btn");
const clearBtn = document.getElementById("clear-btn");
const copyBtn = document.getElementById("copy-btn");
const warmupBtn = document.getElementById("warmup-btn");

const modelStatusPill = document.getElementById("model-status-pill");
const modelStatusText = document.getElementById("model-status-text");

const formError = document.getElementById("form-error");
const progressContainer = document.getElementById("progress-container");
const statusAnnouncer = document.getElementById("status-announcer");

const previewPlaceholder = document.getElementById("preview-placeholder");
const previewImg = document.getElementById("preview-img");
const previewMeta = document.getElementById("preview-meta");

const captionOutput = document.getElementById("caption-output");
const rawCaptionRow = document.getElementById("raw-caption-row");
const rawCaptionText = document.getElementById("raw-caption-text");
const telemetryPanel = document.getElementById("telemetry-panel");

const metricPreprocess = document.getElementById("metric-preprocess");
const metricInference = document.getElementById("metric-inference");
const metricPostprocess = document.getElementById("metric-postprocess");
const metricTotal = document.getElementById("metric-total");
const metricImage = document.getElementById("metric-image");
const metricRuntime = document.getElementById("metric-runtime");

const historyEmpty = document.getElementById("history-empty");
const historyList = document.getElementById("history-list");
const clearHistoryBtn = document.getElementById("clear-history-btn");

let currentObjectUrl = null;
let currentSelectedFile = null;
let currentCaptionText = "";
let activeStream = null;
let facingMode = "environment";

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getSourceMode() {
  const checked = document.querySelector('input[name="source_mode"]:checked');
  return checked ? checked.value : "upload";
}

function showError(message) {
  formError.textContent = message;
  formError.hidden = false;
}

function clearError() {
  formError.textContent = "";
  formError.hidden = true;
  urlInput.removeAttribute("aria-invalid");
  urlInput.setCustomValidity("");
}

function revokePreviewUrl() {
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }
}

function showPreviewFromFile(file, label) {
  revokePreviewUrl();
  currentObjectUrl = URL.createObjectURL(file);
  previewImg.src = currentObjectUrl;
  previewImg.alt = label || `Selected image preview: ${file.name}`;
  previewImg.hidden = false;
  previewPlaceholder.hidden = true;
  previewMeta.textContent = `${file.name} (${formatBytes(file.size)})`;
  previewMeta.hidden = false;
}

function showPreviewFromUrl(url) {
  revokePreviewUrl();
  previewImg.src = url;
  previewImg.alt = "Image preview loaded from URL";
  previewImg.hidden = false;
  previewPlaceholder.hidden = true;
  previewMeta.textContent = url;
  previewMeta.hidden = false;
}

function clearPreview() {
  revokePreviewUrl();
  previewImg.removeAttribute("src");
  previewImg.alt = "";
  previewImg.hidden = true;
  previewMeta.textContent = "";
  previewMeta.hidden = true;
  previewPlaceholder.hidden = false;
}

function stopCamera() {
  if (activeStream) {
    activeStream.getTracks().forEach((track) => track.stop());
    activeStream = null;
  }
  cameraVideo.srcObject = null;
  cameraActive.hidden = true;
  cameraIdle.hidden = false;
}

async function startCamera() {
  clearError();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showError("Live camera capture is not supported in this browser or context.");
    return;
  }

  stopCamera();
  startCameraBtn.disabled = true;

  try {
    try {
      activeStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch {
      activeStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }

    cameraVideo.srcObject = activeStream;
    await cameraVideo.play();
    cameraIdle.hidden = true;
    cameraActive.hidden = false;

    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((d) => d.kind === "videoinput");
    switchCameraBtn.hidden = videoInputs.length < 2;
    statusAnnouncer.textContent = "Camera stream active. Press Capture to take a snapshot.";
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Permission denied or camera unavailable.";
    showError(`Could not access camera: ${msg}`);
  } finally {
    startCameraBtn.disabled = false;
  }
}

async function captureAndCaption() {
  if (!activeStream || !cameraVideo.videoWidth || !cameraVideo.videoHeight) {
    showError("Camera feed is not ready yet.");
    return;
  }

  clearError();
  cameraCanvas.width = cameraVideo.videoWidth;
  cameraCanvas.height = cameraVideo.videoHeight;
  const ctx = cameraCanvas.getContext("2d");
  if (!ctx) {
    showError("Could not initialize capture canvas.");
    return;
  }

  ctx.drawImage(cameraVideo, 0, 0, cameraCanvas.width, cameraCanvas.height);

  const blob = await new Promise((resolve) => cameraCanvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) {
    showError("Failed to capture frame from camera.");
    return;
  }

  const file = new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" });
  currentSelectedFile = file;
  showPreviewFromFile(file, "Captured camera frame");
  await submitCaptionForFile(file);
}

function updateSourceModeUI() {
  const mode = getSourceMode();
  cameraPanel.hidden = mode !== "camera";
  uploadPanel.hidden = mode !== "upload";
  urlPanel.hidden = mode !== "url";
  if (mode !== "camera") {
    stopCamera();
  }
  clearError();
}

function setSelectedFile(file) {
  currentSelectedFile = file || null;
  if (file) {
    selectedFileName.textContent = `${file.name} (${formatBytes(file.size)})`;
    showPreviewFromFile(file);
  } else {
    selectedFileName.textContent = "No file selected";
    if (getSourceMode() === "upload") {
      clearPreview();
    }
  }
  clearError();
}

function updateHealthDisplay(data) {
  if (data.model_loaded) {
    modelStatusPill.dataset.state = "loaded";
    modelStatusText.textContent = `Ready (${data.device.toUpperCase()})`;
    warmupBtn.hidden = true;
  } else {
    modelStatusPill.dataset.state = "standby";
    modelStatusText.textContent = `Standby (${data.device.toUpperCase()})`;
    warmupBtn.hidden = false;
    warmupBtn.disabled = false;
  }
}

async function fetchHealth() {
  try {
    const res = await fetch("/api/health");
    if (!res.ok) throw new Error("Health check failed");
    const data = await res.json();
    updateHealthDisplay(data);
  } catch {
    modelStatusPill.dataset.state = "error";
    modelStatusText.textContent = "Offline";
  }
}

async function fetchConfig() {
  try {
    const res = await fetch("/api/config");
    if (!res.ok) return;
    const cfg = await res.json();
    numBeamsInput.value = String(cfg.default_num_beams);
    beamsValue.textContent = String(cfg.default_num_beams);
    maxLengthInput.value = String(cfg.default_max_length);
    maxLengthValue.textContent = String(cfg.default_max_length);
  } catch {
    // Keep HTML defaults
  }
}

function addHistoryItem(data, previewSrc) {
  historyEmpty.hidden = true;
  historyList.hidden = false;
  clearHistoryBtn.hidden = false;

  const li = document.createElement("li");
  li.className = "history-row";

  if (previewSrc) {
    const img = document.createElement("img");
    img.className = "history-thumb";
    img.src = previewSrc;
    img.alt = data.caption;
    img.loading = "lazy";
    li.appendChild(img);
  }

  const copyWrap = document.createElement("div");
  copyWrap.className = "history-copy";

  const captionP = document.createElement("p");
  captionP.className = "history-caption";
  captionP.textContent = data.caption;

  const metaP = document.createElement("p");
  metaP.className = "history-meta";
  metaP.textContent = `${data.image.width}×${data.image.height} · ${data.timings.total_ms.toFixed(0)} ms · beams=${data.parameters.num_beams}`;

  copyWrap.append(captionP, metaP);

  const actionBtn = document.createElement("button");
  actionBtn.type = "button";
  actionBtn.className = "history-copy-btn";
  actionBtn.setAttribute("aria-label", `Copy caption: ${data.caption}`);
  actionBtn.textContent = "›";
  actionBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(data.caption);
      statusAnnouncer.textContent = "Copied caption from history.";
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  });

  li.append(copyWrap, actionBtn);
  historyList.prepend(li);
}

function renderCaptionResult(data) {
  currentCaptionText = data.caption;
  captionOutput.textContent = data.caption;
  captionOutput.dataset.empty = "false";

  rawCaptionText.textContent = data.raw_caption;
  rawCaptionRow.hidden = false;

  copyBtn.disabled = false;
  copyBtn.textContent = "Copy";

  previewImg.alt = data.caption;
  previewMeta.textContent = `${data.image.width}×${data.image.height}px · ${data.image.format} (${data.image.original_mode} → ${data.image.processed_mode}) · ${formatBytes(data.image.size_bytes)}`;
  previewMeta.hidden = false;

  metricPreprocess.textContent = `${data.timings.preprocess_ms.toFixed(1)} ms`;
  metricInference.textContent = `${data.timings.inference_ms.toFixed(1)} ms`;
  metricPostprocess.textContent = `${data.timings.postprocess_ms.toFixed(1)} ms`;
  metricTotal.textContent = `${data.timings.total_ms.toFixed(1)} ms`;
  metricImage.textContent = `${data.image.width}×${data.image.height}`;
  metricRuntime.textContent = `${data.architecture.device.toUpperCase()} · b=${data.parameters.num_beams}`;
  telemetryPanel.hidden = false;

  statusAnnouncer.textContent = `Caption generated: ${data.caption}`;
  addHistoryItem(data, previewImg.getAttribute("src"));
}

async function sendCaptionPayload(payload) {
  generateBtn.disabled = true;
  clearBtn.disabled = true;
  captureBtn.disabled = true;
  progressContainer.hidden = false;

  try {
    const response = await fetch("/api/caption", {
      method: "POST",
      body: payload,
    });
    const body = await response.json();
    if (!response.ok) {
      throw new Error(body.detail || `Request failed with HTTP ${response.status}`);
    }
    renderCaptionResult(body);
    fetchHealth();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Caption generation failed.";
    showError(message);
  } finally {
    generateBtn.disabled = false;
    clearBtn.disabled = false;
    captureBtn.disabled = false;
    progressContainer.hidden = true;
  }
}

async function submitCaptionForFile(file) {
  const payload = new FormData();
  payload.append("file", file);
  const prompt = promptInput.value.trim();
  if (prompt) payload.append("prompt", prompt);
  payload.append("num_beams", numBeamsInput.value);
  payload.append("max_length", maxLengthInput.value);
  await sendCaptionPayload(payload);
}

sourceRadios.forEach((radio) => {
  radio.addEventListener("change", updateSourceModeUI);
});

startCameraBtn.addEventListener("click", startCamera);
stopCameraBtn.addEventListener("click", stopCamera);
captureBtn.addEventListener("click", captureAndCaption);

switchCameraBtn.addEventListener("click", () => {
  facingMode = facingMode === "environment" ? "user" : "environment";
  startCamera();
});

numBeamsInput.addEventListener("input", () => {
  beamsValue.textContent = numBeamsInput.value;
});

maxLengthInput.addEventListener("input", () => {
  maxLengthValue.textContent = maxLengthInput.value;
});

fileInput.addEventListener("change", () => {
  const file = fileInput.files && fileInput.files[0];
  setSelectedFile(file || null);
});

urlInput.addEventListener("input", () => {
  clearError();
});

urlInput.addEventListener("blur", () => {
  const value = urlInput.value.trim();
  if (getSourceMode() === "url" && value) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        urlInput.setCustomValidity("URL must begin with http:// or https://");
        urlInput.setAttribute("aria-invalid", "true");
        showError("Image URL must begin with http:// or https://.");
      } else {
        showPreviewFromUrl(value);
      }
    } catch {
      urlInput.setCustomValidity("Please enter a valid URL");
      urlInput.setAttribute("aria-invalid", "true");
      showError("Please enter a valid image URL.");
    }
  }
});

dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropzone.dataset.dragActive = "true";
});

dropzone.addEventListener("dragleave", () => {
  delete dropzone.dataset.dragActive;
});

dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  delete dropzone.dataset.dragActive;
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    const dt = new DataTransfer();
    dt.items.add(file);
    fileInput.files = dt.files;
    setSelectedFile(file);
  }
});

document.addEventListener("paste", (event) => {
  const items = event.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const pastedFile = item.getAsFile();
      if (pastedFile) {
        document.getElementById("source-upload").checked = true;
        updateSourceModeUI();
        const dt = new DataTransfer();
        dt.items.add(pastedFile);
        fileInput.files = dt.files;
        setSelectedFile(pastedFile);
        break;
      }
    }
  }
});

warmupBtn.addEventListener("click", async () => {
  warmupBtn.disabled = true;
  modelStatusText.textContent = "Loading BLIP…";
  try {
    const res = await fetch("/api/warmup", { method: "POST" });
    if (!res.ok) throw new Error("Failed to load model");
    const data = await res.json();
    updateHealthDisplay(data);
    statusAnnouncer.textContent = "BLIP model loaded and ready.";
  } catch (err) {
    showError(err instanceof Error ? err.message : "Failed to load model.");
    warmupBtn.disabled = false;
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();

  const mode = getSourceMode();
  if (mode === "camera") {
    if (activeStream) {
      await captureAndCaption();
      return;
    }
    if (currentSelectedFile) {
      await submitCaptionForFile(currentSelectedFile);
      return;
    }
    showError("Click Start Camera and capture a frame first.");
    startCameraBtn.focus();
    return;
  }

  if (mode === "upload") {
    const file = currentSelectedFile || fileInput.files?.[0];
    if (!file) {
      showError("Please select, drop, or paste an image file first.");
      fileInput.focus();
      return;
    }
    await submitCaptionForFile(file);
    return;
  }

  const imageUrl = urlInput.value.trim();
  if (!imageUrl) {
    urlInput.setCustomValidity("Please enter an image URL.");
    urlInput.setAttribute("aria-invalid", "true");
    showError("Please enter a public image URL.");
    urlInput.focus();
    return;
  }
  try {
    const parsed = new URL(imageUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Unsupported protocol");
    }
  } catch {
    urlInput.setCustomValidity("Enter a valid http:// or https:// URL.");
    urlInput.setAttribute("aria-invalid", "true");
    showError("Please enter a valid http:// or https:// image URL.");
    urlInput.focus();
    return;
  }

  showPreviewFromUrl(imageUrl);
  const payload = new FormData();
  payload.append("image_url", imageUrl);
  const prompt = promptInput.value.trim();
  if (prompt) payload.append("prompt", prompt);
  payload.append("num_beams", numBeamsInput.value);
  payload.append("max_length", maxLengthInput.value);
  await sendCaptionPayload(payload);
});

clearBtn.addEventListener("click", () => {
  stopCamera();
  form.reset();
  beamsValue.textContent = numBeamsInput.value;
  maxLengthValue.textContent = maxLengthInput.value;
  currentSelectedFile = null;
  selectedFileName.textContent = "No file selected";
  updateSourceModeUI();
  clearPreview();
  clearError();
  currentCaptionText = "";
  captionOutput.textContent = "Select an image or capture from camera to generate a caption.";
  captionOutput.dataset.empty = "true";
  rawCaptionRow.hidden = true;
  telemetryPanel.hidden = true;
  copyBtn.disabled = true;
  copyBtn.textContent = "Copy";
});

copyBtn.addEventListener("click", async () => {
  if (!currentCaptionText) return;
  try {
    await navigator.clipboard.writeText(currentCaptionText);
    copyBtn.textContent = "Copied!";
    statusAnnouncer.textContent = "Caption copied to clipboard.";
    setTimeout(() => {
      copyBtn.textContent = "Copy";
    }, 1800);
  } catch {
    showError("Could not copy to clipboard in this browser context.");
  }
});

clearHistoryBtn.addEventListener("click", () => {
  historyList.replaceChildren();
  historyList.hidden = true;
  clearHistoryBtn.hidden = true;
  historyEmpty.hidden = false;
});

updateSourceModeUI();
fetchConfig();
fetchHealth();
