// Fooder server
// Serves the restaurant API (JSON) and the swipe web app (files in public/).
// Uses only built-in Node modules, so there is nothing to install.

const http = require("http");
const fs = require("fs");
const path = require("path");

const DATA_PATH = path.join(__dirname, "data", "restaurants.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const loadRestaurants = () => JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));

// Downtown Athens (College Ave & Clayton St). Used when no location is given.
const DOWNTOWN = { lat: 33.9583, lng: -83.3757 };

// Straight-line distance in miles between two lat/lng points (haversine formula).
// Walking or driving distance will be a bit longer than this.
function milesBetween(a, b) {
  const R = 3958.8; // Earth's radius in miles
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*", // lets an app on another site call this
  });
  res.end(JSON.stringify(body, null, 2));
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

// Serve a file from public/, or index.html for "/".
// Pages work without ".html" too, so /about serves about.html.
function sendFile(res, pathname) {
  let rel = pathname === "/" ? "index.html" : pathname.slice(1);
  if (!path.extname(rel)) rel += ".html";
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 404, { error: "Not found" });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: "Route not found" });
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  // HEAD is answered like GET (Node leaves out the body), so uptime checkers work.
  if (req.method !== "GET" && req.method !== "HEAD") {
    return send(res, 405, { error: "Only GET is supported" });
  }

  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split("/").filter(Boolean); // e.g. ["restaurants", "3"]

  // GET /health  -> health check
  if (parts[0] === "health" && parts.length === 1) {
    return send(res, 200, { name: "Fooder API", status: "ok" });
  }

  // GET /categories  -> unique food categories
  if (parts[0] === "categories" && parts.length === 1) {
    const categories = [...new Set(loadRestaurants().map((r) => r.category))].sort();
    return send(res, 200, categories);
  }

  if (parts[0] === "restaurants") {
    // GET /restaurants/nearby?lat=33.95&lng=-83.37&radius=10
    // Restaurants within `radius` miles (default 10), closest first, with distance added.
    if (parts[1] === "nearby" && parts.length === 2) {
      const lat = Number(url.searchParams.get("lat") ?? DOWNTOWN.lat);
      const lng = Number(url.searchParams.get("lng") ?? DOWNTOWN.lng);
      const radius = Number(url.searchParams.get("radius") ?? 10);
      if (![lat, lng, radius].every(Number.isFinite)) {
        return send(res, 400, { error: "lat, lng and radius must be numbers" });
      }
      const results = loadRestaurants()
        .map((r) => ({ ...r, distanceMiles: Math.round(milesBetween({ lat, lng }, r) * 10) / 10 }))
        .filter((r) => r.distanceMiles <= radius)
        .sort((a, b) => a.distanceMiles - b.distanceMiles);
      return send(res, 200, results);
    }

    // GET /restaurants/:id
    if (parts.length === 2) {
      const restaurant = loadRestaurants().find((r) => r.id === Number(parts[1]));
      return restaurant
        ? send(res, 200, restaurant)
        : send(res, 404, { error: "Restaurant not found" });
    }

    // GET /restaurants?category=Pizza&price=$&search=taco
    let results = loadRestaurants();
    const category = url.searchParams.get("category");
    const price = url.searchParams.get("price");
    const search = url.searchParams.get("search");

    if (category) {
      results = results.filter((r) => r.category.toLowerCase() === category.toLowerCase());
    }
    if (price) {
      results = results.filter((r) => r.price === price);
    }
    if (search) {
      const q = search.toLowerCase();
      results = results.filter((r) => r.name.toLowerCase().includes(q));
    }
    return send(res, 200, results);
  }

  // Anything else: the web app's files
  sendFile(res, url.pathname);
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Fooder running on http://localhost:${PORT}`));
