// Defaults for existing sites. A saved empty array intentionally hides a section.
const originalJobs = [
  {
    "company": "Valon Studio",
    "role": "Full-Stack Game Developer",
    "type": "Contract",
    "start": "2026-08",
    "end": "2027-01",
    "details": "I built the slot mechanics, inventory, live events and battle pass for a social game. I also built tools that let designers publish balance changes directly from spreadsheets."
  },
  {
    "company": "Nanuq Co., Ltd.",
    "role": "Game Programmer",
    "type": "Full-time",
    "start": "2023-03",
    "end": "2026",
    "details": "For League of Bomb, I built a targeting system in Photon Quantum that finds the nearest valid tile when a shot is blocked. I also worked on guilds, chat and in-app purchases.\nI developed combat and projectile systems for Fortune Kingdom and multiplayer synchronization for an unannounced game."
  },
  {
    "company": "Cointalk Co., Ltd.",
    "role": "Game Developer",
    "type": "Full-time",
    "start": "2022-01",
    "end": "2022-12",
    "details": "I synchronized player movement in Buddy Beater and connected the Unity WebGL client to AWS GameLift for multiplayer sessions."
  }
];

const projectLists = [
  [
    { slug: "", title: "Unannounced social game", meta: "Unity · NestJS", summary: originalJobs[0].details }
  ],
  [
    { slug: "league-of-bomb", title: "League of Bomb", meta: "Unity · Mobile",
      summary: "I built a targeting system in Photon Quantum that finds the nearest valid tile when a shot is blocked. I also worked on guilds, chat and in-app purchases." },
    { slug: "camera-check-object", title: "Camera Check Object", meta: "Unity · Photon Quantum",
      summary: "I filtered visible targets on the client and validated captures on the server to keep multiplayer sessions in sync." },
    { slug: "fortune-kingdom", title: "Fortune Kingdom", meta: "Unity · C#",
      summary: "I developed the PvE combat and projectile systems using VContainer and UniTask." }
  ],
  [
    { slug: "buddy-beater", title: "Buddy Beater", meta: "Unity · WebGL",
      summary: "I synchronized player movement and connected the Unity WebGL client to AWS GameLift for multiplayer sessions." }
  ]
];

// Upgrade only the original copy. Preserve custom notes and intentionally empty lists.
export function experienceJobs(jobs = originalJobs) {
  return jobs.map(job => {
    if (Array.isArray(job.projects)) return job;
    const index = originalJobs.findIndex(item => item.company === job.company && item.start === job.start);
    if (index < 0) return { ...job, projects: [] };
    const original = job.details === originalJobs[index].details;
    return {
      ...job,
      details: original ? "" : job.details,
      projects: projectLists[index].map(project => ({ ...project, summary: original ? project.summary : "" }))
    };
  });
}

export const defaultResumes = [
  {
    "label": "Game Developer",
    "href": "https://drive.google.com/uc?export=download&id=1ZIlGN09JDtouZz2osYDTk7VGmkBbSje6"
  },
  {
    "label": "Software & Backend Engineer",
    "href": "https://drive.google.com/uc?export=download&id=1lFHBayHlgWzZjjx9SQzyxDbAFSOVgf8k"
  }
];
export const defaultTranscript = "https://drive.google.com/file/d/1PSmHBULfPWQ3PsLGBpHbj0iUH_IEQI6T/view?usp=sharing";

export function profileTitle(title) {
  return !title || /[|·]/.test(title) || title === "Gameplay Programmer"
    ? "Fullstack Game Developer"
    : title;
}
