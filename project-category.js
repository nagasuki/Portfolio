// Older records have no category until the project is saved in the editor.
const companyProjects = new Set([
  "league-of-bomb", "camera-check-object", "fortune-kingdom", "buddy-beater"
]);

export function projectCategory({category, slug}) {
  if (category === "company" || category === "hobby") return category;
  return companyProjects.has(slug) ? "company" : "hobby";
}
