import { projectCategory } from "./project-category.js";
import { appearanceEditor } from "./effects.js";
let readAppearance;
import { editHomepage } from "./homepage-editor.js";
let homepageEditor;

const state = {
  token: sessionStorage.getItem("portfolio-admin-token") || "",
  site: null,
  projects: [],
  analytics: null,
  analyticsRange: { preset: "7d", from: "", to: "" },
  analyticsLoading: false,
  selectedSlug: null,
  draggingSlug: null,
  isReordering: false
};
const profilePhotoCrop = {
  image: null,
  zoom: 1,
  x: 0,
  y: 0,
  generation: 0,
  pointerId: null,
  pointerX: 0,
  pointerY: 0
};

function linesToArray(value) {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

function arrayToLines(items) {
  return (items || []).join("\n");
}

let feedbackTimer;

function setStatus(message, isError = false) {
  const status = document.getElementById("admin-status");
  if (!status) {
    return;
  }

  const feedback = document.querySelector(".studio-feedback");
  clearTimeout(feedbackTimer);
  feedback.hidden = status.getBoundingClientRect().bottom > 0;
  feedback.textContent = message;
  feedback.dataset.error = String(isError);
  feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 6000);
  status.textContent = message;
  status.dataset.error = isError ? "true" : "false";
}

// Auth modes reported by the API. The token field only appears when a token can
// actually be used, so an Access-only deployment never asks for one.
const TOKEN_MODES = new Set(["token", "token+access"]);

function setAdminCopy(text) {
  const copy = document.getElementById("admin-copy");
  if (copy) {
    copy.textContent = text;
  }
}

function setTokenRowVisible(visible) {
  const row = document.getElementById("admin-token-row");
  if (row) {
    row.hidden = !visible;
  }
}

function applyAuthMode(mode) {
  setTokenRowVisible(TOKEN_MODES.has(mode));

  if (mode === "access") {
    setAdminCopy("Sign in with Google through Cloudflare Access. No admin token is needed.");
    return;
  }
  if (mode === "token+access") {
    setAdminCopy("Sign in with Google through Cloudflare Access, or paste a token for local/CLI use.");
    return;
  }
  if (mode === "token") {
    setAdminCopy("Paste the ADMIN_TOKEN configured for this environment.");
    return;
  }
  if (mode === "access-incomplete") {
    setAdminCopy("Cloudflare Access is only half configured, so admin requests are refused.");
    return;
  }
  if (mode === "unconfigured") {
    setAdminCopy("No admin credential is configured for this environment yet.");
  }
}

/** Turn the server's verification reason into the exact setting to fix. */
function accessHint(detail) {
  const reason = String(detail || "").toLowerCase();

  if (reason.includes("audience")) {
    const observed = /token audience:\s*([0-9a-f,\s]+)/i.exec(String(detail || ""));
    return observed
      ? `Access rejected the token audience. Set ACCESS_AUD to: ${observed[1].trim()}`
      : "Access rejected the token audience. ACCESS_AUD must be the AUD tag of the application that covers /api/admin/*.";
  }
  if (reason.includes("email")) {
    return "The signed-in Google account is not the allowed admin. ADMIN_EMAIL must match it exactly.";
  }
  if (reason.includes("issuer") || reason.includes("team")) {
    return "ACCESS_TEAM_DOMAIN does not match the Access team that issued this token.";
  }
  if (reason.includes("expired")) {
    return "Your Access session expired. Reload the page to sign in again.";
  }
  if (reason.includes("missing") || reason.includes("credentials")) {
    return "No Cloudflare Access token reached the API. Add /api/admin/* to the Access application so the JWT is attached to these requests.";
  }
  if (reason.includes("signature") || reason.includes("malformed") || reason.includes("key")) {
    return "The Access token could not be verified against the team's signing keys.";
  }

  return "Cloudflare Access did not authorize this session.";
}

function applyAuthFailure(error) {
  const payload = error?.payload || null;
  const mode = payload?.mode || "";

  if (mode) {
    applyAuthMode(mode);
  }

  if (error?.status === 503) {
    setStatus(payload?.detail || error.message, true);
    return;
  }

  if (mode === "access") {
    setStatus(accessHint(payload?.detail), true);
    return;
  }

  setStatus(error?.message || "Unauthorized", true);
}

function markConnected() {
  setTokenRowVisible(false);
  document.querySelector(".studio-nav").hidden = false;
  document.querySelector(".admin-layout").hidden = false;
  document.getElementById("admin-copy").hidden = true;
}

function sortedProjects(projects = state.projects) {
  return [...projects].sort((a, b) => {
    const orderA = Number.isFinite(Number(a.sortOrder)) ? Number(a.sortOrder) : 0;
    const orderB = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 0;
    return orderA - orderB;
  });
}

function normalizeProjectOrder(projects) {
  return projects.map((project, index) => ({
    ...project,
    sortOrder: index + 1
  }));
}

function formatCount(value) {
  return new Intl.NumberFormat("en-US").format(Number(value || 0));
}

function projectViewCount(slug) {
  const project = state.analytics?.selected?.projects?.find((item) => item.slug === slug);
  return project?.count || 0;
}

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (state.token) {
    headers.set("x-admin-token", state.token);
  } else {
    headers.delete("x-admin-token");
  }

  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (!isFormData && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const response = await fetch(path, { ...options, headers });
  const contentType = response.headers.get("content-type") || "";
  let payload = null;

  if (contentType.includes("application/json")) {
    payload = await response.json().catch(() => ({}));
  }

  if (!response.ok) {
    if (response.status === 503 && payload?.error === "Admin is not configured") {
      const error = new Error(
        "Admin editing is not configured yet. Enable Cloudflare Access for admin routes or set ADMIN_TOKEN for local/CLI use."
      );
      error.status = response.status;
      error.payload = payload;
      throw error;
    }

    if (payload) {
      const message = [payload.error, payload.detail].filter(Boolean).join(": ");
      const error = new Error(message || `Request failed with ${response.status}`);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }

    const text = await response.text().catch(() => "");
    throw new Error(
      text.includes("<!DOCTYPE")
        ? `Request failed with ${response.status}. API route returned HTML instead of JSON.`
        : `Request failed with ${response.status}`
    );
  }

  if (!contentType.includes("application/json")) {
    const text = await response.text().catch(() => "");
    throw new Error(
      text.includes("<!DOCTYPE")
        ? "API route returned HTML instead of JSON. Check Pages Functions routing."
        : "API route did not return JSON."
    );
  }

  return payload;
}

function renderProjectList() {
  const list = document.getElementById("project-list");
  if (!list) {
    return;
  }

  list.innerHTML = state.projects
    .map((project, index) => `
      <article
        class="admin-project-item${project.slug === state.selectedSlug ? " is-active" : ""}${project.slug === state.draggingSlug ? " is-dragging" : ""}"
        data-slug="${escapeHtml(project.slug)}"
        draggable="true"
      >
        <button class="admin-project-main" type="button" data-select-slug="${escapeHtml(project.slug)}">
          <strong>${escapeHtml(project.title)}</strong>
          <span> #${index + 1} · ${projectCategory(project) === "company" ? "Company" : "Hobby"}${project.featured ? "" : " · Not featured"} · ${formatCount(projectViewCount(project.slug))} views</span>
        </button>
        <div class="admin-project-actions" aria-label="Reorder ${escapeHtml(project.title)}">
          <button
            class="admin-project-move"
            type="button"
            data-move-slug="${escapeHtml(project.slug)}"
            data-direction="-1"
            ${index === 0 || state.isReordering ? "disabled" : ""}
          aria-label="Move ${escapeHtml(project.title)} up">↑</button>
          <button
            class="admin-project-move"
            type="button"
            data-move-slug="${escapeHtml(project.slug)}"
            data-direction="1"
            ${index === state.projects.length - 1 || state.isReordering ? "disabled" : ""}
          aria-label="Move ${escapeHtml(project.title)} down">↓</button>
        </div>
      </article>
    `)
    .join("");

  list.querySelectorAll("[data-select-slug]").forEach((button) => {
    button.addEventListener("click", () => {
      selectProject(button.dataset.selectSlug);
      document.getElementById("projects").scrollIntoView({ block: "start" });
    });
  });

  list.querySelectorAll("[data-move-slug]").forEach((button) => {
    button.addEventListener("click", async () => {
      await moveProject(button.dataset.moveSlug, Number(button.dataset.direction));
    });
  });

  list.querySelectorAll("[draggable='true']").forEach((item) => {
    item.addEventListener("dragstart", (event) => {
      state.draggingSlug = item.dataset.slug;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", item.dataset.slug);
      item.classList.add("is-dragging");
    });

    item.addEventListener("dragover", (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      item.classList.add("is-drop-target");
    });

    item.addEventListener("dragleave", () => {
      item.classList.remove("is-drop-target");
    });

    item.addEventListener("drop", async (event) => {
      event.preventDefault();
      item.classList.remove("is-drop-target");

      const sourceSlug = event.dataTransfer.getData("text/plain") || state.draggingSlug;
      const targetSlug = item.dataset.slug;
      const rect = item.getBoundingClientRect();
      const placement = event.clientY > rect.top + rect.height / 2 ? "after" : "before";

      await moveProjectTo(sourceSlug, targetSlug, placement);
    });

    item.addEventListener("dragend", () => {
      state.draggingSlug = null;
      renderProjectList();
    });
  });
}

function formatDay(day) {
  const value = String(day || "");
  if (!value) {
    return "";
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  // A day key is already a calendar date, so it is formatted in UTC; formatting
  // it in the browser's zone would shift it a day back west of UTC.
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });
}

function formatRangeLabel(range) {
  if (!range?.from || !range?.to) {
    return "Selected range";
  }

  if (range.from === range.to) {
    return formatDay(range.from);
  }

  const days = Number(range.days) || 0;
  return `${formatDay(range.from)} - ${formatDay(range.to)} (${days} day${days === 1 ? "" : "s"})`;
}

function analyticsStat(label, value) {
  const display = value === null || value === undefined ? "&mdash;" : formatCount(value);
  return `
    <article class="analytics-stat">
      <span>${escapeHtml(label)}</span>
      <strong>${display}</strong>
    </article>
  `;
}

function renderRangeControls() {
  const preset = state.analyticsRange.preset;

  document.querySelectorAll("[data-analytics-range]").forEach((button) => {
    const active = button.dataset.analyticsRange === preset;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
    button.disabled = state.analyticsLoading;
  });

  const form = document.getElementById("analytics-custom");
  if (!form) {
    return;
  }

  form.hidden = preset !== "custom";

  const today = state.analytics?.today || "";
  [
    [document.getElementById("analytics-from"), state.analyticsRange.from],
    [document.getElementById("analytics-to"), state.analyticsRange.to]
  ].forEach(([input, value]) => {
    if (!input) {
      return;
    }
    if (today) {
      input.max = today;
    }
    input.disabled = state.analyticsLoading;
    // Do not overwrite what the user is currently typing.
    if (document.activeElement !== input) {
      input.value = value || "";
    }
  });
}

function renderDailyChart(daily = []) {
  const chart = document.getElementById("analytics-chart");
  const axis = document.getElementById("analytics-axis");
  if (!chart) {
    return;
  }

  if (daily.length === 0) {
    chart.innerHTML = "";
    if (axis) {
      axis.innerHTML = "";
    }
    return;
  }

  const peak = Math.max(1, ...daily.map((entry) => entry.totalViews));

  chart.innerHTML = daily
    .map((entry) => {
      const ratio = Math.round((entry.totalViews / peak) * 100);
      return `
        <div class="analytics-bar" title="${escapeHtml(entry.day)} &middot; ${formatCount(entry.totalViews)} views" data-height="${ratio}">
          <span class="analytics-bar-fill"></span>
        </div>
      `;
    })
    .join("");

  // Heights are applied through the CSSOM. The site CSP has no 'unsafe-inline'
  // for styles, so a `style="height:..."` attribute in the markup is dropped.
  chart.querySelectorAll(".analytics-bar").forEach((bar) => {
    const fill = bar.firstElementChild;
    if (!fill) {
      return;
    }
    const ratio = Number(bar.dataset.height) || 0;
    fill.style.height = `${ratio === 0 ? 2 : Math.max(4, ratio)}%`;
  });

  if (axis) {
    const first = daily[0].day;
    const last = daily[daily.length - 1].day;
    const middle = daily[Math.floor((daily.length - 1) / 2)].day;
    axis.innerHTML =
      first === last
        ? `<span>${escapeHtml(formatDay(first))}</span>`
        : `<span>${escapeHtml(formatDay(first))}</span><span>${escapeHtml(formatDay(middle))}</span><span>${escapeHtml(formatDay(last))}</span>`;
  }
}

function renderDailyTable(daily = []) {
  const container = document.getElementById("analytics-days");
  if (!container) {
    return;
  }

  if (daily.length === 0) {
    container.innerHTML = `<p class="analytics-empty">No daily data in this range.</p>`;
    return;
  }

  container.innerHTML = `
    <div class="analytics-days-head">
      <span>Day</span><span>Homepage</span><span>Projects</span><span>Total</span>
    </div>
    ${[...daily]
      .reverse()
      .map(
        (entry) => `
      <div class="analytics-days-row">
        <span>${escapeHtml(formatDay(entry.day))}</span>
        <span>${formatCount(entry.siteViews)}</span>
        <span>${formatCount(entry.projectViews)}</span>
        <b>${formatCount(entry.totalViews)}</b>
      </div>
    `
      )
      .join("")}
  `;
}

function renderProjectAnalytics(data) {
  const container = document.getElementById("analytics-projects");
  if (!container) {
    return;
  }

  const projects = data?.allTime?.projects || [];
  if (projects.length === 0) {
    container.innerHTML = `<p class="analytics-empty">No published projects yet.</p>`;
    return;
  }

  const rangeCounts = new Map(
    (data?.selected?.projects || []).map((project) => [project.slug, project.count])
  );

  container.innerHTML = `
    <div class="analytics-projects-head">
      <span>Project</span><span>In range</span><span>All time</span>
    </div>
    ${projects
      .map(
        (project) => `
      <article class="analytics-project-row">
        <div>
          <strong>${escapeHtml(project.title)}</strong>
          <span>${escapeHtml(project.slug)}</span>
        </div>
        <b>${formatCount(rangeCounts.get(project.slug) || 0)}</b>
        <b class="analytics-alltime-value">${formatCount(project.count)}</b>
      </article>
    `
      )
      .join("")}
  `;
}

function renderAnalytics() {
  const summary = document.getElementById("analytics-summary");
  const rangeSummary = document.getElementById("analytics-range-summary");
  if (!summary || !rangeSummary) {
    return;
  }

  const data = state.analytics;
  const allTime = data?.allTime || {};
  const selected = data?.selected || {};

  summary.innerHTML =
    analyticsStat("Homepage views", data ? allTime.siteViews : null) +
    analyticsStat("Project views", data ? allTime.projectViews : null) +
    analyticsStat("Total views", data ? allTime.totalViews : null);

  rangeSummary.innerHTML =
    analyticsStat("Homepage views", data ? selected.siteViews : null) +
    analyticsStat("Project views", data ? selected.projectViews : null) +
    analyticsStat("Total views", data ? selected.totalViews : null);

  const rangeLabel = document.getElementById("analytics-range-label");
  if (rangeLabel) {
    rangeLabel.textContent = formatRangeLabel(data?.range);
  }

  const note = document.getElementById("analytics-note");

  if (!data) {
    renderDailyChart([]);
    const days = document.getElementById("analytics-days");
    if (days) {
      days.innerHTML = "";
    }
    const projects = document.getElementById("analytics-projects");
    if (projects) {
      projects.innerHTML = "";
    }
    if (note) {
      note.textContent = "";
      note.hidden = true;
    }
    return;
  }

  renderDailyChart(data.daily || []);
  renderDailyTable(data.daily || []);
  renderProjectAnalytics(data);

  if (note) {
    note.hidden = false;
    note.textContent = data.firstTrackedDay
      ? `Daily history starts ${formatDay(data.firstTrackedDay)} (${data.timeZone?.label || "local time"}). Visits before that date only count in the all-time totals.`
      : "No daily history recorded yet. Visits are counted per day from now on.";
  }
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;"
  })[character]);
}

function currentProject() {
  return state.projects.find((project) => project.slug === state.selectedSlug) || null;
}

function fillProjectForm(project) {
  const entry = project || {
    slug: "",
    title: "",
    kicker: "",
    summary: "",
    description: "",
    featured: true,
    sortOrder: state.projects.length + 1,
    mediaType: "image",
    mediaSrc: "",
    demoUrl: "",
    placeholder: "",
    coverImageKey: "",
    tags: [],
    stack: [],
    responsibilities: [],
    systemFlow: [],
    takeawayTitle: "",
    takeawayBody: ""
  };

  document.getElementById("delete-project").hidden = !project;
  document.getElementById("editor-title").textContent = entry.title || "New project";
  document.getElementById("project-slug").value = entry.slug || "";
  document.getElementById("project-title-field").value = entry.title || "";
  document.getElementById("project-kicker-field").value = entry.kicker || "";
  document.getElementById("project-summary").value = entry.summary || "";
  document.getElementById("project-description-field").value = entry.description || "";
  document.getElementById("project-category").value = projectCategory(entry);
  document.getElementById("project-featured").value = String(entry.featured !== false);
  document.getElementById("project-sort-order").value = entry.sortOrder ?? 0;
  document.getElementById("project-media-type").value = entry.mediaType || "placeholder";
  document.getElementById("project-media-src").value = entry.mediaSrc || "";
  document.getElementById("project-demo-url").value = entry.demoUrl || "";
  document.getElementById("project-placeholder").value = entry.placeholder || "";
  document.getElementById("project-cover-image-key").value = entry.coverImageKey || "";
  document.getElementById("project-tags").value = arrayToLines(entry.tags);
  document.getElementById("project-stack-field").value = arrayToLines(entry.stack);
  document.getElementById("project-responsibilities-field").value = arrayToLines(entry.responsibilities);
  document.getElementById("project-system-flow-field").value = arrayToLines(entry.systemFlow);
  document.getElementById("project-takeaway-title-field").value = entry.takeawayTitle || "";
  document.getElementById("project-takeaway-body-field").value = entry.takeawayBody || "";
}

function selectProject(slug) {
  state.selectedSlug = slug;
  renderProjectList();
  fillProjectForm(currentProject());
}

function syncSelectedSortOrder() {
  const project = currentProject();
  const input = document.getElementById("project-sort-order");
  if (project && input) {
    input.value = project.sortOrder ?? 0;
  }
}

async function saveProjectOrder(nextProjects) {
  if (state.isReordering) {
    return;
  }

  const previousProjects = state.projects;
  const orderedProjects = normalizeProjectOrder(nextProjects);

  state.isReordering = true;
  state.projects = orderedProjects;
  renderProjectList();
  syncSelectedSortOrder();
  setStatus("Saving project order...");

  try {
    const payload = await api("/api/admin/projects/reorder", {
      method: "POST",
      body: JSON.stringify({
        slugs: orderedProjects.map((project) => project.slug)
      })
    });

    state.projects = sortedProjects(payload.projects || orderedProjects);
    setStatus("Project order saved.");
  } catch (error) {
    state.projects = previousProjects;
    setStatus(error.message, true);
  } finally {
    state.isReordering = false;
    state.draggingSlug = null;
    renderProjectList();
    syncSelectedSortOrder();
  }
}

async function moveProject(slug, direction) {
  const currentIndex = state.projects.findIndex((project) => project.slug === slug);
  const nextIndex = currentIndex + direction;

  if (currentIndex < 0 || nextIndex < 0 || nextIndex >= state.projects.length) {
    return;
  }

  const nextProjects = [...state.projects];
  [nextProjects[currentIndex], nextProjects[nextIndex]] = [
    nextProjects[nextIndex],
    nextProjects[currentIndex]
  ];

  await saveProjectOrder(nextProjects);
}

async function moveProjectTo(sourceSlug, targetSlug, placement) {
  if (!sourceSlug || !targetSlug || sourceSlug === targetSlug) {
    return;
  }

  const nextProjects = [...state.projects];
  const sourceIndex = nextProjects.findIndex((project) => project.slug === sourceSlug);
  const targetIndex = nextProjects.findIndex((project) => project.slug === targetSlug);

  if (sourceIndex < 0 || targetIndex < 0) {
    return;
  }

  const [project] = nextProjects.splice(sourceIndex, 1);
  const adjustedTargetIndex = nextProjects.findIndex((item) => item.slug === targetSlug);
  const insertIndex = placement === "after" ? adjustedTargetIndex + 1 : adjustedTargetIndex;
  nextProjects.splice(insertIndex, 0, project);

  await saveProjectOrder(nextProjects);
}

function readProjectForm() {
  return {
    slug: document.getElementById("project-slug").value.trim(),
    title: document.getElementById("project-title-field").value.trim(),
    kicker: document.getElementById("project-kicker-field").value.trim(),
    summary: document.getElementById("project-summary").value.trim(),
    description: document.getElementById("project-description-field").value.trim(),
    category: document.getElementById("project-category").value,
    featured: document.getElementById("project-featured").value === "true",
    sortOrder: Number(document.getElementById("project-sort-order").value || 0),
    mediaType: document.getElementById("project-media-type").value,
    mediaSrc: document.getElementById("project-media-src").value.trim(),
    demoUrl: document.getElementById("project-demo-url").value.trim(),
    placeholder: document.getElementById("project-placeholder").value.trim(),
    coverImageKey: document.getElementById("project-cover-image-key").value.trim(),
    tags: linesToArray(document.getElementById("project-tags").value),
    stack: linesToArray(document.getElementById("project-stack-field").value),
    responsibilities: linesToArray(document.getElementById("project-responsibilities-field").value),
    systemFlow: linesToArray(document.getElementById("project-system-flow-field").value),
    takeawayTitle: document.getElementById("project-takeaway-title-field").value.trim(),
    takeawayBody: document.getElementById("project-takeaway-body-field").value.trim()
  };
}

function analyticsQuery() {
  const { preset, from, to } = state.analyticsRange;
  const params = new URLSearchParams({ range: preset || "7d" });

  if (preset === "custom" && from && to) {
    params.set("from", from);
    params.set("to", to);
  }

  return params.toString();
}

async function loadAnalytics({ quiet = false } = {}) {
  const requestedPreset = state.analyticsRange.preset;
  state.analyticsLoading = true;
  renderRangeControls();

  try {
    const payload = await api(`/api/admin/analytics?${analyticsQuery()}`, { method: "GET" });
    state.analytics = payload;
    // The server owns the resolved window, so the controls follow its answer
    // (an unusable custom range comes back as the default window).
    state.analyticsRange = {
      preset: payload.range?.preset || state.analyticsRange.preset,
      from: payload.range?.from || "",
      to: payload.range?.to || ""
    };

    renderAnalytics();
    renderProjectList();

    if (!quiet) {
      const fellBack = requestedPreset === "custom" && payload.range?.preset !== "custom";
      if (fellBack) {
        setStatus(
          "That custom range was rejected. Check both dates and keep the span within 366 days - showing the last 7 days instead.",
          true
        );
      } else {
        setStatus(`Analytics loaded: ${formatRangeLabel(payload.range)}.`);
      }
    }

    return payload;
  } finally {
    state.analyticsLoading = false;
    renderRangeControls();
  }
}

async function selectRange(preset) {
  if (state.analyticsLoading) {
    return;
  }

  if (preset === "custom") {
    // Only reveal the date fields; the window changes when Apply is pressed.
    state.analyticsRange = {
      preset: "custom",
      from: state.analyticsRange.from || state.analytics?.range?.from || "",
      to: state.analyticsRange.to || state.analytics?.range?.to || ""
    };
    renderRangeControls();
    return;
  }

  state.analyticsRange = { preset, from: "", to: "" };
  renderRangeControls();

  try {
    await loadAnalytics();
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function loadDashboard() {
  const payload = await api("/api/admin/bootstrap", { method: "GET" });
  state.site = payload.site || {};
  state.projects = sortedProjects(payload.projects || []);
  homepageEditor = editHomepage(state.site, () => state.projects);
  updateProfilePhotoPreview();
  readAppearance = appearanceEditor(state.site.appearance);
  renderProjectList();
  selectProject(state.projects[0]?.slug || null);
  markConnected();
  setStatus("Connected to portfolio admin.");

  try {
    await loadAnalytics({ quiet: true });
  } catch (error) {
    setStatus(`Analytics failed to load: ${error.message}`, true);
  }
}

async function saveSite(effectsOnly = false) {
  const site = effectsOnly ? { ...state.site, appearance: readAppearance() } : homepageEditor.read(state.site);
  if (!site) return;
  await api("/api/admin/site", {
    method: "PUT",
    body: JSON.stringify({ site })
  });
  state.site = site;
  setStatus(effectsOnly ? "Effects saved." : "Site content saved.");
}

async function saveProject() {
  const project = readProjectForm();
  const existing = currentProject();
  const method = existing ? "PUT" : "POST";
  const path = existing
    ? `/api/admin/projects/${encodeURIComponent(existing.slug)}`
    : "/api/admin/projects";
  const payload = await api(path, {
    method,
    body: JSON.stringify(project)
  });

  const saved = payload.project;
  const index = state.projects.findIndex((item) => item.slug === existing?.slug);
  if (index >= 0) {
    state.projects[index] = saved;
  } else {
    state.projects.push(saved);
  }

  state.projects = sortedProjects(state.projects);
  homepageEditor.refreshProjects(existing?.slug, saved.slug);
  state.selectedSlug = saved.slug;
  renderProjectList();
  fillProjectForm(saved);
  setStatus(`Saved project "${saved.title}".`);
}

async function deleteProject() {
  const project = currentProject();
  if (!project) {
    setStatus("Select a project to delete.", true);
    return;
  }

  await api(`/api/admin/projects/${encodeURIComponent(project.slug)}`, {
    method: "DELETE"
  });

  state.projects = state.projects.filter((item) => item.slug !== project.slug);
  homepageEditor.refreshProjects();
  state.selectedSlug = null;
  renderProjectList();
  fillProjectForm(null);
  setStatus(`Deleted project "${project.title}".`);
}

function mediaKeyForFile(slug, file) {
  const extension = file.name.includes(".")
    ? file.name.slice(file.name.lastIndexOf("."))
    : file.type.startsWith("video/")
      ? ".mp4"
      : ".jpg";
  const mediaName = file.type.startsWith("video/") ? "video" : "cover";
  return `projects/${slug}/${mediaName}${extension.toLowerCase()}`;
}

function updateProfilePhotoPreview() {
  const input = document.getElementById("site-photo-path");
  const preview = document.getElementById("site-photo-current-preview");
  if (!input || !preview) return;

  const source = input.value.trim();
  preview.hidden = !source;
  preview.onerror = () => { preview.hidden = true; };
  if (source) preview.src = source;
}

function profilePhotoScale() {
  const image = profilePhotoCrop.image;
  const canvas = document.getElementById("site-photo-canvas");
  if (!image || !canvas) return 1;
  return Math.max(canvas.width / image.width, canvas.height / image.height) * profilePhotoCrop.zoom;
}

function constrainProfilePhotoCrop() {
  const image = profilePhotoCrop.image;
  const canvas = document.getElementById("site-photo-canvas");
  if (!image || !canvas) return;

  const scale = profilePhotoScale();
  const overflowX = Math.max(0, (image.width * scale - canvas.width) / 2);
  const overflowY = Math.max(0, (image.height * scale - canvas.height) / 2);
  profilePhotoCrop.x = Math.min(overflowX, Math.max(-overflowX, profilePhotoCrop.x));
  profilePhotoCrop.y = Math.min(overflowY, Math.max(-overflowY, profilePhotoCrop.y));
}

function drawProfilePhotoCrop() {
  const canvas = document.getElementById("site-photo-canvas");
  if (!canvas || !profilePhotoCrop.image) return;

  constrainProfilePhotoCrop();
  const context = canvas.getContext("2d");
  const scale = profilePhotoScale();
  const width = profilePhotoCrop.image.width * scale;
  const height = profilePhotoCrop.image.height * scale;
  const x = (canvas.width - width) / 2 + profilePhotoCrop.x;
  const y = (canvas.height - height) / 2 + profilePhotoCrop.y;

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(profilePhotoCrop.image, x, y, width, height);
}

async function decodePhotoFile(file) {
  if (typeof createImageBitmap === "function") return createImageBitmap(file);

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function prepareProfilePhotoCrop() {
  const input = document.getElementById("site-photo-upload");
  const file = input.files?.[0];
  if (!file) return;
  const generation = ++profilePhotoCrop.generation;
  profilePhotoCrop.image?.close?.();
  profilePhotoCrop.image = null;
  document.getElementById("site-photo-cropper").hidden = true;
  document.getElementById("upload-profile-photo").disabled = true;
  if (!file.type.startsWith("image/")) {
    setStatus("Choose an image file to crop.", true);
    input.value = "";
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    setStatus("This image is larger than 20 MB. Choose a smaller file.", true);
    input.value = "";
    return;
  }

  try {
    const image = await decodePhotoFile(file);
    if (generation !== profilePhotoCrop.generation) {
      image.close?.();
      return;
    }
    profilePhotoCrop.image?.close?.();
    profilePhotoCrop.image = image;
    profilePhotoCrop.zoom = 1;
    profilePhotoCrop.x = 0;
    profilePhotoCrop.y = 0;
    document.getElementById("site-photo-zoom").value = "1";
    document.getElementById("site-photo-zoom-value").value = "100%";
    document.getElementById("site-photo-cropper").hidden = false;
    document.getElementById("upload-profile-photo").disabled = false;
    drawProfilePhotoCrop();
  } catch {
    setStatus("The selected image could not be opened. Choose a different image.", true);
    input.value = "";
  }
}

async function uploadProfilePhoto() {
  if (!profilePhotoCrop.image) {
    setStatus("Choose and position a photo before uploading.", true);
    return;
  }

  const canvas = document.getElementById("site-photo-canvas");
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("The cropped image could not be prepared. Try another image.");

  const formData = new FormData();
  formData.append("file", new File([blob], "profile-photo.jpg", { type: "image/jpeg" }));
  formData.append("key", `profile/portrait-${Date.now()}.jpg`);
  const payload = await api("/api/admin/media/upload", { method: "POST", body: formData });

  const photoPath = document.getElementById("site-photo-path");
  photoPath.value = payload.url;
  updateProfilePhotoPreview();
  setStatus("Profile photo uploaded. Save Site to publish the change.");
}

async function uploadProjectMedia() {
  const slug = document.getElementById("project-slug").value.trim();
  const fileInput = document.getElementById("project-cover-upload");
  const file = fileInput.files?.[0];

  if (!slug || !file) {
    setStatus("Set a slug and choose an image or video before uploading.", true);
    return;
  }

  const key = mediaKeyForFile(slug, file);
  const formData = new FormData();
  formData.append("file", file);
  formData.append("key", key);

  const payload = await api("/api/admin/media/upload", {
    method: "POST",
    body: formData
  });

  if (file.type.startsWith("video/")) {
    document.getElementById("project-media-type").value = "video";
    document.getElementById("project-media-src").value = payload.url;
  } else {
    document.getElementById("project-media-type").value = "image";
    document.getElementById("project-media-src").value = payload.url;
    document.getElementById("project-cover-image-key").value = payload.key;
  }

  fileInput.value = "";
  setStatus(`Uploaded project media to ${payload.key}. Save Project to publish it.`);
}

function bindEvents() {
  const sections = document.querySelectorAll("[data-panel]");
  sections.forEach(button => button.addEventListener("click", () => {
    sections.forEach(other => {
      other.setAttribute("aria-pressed", String(other === button));
      document.getElementById(other.dataset.panel).hidden = other !== button;
    });
    document.querySelector(".admin-sidebar").hidden = button.dataset.panel !== "projects";
  }));
  document.getElementById("admin-token").addEventListener("keydown", event => {
    if (event.key === "Enter") document.getElementById("admin-connect").click();
  });
  document.getElementById("admin-token").value = state.token;

  document.getElementById("site-photo-path").addEventListener("input", updateProfilePhotoPreview);
  document.getElementById("site-photo-upload").addEventListener("change", () => {
    void prepareProfilePhotoCrop();
  });
  document.getElementById("site-photo-zoom").addEventListener("input", event => {
    profilePhotoCrop.zoom = Number(event.currentTarget.value) || 1;
    document.getElementById("site-photo-zoom-value").value = `${Math.round(profilePhotoCrop.zoom * 100)}%`;
    drawProfilePhotoCrop();
  });

  const cropCanvas = document.getElementById("site-photo-canvas");
  cropCanvas.addEventListener("pointerdown", event => {
    if (!profilePhotoCrop.image) return;
    event.preventDefault();
    profilePhotoCrop.pointerId = event.pointerId;
    profilePhotoCrop.pointerX = event.clientX;
    profilePhotoCrop.pointerY = event.clientY;
    cropCanvas.setPointerCapture(event.pointerId);
    cropCanvas.classList.add("is-dragging");
  });
  cropCanvas.addEventListener("pointermove", event => {
    if (profilePhotoCrop.pointerId !== event.pointerId) return;
    const bounds = cropCanvas.getBoundingClientRect();
    profilePhotoCrop.x += (event.clientX - profilePhotoCrop.pointerX) * cropCanvas.width / bounds.width;
    profilePhotoCrop.y += (event.clientY - profilePhotoCrop.pointerY) * cropCanvas.height / bounds.height;
    profilePhotoCrop.pointerX = event.clientX;
    profilePhotoCrop.pointerY = event.clientY;
    drawProfilePhotoCrop();
  });
  const finishCropDrag = event => {
    if (profilePhotoCrop.pointerId !== event.pointerId) return;
    profilePhotoCrop.pointerId = null;
    cropCanvas.classList.remove("is-dragging");
  };
  cropCanvas.addEventListener("pointerup", finishCropDrag);
  cropCanvas.addEventListener("pointercancel", finishCropDrag);

  document.querySelectorAll("[data-photo-pan]").forEach(button => button.addEventListener("click", () => {
    const step = 24;
    if (button.dataset.photoPan === "left") profilePhotoCrop.x -= step;
    if (button.dataset.photoPan === "right") profilePhotoCrop.x += step;
    if (button.dataset.photoPan === "up") profilePhotoCrop.y -= step;
    if (button.dataset.photoPan === "down") profilePhotoCrop.y += step;
    drawProfilePhotoCrop();
  }));

  document.getElementById("upload-profile-photo").addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await uploadProfilePhoto();
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      button.disabled = !profilePhotoCrop.image;
    }
  });

  document.getElementById("admin-connect").addEventListener("click", async () => {
    state.token = document.getElementById("admin-token").value.trim();
    sessionStorage.setItem("portfolio-admin-token", state.token);

    try {
      await loadDashboard();
    } catch (error) {
      applyAuthFailure(error);
    }
  });

  document.querySelectorAll("[data-analytics-range]").forEach((button) => {
    button.addEventListener("click", () => {
      selectRange(button.dataset.analyticsRange);
    });
  });

  const customRange = document.getElementById("analytics-custom");
  if (customRange) {
    customRange.addEventListener("submit", async (event) => {
      event.preventDefault();

      const from = document.getElementById("analytics-from").value;
      const to = document.getElementById("analytics-to").value;

      if (!from || !to) {
        setStatus("Pick both a start and an end date.", true);
        return;
      }

      if (from > to) {
        setStatus("The start date must be on or before the end date.", true);
        return;
      }

      state.analyticsRange = { preset: "custom", from, to };
      renderRangeControls();

      try {
        await loadAnalytics();
      } catch (error) {
        setStatus(error.message, true);
      }
    });
  }

  const saves = ["save-site", "save-effects"].map(id => document.getElementById(id));
  saves.forEach(button => button.addEventListener("click", async () => {
    saves.forEach(item => item.disabled = true);
    try {
      await saveSite(button.id === "save-effects");
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      saves.forEach(item => item.disabled = false);
    }
  }));

  document.getElementById("new-project").addEventListener("click", () => {
    state.selectedSlug = null;
    renderProjectList();
    fillProjectForm(null);
    document.getElementById("projects").scrollIntoView({ block: "start" });
  });

  document.getElementById("refresh-analytics").addEventListener("click", async () => {
    try {
      await loadAnalytics();
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("save-project").addEventListener("click", async () => {
    try {
      await saveProject();
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("delete-project").addEventListener("click", async () => {
    try {
      await deleteProject();
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  document.getElementById("upload-cover").addEventListener("click", async () => {
    try {
      await uploadProjectMedia();
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  renderRangeControls();
  renderAnalytics();
}

bindEvents();

loadDashboard().catch((error) => {
  applyAuthFailure(error);
});
