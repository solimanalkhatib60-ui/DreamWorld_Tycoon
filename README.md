# Grand Vista Park Tycoon 3D

A brand-new, playable 3D multiplayer theme park tycoon game built with **Three.js**, **Node.js**, **Express**, and **Socket.IO**. Designed with a **completely flat root folder** so you can upload every file directly to GitHub from an Android tablet (Samsung Galaxy Tab A8).

## Key Features
- **Empty Park Start**: Large 92m × 92m buildable green lawn with boundary fences, surrounding rolling hills, outer trees, and distant lake.
- **Exact Starting Budget**: Every new player starts with **10,000**.
- **20 Construction Categories**: Roller Coasters, Thrill Rides, Family Rides, Water Rides, Ferris Wheels, Shops, Restaurants, Cafés, Toilets, First Aid, Security Facilities, Entrances, Paths & Roads, Decorations, Trees & Plants, Fountains, Lights, Benches, Trash Bins, and Other Park Buildings.
- **Realistic Proportions & Animations**: Compact shops/cafés/restaurants/facilities proportional to the 1.72m articulated human character, plus working animated rides (Roller Coasters, Ferris Wheel, Sky Drop Tower, Wave Swinger, Grand Carousel, Bumper Arena, Lagoon Water Slide, River Boat Cruise, Spinning Teacups).
- **Fixed Camera-Relative Movement**: Push joystick forward to walk forward toward the direction the camera is facing, with synchronized opposite arm/leg animations.
- **Intelligent Visitors & Real Emoji Reactions**: Visitors arrive only after you build an **Entrance Gate**, a **Path**, and an **Attraction/Shop** and tap **OPEN**. Emojis (`😍 😄 🙂 😐 😕 😡 🤢`) reflect real satisfaction, wait times, prices, cleanliness, and nausea.
- **Online Multiplayer**: Node.js + Socket.IO rooms with 6-character codes, separate parks per player, live remote character sync, park visiting, chat, and server-side edit permission protection.
- **Save & Load**: Auto-saved to `localStorage` and persisted on the server via `/api/save` and `/api/load/:playerId`.

## Files (Flat Root — No Nested Folders!)
- `package.json`
- `render.yaml`
- `server.js`
- `index.html`
- `style.css`
- `textures.js`
- `catalog.js`
- `models.js`
- `engine.js`
- `README.md`

## How to Upload Directly to GitHub Using an Android Tablet
1. Open Chrome (or your browser) on your Galaxy Tab A8 and go to **github.com**.
2. Sign in, tap **+** (top-right) → **New repository**.
3. Give it a name (e.g., `grand-vista-park-tycoon-3d`), keep **Public** selected, and tap **Create repository**.
4. On the new repository page, tap **uploading an existing file** (or **Add file → Upload files**).
5. Tap **choose your files** and select all 10 individual files listed above (you can select them together from your Downloads folder — no ZIP extraction needed!).
6. Scroll down, enter commit message `Initial game upload`, and tap **Commit changes**.

## How to Deploy Live Multiplayer on Render
1. Go to **render.com** and sign in with your GitHub account.
2. Tap **New + → Web Service**.
3. Select your `grand-vista-park-tycoon-3d` repository.
4. Render automatically reads `render.yaml`:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: Free
5. Tap **Create Web Service**. Once live, open the generated `https://...onrender.com` URL on your Galaxy Tab A8 and tap **Online** to create or join a multiplayer room!
