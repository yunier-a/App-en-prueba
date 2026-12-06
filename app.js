// Cambia esta URL por la URL real de tu servicio desplegado en Render (sin barra final)
const API_BASE_URL = "https://app-nrq8.onrender.com";

const state = {
  currentFeed: "circle", // "circle" | "explore"
  activeCircleId: null,
  selectedFormat: "clip",
  selectedReplyFormat: "clip",
  replyingThreadId: null,
  circles: [],
  threads: [],
  isLoading: false,
};

const FORMAT_LABELS = {
  clip: "⚡ Clip Corto",
  gallery: "🖼️ Galería / Historia",
  long_video: "🎬 Video Largo",
};

// Referencias DOM
const circlesListEl = document.getElementById("circles-list");
const activeCircleHeaderEl = document.getElementById("active-circle-header");
const feedContainerEl = document.getElementById("feed-container");
const replyModalEl = document.getElementById("reply-modal");

// Helper para peticiones HTTP al backend
async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    let errorMessage = `Error HTTP ${response.status}`;
    try {
      const errData = await response.json();
      if (errData.error) errorMessage = errData.error;
    } catch (_) {
      // Ignorar si no viene JSON
    }
    throw new Error(errorMessage);
  }

  return response.json();
}

// Cargar círculos desde el backend
async function loadCircles() {
  const circles = await apiRequest("/api/circles");
  state.circles = circles;

  if (!state.activeCircleId && circles.length > 0) {
    state.activeCircleId = circles[0].id;
  }
}

// Cargar hilos según el feed activo ("circle" o "explore")
async function loadThreads() {
  state.isLoading = true;
  renderFeed();

  try {
    const params = new URLSearchParams({ feed: state.currentFeed });
    if (state.currentFeed === "circle" && state.activeCircleId) {
      params.set("circleId", state.activeCircleId);
    }

    const threads = await apiRequest(`/api/threads?${params.toString()}`);
    state.threads = threads;
  } catch (err) {
    console.error("Error cargando hilos:", err);
    feedContainerEl.innerHTML = `
      <div class="thread-card">
        <p class="thread-body">No se pudo conectar con el backend (${err.message}). Revisa la URL de Render o espera unos segundos si el servicio estaba dormido.</p>
      </div>
    `;
  } finally {
    state.isLoading = false;
    renderFeed();
  }
}

// Renderizar barra lateral de Círculos
function renderCircles() {
  circlesListEl.innerHTML = "";
  state.circles.forEach((circle) => {
    const btn = document.createElement("button");
    btn.className = `circle-item ${circle.id === state.activeCircleId ? "active" : ""}`;
    btn.innerHTML = `
      <strong>${circle.name}</strong>
      <small>${circle.description}</small>
    `;
    btn.onclick = async () => {
      state.activeCircleId = circle.id;
      state.currentFeed = "circle";
      updateTabUI();
      renderCircles();
      await loadThreads();
    };
    circlesListEl.appendChild(btn);
  });

  const activeCircle = state.circles.find((c) => c.id === state.activeCircleId);
  activeCircleHeaderEl.textContent =
    state.currentFeed === "circle"
      ? `Círculo activo: ${activeCircle ? activeCircle.name : ""}`
      : "Explorando hilos vivos de toda la red";
}

// Renderizar Feed
function renderFeed() {
  if (state.isLoading) {
    feedContainerEl.innerHTML = `
      <div class="thread-card">
        <p class="thread-body">Cargando hilos vivos desde el servidor...</p>
      </div>
    `;
    return;
  }

  feedContainerEl.innerHTML = "";

  if (!state.threads || state.threads.length === 0) {
    feedContainerEl.innerHTML = `
      <div class="thread-card">
        <p class="thread-body">Aún no hay hilos en este círculo. ¡Inicia el primero arriba con un clip, galería o video largo!</p>
      </div>
    `;
    return;
  }

  state.threads.forEach((thread) => {
    const circle = state.circles.find((c) => c.id === thread.circleId);
    const card = document.createElement("article");
    card.className = "thread-card";

    const posts = thread.posts || [];
    const evolutionHTML =
      posts.length > 0
        ? `
        <div class="thread-evolution">
          ${posts
            .map(
              (post) => `
              <div class="sub-post">
                <div class="sub-post-header">
                  <span><strong>${post.author}</strong> • ${FORMAT_LABELS[post.format] || post.format}</span>
                </div>
                <div>${post.body}</div>
              </div>
            `
            )
            .join("")}
        </div>
      `
        : "";

    const insightCount = thread.reactions?.insight ?? 0;
    const bookmarkCount = thread.reactions?.bookmark ?? 0;

    card.innerHTML = `
      <div class="thread-meta">
        <span><strong>${thread.author}</strong> en <em>${circle ? circle.name : "Comunidad"}</em></span>
        <span class="format-pill">${FORMAT_LABELS[thread.format] || thread.format}</span>
      </div>

      <h2 class="thread-title">${thread.title}</h2>
      <p class="thread-body">${thread.body}</p>

      <div class="media-preview ${thread.format}">
        ${thread.mediaLabel || ""}
      </div>

      ${evolutionHTML}

      <div class="thread-actions">
        <button class="action-btn" data-action="insight" data-id="${thread.id}">
          💡 Aporta valor (${insightCount})
        </button>
        <button class="action-btn" data-action="bookmark" data-id="${thread.id}">
          🔖 Guardar (${bookmarkCount})
        </button>
        <button class="action-btn" data-action="evolve" data-id="${thread.id}">
          🧵 Profundizar / Responder en hilo
        </button>
      </div>
    `;

    feedContainerEl.appendChild(card);
  });

  document.querySelectorAll(".action-btn").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      const thread = state.threads.find((t) => t.id === id);
      if (!thread) return;

      if (action === "insight" || action === "bookmark") {
        try {
          const updatedReactions = await apiRequest(`/api/threads/${id}/reactions`, {
            method: "POST",
            body: JSON.stringify({ type: action }),
          });
          thread.reactions = updatedReactions;
          renderFeed();
        } catch (err) {
          alert(`No se pudo registrar la reacción: ${err.message}`);
        }
      } else if (action === "evolve") {
        openReplyModal(thread);
      }
    };
  });
}

// Publicar nuevo Hilo Vivo en el backend
document.getElementById("btn-publish").onclick = async () => {
  const titleEl = document.getElementById("thread-title");
  const bodyEl = document.getElementById("thread-body");
  const mediaEl = document.getElementById("thread-media");

  const title = titleEl.value.trim();
  const body = bodyEl.value.trim();
  if (!title || !body) {
    alert("Escribe un título y una descripción para iniciar el hilo.");
    return;
  }

  if (!state.activeCircleId) {
    alert("Selecciona o crea un círculo primero.");
    return;
  }

  try {
    await apiRequest("/api/threads", {
      method: "POST",
      body: JSON.stringify({
        circleId: state.activeCircleId,
        author: "Tú",
        title,
        format: state.selectedFormat,
        body,
        mediaLabel: mediaEl.value.trim() || `${FORMAT_LABELS[state.selectedFormat]} • Contenido adjunto`,
      }),
    });

    titleEl.value = "";
    bodyEl.value = "";
    mediaEl.value = "";
    await loadThreads();
  } catch (err) {
    alert(`Error al publicar el hilo: ${err.message}`);
  }
};

// Selector de formato
document.querySelectorAll(".format-chip").forEach((chip) => {
  chip.onclick = () => {
    document.querySelectorAll(".format-chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.selectedFormat = chip.dataset.format;
  };
});

// Selector de pestañas Mi Círculo / Explorar
function updateTabUI() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.feed === state.currentFeed);
  });
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.onclick = async () => {
    state.currentFeed = btn.dataset.feed;
    updateTabUI();
    renderCircles();
    await loadThreads();
  };
});

// Crear nuevo Círculo en el backend
document.getElementById("btn-new-circle").onclick = async () => {
  const name = prompt("Nombre del nuevo Círculo comunitario:");
  if (!name || !name.trim()) return;
  const description = prompt("Descripción breve del círculo:") || "Espacio comunitario";

  try {
    const created = await apiRequest("/api/circles", {
      method: "POST",
      body: JSON.stringify({
        name: name.trim(),
        description: description.trim(),
      }),
    });

    state.activeCircleId = created.id;
    state.currentFeed = "circle";
    updateTabUI();
    await loadCircles();
    renderCircles();
    await loadThreads();
  } catch (err) {
    alert(`Error al crear el círculo: ${err.message}`);
  }
};

// Modal para continuar / evolucionar un hilo
function openReplyModal(thread) {
  state.replyingThreadId = thread.id;
  document.getElementById("modal-thread-title").textContent = `Evolucionar: "${thread.title}"`;
  document.getElementById("reply-body").value = "";
  replyModalEl.classList.remove("hidden");
}

document.getElementById("btn-close-modal").onclick = () => {
  replyModalEl.classList.add("hidden");
};

document.querySelectorAll(".reply-format-chip").forEach((chip) => {
  chip.onclick = () => {
    document.querySelectorAll(".reply-format-chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.selectedReplyFormat = chip.dataset.format;
  };
});

document.getElementById("btn-submit-reply").onclick = async () => {
  const body = document.getElementById("reply-body").value.trim();
  if (!body || !state.replyingThreadId) return;

  try {
    await apiRequest(`/api/threads/${state.replyingThreadId}/posts`, {
      method: "POST",
      body: JSON.stringify({
        author: "Tú",
        format: state.selectedReplyFormat,
        body,
      }),
    });

    replyModalEl.classList.add("hidden");
    await loadThreads();
  } catch (err) {
    alert(`Error al añadir al hilo: ${err.message}`);
  }
};

// Inicialización
async function init() {
  try {
    await loadCircles();
    renderCircles();
    await loadThreads();
  } catch (err) {
    console.error("Error inicializando app:", err);
    activeCircleHeaderEl.textContent = "Sin conexión con el backend";
    feedContainerEl.innerHTML = `
      <div class="thread-card">
        <p class="thread-body">Revisa que <code>API_BASE_URL</code> apunte a tu URL de Render y que <code>/health</code> responda correctamente.</p>
      </div>
    `;
  }
}

init();
