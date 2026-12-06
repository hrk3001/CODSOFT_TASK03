const homeView = document.getElementById("home-view");
const cameraView = document.getElementById("camera-view");
const chatView = document.getElementById("chat-view");
const optionsView = document.getElementById("options-view");

const navTabs = document.querySelectorAll(".nav-tab");
const statusAnnouncer = document.getElementById("status-announcer");

const modelStatusPill = document.getElementById("model-status-pill");
const modelStatusText = document.getElementById("model-status-text");
const warmupBtn = document.getElementById("warmup-btn");

const heroCameraBtn = document.getElementById("hero-camera-btn");
const cardCameraBtn = document.getElementById("card-camera-btn");
const cardUploadBtn = document.getElementById("card-upload-btn");

const historyEmpty = document.getElementById("history-empty");
const historyList = document.getElementById("history-list");
const clearHistoryBtn = document.getElementById("clear-history-btn");

const cameraBackBtn = document.getElementById("camera-back-btn");
const cameraOptionsBtn = document.getElementById("camera-options-btn");
const cameraIdle = document.getElementById("camera-idle");
const cameraActive = document.getElementById("camera-active");
const cameraVideo = document.getElementById("camera-video");
const cameraCanvas = document.getElementById("camera-canvas");
const cameraError = document.getElementById("camera-error");
const cameraToChatBtn = document.getElementById("camera-to-chat-btn");
const cameraOrbBtn = document.getElementById("camera-orb-btn");
const cameraFlipBtn = document.getElementById("camera-flip-btn");

const chatBackBtn = document.getElementById("chat-back-btn");
const chatOptionsBtn = document.getElementById("chat-options-btn");
const chatThread = document.getElementById("chat-thread");
const chatEmptyState = document.getElementById("chat-empty-state");
const chatProgress = document.getElementById("chat-progress");
const formError = document.getElementById("form-error");

const captionForm = document.getElementById("caption-form");
const fileInput = document.getElementById("image-file");
const selectedAttachment = document.getElementById("selected-attachment");
const selectedFileName = document.getElementById("selected-file-name");
const removeFileBtn = document.getElementById("remove-file-btn");
const dropzone = document.getElementById("dropzone");
const attachBtn = document.getElementById("attach-btn");
const composerInput = document.getElementById("composer-input");
const composerCameraBtn = document.getElementById("composer-camera-btn");
const sendBtn = document.getElementById("send-btn");

const optionsBackBtn = document.getElementById("options-back-btn");
const promptInput = document.getElementById("prompt-input");
const numBeamsInput = document.getElementById("num-beams");
const beamsValue = document.getElementById("beams-value");
const maxLengthInput = document.getElementById("max-length");
const maxLengthValue = document.getElementById("max-length-value");

let activeTab = "home";
let previousTab = "home";
let currentSelectedFile = null;
let activeStream = null;
let facingMode = "environment";

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function showError(targetEl, message) {
  targetEl.textContent = message;
  targetEl.hidden = false;
}

function clearErrors() {
  formError.textContent = "";
  formError.hidden = true;
  cameraError.textContent = "";
  cameraError.hidden = true;
}

function stopCamera() {
  if (activeStream) {
    activeStream.getTracks().forEach((track) => track.stop());
    activeStream = null;
  }
  cameraVideo.srcObject = null;
  cameraActive.hidden = true;
  cameraIdle.hidden = false;
  delete cameraOrbBtn.dataset.live;
}

function switchTab(tabName, { autoStartCamera = false } = {}) {
  if (tabName !== "options") {
    previousTab = activeTab === "options" ? previousTab : activeTab;
  }
  activeTab = tabName;

  if (tabName !== "camera") {
    stopCamera();
  }

  homeView.hidden = tabName !== "home";
  cameraView.hidden = tabName !== "camera";
  chatView.hidden = tabName !== "chat";
  optionsView.hidden = tabName !== "options";

  navTabs.forEach((btn) => {
    if (btn.dataset.tab === tabName) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });

  clearErrors();
  if (autoStartCamera && tabName === "camera") {
    startCamera();
  }
}

async function startCamera() {
  clearErrors();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showError(cameraError, "Live camera capture is not supported in this browser.");
    return;
  }

  stopCamera();
  cameraOrbBtn.disabled = true;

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
    cameraOrbBtn.dataset.live = "true";
    statusAnnouncer.textContent = "Camera stream active. Tap the center orb to capture and caption.";
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Permission denied or camera unavailable.";
    showError(cameraError, `Could not access camera: ${msg}`);
  } finally {
    cameraOrbBtn.disabled = false;
  }
}

async function captureCameraFrame() {
  if (!activeStream || !cameraVideo.videoWidth || !cameraVideo.videoHeight) {
    showError(cameraError, "Camera stream is not ready yet.");
    return;
  }

  cameraCanvas.width = cameraVideo.videoWidth;
  cameraCanvas.height = cameraVideo.videoHeight;
  const ctx = cameraCanvas.getContext("2d");
  if (!ctx) {
    showError(cameraError, "Could not capture image frame.");
    return;
  }

  ctx.drawImage(cameraVideo, 0, 0, cameraCanvas.width, cameraCanvas.height);
  const blob = await new Promise((resolve) => cameraCanvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) {
    showError(cameraError, "Failed to encode captured frame.");
    return;
  }

  const file = new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" });
  const previewUrl = URL.createObjectURL(file);
  const prompt = promptInput.value.trim();
  const userText = prompt ? `Describe live camera frame (prompt: "${prompt}")` : "Describe this live camera snapshot";

  switchTab("chat");
  await runCaptionRequest({ file, previewUrl, userText, prompt });
}

function setAttachment(file) {
  currentSelectedFile = file || null;
  if (file) {
    selectedFileName.textContent = `${file.name} (${formatBytes(file.size)})`;
    selectedAttachment.hidden = false;
  } else {
    selectedFileName.textContent = "";
    selectedAttachment.hidden = true;
    fileInput.value = "";
  }
  clearErrors();
}

function appendUserBubble(text) {
  chatEmptyState.hidden = true;
  const bubble = document.createElement("div");
  bubble.className = "user-bubble";
  bubble.textContent = text;
  chatThread.appendChild(bubble);
  chatThread.scrollTop = chatThread.scrollHeight;
}

function appendBotCard(data, previewSrc) {
  chatEmptyState.hidden = true;

  const card = document.createElement("article");
  card.className = "bot-card";

  if (previewSrc) {
    const img = document.createElement("img");
    img.className = "bot-card-img";
    img.src = previewSrc;
    img.alt = data.caption;
    card.appendChild(img);
  }

  const captionP = document.createElement("p");
  captionP.className = "bot-card-caption";
  captionP.textContent = data.caption;

  const metaP = document.createElement("p");
  metaP.className = "bot-card-meta";
  metaP.textContent = `${data.image.width}×${data.image.height} · ${data.timings.total_ms.toFixed(0)}ms · ${data.architecture.device.toUpperCase()} · beams=${data.parameters.num_beams}`;

  const actions = document.createElement("div");
  actions.className = "bot-actions";

  const copyAction = document.createElement("button");
  copyAction.type = "button";
  copyAction.className = "bot-action-btn";
  copyAction.setAttribute("aria-label", "Copy caption");
  copyAction.title = "Copy caption";
  copyAction.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
  copyAction.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(data.caption);
      statusAnnouncer.textContent = "Caption copied to clipboard.";
    } catch {
      // Ignore clipboard restriction
    }
  });

  actions.appendChild(copyAction);
  card.append(captionP, metaP, actions);
  chatThread.appendChild(card);
  chatThread.scrollTop = chatThread.scrollHeight;
}

function addHistoryEntry(data, previewSrc) {
  historyEmpty.hidden = true;
  historyList.hidden = false;
  clearHistoryBtn.hidden = false;

  const li = document.createElement("li");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "history-row";

  if (previewSrc) {
    const thumb = document.createElement("img");
    thumb.className = "history-thumb";
    thumb.src = previewSrc;
    thumb.alt = "";
    btn.appendChild(thumb);
  }

  const label = document.createElement("p");
  label.className = "history-caption";
  label.textContent = data.caption;

  const arrow = document.createElement("span");
  arrow.className = "history-arrow";
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "→";

  btn.append(label, arrow);
  btn.addEventListener("click", () => {
    switchTab("chat");
  });

  li.appendChild(btn);
  historyList.prepend(li);
}

async function runCaptionRequest({ file = null, imageUrl = null, previewUrl = null, userText, prompt = "" }) {
  clearErrors();
  appendUserBubble(userText);

  const payload = new FormData();
  if (file) {
    payload.append("file", file);
  } else if (imageUrl) {
    payload.append("image_url", imageUrl);
  }
  if (prompt) {
    payload.append("prompt", prompt);
  }
  payload.append("num_beams", numBeamsInput.value);
  payload.append("max_length", maxLengthInput.value);

  sendBtn.disabled = true;
  attachBtn.disabled = true;
  chatProgress.hidden = false;

  try {
    const response = await fetch("/api/caption", {
      method: "POST",
      body: payload,
    });
    const body = await response.json();
    if (!response.ok) {
      throw new Error(body.detail || `HTTP ${response.status}`);
    }
    const imgSrc = previewUrl || imageUrl;
    appendBotCard(body, imgSrc);
    addHistoryEntry(body, imgSrc);
    statusAnnouncer.textContent = `Caption generated: ${body.caption}`;
    fetchHealth();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Caption generation failed.";
    showError(formError, message);
  } finally {
    sendBtn.disabled = false;
    attachBtn.disabled = false;
    chatProgress.hidden = true;
  }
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
    // Keep defaults
  }
}

navTabs.forEach((tab) => {
  tab.addEventListener("click", () => switchTab(tab.dataset.tab));
});

heroCameraBtn.addEventListener("click", () => switchTab("camera", { autoStartCamera: true }));
cardCameraBtn.addEventListener("click", () => switchTab("camera", { autoStartCamera: true }));
cardUploadBtn.addEventListener("click", () => {
  switchTab("chat");
  composerInput.focus();
});

cameraBackBtn.addEventListener("click", () => switchTab("home"));
chatBackBtn.addEventListener("click", () => switchTab("home"));
cameraOptionsBtn.addEventListener("click", () => switchTab("options"));
chatOptionsBtn.addEventListener("click", () => switchTab("options"));
optionsBackBtn.addEventListener("click", () => switchTab(previousTab || "home"));
cameraToChatBtn.addEventListener("click", () => switchTab("chat"));
composerCameraBtn.addEventListener("click", () => switchTab("camera", { autoStartCamera: true }));

cameraOrbBtn.addEventListener("click", () => {
  if (activeStream) {
    captureCameraFrame();
  } else {
    startCamera();
  }
});

cameraFlipBtn.addEventListener("click", () => {
  if (!activeStream) {
    startCamera();
    return;
  }
  facingMode = facingMode === "environment" ? "user" : "environment";
  startCamera();
});

attachBtn.addEventListener("click", () => fileInput.click());
removeFileBtn.addEventListener("click", () => setAttachment(null));

fileInput.addEventListener("change", () => {
  const file = fileInput.files && fileInput.files[0];
  if (file) {
    setAttachment(file);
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
    setAttachment(file);
  }
});

document.addEventListener("paste", (event) => {
  const items = event.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const pasted = item.getAsFile();
      if (pasted) {
        switchTab("chat");
        setAttachment(pasted);
        break;
      }
    }
  }
});

numBeamsInput.addEventListener("input", () => {
  beamsValue.textContent = numBeamsInput.value;
});

maxLengthInput.addEventListener("input", () => {
  maxLengthValue.textContent = maxLengthInput.value;
});

warmupBtn.addEventListener("click", async () => {
  warmupBtn.disabled = true;
  modelStatusText.textContent = "Loading…";
  try {
    const res = await fetch("/api/warmup", { method: "POST" });
    if (!res.ok) throw new Error("Model load failed");
    const data = await res.json();
    updateHealthDisplay(data);
    statusAnnouncer.textContent = "BLIP model loaded and ready.";
  } catch (err) {
    showError(formError, err instanceof Error ? err.message : "Failed to load model.");
    warmupBtn.disabled = false;
  }
});

captionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearErrors();

  const text = composerInput.value.trim();
  const looksLikeUrl = /^https?:\/\/\S+$/i.test(text);

  if (currentSelectedFile) {
    const fileToSend = currentSelectedFile;
    const previewUrl = URL.createObjectURL(fileToSend);
    const effectivePrompt = !looksLikeUrl && text ? text : promptInput.value.trim();
    const userLabel = effectivePrompt ? `${effectivePrompt} (${fileToSend.name})` : `Describe ${fileToSend.name}`;

    setAttachment(null);
    if (!looksLikeUrl) composerInput.value = "";
    await runCaptionRequest({
      file: fileToSend,
      previewUrl,
      userText: userLabel,
      prompt: effectivePrompt,
    });
    return;
  }

  if (looksLikeUrl) {
    const effectivePrompt = promptInput.value.trim();
    composerInput.value = "";
    await runCaptionRequest({
      imageUrl: text,
      previewUrl: text,
      userText: effectivePrompt ? `${effectivePrompt} · ${text}` : text,
      prompt: effectivePrompt,
    });
    return;
  }

  showError(formError, "Attach an image, press Ctrl+V to paste one, or enter a public http(s) image URL.");
  composerInput.focus();
});

clearHistoryBtn.addEventListener("click", () => {
  historyList.replaceChildren();
  historyList.hidden = true;
  clearHistoryBtn.hidden = true;
  historyEmpty.hidden = false;
});

fetchConfig();
fetchHealth();
