import { defaultJobs, defaultResumes } from "./profile.js";
import { initializeNavigation } from "./navigation.js";
import { introText } from "./intro.js";

const fallbackDataUrl = "./data/site.json";

document.documentElement.classList.add("js-started");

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
  if (element && value != null) {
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

// Refresh the original copy without overriding edits from the CMS.
const shortDescriptions = new Map([
  ["Designed and implemented a scalable Player Inventory System and Player Item System that support flexible item management, varied item behaviors, and clean integration with the core gameplay loop.",
    "Built an inventory system that connects item behaviors to the gameplay loop."],
  ["Built a KCC Third Person Controller with a strong focus on responsiveness and smooth control. Improved player input feeling to a level comparable to competitive mobile action games, producing clearly better test feedback.",
    "Tuned a third-person controller for responsive input and smooth movement on mobile."],
  ["Worked with Photon Quantum to build gameplay systems that require accurate deterministic sync across the network, while using VContainer and UniTask to keep the project architecture maintainable and production-friendly.",
    "Built synchronized gameplay with Photon Quantum and organized shared systems with VContainer and UniTask."]
]);

function renderContacts(container, links) {
  const social = document.createElement("div");
  social.className = "profiles";
  for (const {href, label} of links) {
    const link = document.createElement("a");
    link.href = href;
    if (["mailto:", "tel:"].includes(link.protocol)) {
      if (link.protocol === "mailto:") link.className = "email-address";
      link.textContent = href.slice(link.protocol.length).split("?")[0];
      container.append(link);
    } else if (["https:", "http:"].includes(link.protocol)) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = label;
      social.append(link);
    }
  }
  if (social.childElementCount) container.append(social);
}

const month = new Intl.DateTimeFormat("en", {month:"short", year:"numeric", timeZone:"UTC"});

function jobDate(value) {
  if (!value) return "Present";
  const label = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)
    ? month.format(new Date(value + "-01")) : value;
  return `<time datetime="${escapeHtml(value)}">${escapeHtml(label)}</time>`;
}

function renderExperience(jobs) {
  document.getElementById("all-projects").hidden = !jobs.length;
  document.querySelector(".timeline").innerHTML = renderList(jobs, job => {
    const role = [job.role, job.type].filter(Boolean).join(" · ");
    const paragraphs = (job.details || "").split(/\r?\n/).filter(line => line.trim());
    return `<li>
      <div class="dates">${jobDate(job.start)} – ${jobDate(job.end)}</div>
      <h3>${escapeHtml(job.company)}</h3>
      <p class="role">${escapeHtml(role)}</p>
      ${renderList(paragraphs, line => `<p>${escapeHtml(line)}</p>`)}
    </li>`;
  });
}

function renderResumes(resumes) {
  const links = resumes.filter(item => /^https?:\/\//i.test(item.href));
  document.getElementById("resume-section").hidden = !links.length;
  document.querySelector(".resumes").innerHTML = renderList(links, item =>
    `<a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.label)} <span aria-hidden="true">↓</span></a>`
  );
}


function renderSite(site) {
  renderExperience(site.experience ?? defaultJobs);
  renderResumes(site.resumes ?? defaultResumes);
  const hero = site.hero || {};
  const about = site.about || {};
  const skills = site.skills || {};
  const contact = site.contact || {};

  setText("brand-link", site.brand?.split(" / ")[0]);
  const roles = document.getElementById("hero-eyebrow");
  const labels = (hero.eyebrow ?? roles.textContent).split(/[|·]/).filter(label => label.trim());
  roles.replaceChildren(...labels.map(label => {
    const span = document.createElement("span");
    span.textContent = label.trim();
    return span;
  }));
  setText("hero-first-name", hero.name?.first);
  setText("hero-last-name", hero.name?.last);
  setText("hero-description", introText(hero.description));
  setText("hero-status-title", hero.status?.title);
  setText("hero-status-subtitle", hero.status?.subtitle);
  if (skills.heading !== "Hard skills and soft skills I bring into game production") setText("skills-heading", skills.heading);
  document.getElementById("profile-image").hidden = about.profileImage === "";
  setImage(
    "profile-image",
    about.profileImage,
    `Portrait of ${about.profileName || "portfolio owner"}`
  );

  setText("about-heading", about.heading);
  setText("profile-description", about.profileDescription);
  document.getElementById("hero-focus-list").innerHTML = renderList(
    hero.focusList || [], item => `<li>${escapeHtml(item)}</li>`
  );
  setText("contact-heading", contact.heading);
  setText("contact-description", contact.description);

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
    renderContacts(contactLinks, contact.links || []);
    contactLinks.hidden = !contactLinks.childElementCount;
  }

  const moreProjects = document.getElementById("more-projects-grid");
  if (moreProjects) {
    moreProjects.innerHTML = renderList(site.moreProjects || [], (project) => `
      <article class="project-card">
        <h3>${escapeHtml(project.title)}</h3>
        <p>${escapeHtml(shortDescriptions.get(project.description) || project.description)}</p>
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
        ? `<a class="button button-secondary" href="${escapeHtml(item.demoUrl)}" target="_blank" rel="noreferrer">Try project ↗</a>`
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
              <a class="button button-primary" href="project.html?slug=${encodeURIComponent(item.slug)}">Case study →</a>
              ${demoAction}
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

// Store the position relative to the card so a resized viewport still returns to it.
function rememberProject(event) {
  const link = event.target.closest('a[href^="project.html"]');
  if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const card = link.closest(".showcase-card:not([hidden])");
  const view = {
    filter: document.querySelector('#filters [aria-pressed="true"]')?.textContent,
    slug: card && new URL(link.href).searchParams.get("slug"),
    offset: card?.getBoundingClientRect().top,
    y: scrollY
  };
  history.replaceState({ ...history.state, view }, "");
  try { sessionStorage.setItem("portfolioView", JSON.stringify(view)); } catch { /* Storage is optional. */ }
}

function restoreProjects() {
  let view = history.state?.view;
  if (location.hash === "#return") {
    try { view = JSON.parse(sessionStorage.getItem("portfolioView")); } catch { /* Use the grid. */ }
    history.replaceState({ ...history.state, view }, "", "#featured");
  }
  if (!view) {
    document.querySelector("#featured").scrollIntoView({ behavior: "instant" });
    return;
  }
  const filters = document.querySelectorAll("#filters button");
  [...filters].find(button => button.textContent === view.filter)?.click();
  const link = [...document.querySelectorAll(".showcase-card:not([hidden]) a[href]")].find(a =>
    new URL(a.href).searchParams.get("slug") === view.slug);
  const card = link?.closest(".showcase-card");
  const top = card ? scrollY + card.getBoundingClientRect().top - view.offset : view.y;
  window.scrollTo({ top, behavior: "instant" });
  link?.focus({ preventScroll: true });
  history.replaceState({ ...history.state, view: null }, "");
}

async function bootstrap() {
  initializeNavigation();
  document.addEventListener("click", rememberProject);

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
  await enhance(config, (data.projects || []).filter(p => p.featured).sort((a,b) => a.sortOrder - b.sortOrder));
  if (history.state?.view || location.hash === "#return") {
    await document.fonts.ready;
    restoreProjects();
  }
}

bootstrap().catch((error) => {
  console.error(error);
  const description = document.getElementById("hero-description");
  if (description && !description.textContent.trim()) {
    description.textContent = "Portfolio details are temporarily unavailable. Please refresh to try again.";
  }
});
