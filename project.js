import { configureMotion, settings } from "./effects.js";
document.documentElement.classList.add("js-started");

function initializeNavigation() {
  const toggle = document.querySelector(".nav-toggle");
  const nav = document.querySelector(".site-nav");
  const header = document.querySelector(".site-header");
  if (!toggle || !nav || !header) {
    return;
  }

  const mobileQuery = window.matchMedia("(max-width: 720px)");
  let isOpen = false;

  const setOpen = (open, restoreFocus = false) => {
    isOpen = open && mobileQuery.matches;
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
    nav.classList.toggle("is-open", isOpen);
    if (mobileQuery.matches) {
      nav.setAttribute("aria-hidden", String(!isOpen));
    } else {
      nav.removeAttribute("aria-hidden");
    }
    if (!isOpen && restoreFocus) {
      requestAnimationFrame(() => toggle.focus({ preventScroll: true }));
    }
  };

  toggle.addEventListener("click", () => setOpen(!isOpen));
  nav.addEventListener("click", (event) => {
    if (event.target.closest("a")) {
      setOpen(false);
    }
  });
  document.addEventListener("pointerdown", (event) => {
    if (isOpen && !header.contains(event.target)) {
      setOpen(false);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen) {
      setOpen(false, true);
    }
  });
  mobileQuery.addEventListener("change", () => setOpen(false));

  setOpen(false);
  document.documentElement.classList.add("menu-ready");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function fetchProject(slug) {
  try {
    const response = await fetch(`/api/projects/${encodeURIComponent(slug)}`);
    if (!response.ok) {
      throw new Error(`Unable to load project: ${slug}`);
    }

    const payload = await response.json();
    return payload.project;
  } catch {
    const response = await fetch("./data/site.json");
    if (!response.ok) {
      throw new Error(`Unable to load project: ${slug}`);
    }

    const payload = await response.json();
    const project = (payload.projects || []).find((item) => item.slug === slug);
    if (!project) {
      throw new Error(`Unable to load project: ${slug}`);
    }

    return project;
  }
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) {
    element.textContent = value || "";
  }
}

function setProjectMetadata(title, description, canonicalUrl, imageUrl = "/assets/og.png") {
  const normalizedDescription = String(description || "Project case study by Tiyanon Sahasukee.")
    .replace(/\s+/g, " ")
    .trim();
  const descriptionLimit = 152;
  const descriptionCut = normalizedDescription.slice(0, descriptionLimit + 1);
  const lastWordBoundary = descriptionCut.lastIndexOf(" ");
  const cleanDescription = normalizedDescription.length > descriptionLimit
    ? descriptionCut.slice(0, lastWordBoundary > 0 ? lastWordBoundary : descriptionLimit).trimEnd()
    : normalizedDescription;
  const safeImage = (() => {
    try {
      const url = new URL(imageUrl, window.location.origin);
      return ["http:", "https:"].includes(url.protocol) ? url.href : `${window.location.origin}/assets/og.png`;
    } catch {
      return `${window.location.origin}/assets/og.png`;
    }
  })();

  document.title = `${title} | Case Study`;
  const canonical = document.querySelector('link[rel="canonical"]');
  const descriptionMeta = document.querySelector('meta[name="description"]');
  if (canonical) canonical.href = canonicalUrl;
  if (descriptionMeta) descriptionMeta.content = cleanDescription;

  const values = {
    "og:title": `${title} | Case Study`,
    "og:description": cleanDescription,
    "og:url": canonicalUrl,
    "og:image": safeImage,
    "twitter:title": `${title} | Case Study`,
    "twitter:description": cleanDescription,
    "twitter:image": safeImage
  };
  Object.entries(values).forEach(([key, value]) => {
    const meta = document.querySelector(`meta[property="${key}"], meta[name="${key}"]`);
    if (meta) meta.content = value;
  });
}

function renderList(id, items) {
  const element = document.getElementById(id);
  if (!element) {
    return;
  }

  element.innerHTML = (items || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
}

function renderCodeExample(project) {
  const section = document.getElementById("project-code-section");
  const title = document.getElementById("project-code-title");
  const code = document.getElementById("project-code-example");
  if (!section || !title || !code) {
    return;
  }

  if (!project.codeExample) {
    section.hidden = true;
    return;
  }

  title.textContent = project.codeTitle || "Implementation example";
  code.textContent = project.codeExample;
  section.hidden = false;
}

async function loadProjectIndex() {
  try {
    const response = await fetch("/api/portfolio");
    if (!response.ok) {
      throw new Error("Project index unavailable");
    }
    const payload = await response.json();
    configureMotion(settings(payload.site?.appearance));
    return payload.projects || [];
  } catch {
    const response = await fetch("./data/site.json");
    if (!response.ok) {
      throw new Error("Project index unavailable");
    }
    const payload = await response.json();
    configureMotion(settings(payload.site?.appearance));
    return payload.projects || [];
  }
}

function renderProjectNav(currentSlug) {
  const nav = document.getElementById("project-nav");
  if (!nav || !currentSlug) {
    return;
  }

  loadProjectIndex()
    .then((projects) => {
      const ordered = projects
        .filter((item) => item && item.slug && item.title)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

      if (ordered.length < 2) {
        return;
      }

      const index = ordered.findIndex((item) => item.slug === currentSlug);
      if (index === -1) {
        return;
      }

      const previous = ordered[(index - 1 + ordered.length) % ordered.length];
      const next = ordered[(index + 1) % ordered.length];

      nav.innerHTML = `
        <a href="project.html?slug=${encodeURIComponent(previous.slug)}" data-dir="prev">
          <span class="nav-dir">Previous</span>
          <span class="nav-title">${escapeHtml(previous.title)}</span>
        </a>
        <a href="project.html?slug=${encodeURIComponent(next.slug)}" data-dir="next">
          <span class="nav-dir">Next</span>
          <span class="nav-title">${escapeHtml(next.title)}</span>
        </a>
      `;
      nav.hidden = false;
    })
    .catch(() => {
      // Navigation is an enhancement; the page stays usable without it.
    });
}

function trackAnalyticsEvent(event) {
  try {
    const body = JSON.stringify(event);

    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/analytics", blob);
      return;
    }

    fetch("/api/analytics", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body,
      keepalive: true
    }).catch(() => {});
  } catch {
    // Analytics must never block project rendering.
  }
}

function renderActions(project) {
  const element = document.getElementById("project-actions");
  if (!element) {
    return;
  }

  element.innerHTML = project.demoUrl
    ? `<a class="button button-primary" href="${escapeHtml(project.demoUrl)}" target="_blank" rel="noreferrer">Try Project</a>`
    : "";
}

function renderMedia(project) {
  const container = document.getElementById("project-media");
  if (!container) {
    return;
  }

  container.classList.remove("is-video", "is-placeholder");

  if (project.mediaType === "video" && project.mediaSrc) {
    container.classList.add("is-video");
    container.innerHTML = `
      <video controls muted playsinline poster="${escapeHtml(project.coverImage || "")}" preload="metadata" class="project-video-player">
        <source src="${escapeHtml(project.mediaSrc)}">
      </video>
    `;
    return;
  }

  if (project.mediaType === "embed" && project.mediaSrc) {
    container.innerHTML = `
      <iframe
        src="${escapeHtml(project.mediaSrc)}"
        title="${escapeHtml(project.title)}"
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowfullscreen
      ></iframe>
    `;
    return;
  }

  if (project.mediaType === "image" && (project.coverImage || project.mediaSrc)) {
    container.innerHTML = `
      <img
        src="${escapeHtml(project.coverImage || project.mediaSrc)}"
        alt="${escapeHtml(project.title)}"
        class="showcase-cover-image"
        width="1200" height="675" loading="eager" fetchpriority="high" decoding="async"
      >
    `;
    return;
  }

  if (project.coverImage) {
    container.innerHTML = `
      <img
        src="${escapeHtml(project.coverImage)}"
        alt="${escapeHtml(project.title)}"
        class="showcase-cover-image"
        width="1200" height="675" loading="eager" fetchpriority="high" decoding="async"
      >
    `;
    return;
  }

  container.classList.add("is-placeholder");
  container.innerHTML = `
    <div class="placeholder-content">
      <span class="placeholder-label">Project media</span>
      <p class="placeholder-caption">Project media is not available yet.</p>
    </div>
  `;
}

async function bootstrap() {
  initializeNavigation();

  const params = new URLSearchParams(window.location.search);
  const slug = params.get("slug");

  if (!slug) {
    throw new Error("Missing project slug");
  }

  const project = await fetchProject(slug);
  const canonicalUrl = `${window.location.origin}/project.html?slug=${encodeURIComponent(project.slug)}`;
  const description = project.summary || project.description || "Project case study by Tiyanon Sahasukee.";
  const metadataImage = project.coverImage || (project.mediaType === "image" ? project.mediaSrc : "/assets/og.png");

  setProjectMetadata(project.title, description, canonicalUrl, metadataImage);
  setText("project-kicker", `Case Study / ${project.kicker}`);
  setText("project-title", project.title);
  setText("project-description", project.summary || project.description);
  if (project.summary && project.description && project.summary !== project.description) {
    setText("project-story", project.description);
    document.querySelector(".overview").hidden = false;
  }
  setText("project-takeaway-title", project.takeawayTitle);
  setText("project-takeaway-body", project.takeawayBody);
  renderList("project-stack", project.stack);
  renderList("project-responsibilities", project.responsibilities);
  renderList("project-system-flow", project.systemFlow);
  renderCodeExample(project);
  renderActions(project);
  renderMedia(project);
  renderProjectNav(project.slug);
  const progress = document.createElement("progress");
  progress.className = "reading";
  progress.setAttribute("aria-label", "Reading progress");
  document.querySelector(".site-header").append(progress);
  const update = () => {
    progress.value = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
  };
  addEventListener("scroll", update, { passive: true });
  new ResizeObserver(update).observe(document.body);
  update();
  trackAnalyticsEvent({
    type: "project_view",
    slug: project.slug,
    label: project.title
  });
}

bootstrap().catch((error) => {
  console.error(error);
  const robotsMeta = document.querySelector('meta[name="robots"]');
  if (robotsMeta) robotsMeta.content = "noindex,follow";
  setProjectMetadata(
    "Project not found",
    "This case study is unavailable. Return to the portfolio to explore the available projects.",
    `${window.location.origin}/project.html`
  );
  setText("project-kicker", "Case Study");
  setText("project-title", "Project not found");
  setText(
    "project-description",
    "This case study is unavailable. Return to the portfolio to explore the available projects."
  );
});
