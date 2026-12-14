import { projectCategory } from "./project-category.js";
import { experienceJobs, defaultResumes, defaultTranscript, profileTitle } from "./profile.js";
import { initializeNavigation } from "./navigation.js";
import { introText } from "./intro.js";

const fallbackDataUrl = "./data/site.json";

document.documentElement.classList.add("js-started");

async function fetchPortfolio() {
  try {
    const response = await fetch("/api/portfolio", { signal: AbortSignal.timeout?.(6500) });
    if (!response.ok) {
      throw new Error(`API request failed with ${response.status}`);
    }

    return await response.json();
  } catch {
    const response = await fetch(fallbackDataUrl, { signal: AbortSignal.timeout?.(2000) });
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
  const social = document.getElementById("footer-links");
  for (const {href, label} of links) {
    const link = document.createElement("a");
    link.href = href;
    if (["mailto:", "tel:"].includes(link.protocol)) {
      if (link.protocol === "mailto:") link.className = "email-address";
      link.textContent = href.slice(link.protocol.length).split("?")[0];
      const row = document.createElement("p");
      row.append(link.protocol === "mailto:" ? "Email: " : "Tel: ", link);
      container.append(row);
    } else if (["https:", "http:"].includes(link.protocol)) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = label;
      social.append(link);
    }
  }
}

const month = new Intl.DateTimeFormat("en", {month:"short", year:"numeric", timeZone:"UTC"});

function jobDate(value) {
  if (!value) return "Present";
  const label = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)
    ? month.format(new Date(value + "-01")) : value;
  return `<time datetime="${escapeHtml(value)}">${escapeHtml(label)}</time>`;
}

function renderExperience(jobs, projects) {
  const catalog = new Map(projects.map(project => [project.slug, project]));
  function renderWork(item) {
    const project = catalog.get(item.slug);
    const title = escapeHtml(item.title || project?.title || item.slug);
    const heading = project
      ? `<a href="project.html?slug=${encodeURIComponent(project.slug)}">${title}</a>`
      : title;
    return `<div class="job-project">
      <h4>${heading}${item.meta ? ` <span>(${escapeHtml(item.meta)})</span>` : ""}</h4>
      ${item.summary ? `<p>${escapeHtml(item.summary)}</p>` : ""}
    </div>`;
  }

  document.getElementById("all-projects").hidden = !jobs.length;
  document.querySelector(".timeline").innerHTML = renderList(jobs, job => {
    const role = [job.role, job.type].filter(Boolean).join(" · ");
    const paragraphs = (job.details || "").split(/\r?\n/).filter(line => line.trim());
    return `<li>
      <div class="dates">${jobDate(job.start)} – ${jobDate(job.end)}</div>
      <h3>${escapeHtml(job.company)} <span class="role">(${escapeHtml(role)})</span></h3>
      ${renderList(paragraphs, line => `<p>${escapeHtml(line)}</p>`)}
      ${renderList(job.projects, renderWork)}
    </li>`;
  });
}

function renderDocuments(resumes, transcript) {
  const documents = document.getElementById("profile-documents");
  const footer = document.getElementById("footer-links");
  function addLink(container, label, href) {
    if (!/^https?:\/\//i.test(href)) return;
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    container.append(link);
  }
  addLink(documents, "Resume", resumes[0]?.href);
  addLink(documents, "Transcript", transcript);
  documents.hidden = !documents.childElementCount;
  for (const resume of resumes.slice(1)) addLink(footer, resume.label + " résumé", resume.href);
}

function renderSite(site, projects) {
  renderExperience(experienceJobs(site.experience), projects);
  renderDocuments(site.resumes ?? defaultResumes, site.transcript ?? defaultTranscript);
  const hero = site.hero || {};
  const about = site.about || {};
  const skills = site.skills || {};
  const contact = site.contact || {};

  setText("brand-link", site.brand?.split(" / ")[0]);
  setText("hero-eyebrow", profileTitle(hero.eyebrow));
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
  const featuredProjects = projects
    .filter((item) => item.featured)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const ordered = ["company", "hobby"].flatMap(category => {
    const section = document.getElementById(category + "-projects");
    const grid = section.querySelector(".showcase-grid");
    const items = featuredProjects.filter(project => projectCategory(project) === category);
    grid.innerHTML = renderList(items, renderProjectCard);
    section.hidden = !items.length;
    return items;
  });

  document.getElementById("featured").hidden = !featuredProjects.length;

  // Preview videos and commands must use the same order as the rendered cards.
  return ordered;
}

function renderProjectCard(item) {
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

        <h4>${escapeHtml(item.title)}</h4>
        <p>${escapeHtml(preview)}</p>
        <ul class="showcase-tags">${tags}</ul>
        <div class="showcase-actions">
          <a class="button button-primary" href="project.html?slug=${encodeURIComponent(item.slug)}">Case study →</a>
          ${demoAction}
        </div>
      </div>
    </article>
  `;
}

// Store the position relative to the card so a resized viewport still returns to it.
function rememberProject(event) {
  const link = event.target.closest('a[href^="project.html"]');
  if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const card = link.closest(".showcase-card, .job-project");
  const view = {
    timeline: Boolean(link.closest(".job-project")),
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
    history.replaceState({ ...history.state, view }, "", view?.timeline ? "#all-projects" : "#featured");
  }
  if (!view) {
    document.querySelector("#featured").scrollIntoView({ behavior: "instant" });
    return;
  }
  const selector = view.timeline ? ".job-project a" : ".showcase-card a[href]";
  const link = [...document.querySelectorAll(selector)].find(a =>
    new URL(a.href).searchParams.get("slug") === view.slug);
  const card = link?.closest(".showcase-card, .job-project");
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
  renderSite(data.site || {}, data.projects || []);
  const featured = renderFeaturedProjects(data.projects || []);
  const preview = new URLSearchParams(location.search).get("preview");
  let config = data.site?.appearance;
  if (preview) {
    try { config = JSON.parse(preview); } catch { /* Use saved settings. */ }
  } else {
    trackAnalyticsEvent({ type: "site_view" });
  }
  const { enhance } = await import("./experience.js");
  await enhance(config, featured);
  if (history.state?.view || location.hash === "#return") {
    await document.fonts.ready;
    restoreProjects();
  }
}

async function revealPortfolio() {
  const intro = document.querySelector(".portfolio-intro");
  if (!intro || !intro.getClientRects().length) return;
  try {
    const portrait = document.getElementById("profile-image");
    const assets = [document.fonts.ready];
    if (!portrait.hidden) assets.push(portrait.decode());
    const paths = intro.querySelectorAll("path");
    const strokes = Array.from(paths).flatMap(path => path.getAnimations().map(a => a.finished));
    await Promise.allSettled([
      ...strokes,
      Promise.race([Promise.allSettled(assets), new Promise(resolve => setTimeout(resolve, 750))])
    ]);
    if (document.documentElement.dataset.motion === "Off" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Restore the scrollbar while the layout is still covered.
    intro.classList.add("leaving");
    intro.querySelector("svg").animate(
      { opacity: 0, transform: "translateY(-12px) scale(.95)" },
      { duration: 230, easing: "ease-in", fill: "forwards" }
    );
    await intro.animate(
      { transform: "translateY(-100%)" },
      { duration: 560, easing: "cubic-bezier(.76,0,.18,1)", fill: "forwards" }
    ).finished;
  } finally {
    intro.remove();
  }
}

bootstrap().catch((error) => {
  console.error(error);
  const description = document.getElementById("hero-description");
  if (description && !description.textContent.trim()) {
    description.textContent = "Portfolio details are temporarily unavailable. Please refresh to try again.";
  }
}).finally(revealPortfolio);
