const $ = selector => document.querySelector(selector);

export function initializeNavigation() {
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
    if (isOpen && !nav.contains(event.target) && !toggle.contains(event.target)) {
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

export function commands(projects, name, home) {
  const dialog = $("#palette"), input = dialog.querySelector("input"), list = $("#commands");
  const actions = [];
  const go = id => () => { location.assign(home + "#" + id); };
  actions.push(["whoami", name, go("about")]);
  if (projects.length) actions.push(["projects", projects.length + " featured projects", go("featured")]);
  if (!$("#play-link").hidden) actions.push(["play", "Open playground", go("playground")]);
  actions.push(["skills","Explore skills",go("skills")], ["contact","Get in touch",go("contact")]);
  for (const theme of ["light","dark"]) {
    actions.push(["theme " + theme, "Switch theme", () => {
      if (document.documentElement.dataset.theme !== theme) $(".theme-toggle").click();
    }]);
  }
  for (const p of projects) actions.push([p.title, "Case study", () => {
    const href = "project.html?slug=" + encodeURIComponent(p.slug);
    const card = [...document.querySelectorAll(".showcase-video-link")].find(a => a.getAttribute("href") === href);
    if (card) card.click();
    else location.assign(href);
  }]);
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
