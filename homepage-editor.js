import { experienceJobs, defaultResumes, defaultTranscript, profileTitle } from "./profile.js";
import { introText } from "./intro.js";

const datePattern = "[1-9][0-9]{3}(-(0[1-9]|1[0-2]))?";
const position = [
  ["company", "Company", {required:true}],
  ["role", "Job title", {required:true}],
  ["start", "Start date", {required:true, pattern:datePattern, placeholder:"2023-03"}],
  ["end", "End date", {pattern:datePattern, placeholder:"Present"}],
  ["type", "Employment type", {placeholder:"Full-time, Contract, Freelance"}],
  ["details", "Company overview (optional)", {rows:2, placeholder:"Start a new line for each paragraph."}]
];
const work = [
  ["slug", "Project page", {}],
  ["title", "Display name", {required:true}],
  ["meta", "Technology or platform (optional)", {placeholder:"Unity · Mobile"}],
  ["summary", "Your work on this project", {rows:3, placeholder:"Describe your contribution to this project."}]
];

function fillProjectOptions(select, projects, slug) {
  select.replaceChildren(new Option("No link (unannounced project)", ""));
  for (const project of projects) select.add(new Option(project.title, project.slug));
  if (slug && !projects.some(project => project.slug === slug)) {
    select.add(new Option("Unavailable – " + slug, slug));
  }
  select.value = slug || "";
}

function workEditor(row, entries, getProjects) {
  const group = document.createElement("div");
  group.className = "job-editor";
  const list = document.createElement("div");
  const add = document.createElement("button");
  add.type = "button";
  add.className = "button button-secondary";
  add.textContent = "+ Add project";
  group.append(list, add);
  row.append(group);
  return collection(list, add, work, entries, getProjects);
}

const link = [
  ["label", "Label", {required:true}],
  ["href", "URL", {type:"url", required:true, pattern:"https?://.+", placeholder:"https://"}]
];
const system = [
  ["title", "System name", {required:true}],
  ["description", "Description", {rows:3}],
  ["tags", "Tags, one per line", {rows:2}]
];
const lines = value => value.split("\n").map(line => line.trim()).filter(Boolean);

// Move the actual controls so unsaved edits follow their entry.
function collection(list, add, fields, items, getProjects) {
  const nested = new WeakMap();
  list.replaceChildren();

  function append(item) {
    const row = document.createElement("fieldset");
    row.className = "admin-grid";
    const legend = document.createElement("legend");
    row.append(legend);
    for (const [key, title, props] of fields) {
      const label = document.createElement("label");
      label.textContent = title;
      const input = document.createElement(key === "slug" ? "select" : props.rows ? "textarea" : "input");
      Object.assign(input, props, {name:key});
      input.value = Array.isArray(item[key]) ? item[key].join("\n") : item[key] ?? "";
      if (key === "slug") {
        fillProjectOptions(input, getProjects(), item.slug);
        input.onchange = () => {
          if (!input.value) return;
          const title = row.elements.namedItem("title");
          title.value = input.selectedOptions[0].textContent;
          title.oninput();
        };
      }
      if (key === (fields === work ? "title" : fields[0][0])) {
        const refresh = () => legend.textContent = input.value.trim() || title;
        input.oninput = refresh;
        refresh();
      }
      label.append(input);
      row.append(label);
    }
    if (fields === position) {
      nested.set(row, workEditor(row, item.projects || [], getProjects));
    }
    const actions = document.createElement("div");
    actions.className = "entry-actions";
    function action(text, handler) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.onclick = handler;
      actions.append(button);
    }
    action("↑ Move up", () => {
      row.previousElementSibling?.before(row);
      row.querySelector("input,select").focus();
    });
    action("↓ Move down", () => {
      row.nextElementSibling?.after(row);
      row.querySelector("input,select").focus();
    });
    action("Remove", () => {
      if (confirm('Remove “' + legend.textContent + '”? Save Site to publish this change.')) {
        const next = row.nextElementSibling || row.previousElementSibling;
        row.remove();
        (next?.querySelector("input,select") || add).focus();
      }
    });
    row.append(actions);
    list.append(row);
    return row;
  }
  items.forEach(append);
  add.onclick = () => append({}).querySelector("input,select").focus();

  return () => Array.from(list.children, row => {
    const entry = {};
    if (nested.has(row)) entry.projects = nested.get(row)();
    for (const [key] of fields) {
      const input = row.elements.namedItem(key);
      const value = input.value.trim();
      input.setCustomValidity(input.required && !value ? "Please fill in this field." : "");
      entry[key] = key === "tags" ? lines(value) : value;
    }
    if (entry.start && entry.end && entry.start.slice(0, entry.end.length) > entry.end) {
      row.elements.namedItem("end").setCustomValidity("End date must be on or after the start date.");
    }
    return entry;
  });
}

export function editHomepage(site, getProjects) {
  const form = document.getElementById("site-form");
  form.onsubmit = event => event.preventDefault();
  const {hero = {}, about = {}, contact = {}, skills = {}} = site;
  const links = contact.links || [];
  const values = {
    brand:site.brand?.split(" / ")[0] || "TIYANON SAHASUKEE", photo:about.profileImage,
    first:hero.name?.first, last:hero.name?.last, roles:profileTitle(hero.eyebrow),
    transcript:site.transcript ?? defaultTranscript,
    intro:introText(hero.description), availability:hero.status?.title, location:hero.status?.subtitle,
    phone:links.find(x => x.href.startsWith("tel:"))?.href.slice(4),
    email:links.find(x => x.href.startsWith("mailto:"))?.href.slice(7).split("?")[0],
    contactHeading:contact.heading, contactText:contact.description,
    aboutHeading:about.heading, profileName:about.profileName, bio:about.profileDescription,
    focus:hero.focusList, skillsHeading:skills.heading, hard:skills.hard, soft:skills.soft
  };
  for (const [name, value] of Object.entries(values)) {
    form.elements.namedItem(name).value = Array.isArray(value) ? value.join("\n") : value ?? "";
  }
  const editor = (id, addId, fields, items) => collection(
    document.getElementById(id), document.getElementById(addId), fields, items, getProjects
  );
  const jobs = editor("jobs", "add-job", position, experienceJobs(site.experience));
  const social = editor("social", "add-social", link, links.filter(x => /^https?:/i.test(x.href)));
  const resumes = editor("resumes", "add-resume", link, site.resumes ?? defaultResumes);
  const systems = editor("systems", "add-system", system, site.moreProjects || []);

  function refreshProjects(previousSlug, newSlug) {
    for (const select of form.querySelectorAll(".job-editor select")) {
      const slug = previousSlug && select.value === previousSlug ? newSlug : select.value;
      fillProjectOptions(select, getProjects(), slug);
    }
  }

  function read(current) {
    const experience = jobs(), profiles = social(), downloads = resumes(), moreProjects = systems();
    const invalid = form.querySelector(":invalid");
    if (invalid) {
      invalid.closest("details").open = true;
      form.reportValidity();
      return null;
    }
    const v = Object.fromEntries(Object.keys(values).map(key => [key, form.elements.namedItem(key).value.trim()]));
    const contacts = [];
    if (v.phone) contacts.push({label:"Phone", href:"tel:" + v.phone});
    if (v.email) contacts.push({label:"Email", href:"mailto:" + v.email});
    return {
      ...current, experience, transcript:v.transcript, resumes:downloads, moreProjects,
      brand:[v.brand, ...(current.brand || "").split(" / ").slice(1)].join(" / "),
      hero:{...hero, name:{first:v.first, last:v.last}, eyebrow:v.roles, description:v.intro,
        status:{...hero.status, title:v.availability, subtitle:v.location}, focusList:lines(v.focus)},
      about:{...about, heading:v.aboutHeading, profileName:v.profileName, profileImage:v.photo, profileDescription:v.bio},
      contact:{...contact, heading:v.contactHeading, description:v.contactText, links:[...contacts, ...profiles]},
      skills:{...skills, heading:v.skillsHeading, hard:lines(v.hard), soft:lines(v.soft)}
    };
  }
  return {read, refreshProjects};
}
