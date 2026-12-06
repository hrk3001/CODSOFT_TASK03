const hubView = document.getElementById("hub-view");
const studioView = document.getElementById("studio-view");
const hubBrand = document.getElementById("hub-brand");
const backToHubBtn = document.getElementById("back-to-hub-btn");
const studioNavTitle = document.getElementById("studio-nav-title");
const studioSubline = document.getElementById("studio-subline");

const chooseCameraBtn = document.getElementById("choose-camera-btn");
const chooseUploadBtn = document.getElementById("choose-upload-btn");
const chooseUrlBtn = document.getElementById("choose-url-btn");

const form = document.getElementById("caption-form");
const cameraPanel = document.getElementById("camera-panel");
const uploadPanel = document.getElementById("upload-panel");
const urlPanel = document.getElementById("url-panel");

const startCameraBtn = document.getElementById("start-camera-btn");
const cameraIdle = document.getElementById("camera-idle");
const cameraActive = document.getElementById("camera-active");
const cameraVideo = document.getElementById("camera-video");
const cameraCanvas = document.getElementById("camera-canvas");
const waveCanvas = document.getElementById("wave-canvas");

const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("image-file");
const selectedFileName = document.getElementById("selected-file-name");
const urlInput = document.getElementById("image-url");
const promptInput = document.getElementById("prompt-input");
const numBeamsInput = document.getElementById("num-beams");
const beamsValue = document.getElementById("beams-value");
const maxLengthInput = document.getElementById("max-length");
const maxLengthValue = document.getElementById("max-length-value");

const dockLeftBtn = document.getElementById("dock-left-btn");
const primaryOrbBtn = document.getElementById("primary-orb-btn");
const clearBtn = document.getElementById("clear-btn");
const orbCameraIcon = document.getElementById("orb-camera-icon");
const orbSparkIcon = document.getElementById("orb-spark-icon");
const orbHint = document.getElementById("orb-hint");

const copyBtn = document.getElementById("copy-btn");
const warmupBtn = document.getElementById("warmup-btn");
const modelStatusPill = document.getElementById("model-status-pill");
const modelStatusText = document.getElementById("model-status-text");

const formError = document.getElementById("form-error");
const progressContainer = document.getElementById("progress-container");
const statusAnnouncer = document.getElementById("status-announcer");

const previewFigure = document.getElementById("preview-figure");
const previewImg = document.getElementById("preview-img");
const previewMeta = document.getElementById("preview-meta");

const captionOutput = document.getElementById("caption-output");
const captionActions = document.getElementById("caption-actions");
const rawCaptionText = document.getElementById("raw-caption-text");
const telemetryPanel = document.getElementById("telemetry-panel");

const metricPreprocess = document.getElementById("metric-preprocess");
const metricInference = document.getElementById("metric-inference");
const metricTotal = document.getElementById("metric-total");
const metricImage = document.getElementById("metric-image");

const historyEmpty = document.getElementById("history-empty");
const historyList = document.getElementById("history-list");
const clearHistoryBtn = document.getElementById("clear-history-btn");

let currentMode = "upload";
let currentObjectUrl = null;
let currentSelectedFile = null;
let currentCaptionText = "";
let activeStream = null;
let facingMode = "environment";
let waveSpeedBoost = 1;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  previewMeta.textContent = `${file.name} · ${formatBytes(file.size)}`;
  previewFigure.hidden = false;
}

function showPreviewFromUrl(url) {
  revokePreviewUrl();
  previewImg.src = url;
  previewImg.alt = "Image preview loaded from URL";
  previewMeta.textContent = url;
  previewFigure.hidden = false;
}

function clearPreview() {
  revokePreviewUrl();
  previewImg.removeAttribute("src");
  previewImg.alt = "";
  previewMeta.textContent = "";
  previewFigure.hidden = true;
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

function updateStudioChrome() {
  const isCamera = currentMode === "camera";
  cameraPanel.hidden = !isCamera;
  uploadPanel.hidden = currentMode !== "upload";
  urlPanel.hidden = currentMode !== "url";

  orbCameraIcon.hidden = !isCamera;
  orbSparkIcon.hidden = isCamera;

  if (isCamera) {
    studioNavTitle.textContent = "Live Camera AI";
    studioSubline.textContent = activeStream ? "Camera live — tap the orb to capture" : "Enable camera to capture live scenes";
    orbHint.textContent = activeStream ? "Tap orb to capture frame & caption" : "Enable camera, then tap orb";
    dockLeftBtn.setAttribute("aria-label", "Flip camera");
  } else if (currentMode === "upload") {
    studioNavTitle.textContent = "Vision Upload";
    studioSubline.textContent = "Go ahead, share an image…";
    orbHint.textContent = "Tap glowing orb to generate caption";
    dockLeftBtn.setAttribute("aria-label", "Switch to live camera");
  } else {
    studioNavTitle.textContent = "Search by URL";
    studioSubline.textContent = "Paste any public image link…";
    orbHint.textContent = "Tap glowing orb to fetch & caption";
    dockLeftBtn.setAttribute("aria-label", "Switch to upload");
  }
}

function openStudio(mode, { autoStartCamera = false } = {}) {
  currentMode = mode;
  if (mode !== "camera") {
    stopCamera();
  }
  hubView.hidden = true;
  studioView.hidden = false;
  hubBrand.hidden = true;
  backToHubBtn.hidden = false;
  studioNavTitle.hidden = false;

  clearError();
  updateStudioChrome();

  if (autoStartCamera && mode === "camera" && !activeStream) {
    startCamera();
  }
}

function openHub() {
  stopCamera();
  studioView.hidden = true;
  hubView.hidden = false;
  hubBrand.hidden = false;
  backToHubBtn.hidden = true;
  studioNavTitle.hidden = true;
  clearError();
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
    updateStudioChrome();
    statusAnnouncer.textContent = "Live camera ready. Press the capture orb to take a snapshot.";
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
  showPreviewFromFile(file, "Captured live camera frame");
  await submitCaptionForFile(file);
}

function setSelectedFile(file) {
  currentSelectedFile = file || null;
  if (file) {
    selectedFileName.textContent = `${file.name} (${formatBytes(file.size)})`;
    showPreviewFromFile(file);
  } else {
    selectedFileName.textContent = "No file selected";
    if (currentMode === "upload") {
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
  metaP.textContent = `${data.image.width}×${data.image.height} · ${data.timings.total_ms.toFixed(0)} ms`;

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
      // Ignore clipboard failures
    }
  });

  li.append(copyWrap, actionBtn);
  historyList.prepend(li);
}

function renderCaptionResult(data) {
  currentCaptionText = data.caption;
  captionOutput.textContent = data.caption;
  captionOutput.dataset.empty = "false";

  rawCaptionText.textContent = `raw: ${data.raw_caption}`;
  captionActions.hidden = false;
  copyBtn.textContent = "Copy";

  previewImg.alt = data.caption;
  previewMeta.textContent = `${data.image.width}×${data.image.height}px · ${data.image.format} · ${formatBytes(data.image.size_bytes)}`;
  previewFigure.hidden = false;

  metricPreprocess.textContent = `${data.timings.preprocess_ms.toFixed(0)}ms`;
  metricInference.textContent = `${data.timings.inference_ms.toFixed(0)}ms`;
  metricTotal.textContent = `${data.timings.total_ms.toFixed(0)}ms`;
  metricImage.textContent = `${data.image.width}×${data.image.height}`;
  telemetryPanel.hidden = false;

  statusAnnouncer.textContent = `Caption generated: ${data.caption}`;
  addHistoryItem(data, previewImg.getAttribute("src"));
}

async function sendCaptionPayload(payload) {
  primaryOrbBtn.disabled = true;
  clearBtn.disabled = true;
  progressContainer.hidden = false;
  waveSpeedBoost = 3.2;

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
    primaryOrbBtn.disabled = false;
    clearBtn.disabled = false;
    progressContainer.hidden = true;
    waveSpeedBoost = 1;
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

function initWaveVisualizer() {
  const ctx = waveCanvas.getContext("2d");
  if (!ctx) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let phase = 0;

  const strands = [
    { amp: 24, freq: 0.017, speed: 0.032, color: "rgba(114, 214, 248, 0.72)", offset: 0 },
    { amp: 19, freq: 0.022, speed: 0.024, color: "rgba(52, 211, 153, 0.62)", offset: 1.4 },
    { amp: 16, freq: 0.014, speed: 0.02, color: "rgba(250, 204, 21, 0.45)", offset: 2.8 },
    { amp: 21, freq: 0.026, speed: 0.028, color: "rgba(129, 140, 248, 0.48)", offset: 4.1 },
  ];

  function drawFrame() {
    const { width, height } = waveCanvas;
    ctx.clearRect(0, 0, width, height);
    const midY = height * 0.52;

    strands.forEach((strand, idx) => {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 4) {
        const envelope = Math.sin((x / width) * Math.PI);
        const y = midY + Math.sin(x * strand.freq + phase * (1 + idx * 0.15) + strand.offset) * strand.amp * envelope;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = strand.color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    });

    if (!reducedMotion.matches) {
      phase += 0.03 * waveSpeedBoost;
      requestAnimationFrame(drawFrame);
    }
  }

  drawFrame();
  reducedMotion.addEventListener("change", () => {
    if (!reducedMotion.matches) requestAnimationFrame(drawFrame);
  });
}

chooseCameraBtn.addEventListener("click", () => openStudio("camera", { autoStartCamera: true }));
chooseUploadBtn.addEventListener("click", () => openStudio("upload"));
chooseUrlBtn.addEventListener("click", () => openStudio("url"));
backToHubBtn.addEventListener("click", openHub);

startCameraBtn.addEventListener("click", startCamera);

dockLeftBtn.addEventListener("click", () => {
  if (currentMode === "camera") {
    facingMode = facingMode === "environment" ? "user" : "environment";
    startCamera();
  } else if (currentMode === "upload") {
    openStudio("camera", { autoStartCamera: true });
  } else {
    openStudio("upload");
  }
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
  if (currentMode === "url" && value) {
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
        openStudio("upload");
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
  modelStatusText.textContent = "Loading…";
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

  if (currentMode === "camera") {
    if (activeStream) {
      await captureAndCaption();
      return;
    }
    if (currentSelectedFile) {
      await submitCaptionForFile(currentSelectedFile);
      return;
    }
    await startCamera();
    return;
  }

  if (currentMode === "upload") {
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
  clearPreview();
  clearError();
  currentCaptionText = "";
  captionOutput.textContent = "I am ready to describe your image.";
  captionOutput.dataset.empty = "true";
  captionActions.hidden = true;
  telemetryPanel.hidden = true;
  updateStudioChrome();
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

initWaveVisualizer();
fetchConfig();
fetchHealth();
