import { introText } from "./intro.js";

const fallbackDataUrl = "./data/site.json";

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

async function fetchPortfolio() {
  try {
    const response = await fetch("/api/portfolio");
    if (!response.ok) {
      throw new Error(`API request failed with ${response.status}`);
    }

    return await response.json();
  } catch {
    const response = await fetch(fallbackDataUrl);
    if (!response.ok) {
      throw new Error("Unable to load portfolio seed data");
    }

    const data = await response.json();
    for (const item of data.projects || []) {
      if (/^[a-z-]+$/.test(item.slug)) item.coverImage = "assets/covers/" + item.slug + ".webp";
    }
    return data;
  }
}

function renderList(items, renderItem) {
  return items.map(renderItem).join("");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element && value) {
    element.textContent = value;
  }
}

function setImage(id, src, alt) {
  const image = document.getElementById(id);
  if (!image || !src) {
    return;
  }

  image.src = src;
  if (alt) {
    image.alt = alt;
  }
}

function renderImageTag(src, alt, className) {
  return `
    <img
      src="${escapeHtml(src)}"
      alt="${escapeHtml(alt || "")}" class="${className}"
      width="1200" height="675" loading="lazy" decoding="async" sizes="(max-width: 720px) 100vw, 50vw"
    >
  `;
}

function previewVideoSrc(src) {
  if (!src || src.includes("#")) {
    return src;
  }

  return `${src}#t=0.1`;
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
    // Analytics must never block portfolio rendering.
  }
}

function renderProjectOverlayPreview(item, media = "") {
  const caseStudyUrl = `project.html?slug=${encodeURIComponent(item.slug)}`;

  return `
    <a class="showcase-video-link" href="${caseStudyUrl}" aria-label="Open ${escapeHtml(item.title)} case study">
      ${media}
      <span class="showcase-video-panel" aria-hidden="true">
        <span class="showcase-video-open">View case study</span>
      </span>
    </a>
  `;
}

function renderProjectMediaPreview(item) {
  if (item.mediaType === "video" && item.mediaSrc) {
    const thumbnail = item.coverImage
      ? renderImageTag(item.coverImage, item.title, "showcase-video-thumbnail")
      : `
        <video class="showcase-video-thumbnail" muted playsinline preload="none" aria-hidden="true">
          <source src="${escapeHtml(previewVideoSrc(item.mediaSrc))}">
        </video>
      `;

    return renderProjectOverlayPreview(item, thumbnail);
  }

  if (item.mediaType === "embed" && item.mediaSrc) {
    const thumbnail = item.coverImage
      ? renderImageTag(item.coverImage, item.title, "showcase-video-thumbnail")
      : "";

    return renderProjectOverlayPreview(item, thumbnail);
  }

  if (item.mediaType === "image" && (item.coverImage || item.mediaSrc)) {
    return renderProjectOverlayPreview(item, renderImageTag(item.coverImage || item.mediaSrc, item.title, "showcase-cover-image"));
  }

  if (item.coverImage) {
    return renderProjectOverlayPreview(item, renderImageTag(item.coverImage, item.title, "showcase-cover-image"));
  }

  return `
    <div class="showcase-placeholder" aria-label="Project media unavailable">
      <div class="placeholder-content">
        <span class="placeholder-label">Project media</span>
        <p class="placeholder-caption">Project media is not available yet.</p>
      </div>
    </div>
  `;
}

function renderSite(site) {
  const hero = site.hero || {};
  const about = site.about || {};
  const skills = site.skills || {};
  const contact = site.contact || {};

  setText("brand-link", site.brand?.split(" / ")[0]);
  setText("hero-eyebrow", hero.eyebrow?.replaceAll("|", "·"));
  setText("hero-first-name", hero.name?.first);
  setText("hero-last-name", hero.name?.last);
  setText("hero-description", introText(hero.description));
  const status = hero.status?.title;
  if (status !== "Available for gameplay and systems-focused roles") {
    document.querySelector(".availability").hidden = !status;
    setText("availability", status);
  }
  setText("hero-focus-label", hero.focusLabel);
  setText("hero-status-title", hero.status?.title);
  setText("hero-status-subtitle", hero.status?.subtitle);
  setText("about-heading", about.heading);
  setText("profile-eyebrow", about.profileEyebrow);
  setText("profile-name", about.profileName);
  setText("profile-description", about.profileDescription);
  setText("about-card-1", about.cards?.[0]);
  setText("about-card-2", about.cards?.[1]);
  setText("skills-heading", skills.heading);
  setText("contact-heading", contact.heading);
  setText("contact-description", contact.description);
  setImage(
    "profile-image",
    about.profileImage,
    `Portrait of ${about.profileName || "portfolio owner"}`
  );

  const metrics = document.getElementById("hero-metrics");
  if (metrics) {
    metrics.innerHTML = renderList(hero.metrics || [], (metric) => `
      <li>
        <strong>${escapeHtml(metric.value)}</strong>
        <span>${escapeHtml(metric.label)}</span>
      </li>
    `);
  }

  const focusList = document.getElementById("hero-focus-list");
  if (focusList) {
    focusList.innerHTML = renderList(
      hero.focusList || [],
      (item) => `<li>${escapeHtml(item)}</li>`
    );
  }

  const hardSkills = document.getElementById("hard-skills-tags");
  if (hardSkills) {
    hardSkills.innerHTML = renderList(
      skills.hard || [],
      (skill) => `<span>${escapeHtml(skill)}</span>`
    );
  }

  const softSkills = document.getElementById("soft-skills-tags");
  if (softSkills) {
    softSkills.innerHTML = renderList(
      skills.soft || [],
      (skill) => `<span>${escapeHtml(skill)}</span>`
    );
  }

  const contactLinks = document.getElementById("contact-links");
  if (contactLinks) {
    contactLinks.innerHTML = renderList(contact.links || [], (link) => {
      const href = String(link.href || "");
      const isExternal = /^https?:/i.test(href);
      // A giant "Email" label is useless; show the address itself.
      const label = href.startsWith("mailto:") ? href.slice(7) : link.label;
      const externalAttrs = isExternal ? ' target="_blank" rel="noreferrer"' : "";
      return `<a href="${escapeHtml(href)}"${externalAttrs}>${escapeHtml(label)}</a>`;
    });
  }

  const moreProjects = document.getElementById("more-projects-grid");
  if (moreProjects) {
    moreProjects.innerHTML = renderList(site.moreProjects || [], (project) => `
      <article class="project-card reveal">
        <div class="project-index">${escapeHtml(project.index)}</div>
        <h3>${escapeHtml(project.title)}</h3>
        <p>${escapeHtml(project.description)}</p>
        <ul>
          ${renderList(project.tags || [], (tag) => `<li>${escapeHtml(tag)}</li>`)}
        </ul>
      </article>
    `);
  }
}

function renderFeaturedProjects(projects) {
  const showcaseGrid = document.querySelector("#showcase-grid");
  if (!showcaseGrid) {
    return;
  }

  const featuredProjects = projects
    .filter((item) => item.featured)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const filters = document.getElementById("filters");
  const matches = (item, label) => {
    const tech = [...(item.tags || []), ...(item.stack || []), item.kicker].join(" ");
    if (label === "Unity") return /unity/i.test(tech);
    if (label === "Multiplayer") return /multiplayer|quantum|mirror networking/i.test(tech);
    if (label === "Web") return /next\.js|react|full stack/i.test(tech);
    return true;
  };
  document.getElementById("featured").hidden = !featuredProjects.length;
  filters.replaceChildren();
  for (const label of ["All", "Unity", "Multiplayer", "Web"]) {
    if (!featuredProjects.some(item => matches(item, label))) continue;
    const button = document.createElement("button");
    button.textContent = label;
    button.setAttribute("aria-pressed", String(label === "All"));
    button.onclick = () => {
      for (const other of filters.children) other.setAttribute("aria-pressed", String(other === button));
      featuredProjects.forEach((item, i) => {
        showcaseGrid.children[i].hidden = !matches(item, label);
      });
    };
    filters.append(button);
  }

  showcaseGrid.innerHTML = featuredProjects
    .map((item) => {
      const media = renderProjectMediaPreview(item);
      const intro = (item.summary || "").split(/(?<=[.!?])\s/)[0];
      const preview = intro.length > 175 ? intro.slice(0, 172).replace(/\s+\S*$/, "") + "…" : intro;
      const tags = renderList((item.tags || []).slice(0, 3), (tag) => `<li>${escapeHtml(tag)}</li>`);
      const demoAction = item.demoUrl
        ? `<a class="button button-secondary" href="${escapeHtml(item.demoUrl)}" target="_blank" rel="noreferrer">Try Project</a>`
        : "";

      return `
        <article class="showcase-card">
          <div class="showcase-media${!item.coverImage && item.mediaType === "placeholder" ? " is-placeholder" : ""}">
            ${media}
          </div>
          <div class="showcase-info">

            <h3>${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(preview)}</p>
            <ul class="showcase-tags">${tags}</ul>
            <div class="showcase-actions">
              <a class="button button-primary" href="project.html?slug=${encodeURIComponent(item.slug)}">Case study ↗</a>
              ${demoAction}
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

async function bootstrap() {
  initializeNavigation();

  document.querySelector("#showcase-grid").addEventListener("error", event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    const match = img.getAttribute("src").match(/^\/api\/media\/projects\/([a-z-]+)\/cover(?:-v2)?\.webp$/);
    if (match) img.src = "assets/covers/" + match[1] + ".webp";
    else img.hidden = true;
  }, true);
  const data = await fetchPortfolio();
  renderSite(data.site || {});
  renderFeaturedProjects(data.projects || []);
  const preview = new URLSearchParams(location.search).get("preview");
  let config = data.site?.appearance;
  if (preview) {
    try { config = JSON.parse(preview); } catch { /* Use saved settings. */ }
  } else {
    trackAnalyticsEvent({ type: "site_view" });
  }
  const { enhance } = await import("./experience.js");
  enhance(config, (data.projects || []).filter(p => p.featured).sort((a,b) => a.sortOrder - b.sortOrder));
}

bootstrap().catch((error) => {
  console.error(error);
  const description = document.getElementById("hero-description");
  if (description && !description.textContent.trim()) {
    description.textContent = "Portfolio details are temporarily unavailable. Please refresh to try again.";
  }
});
