// Fooder web app
// Loads nearby restaurants from the API, shows them as a swipe deck,
// and times how long it takes to pick one.

const RADIUS_MILES = 10;
const DOWNTOWN = { lat: 33.9583, lng: -83.3757, label: "downtown Athens" };
const SWIPE_THRESHOLD = 90; // pixels a card must travel to count as a swipe

// Emoji and background tint per category (stand-ins until real photos)
const LOOKS = {
  "Southern": ["🍗", "#FFE3B8"],
  "Breakfast & Brunch": ["🥞", "#FFEDB0"],
  "Latin-Asian Fusion": ["🌮", "#D9F0D2"],
  "American": ["🍔", "#FFD8CC"],
  "Seafood": ["🦪", "#D5ECF2"],
  "Pizza": ["🍕", "#FFD4C2"],
  "Steakhouse": ["🥩", "#F3D3D0"],
  "Mediterranean": ["🫒", "#E2EBCB"],
  "BBQ": ["🍖", "#F6D7BD"],
  "Latin American": ["🌯", "#E6F2C6"],
  "Cafe": ["🥐", "#F7E6CC"],
  "Pub": ["🍺", "#FCE7A6"],
  "Burgers": ["🍟", "#FFE0A3"],
  "Chicken": ["🐔", "#FFE9C7"],
};
const looksFor = (category) => LOOKS[category] || ["🍽️", "#F1F1F1"];

// ---- State ----
let deck = [];            // restaurants still to show, in order
let likedCategories = {}; // category -> score, raised by "more like this"
let likedPrices = {};     // price -> score
let swipes = 0;
let startedAt = 0;
let clockTimer = null;
let origin = DOWNTOWN;
let runNote = "";         // tester note for the current timed run (test mode only)

// ---- Helpers ----
const $ = (id) => document.getElementById(id);
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function show(screenId) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === screenId));
}

function formatSeconds(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function addressLine(r) {
  return `${r.address.street}, ${r.address.city}, ${r.address.state} ${r.address.zip}`;
}

// Saved results for the timed test (kept on this phone only)
function readLog() {
  try { return JSON.parse(localStorage.getItem("fooder-log") || "[]"); } catch { return []; }
}
function writeLog(rows) {
  try { localStorage.setItem("fooder-log", JSON.stringify(rows)); } catch { /* storage blocked */ }
}

// Test mode: only runs started in test mode are timed into the log,
// and each one needs a tester note first.
function isTestMode() {
  try { return localStorage.getItem("fooder-test-mode") === "on"; } catch { return false; }
}
function setTestMode(on) {
  try { localStorage.setItem("fooder-test-mode", on ? "on" : "off"); } catch { /* storage blocked */ }
  updateStartScreen();
}
function updateStartScreen() {
  const testing = isTestMode();
  $("test-banner").hidden = !testing;
  const ready = !testing || $("tester-note").value.trim() !== "";
  $("use-location").disabled = !ready;
  $("use-downtown").disabled = !ready;
}

const median = (nums) => {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

// ---- Loading ----
// `runStart` is when the person tapped a start button, so the timer includes
// waiting for location and loading, the same as a stopwatch would.
async function loadDeck(from, runStart = Date.now()) {
  origin = from;
  $("start-msg").textContent = "Finding places near you…";
  const url = `/restaurants/nearby?lat=${from.lat}&lng=${from.lng}&radius=${RADIUS_MILES}`;
  let restaurants;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    restaurants = await res.json();
  } catch {
    $("start-msg").textContent = "Couldn't load restaurants. Check your connection and try again.";
    return;
  }
  $("start-msg").textContent = "";

  if (restaurants.length === 0) {
    $("start-msg").textContent = `Nothing within ${RADIUS_MILES} miles yet. Try downtown Athens.`;
    return;
  }

  // Shuffle lightly so the closest place isn't always first, but nearby places still lead.
  deck = restaurants
    .map((r, i) => ({ r, key: i + Math.random() * 6 }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.r);
  likedCategories = {};
  likedPrices = {};
  swipes = 0;
  startedAt = runStart;
  clearInterval(clockTimer);
  clockTimer = setInterval(() => {
    $("clock").textContent = formatSeconds((Date.now() - startedAt) / 1000);
  }, 250);
  $("clock").textContent = formatSeconds((Date.now() - startedAt) / 1000);
  show("deck-screen");
  renderDeck();
}

function beginRun() {
  runNote = isTestMode() ? $("tester-note").value.trim() : "";
  return Date.now();
}

function useMyLocation() {
  const runStart = beginRun();
  if (!navigator.geolocation) return loadDeck(DOWNTOWN, runStart);
  $("start-msg").textContent = "Asking for your location…";
  navigator.geolocation.getCurrentPosition(
    (pos) => loadDeck({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: "you" }, runStart),
    () => {
      $("start-msg").textContent = "Location is off, so starting from downtown Athens.";
      setTimeout(() => loadDeck(DOWNTOWN, runStart), 900);
    },
    { timeout: 8000, maximumAge: 60000 }
  );
}

// ---- "More like this" ----
// Each restaurant gets a score from what the person swiped right on.
// The rest of the deck is re-ordered so the best matches come next.
function score(r) {
  return (likedCategories[r.category] || 0) * 3 + (likedPrices[r.price] || 0);
}

// Called after the top card is removed. Sorting is stable, so places with
// equal scores keep their original order.
function reorderDeck() {
  deck.sort((a, b) => score(b) - score(a));
}

// ---- Rendering ----
function cardHtml(r) {
  const [emoji, tint] = looksFor(r.category);
  const boosted = score(r) > 0 ? `<span class="boosted">Like your picks</span>` : "";
  const distance = origin === DOWNTOWN
    ? `${r.distanceMiles} mi from downtown`
    : `${r.distanceMiles} mi away`;
  return `
    <div class="card-art" style="background:${tint}">
      <span aria-hidden="true">${emoji}</span>
      ${boosted}
      <span class="stamp stamp-pass">Pass</span>
      <span class="stamp stamp-more">More like this</span>
    </div>
    <div class="card-body">
      <div class="card-tags">
        <span class="tag">${escapeHtml(r.category)}</span>
        <span class="tag">${escapeHtml(r.price)}</span>
      </div>
      <h2 class="card-name">${escapeHtml(r.name)}</h2>
      <p class="card-where"><strong>${distance}</strong> · ${escapeHtml(r.address.street)}</p>
    </div>`;
}

function renderDeck() {
  const el = $("deck");
  el.innerHTML = "";
  const controls = [$("btn-pass"), $("btn-eat"), $("btn-more")];

  if (deck.length === 0) {
    controls.forEach((b) => (b.disabled = true));
    el.innerHTML = `
      <div class="empty">
        <h2>That's every place within ${RADIUS_MILES} miles</h2>
        <p>Go through them again and pick one this time.</p>
        <button class="btn btn-ink" id="restart">Go again</button>
      </div>`;
    $("restart").onclick = () => loadDeck(origin, startedAt); // same decision, so the clock keeps running
    return;
  }
  controls.forEach((b) => (b.disabled = false));

  if (deck.length > 1) {
    const back = document.createElement("article");
    back.className = "card behind";
    back.setAttribute("aria-hidden", "true");
    el.appendChild(back);
  }
  const top = document.createElement("article");
  top.className = "card";
  top.tabIndex = 0;
  top.setAttribute("aria-label", `${deck[0].name}, ${deck[0].category}, ${deck[0].price}, ${deck[0].distanceMiles} miles. Press Enter to pick.`);
  top.innerHTML = cardHtml(deck[0]);
  el.appendChild(top);
  attachDrag(top);
}

// ---- Actions ----
function flyOut(card, direction, then) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return then();
  card.style.transition = "transform 0.28s ease-in, opacity 0.28s";
  card.style.transform = `translateX(${direction * 140}%) rotate(${direction * 22}deg)`;
  card.style.opacity = "0";
  setTimeout(then, 260);
}

function pass() {
  const r = deck[0];
  if (!r) return;
  swipes++;
  likedCategories[r.category] = (likedCategories[r.category] || 0) - 1;
  const card = document.querySelector(".card:not(.behind)");
  flyOut(card, -1, () => { deck.shift(); reorderDeck(); renderDeck(); });
}

function moreLikeThis() {
  const r = deck[0];
  if (!r) return;
  swipes++;
  likedCategories[r.category] = (likedCategories[r.category] || 0) + 2;
  likedPrices[r.price] = (likedPrices[r.price] || 0) + 1;
  const card = document.querySelector(".card:not(.behind)");
  flyOut(card, 1, () => { deck.shift(); reorderDeck(); renderDeck(); });
}

function pick() {
  const r = deck[0];
  if (!r) return;
  clearInterval(clockTimer);
  const seconds = Math.round((Date.now() - startedAt) / 1000);

  $("picked-name").textContent = r.name;
  $("picked-meta").textContent = `${r.category}, ${r.price}, ${r.distanceMiles} mi`;
  $("picked-address").textContent = addressLine(r);
  $("picked-time").textContent = formatSeconds(seconds);
  $("picked-swipes").textContent = `to decide, after ${swipes} ${swipes === 1 ? "swipe" : "swipes"}`;

  const dest = encodeURIComponent(`${r.name}, ${addressLine(r)}`);
  const isApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  $("directions").href = isApple
    ? `https://maps.apple.com/?daddr=${dest}`
    : `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
  $("call").href = `tel:${r.phone.replace(/[^\d+]/g, "")}`;
  $("call").textContent = `Call ${r.phone}`;
  picked = r;
  $("share-msg").textContent = "";

  if (runNote) {
    const rows = readLog();
    rows.push({
      when: new Date().toISOString(),
      note: runNote,
      seconds,
      swipes,
      pick: r.name,
      start: origin === DOWNTOWN ? "downtown" : "my location",
    });
    writeLog(rows);
    $("saved-note").textContent = `Saved as test run "${runNote}".`;
    $("tester-note").value = ""; // next tester has to enter their own note
    runNote = "";
  } else {
    $("saved-note").textContent = "";
  }

  show("picked");
}

// ---- Send to friends ----
let picked = null;

function shareText(r) {
  const where = encodeURIComponent(`${r.name}, ${addressLine(r)}`);
  return `Let's eat at ${r.name}! ${addressLine(r)}\n` +
    `Directions: https://www.google.com/maps/search/?api=1&query=${where}\n` +
    `Picked with Fooder: ${location.origin}`;
}

async function sharePick() {
  if (!picked) return;
  const text = shareText(picked);
  if (navigator.share) {
    try {
      await navigator.share({ title: `Let's eat at ${picked.name}`, text });
      return;
    } catch (err) {
      if (err && err.name === "AbortError") return; // they closed the share sheet
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    $("share-msg").textContent = "Copied. Paste it into a message to your friends.";
  } catch {
    $("share-msg").textContent = "Couldn't copy on this browser. Long-press the address to copy it.";
  }
}

// ---- Dragging ----
function attachDrag(card) {
  let startX = 0, startY = 0, dx = 0, dragging = false, moved = false;
  const stampPass = card.querySelector(".stamp-pass");
  const stampMore = card.querySelector(".stamp-more");

  card.addEventListener("pointerdown", (e) => {
    dragging = true; moved = false; dx = 0;
    startX = e.clientX; startY = e.clientY;
    card.setPointerCapture(e.pointerId);
    card.classList.add("dragging");
  });

  card.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
    card.style.transform = `translate(${dx}px, ${dy * 0.25}px) rotate(${dx / 16}deg)`;
    const strength = Math.min(Math.abs(dx) / SWIPE_THRESHOLD, 1);
    stampPass.style.opacity = dx < 0 ? strength : 0;
    stampMore.style.opacity = dx > 0 ? strength : 0;
  });

  const end = () => {
    if (!dragging) return;
    dragging = false;
    card.classList.remove("dragging");
    if (!moved) { card.style.transform = ""; return pick(); }   // a tap picks it
    if (dx <= -SWIPE_THRESHOLD) return pass();
    if (dx >= SWIPE_THRESHOLD) return moreLikeThis();
    card.style.transform = "";                                   // not far enough: snap back
    stampPass.style.opacity = 0;
    stampMore.style.opacity = 0;
  };
  card.addEventListener("pointerup", end);
  card.addEventListener("pointercancel", end);

  card.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") pass();
    if (e.key === "ArrowRight") moreLikeThis();
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
  });
}

// ---- Test log screen ----
function renderLog() {
  const rows = readLog();
  const table = $("log-table");
  if (rows.length === 0) {
    table.innerHTML = `<tr><td>No timed picks yet. Each time someone taps "Eat here", it shows up here.</td></tr>`;
    return;
  }
  const mid = Math.round(median(rows.map((r) => r.seconds)));
  table.innerHTML =
    `<tr><th>Note</th><th>Time</th><th>Swipes</th><th>Pick</th></tr>` +
    rows.map((r) => `<tr>
      <td>${escapeHtml(r.note || "–")}</td>
      <td class="num">${formatSeconds(r.seconds)}</td>
      <td class="num">${r.swipes}</td>
      <td>${escapeHtml(r.pick)}</td></tr>`).join("") +
    `<tr><th>Median (${rows.length})</th><th class="num">${formatSeconds(mid)}</th><th></th><th></th></tr>`;
}

async function copyLog() {
  const rows = readLog();
  const tsv = ["when\tnote\tseconds\tswipes\tpick\tstart"]
    .concat(rows.map((r) => [r.when, r.note, r.seconds, r.swipes, r.pick, r.start].join("\t")))
    .join("\n");
  try {
    await navigator.clipboard.writeText(tsv);
    $("copy-log").textContent = "Copied";
  } catch {
    $("copy-log").textContent = "Copy didn't work on this browser";
  }
  setTimeout(() => ($("copy-log").textContent = "Copy as spreadsheet rows"), 2000);
}

// ---- Wire up ----
$("use-location").onclick = useMyLocation;
$("use-downtown").onclick = () => loadDeck(DOWNTOWN, beginRun());
$("btn-pass").onclick = pass;
$("btn-more").onclick = moreLikeThis;
$("btn-eat").onclick = pick;
$("home").onclick = () => { clearInterval(clockTimer); updateStartScreen(); show("start"); };
$("again").onclick = () => { updateStartScreen(); show("start"); };
$("share").onclick = sharePick;
$("open-log").onclick = () => { $("test-mode").checked = isTestMode(); renderLog(); show("log"); };
$("log-back").onclick = () => { updateStartScreen(); show("start"); };
$("test-mode").onchange = (e) => setTestMode(e.target.checked);
$("tester-note").oninput = updateStartScreen;
$("copy-log").onclick = copyLog;
$("clear-log").onclick = () => {
  if (confirm("Delete all saved test results on this phone?")) { writeLog([]); renderLog(); }
};

updateStartScreen();
