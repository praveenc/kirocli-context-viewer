// The replay, the theme switch, the Waterfall or Table switch and the copy button. Without JavaScript
// the page shows request 20 of the sample session and hides these controls.

// The invented session in tests/helpers/sample-session.ts, one line per request: tokens used, tokens
// added, tokens per part (system prompt, tool schemas, skills, tool output, sub-agents, everything
// else), what the agent did, and the color of that step.
const REQUESTS = [
  [18016, 18016, [3846, 12308, 923, 0, 462, 477], "Loads tools, skills and the system prompt", "schemas"],
  [18044, 28, [3846, 12308, 923, 0, 462, 505], "You: Add a dark mode toggle", "other"],
  [19574, 1530, [3846, 12308, 923, 1522, 462, 513], "Reads src/App.tsx", "output"],
  [19586, 12, [3846, 12308, 923, 1522, 462, 525], "Finds no theme handling", "other"],
  [19770, 184, [3846, 12308, 923, 1598, 462, 633], "Three web searches fail", "calls"],
  [19778, 8, [3846, 12308, 923, 1598, 462, 641], "Tells you search is failing", "other"],
  [20208, 430, [3846, 12715, 923, 1598, 462, 664], "Loads a docs search tool", "schemas"],
  [20274, 66, [3846, 12715, 923, 1634, 462, 694], "Searches the docs", "output"],
  [20286, 12, [3846, 12715, 923, 1634, 462, 706], "Suggests a text contrast", "other"],
  [21434, 1148, [3846, 12715, 2054, 1634, 462, 723], "Loads the frontend-design skill", "skills"],
  [21458, 24, [3846, 12715, 2054, 1642, 462, 739], "Writes src/styles.css", "calls"],
  [21460, 2, [3846, 12715, 2054, 1642, 462, 741], "Says it is done", "other"],
  [22996, 1536, [3846, 12715, 2054, 3166, 462, 753], "Reads src/App.tsx again", "output"],
  [23018, 22, [3846, 12715, 2054, 3172, 462, 769], "Writes src/App.tsx", "calls"],
  [23024, 6, [3846, 12715, 2054, 3171, 462, 776], "Says the toggle works", "other"],
  [23066, 42, [3846, 12715, 2054, 3194, 462, 795], "rm -rf build is denied", "calls"],
  [23074, 8, [3846, 12715, 2054, 3194, 462, 803], "Says it could not clear the cache", "other"],
  [23078, 4, [3846, 12715, 2054, 3194, 462, 807], "You: Add tests", "other"],
  [24650, 1572, [3846, 12715, 2054, 4714, 462, 859], "Reads src/App.tsx again", "output"],
  [24656, 6, [3846, 12715, 2054, 4715, 462, 864], "Says it added tests", "other"],
  [54662, 30006, [3846, 12715, 2054, 34699, 462, 886], "Runs npm test with verbose output", "output"],
  [54680, 18, [3846, 12715, 2054, 34698, 462, 905], "63 of 64 tests pass", "other"],
  [54736, 56, [3846, 12715, 2054, 34716, 462, 943], "You cancel opening a page", "calls"],
  [54742, 6, [3846, 12715, 2054, 34716, 462, 949], "Notes that you cancelled", "other"],
];
const LAST = REQUESTS.length - 1;
const WINDOW = 200_000;
const byId = (id) => document.getElementById(id);
const short = (n) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`);
const full = (n) => n.toLocaleString("en-US");

// --- replay ---
const replay = byId("replay");
const play = byId("play");
const scrub = byId("scrub");
const feed = [...byId("feed").children];
const fixes = [...byId("fixes").children];
const parts = [...replay.querySelectorAll("[data-part]")];
const graph = replay.querySelector(".graph");
const jumps = [...graph.querySelectorAll(".jump")];
const requests = [...byId("requests").children];
const latest = byId("latest");
const widest = Math.max(...REQUESTS[LAST][2]);

function show(r) {
  const [used, , tokens] = REQUESTS[r];
  const percent = `${((used / WINDOW) * 100).toFixed(1)}`;
  const jump = Math.max(0, ...REQUESTS.slice(1, r + 1).map(([, added]) => added));
  // requests 4 (three failed searches) and 15 (one denied command)
  const failed = (r >= 4 ? 3 : 0) + (r >= 15 ? 1 : 0);
  scrub.value = String(r);
  scrub.setAttribute("aria-valuetext", `Request ${r} of ${LAST}, ${percent} percent of the window used`);
  byId("position").textContent = `Request ${r} of ${LAST}`;
  byId("used").textContent = `${percent}%`;
  byId("tokens").textContent = full(used);
  byId("jump").textContent = jump ? `+${short(jump)}` : "0";
  byId("failed").textContent = String(failed);
  byId("failed").classList.toggle("bad", failed > 0);
  graph.style.setProperty("--at", `${((r + 1) / REQUESTS.length) * 100}%`);
  // The axis of the chart ends at 30%.
  latest.style.setProperty("--share", `${(used / WINDOW / 0.3) * 100}%`);
  latest.textContent = `${percent}%`;
  for (const j of jumps) j.hidden = r < Number(j.dataset.from) || r >= Number(j.dataset.to ?? REQUESTS.length);
  requests.forEach((n, i) => n.classList.toggle("now", i === r));
  for (const b of parts) {
    const n = tokens[Number(b.dataset.part)];
    b.textContent = short(n);
    b.nextElementSibling.firstElementChild.style.width = `${(n / widest) * 100}%`;
  }
  feed.forEach((li, i) => {
    const step = REQUESTS[r - i];
    li.hidden = !step;
    if (!step) return;
    const [dot, text, added] = li.children;
    dot.className = `dot ${step[4]}`;
    text.textContent = step[3];
    added.textContent = `+${full(step[1])}`;
  });
  for (const li of fixes) li.hidden = r < Number(li.dataset.from);
}

let timer = 0;
function stop() {
  clearInterval(timer);
  timer = 0;
  replay.classList.remove("playing");
  play.querySelector("span").textContent = "Replay";
}
function start(from) {
  stop();
  replay.classList.add("playing");
  play.querySelector("span").textContent = "Pause";
  let r = from;
  show(r);
  timer = setInterval(() => {
    r += 1;
    show(r);
    if (r === LAST) stop();
  }, 650);
}

// It plays once by itself when it comes into view, unless the visitor used it first or prefers less motion.
const seen = new IntersectionObserver(
  (entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    seen.disconnect();
    start(0);
  },
  { threshold: 0.3 },
);
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) seen.observe(replay);

play.addEventListener("click", () => {
  seen.disconnect();
  const r = Number(scrub.value);
  if (timer) stop();
  else start(r >= 20 ? 0 : r);
});
scrub.addEventListener("input", () => {
  seen.disconnect();
  stop();
  show(Number(scrub.value));
});
show(Number(scrub.value)); // a browser can restore the slider after a reload

// --- theme: the system decides until the visitor uses the switch ---
const theme = byId("theme");
const system = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (document.documentElement.dataset.theme ?? (system.matches ? "dark" : "light")) === "dark";
const nameTheme = () => theme.setAttribute("aria-label", isDark() ? "Switch to light mode" : "Switch to dark mode");
theme.addEventListener("click", () => {
  const next = isDark() ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("kcv-site-theme", next);
  } catch {
    // storage is blocked: the choice lasts until the page closes
  }
  nameTheme();
});
system.addEventListener("change", nameTheme);
nameTheme();

// --- waterfall or table ---
const view = byId("view");
view.addEventListener("click", (e) => {
  const chosen = e.target.closest("button")?.dataset.view;
  if (!chosen) return;
  for (const b of view.children) b.setAttribute("aria-pressed", String(b.dataset.view === chosen));
  byId("turns").hidden = chosen !== "turns";
  byId("table").hidden = chosen !== "table";
});

// --- copy the install commands ---
const copy = byId("copy");
copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(byId("commands").textContent);
    copy.textContent = "Copied";
  } catch {
    copy.textContent = "Copy failed";
  }
  setTimeout(() => (copy.textContent = "Copy commands"), 2500);
});
