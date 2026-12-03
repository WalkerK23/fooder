# Fooder

Swipe through Athens restaurants and pick one fast. Built for ENTR 5000, Fall 2026.

## Links
- **App:** [fooder-api-30kv.onrender.com](https://fooder-api-30kv.onrender.com) (works in any phone browser)
- **Project website:** [fooder-api-30kv.onrender.com/about](https://fooder-api-30kv.onrender.com/about)
- **Demo video:** [fooder-api-30kv.onrender.com/fooder-demo.mp4](https://fooder-api-30kv.onrender.com/fooder-demo.mp4) (also on the project website)
- **Demo Day table card (printable QR):** [fooder-api-30kv.onrender.com/card](https://fooder-api-30kv.onrender.com/card)

Everything lives in `api/`: one Node server (no dependencies) that serves both the restaurant API and the swipe web app.

```
cd api
npm start            # http://localhost:3000
```

## The app (`api/public/`)
- **Start:** use your location, or start from downtown Athens (College Ave & Clayton St).
- **Swipe left** to pass, **swipe right** for more like this, **tap a card** (or "Eat here") to pick it.
- "More like this" raises the score of that category (+2) and price level (+1); passing lowers the category (−1). The remaining cards are re-sorted by score.
- After a pick: directions (Apple Maps on iPhone/Mac, Google Maps elsewhere) and a call button.
- **Send to friends:** after a pick, opens the phone's share sheet (or copies the text) with the restaurant, address and a directions link.
- **Test mode** (Test results screen → Test mode): each run needs a tester note, and is timed from the tester's tap on a start button to "Eat here", then saved on that phone. With test mode off, nothing is saved, so Demo Day guests don't mix into results. "Copy as spreadsheet rows" pastes into Sheets or Excel; the screen shows the median time.

## API routes
| Route | Returns |
|---|---|
| `/` | the web app |
| `/health` | health check (JSON) |
| `/restaurants` | all restaurants |
| `/restaurants?category=Pizza` | filter by category (case-insensitive) |
| `/restaurants?price=$` | filter by price (`$` may need to be `%24`) |
| `/restaurants?search=waffle` | name search |
| `/restaurants/nearby?lat=33.958&lng=-83.376&radius=10` | places within `radius` miles, closest first, with `distanceMiles` (defaults: downtown Athens, 10 mi) |
| `/restaurants/:id` | one restaurant |
| `/categories` | unique categories |
| `/about` | project presentation page (ENTR 5000), with a QR code to the app |
| `/card` | printable Demo Day table card with a QR code |
| `/check` | working page for checking each restaurant's address and map pin by hand |

HEAD requests are answered like GET, so uptime checkers work.

## Data notes
- `lat`/`lng` are **estimates** and every restaurant has `"coordsVerified": false`. Check each against a map and flip it to `true` once confirmed. Directions use the street address, not the coordinates, so they still go to the right place.
- Distances are straight-line (haversine), so real walking or driving distance is a bit longer.
- Price levels are estimates, not sourced.
