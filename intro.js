// Only refresh the original starter text, preserving personalized introductions.
const original = "Gameplay Programmer focused on scalable gameplay systems, competitive-level input feel, and production-ready architecture. I build systems that are responsive for players, maintainable for teams, and ready to grow with the project.";

export function introText(description) {
  return description === original
    ? "I’m a game developer with over four years of experience building multiplayer games in Unity and C#. I work on everything from player controls and networking with Photon Quantum to backend services with NestJS, PostgreSQL and Redis."
    : description;
}
