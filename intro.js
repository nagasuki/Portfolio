// Only refresh the original starter text, preserving personalized introductions.
const original = "Gameplay Programmer focused on scalable gameplay systems, competitive-level input feel, and production-ready architecture. I build systems that are responsive for players, maintainable for teams, and ready to grow with the project.";

export function introText(description) {
  return description === original
    ? "I build responsive gameplay systems, multiplayer features and tools that teams can extend as their games grow."
    : description;
}
