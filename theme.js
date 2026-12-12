// Run before the stylesheet so a saved choice applies on the first paint.
(() => {
  const key = "portfolio-theme";
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const chromeColor = document.querySelector('meta[name="theme-color"]');
  let choice;
  let button;

  function apply() {
    const dark = choice === "dark" || (choice !== "light" && system.matches);
    root.dataset.theme = dark ? "dark" : "light";
    chromeColor.content = dark ? "#191c29" : "#f3f5fa";
    if (button) {
      const label = dark ? "Light mode" : "Dark mode";
      button.title = "Switch to " + label.toLowerCase();
      button.setAttribute("aria-label", button.title);
      button.textContent = label;
    }
  }

  try {
    choice = localStorage.getItem(key);
  } catch {
    // Storage can be blocked. Keep the switch usable for this page.
  }
  apply();
  system.addEventListener("change", apply);
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) {
      choice = event.newValue;
      apply();
    }
  });
  document.addEventListener("DOMContentLoaded", () => {
    button = document.querySelector(".theme-toggle");
    apply();
    button.hidden = false;
    button.addEventListener("click", () => {
      choice = root.dataset.theme === "dark" ? "light" : "dark";
      apply();
      try {
        localStorage.setItem(key, choice);
      } catch {
        // The current page still uses the selected colors.
      }
    });
  });
})();
