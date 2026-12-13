import { commands } from "./navigation.js";
import { configureMotion, experiments, settings } from "./effects.js";

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const moving = () => root.dataset.motion !== "Off";
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
const caseUrl = p => "project.html?slug=" + encodeURIComponent(p.slug);

function showcase(options, projects) {
  document.querySelectorAll(".showcase-card").forEach((card, i) => {
    const project = projects[i];
    card.addEventListener("click", event => {
      const target = event.target.closest('a[href^="project.html"]');
      if (!target || event.ctrlKey || event.metaKey || event.shiftKey) return;
      document.querySelector(".opening-story")?.classList.remove("opening-story");
      card.classList.add("opening-story");
    });
    const media = card.querySelector(".showcase-media");
    const link = media.querySelector("a");
    for (const tag of card.querySelectorAll(".showcase-tags li")) {
      const tech = tag.textContent;
      if (/unity|photon|ecs|quantum|network|cloudflare|vr|saas/i.test(tech)) {
        tag.dataset.icon = /unity|vr/i.test(tech) ? "◇" : /cloudflare|saas/i.test(tech) ? "☁" : "⌘";
      }
    }
    if (options.cards) {
      card.onpointermove = e => {
        if (!finePointer.matches || !moving() || options.level === "Low") return;
        const box = card.getBoundingClientRect();
        const x = (e.clientX-box.left)/box.width;
        const y = (e.clientY-box.top)/box.height;
        const angle = options.level === "High" ? 7 : 4;
        card.style.transform = `perspective(950px) rotateY(${(x-.5)*angle}deg) rotateX(${(.5-y)*angle}deg)`;
        card.style.setProperty("--light", `${x*100}% ${y*100}%`);
      };
      card.onpointerleave = () => {
        card.style.removeProperty("transform");
        card.style.removeProperty("--light");
      };
    }
    if (!options.videos || !link || project.mediaType !== "video" || !project.mediaSrc) return;
    let timer, video;
    const stop = () => {
      clearTimeout(timer);
      if (!video) return;
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
      video = null;
    };
    link.onpointerenter = () => {
      if (!moving() || !finePointer.matches || navigator.connection?.saveData) return;
      timer = setTimeout(() => {
        const clip = document.createElement("video");
        video = clip;
        clip.muted = true;
        clip.playsInline = true;
        clip.className = "trailer";
        clip.setAttribute("aria-hidden","true");
        clip.onplaying = () => clip.classList.add("playing");
        clip.ontimeupdate = () => { if (clip.currentTime >= 8) clip.pause(); };
        clip.src = project.mediaSrc;
        link.prepend(clip);
        clip.play().catch(() => { if (clip === video) stop(); });
      }, 350);
    };
    link.onpointerleave = stop;
    document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  });
}

function skillTree(projects) {
  const tree = $("#skill-tree"), toggle = $("#skill-switch");
  const groups = [
    ["Gameplay", "Unity", "C#", "UniTask", "VR"],
    ["Multiplayer", "Photon Quantum", "Mirror Networking", "AWS GameLift", "REST API"],
    ["Web", "TypeScript", "Next.js", "React", "Cloudflare"]
  ];
  const branches = document.createElement("div");
  branches.className = "branches";
  const results = document.createElement("div");
  results.className = "skill-results";
  results.setAttribute("aria-live","polite");
  tree.append(branches, results);
  for (const [name, ...skills] of groups) {
    const branch = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = name;
    branch.append(title);
    for (const skill of skills) {
      const work = projects.filter(p => [...(p.stack || []), ...(p.tags || [])]
        .some(tag => tag.toLowerCase().startsWith(skill.toLowerCase())));
      if (!work.length) continue;
      const node = document.createElement("button");
      node.textContent = skill;
      node.setAttribute("aria-pressed","false");
      node.onclick = () => {
        branches.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === node)));
        results.replaceChildren();
        const heading = document.createElement("h3");
        heading.textContent = skill + " in practice";
        results.append(heading);
        for (const p of work) {
          const a = document.createElement("a");
          a.textContent = p.title + " →";
          a.href = caseUrl(p);
          const summary = document.createElement("p");
          summary.textContent = (p.summary || "").split(/(?<=[.!?])\s/)[0];
          results.append(a, summary);
        }
      };
      branch.append(node);
    }
    if (branch.children.length > 1) branches.append(branch);
  }
  const first = branches.querySelector("button");
  if (!first) return;
  (branches.querySelector("div:nth-child(2) button") || first).click();
  toggle.hidden = false;
  const mobile = matchMedia("(max-width: 720px)");
  const showList = enabled => {
    tree.hidden = enabled;
    $(".skills-layout .skill-group").hidden = !enabled;
    toggle.textContent = enabled ? "Explore by project" : "List view";
  };
  showList(mobile.matches);
  mobile.addEventListener("change", () => showList(mobile.matches));
  toggle.onclick = () => showList(!tree.hidden);
}

function polish(options) {
  const email = $(".email-address");
  if (email) {
    const copy = document.createElement("button");
    copy.textContent = "Copy email";
    copy.setAttribute("aria-live","polite");
    $("#footer-links").append(copy);
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(email.textContent);
        copy.textContent = "✓ Copied";
      } catch {
        const range = document.createRange();
        range.selectNodeContents(email);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        copy.textContent = "Select Copy";
      }
      setTimeout(() => copy.textContent = "Copy email", 2200);
    };
  }
  if (options.traveler) {
    const marker = document.createElement("i");
    marker.className = "traveler";
    marker.setAttribute("aria-hidden","true");
    const track = document.createElement("div");
    track.className = "travel-track";
    track.append(marker);
    $(".site-header").append(track);
    let timer;
    const update = () => {
      const fraction = Math.max(0,Math.min(1,scrollY / Math.max(1, document.documentElement.scrollHeight-innerHeight)));
      marker.style.left = `calc(${fraction * 100}% - ${fraction * 14}px)`;
      track.hidden = scrollY < 24;
      track.style.setProperty("--progress", fraction * 100 + "%");
      marker.classList.add("walking");
      clearTimeout(timer);
      timer = setTimeout(() => marker.classList.remove("walking"), 150);
    };
    update();
    addEventListener("scroll", update, { passive:true });
    new ResizeObserver(update).observe(document.body);
  }
  for (const button of document.querySelectorAll(".hero-actions .button")) {
    button.onpointermove = e => {
      if (!finePointer.matches || !root.classList.contains("detail-motion")) return;
      const box = button.getBoundingClientRect();
      button.style.translate = `${(e.clientX-box.left-box.width/2)*.045}px ${(e.clientY-box.top-box.height/2)*.09}px`;
    };
    button.onpointerleave = () => button.style.removeProperty("translate");
  }
}

export async function enhance(config, projects) {
  const options = settings(config);
  configureMotion(options);
  showcase(options, projects);
  if (options.tree) skillTree(projects);
  polish(options);
  const enabled = Object.keys(experiments).filter(key => options[key]);
  if (enabled.length) {
    $("#playground").hidden = $("#play-link").hidden = false;
    await import("./playground.js").then(module => module.mount(enabled)).catch(error => {
      console.error(error);
      $("#lab-help").textContent = "The playground could not load. Refresh to try again.";
    });
  }
  if (options.commands) commands(projects, $("h1").textContent, "");
  if (["#featured","#company-projects","#hobby-projects","#playground","#skills","#about","#contact"].includes(location.hash)) {
    $(location.hash).scrollIntoView({behavior:"instant"});
  }
}
