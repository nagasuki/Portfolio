import { defaultJobs, defaultResumes } from "./profile.js";
import { introText } from "./intro.js";

const datePattern = "[1-9][0-9]{3}(-(0[1-9]|1[0-2]))?";
const position = [
  ["company", "Company", {required:true}],
  ["role", "Job title", {required:true}],
  ["start", "Start date", {required:true, pattern:datePattern, placeholder:"2023-03"}],
  ["end", "End date", {pattern:datePattern, placeholder:"Present"}],
  ["type", "Employment type", {placeholder:"Full-time, Contract, Freelance"}],
  ["details", "Work details (optional)", {rows:5, placeholder:"Start a new line for each paragraph."}]
];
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
function collection(id, addId, fields, items) {
  const list = document.getElementById(id);
  const add = document.getElementById(addId);
  list.replaceChildren();

  function append(item) {
    const row = document.createElement("fieldset");
    row.className = "admin-grid";
    const legend = document.createElement("legend");
    row.append(legend);
    for (const [key, title, props] of fields) {
      const label = document.createElement("label");
      label.textContent = title;
      const input = document.createElement(props.rows ? "textarea" : "input");
      Object.assign(input, props, {name:key});
      input.value = Array.isArray(item[key]) ? item[key].join("\n") : item[key] ?? "";
      if (key === fields[0][0]) {
        const refresh = () => legend.textContent = input.value.trim() || title;
        input.oninput = refresh;
        refresh();
      }
      label.append(input);
      row.append(label);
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
      row.querySelector("input").focus();
    });
    action("↓ Move down", () => {
      row.nextElementSibling?.after(row);
      row.querySelector("input").focus();
    });
    action("Remove", () => {
      if (confirm('Remove “' + legend.textContent + '”? Save Site to publish this change.')) {
        const next = row.nextElementSibling || row.previousElementSibling;
        row.remove();
        (next?.querySelector("input") || add).focus();
      }
    });
    row.append(actions);
    list.append(row);
    return row;
  }
  items.forEach(append);
  add.onclick = () => append({}).querySelector("input").focus();

  return () => Array.from(list.children, row => {
    const entry = {};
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

export function editHomepage(site) {
  const form = document.getElementById("site-form");
  form.onsubmit = event => event.preventDefault();
  const {hero = {}, about = {}, contact = {}, skills = {}} = site;
  const links = contact.links || [];
  const values = {
    brand:site.brand?.split(" / ")[0] || "Nagasuki", photo:about.profileImage,
    first:hero.name?.first, last:hero.name?.last, roles:hero.eyebrow,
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
  const jobs = collection("jobs", "add-job", position, site.experience ?? defaultJobs);
  const social = collection("social", "add-social", link, links.filter(x => /^https?:/i.test(x.href)));
  const resumes = collection("resumes", "add-resume", link, site.resumes ?? defaultResumes);
  const systems = collection("systems", "add-system", system, site.moreProjects || []);

  return current => {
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
      ...current, experience, resumes:downloads, moreProjects,
      brand:[v.brand, ...(current.brand || "").split(" / ").slice(1)].join(" / "),
      hero:{...hero, name:{first:v.first, last:v.last}, eyebrow:v.roles, description:v.intro,
        status:{...hero.status, title:v.availability, subtitle:v.location}, focusList:lines(v.focus)},
      about:{...about, heading:v.aboutHeading, profileName:v.profileName, profileImage:v.photo, profileDescription:v.bio},
      contact:{...contact, heading:v.contactHeading, description:v.contactText, links:[...contacts, ...profiles]},
      skills:{...skills, heading:v.skillsHeading, hard:lines(v.hard), soft:lines(v.soft)}
    };
  };
}
