// Fooder Restaurant API
// Serves restaurants from data/restaurants.json with simple filtering.
// Uses only built-in Node modules, so there is nothing to install.

const http = require("http");
const fs = require("fs");
const path = require("path");

const DATA_PATH = path.join(__dirname, "data", "restaurants.json");
const loadRestaurants = () => JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*", // lets your app call this from anywhere
  });
  res.end(JSON.stringify(body, null, 2));
}

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.method !== "GET") return send(res, 405, { error: "Only GET is supported" });

  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split("/").filter(Boolean); // e.g. ["restaurants", "3"]

  // GET /  -> health check
  if (parts.length === 0) {
    return send(res, 200, { name: "Fooder API", status: "ok" });
  }

  // GET /categories  -> unique food categories (for the preferences screen)
  if (parts[0] === "categories" && parts.length === 1) {
    const categories = [...new Set(loadRestaurants().map((r) => r.category))].sort();
    return send(res, 200, categories);
  }

  if (parts[0] === "restaurants") {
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

  send(res, 404, { error: "Route not found" });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Fooder API running on http://localhost:${PORT}`));
