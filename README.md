# Museum Wars

A low-poly, isometric museum tycoon. Start in a rented corner shop with two
objects; end with a palace that out-ranks the Louvre.

- **Rent** empty spaces and bigger buildings. Rent is due every seventh day.
- **Hang and place** paintings on walls; sculptures and objects go in display stands you put down first.
- **Pick a room** (gallery, bathroom, staff room, gift shop, café, workshop, research, learning, activities, security) and drag out its size on the floor. Walls and doorways can be changed by hand too.
- **Furnish** it from that room's own catalogue: choose a piece, tap around the half-metre grid, turn it, and press Place.
- **Theme** a room, or a whole wing or floor, for a bonus on matching pieces.
- **Earn** from tickets, donations, a gift stand or café, and renting pieces out.
- **Staff** the place: janitors, guards, curators, restorers and researchers are people you hire, send to rooms and keep happy.
- **Grow up**: each level asks for more than art (a bathroom, a shop, a staff room, people at their desks), which is what pushes a museum into bigger buildings.
- **Insight** comes from researchers, from shows and from hanging two pieces together for the first time. It buys better furniture, new ways to hang, and shows on your own idea.
- **Favour** comes from good reviews and is scarce (six at most). It borrows a masterpiece for one show, buys a lot before the auction, or swaps the ideas on offer.
- **Techniques** change how a room may be hung: opposites, a darkened room, a salon hang, a guided route, touring. They stay with the player; each new museum starts with any two (`src/engine/director.ts`).
- **Rivals** announce shows of their own. A better show open at the same time takes their crowd; a worse one loses some.
- **Tour** a finished show: it earns while the walls stand empty, and the pieces come home fresh.
- **Wages** grow faster than the museum, as senior staff lead bigger teams.
- **Decide**: visitors, donors, buyers and shadier callers turn up with offers that branch on your answer.
- **Get art** at auctions, from donors, on expeditions (each a minigame with a short picture lesson), and now and then from an event. One page shows what is open now, the odds and the cost.
- **Put on shows**: pick one of three ideas, hang it from everything you own in five days, choose who may come in, and read the review a week later. What hangs next to what counts in every gallery.
- **Practise hanging**: a room with twelve pictures and eight places, no money and no clock. Neighbours that share a maker, a time or a tradition lift each other, and one piece given space becomes the centrepiece (`src/engine/hang.ts`).
- **Guard** it: late-game masterpieces cost tens of millions, and the more a room's art is worth the more watching it needs (guards, cameras, alarms, a security office). Thieves case the place, break in, and leave ransom notes.
- **Build a wing** beside the palace: nine plots, one hall at a time, in any shape. A glass hall, a round hall and a vault each change what can hang there; every hall costs more than the last (`src/data/wing.ts`, `src/engine/wing.ts`).
- **Buy in private**: with a hall of your own, name any great work and pay its owner half as much again as it is worth.
- **Climb** the city, national and world rankings.
- **Install** it: the game is a PWA, so it can be added to a phone or desktop home screen and played offline.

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

Saves live in IndexedDB (`museum-wars-saves`), with localStorage for the closing moment and a spare copy in
Cache Storage; `src/engine/vault.ts` explains the rules. The version in the options counts the commits, and
`version.json` on the site is what "Look for a newer version" compares with.

Everything on screen is generated in code; the only image files are the app icons in `public/icons/`.

`public/sw.js` is the service worker. The build (see `vite.config.ts`) fills in its list of files to keep
for offline play and a version stamp, so a new deploy replaces the old offline copy by itself.
