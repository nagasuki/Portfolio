import { configureMotion, experiments, settings } from "./effects.js";

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const moving = () => root.dataset.motion !== "Off";
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
const caseUrl = p => "project.html?slug=" + encodeURIComponent(p.slug);

function landscape(options) {
  const hero = $(".hero");
  const world = document.createElement("div");
  world.className = "world";
  world.innerHTML = `
    <div class="horizon">
      <i class="sky"></i><i class="sun"></i><i class="clouds"></i>
      <i class="meteor"></i><i class="birds"></i>
      <i class="hills"></i><i class="forest"></i><i class="pines"></i><i class="ledge"></i>
      <button class="explorer" aria-label="Say hello to the explorer"><span></span></button>
      <output class="greeting" hidden></output>
    </div>`;
  hero.append(world);
  root.classList.add("has-world");
  const explorer = $(".explorer");
  const greeting = $(".greeting");
  let timer;
  explorer.onclick = () => {
    clearTimeout(timer);
    greeting.hidden = false;
    greeting.textContent = "Hello, player!";
    if (moving()) explorer.animate([
      { translate: "0 0" }, { translate: "0 -38%", offset: .46 }, { translate: "0 0" }
    ], { duration: 480, easing: "ease-in-out" });
    timer = setTimeout(() => greeting.hidden = true, 2000);
  };
  if (options.depth) {
    hero.onpointermove = event => {
      if (!moving() || !finePointer.matches || options.level === "Low") return;
      const x = event.clientX / innerWidth - .5;
      world.style.setProperty("--shift", (x * (options.level === "High" ? 32 : 17)) + "px");
    };
    hero.onpointerleave = () => world.style.removeProperty("--shift");
  }
  new IntersectionObserver(([entry]) => world.classList.toggle("sleep", !entry.isIntersecting)).observe(hero);
}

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
          a.textContent = p.title + " ↗";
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
  tree.hidden = toggle.hidden = false;
  $(".skills-layout").hidden = true;
  toggle.onclick = () => {
    tree.hidden = !tree.hidden;
    $(".skills-layout").hidden = !tree.hidden;
    toggle.textContent = tree.hidden ? "Skill tree" : "List view";
  };
}

function commands(projects) {
  const dialog = $("#palette"), input = dialog.querySelector("input"), list = $("#commands");
  const actions = [];
  const go = id => () => { location.hash = id; };
  actions.push(["whoami", $("#hero-first-name").textContent + " " + $("#hero-last-name").textContent, go("about")]);
  if (projects.length) actions.push(["projects", projects.length + " featured projects", go("featured")]);
  if (!$("#playground").hidden) actions.push(["play", "Open playground", go("playground")]);
  actions.push(["skills","Explore skills",go("skills")], ["contact","Get in touch",go("contact")]);
  for (const theme of ["light","dark"]) {
    actions.push(["theme " + theme, "Switch theme", () => {
      if (root.dataset.theme !== theme) $(".theme-toggle").click();
    }]);
  }
  for (const p of projects) actions.push([p.title,"Case study",() => location.assign(caseUrl(p))]);
  function filter() {
    list.replaceChildren();
    for (const [command, hint, run] of actions) {
      if (!(command+" "+hint).toLowerCase().includes(input.value.toLowerCase().trim())) continue;
      const button = document.createElement("button");
      const small = document.createElement("small");
      small.textContent = hint;
      button.append(command, small);
      button.onclick = () => { dialog.close(); run(); };
      list.append(button);
    }
    if (!list.children.length) list.textContent = "No matches. Try projects or theme.";
  }
  const open = () => {
    input.value = "";
    filter();
    dialog.showModal();
    input.focus();
  };
  $("#terminal").hidden = false;
  $("#terminal").onclick = open;
  dialog.querySelector(".query button").onclick = () => dialog.close();
  input.oninput = filter;
  dialog.onkeydown = event => {
    if (event.key === "Enter" && event.target === input) list.firstElementChild?.click();
    if (["ArrowDown","ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const items = [input, ...list.children];
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(items.indexOf(event.target)+step+items.length)%items.length].focus();
    }
  };
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (dialog.open) dialog.close(); else open();
    }
  });
}

function polish(options) {
  const counter = document.createElement("span");
  counter.className = "project-count";
  counter.setAttribute("aria-hidden","true");
  $("#featured h2").append(counter);
  const count = () => document.querySelectorAll(".showcase-card:not([hidden])").length;
  const refresh = () => counter.textContent = String(count()).padStart(2,"0");
  refresh();
  $("#filters").addEventListener("click", refresh);
  if (options.details && moving()) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      let value = 0;
      const step = setInterval(() => {
        if (++value >= count() || !moving()) {
          clearInterval(step);
          refresh();
        } else counter.textContent = String(value).padStart(2,"0");
      }, Math.min(55,500/Math.max(1,count())));
    });
    observer.observe(counter);
  }
  const email = $('#contact-links a[href^="mailto:"]');
  if (email) {
    const copy = document.createElement("button");
    copy.textContent = "Copy email";
    copy.setAttribute("aria-live","polite");
    email.after(copy);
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
    $(".site-header").append(marker);
    let timer;
    const update = () => {
      const fraction = Math.max(0,Math.min(1,scrollY / Math.max(1, document.documentElement.scrollHeight-innerHeight)));
      marker.style.left = `calc(${fraction * 100}% - ${fraction * 14}px)`;
      marker.hidden = scrollY < 24;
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

export function enhance(config, projects) {
  const options = settings(config);
  configureMotion(options);
  if (options.world) landscape(options);
  if (options.sky !== "Match theme") {
    root.style.setProperty("--landscape", options.sky === "Morning" ? "url(assets/day.png)" : "url(assets/dusk.png)");
  }
  showcase(options, projects);
  if (options.tree) skillTree(projects);
  polish(options);
  const enabled = Object.keys(experiments).filter(key => options[key]);
  if (enabled.length) {
    $("#playground").hidden = $("#play-link").hidden = false;
    import("./playground.js").then(module => module.mount(enabled)).catch(error => {
      console.error(error);
      $("#lab-help").textContent = "The playground could not load. Refresh to try again.";
    });
  }
  if (options.commands) commands(projects);
  if (["#playground","#skills","#about","#contact"].includes(location.hash)) {
    $(location.hash).scrollIntoView({behavior:"instant"});
  }
}
