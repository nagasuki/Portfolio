export const experiments = {
  path: "A* pathfinding", physics: "Physics", net: "Prediction", terrain: "Terrain", shader: "Shader lab"
};
const switches = {
  world: "Living landscape", depth: "Parallax", cards: "Card tilt and light",
  videos: "Muted video previews", details: "Button and page motion",
  traveler: "Walking scroll marker", tree: "Skill tree", commands: "Command palette",
  adaptive: "Reduce effects on slower devices"
};
const choices = {
  level: ["Intensity", "Medium", "Low", "High", "Off"],
  sky: ["Landscape", "Match theme", "Morning", "Sunset"]
};

const optionalEffects = new Set(["world", "cards", "details", "traveler", "tree"]);

export function settings(input = {}) {
  const result = {};
  for (const [key, [, ...options]] of Object.entries(choices)) {
    result[key] = options.includes(input?.[key]) ? input[key] : options[0];
  }
  for (const key of [...Object.keys(switches), ...Object.keys(experiments)]) {
    result[key] = input?.[key] ?? !optionalEffects.has(key);
  }
  return result;
}

export function configureMotion(options) {
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const limited = options.adaptive && (navigator.hardwareConcurrency <= 2 ||
    navigator.deviceMemory <= 2 || navigator.connection?.saveData);
  const update = () => {
    root.dataset.motion = reduce.matches || limited ? "Off" : options.level;
    root.classList.toggle("detail-motion", options.details && root.dataset.motion !== "Off");
    root.dataset.sky = options.sky;
  };
  update();
  reduce.addEventListener("change", update);
}

export function appearanceEditor(initial) {
  const form = document.querySelector("#appearance-form");
  const values = settings(initial);
  form.replaceChildren();
  for (const [title, group] of [["Presentation", choices], ["Effects and tools", switches], ["Playground experiments", experiments]]) {
    const fieldset = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = title;
    fieldset.append(legend);
    for (const [key, entry] of Object.entries(group)) {
      const label = document.createElement("label");
      const select = Array.isArray(entry);
      const control = document.createElement(select ? "select" : "input");
      control.name = key;
      if (select) {
        for (const value of entry.slice(1)) control.add(new Option(value, value));
        control.value = values[key];
        label.append(entry[0], control);
      } else {
        control.type = "checkbox";
        control.checked = values[key];
        label.append(control, entry);
      }
      fieldset.append(label);
    }
    form.append(fieldset);
  }
  const read = () => Object.fromEntries(Object.keys(values).map(key => {
    const el = form.elements.namedItem(key);
    return [key, el.type === "checkbox" ? el.checked : el.value];
  }));
  document.querySelector("#preview-effects").onclick = () => {
    const url = new URL("index.html", location.href);
    url.searchParams.set("preview", JSON.stringify(read()));
    window.open(url, "_blank", "noopener");
  };
  return read;
}
