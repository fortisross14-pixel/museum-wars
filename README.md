# Museum Wars

A low-poly, isometric museum tycoon. Start in a rented corner shop with two
objects; end with a palace that out-ranks the Louvre.

- **Rent** rooms and bigger buildings. Rent is due every seventh day.
- **Hang and place** paintings on walls, sculptures and cased objects on the floor.
- **Decorate** rooms (furniture, wall pieces, floors, paint, lighting) to raise their quality.
- **Theme** a room, or a whole wing or floor, for a bonus on matching pieces.
- **Earn** from tickets, donations, a gift stand or café, and renting pieces out.
- **Acquire** pieces at auctions, from donors, on expeditions (each a minigame), and now and then from an event.
- **Climb** the city, national and world rankings.

## Run locally

```bash
npm install
npm run dev
```

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`, which builds the game
and publishes it to GitHub Pages at `https://<user>.github.io/museum-wars/`.

## Structure

- `src/data/`   — pure data: the artwork catalogue, buildings, decor, rivals, auction houses.
- `src/engine/` — game rules with no DOM: clock, economy, room quality, market, minigame logic, goals.
- `src/three/`  — the 3D view (three.js): scene, procedural low-poly models, procedural paintings, thumbnails.
- `src/ui/`     — React interface: HUD, panels, minigame screens.

Everything on screen is generated in code; there are no image or model files.
