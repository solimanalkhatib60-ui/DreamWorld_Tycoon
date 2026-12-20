'use strict';

// Balanced Park Economy & Complete 20-Category Construction Catalog
// Human height reference: ~1.72m. Starting money: EXACTLY 10,000.
window.ParkCatalog = (function () {
  const CATEGORIES = [
    { id: 'roller_coasters', label: 'Roller Coasters', icon: '🎢' },
    { id: 'thrill_rides', label: 'Thrill Rides', icon: '⚡' },
    { id: 'family_rides', label: 'Family Rides', icon: '🎠' },
    { id: 'water_rides', label: 'Water Rides', icon: '💦' },
    { id: 'ferris_wheels', label: 'Ferris Wheels', icon: '🎡' },
    { id: 'childrens_rides', label: "Children's Rides", icon: '🧸' },
    { id: 'unique_attractions', label: 'Unique Attractions', icon: '🎭' },
    { id: 'shops', label: 'Shops', icon: '🛍️' },
    { id: 'restaurants', label: 'Restaurants', icon: '🍔' },
    { id: 'cafes', label: 'Cafés', icon: '☕' },
    { id: 'toilets', label: 'Toilets', icon: '🚻' },
    { id: 'first_aid', label: 'First Aid', icon: '🏥' },
    { id: 'security', label: 'Security Facilities', icon: '🛡️' },
    { id: 'entrances', label: 'Entrances', icon: '🎟️' },
    { id: 'paths', label: 'Paths and Roads', icon: '🛤️' },
    { id: 'decorations', label: 'Decorations', icon: '🎪' },
    { id: 'trees', label: 'Trees and Plants', icon: '🌳' },
    { id: 'fountains', label: 'Fountains', icon: '⛲' },
    { id: 'lights', label: 'Lights', icon: '💡' },
    { id: 'benches', label: 'Benches', icon: '🪑' },
    { id: 'trash_bins', label: 'Trash Bins', icon: '🗑️' },
    { id: 'other_buildings', label: 'Other Park Buildings', icon: '🏛️' }
  ];

  // size: [width, depth] in meters — realistic proportions relative to 1.72m human
  const ITEMS = [
    // 1. Roller Coasters
    {
      id: 'coaster_mini',
      cat: 'roller_coasters',
      name: 'Junior Coaster',
      price: 4200,
      upkeep: 180,
      ticketPrice: 22,
      capacity: 6,
      excitement: 86,
      quality: 84,
      nausea: 28,
      duration: 14,
      size: [16, 12],
      type: 'ride',
      model: 'coaster_mini',
      desc: 'Smooth steel track coaster with lift hill and banked loop.'
    },
    {
      id: 'coaster_mega',
      cat: 'roller_coasters',
      name: 'Vista Hyper Coaster',
      price: 8500,
      upkeep: 340,
      ticketPrice: 38,
      capacity: 8,
      excitement: 97,
      quality: 94,
      nausea: 46,
      duration: 16,
      size: [22, 16],
      type: 'ride',
      model: 'coaster_mega',
      desc: 'Flagship twin-crest coaster with dramatic drops & neon supports.'
    },

    // 2. Thrill Rides
    {
      id: 'drop_tower',
      cat: 'thrill_rides',
      name: 'Sky Drop Tower',
      price: 3400,
      upkeep: 150,
      ticketPrice: 20,
      capacity: 8,
      excitement: 91,
      quality: 88,
      nausea: 42,
      duration: 11,
      size: [7, 7],
      type: 'ride',
      model: 'drop_tower',
      desc: 'Towering free-fall thrill ride with safety harness gondola.'
    },
    {
      id: 'swing_ride',
      cat: 'thrill_rides',
      name: 'Wave Swinger',
      price: 2200,
      upkeep: 95,
      ticketPrice: 14,
      capacity: 8,
      excitement: 78,
      quality: 82,
      nausea: 30,
      duration: 12,
      size: [9, 9],
      type: 'ride',
      model: 'swing_ride',
      desc: 'Spinning tilted canopy with suspended flying chairs.'
    },

    // 3. Family Rides
    {
      id: 'carousel',
      cat: 'family_rides',
      name: 'Grand Carousel',
      price: 1650,
      upkeep: 65,
      ticketPrice: 10,
      capacity: 8,
      excitement: 62,
      quality: 86,
      nausea: 8,
      duration: 12,
      size: [8, 8],
      type: 'ride',
      model: 'carousel',
      desc: 'Classic golden carousel with rising painted horses.'
    },
    {
      id: 'bumper_cars',
      cat: 'family_rides',
      name: 'Bumper Arena',
      price: 1950,
      upkeep: 80,
      ticketPrice: 12,
      capacity: 6,
      excitement: 74,
      quality: 80,
      nausea: 14,
      duration: 11,
      size: [10, 8],
      type: 'ride',
      model: 'bumper_cars',
      desc: 'Illuminated pavilion with dodging electric bumper cars.'
    },
    {
      id: 'tea_cups',
      cat: 'family_rides',
      name: 'Spinning Teacups',
      price: 1400,
      upkeep: 55,
      ticketPrice: 9,
      capacity: 6,
      excitement: 64,
      quality: 79,
      nausea: 22,
      duration: 10,
      size: [7, 7],
      type: 'ride',
      model: 'tea_cups',
      desc: 'Whimsical rotating teacups on a pastel circular deck.'
    },

    // 4. Water Rides
    {
      id: 'water_slide',
      cat: 'water_rides',
      name: 'Lagoon Water Slide',
      price: 2900,
      upkeep: 125,
      ticketPrice: 18,
      capacity: 6,
      excitement: 84,
      quality: 85,
      nausea: 18,
      duration: 12,
      size: [12, 9],
      type: 'ride',
      model: 'water_slide',
      desc: 'Spiral aquatic flume ending in a shimmering splash pool.'
    },
    {
      id: 'boat_ride',
      cat: 'water_rides',
      name: 'River Boat Cruise',
      price: 2400,
      upkeep: 95,
      ticketPrice: 14,
      capacity: 6,
      excitement: 66,
      quality: 88,
      nausea: 4,
      duration: 14,
      size: [12, 10],
      type: 'ride',
      model: 'boat_ride',
      desc: 'Peaceful scenic boats circling a lush lagoon island.'
    },

    // 5. Ferris Wheels
    {
      id: 'ferris_wheel',
      cat: 'ferris_wheels',
      name: 'Panorama Wheel',
      price: 2800,
      upkeep: 110,
      ticketPrice: 16,
      capacity: 12,
      excitement: 72,
      quality: 92,
      nausea: 6,
      duration: 15,
      size: [9, 10],
      type: 'ride',
      model: 'ferris_wheel',
      desc: 'Iconic observation wheel with 12 swaying passenger cabins.'
    },

    // 6. Shops (realistic compact sizes ~4m x 3.2m)
    // ---------- ADDITIONAL ROLLER COASTERS ----------
    {
      id: 'coaster_wooden', name: 'Wooden Thunder Coaster', cat: 'roller_coasters', type: 'ride',
      price: 2800, upkeep: 48, ticketPrice: 22, capacity: 8, duration: 11, excitement: 84, nausea: 32,
      size: [18, 13], model: 'coaster_wooden', unlockRating: 50, icon: '🪵',
      desc: 'Classic timber coaster with sweeping airtime hills.'
    },
    {
      id: 'coaster_steel', name: 'Hyper Steel Coaster', cat: 'roller_coasters', type: 'ride',
      price: 5400, upkeep: 82, ticketPrice: 34, capacity: 8, duration: 12, excitement: 94, nausea: 44,
      size: [20, 15], model: 'coaster_steel', unlockRating: 100, icon: '🚄',
      desc: 'Towering high-speed steel track built for serious thrill-seekers.'
    },
    {
      id: 'coaster_inverted', name: 'Sky Inverted Coaster', cat: 'roller_coasters', type: 'ride',
      price: 6800, upkeep: 95, ticketPrice: 38, capacity: 8, duration: 12, excitement: 97, nausea: 52,
      size: [20, 14], model: 'coaster_inverted', unlockRating: 150, icon: '🦅',
      desc: 'Suspended beneath the rails with fierce banked turns.'
    },
    {
      id: 'coaster_launched', name: 'Turbo Launch Coaster', cat: 'roller_coasters', type: 'ride',
      price: 8200, upkeep: 110, ticketPrice: 44, capacity: 8, duration: 10, excitement: 99, nausea: 50,
      size: [22, 14], model: 'coaster_launched', unlockRating: 200, icon: '🚀',
      desc: 'Magnetic high-acceleration launch into giant loops.'
    },
    {
      id: 'coaster_water', name: 'Aqua Splash Coaster', cat: 'roller_coasters', type: 'ride',
      price: 5900, upkeep: 78, ticketPrice: 32, capacity: 6, duration: 11, excitement: 88, nausea: 24,
      size: [18, 13], model: 'coaster_water', unlockRating: 150, icon: '🌊',
      desc: 'Half roller coaster, half splash-down water plunge.'
    },
    // ---------- ADDITIONAL THRILL RIDES ----------
    {
      id: 'giant_drop_tower', name: 'Titan Drop Tower', cat: 'thrill_rides', type: 'ride',
      price: 3600, upkeep: 58, ticketPrice: 28, capacity: 12, duration: 10, excitement: 92, nausea: 46,
      size: [9, 9], model: 'giant_drop_tower', unlockRating: 100, icon: '🗼',
      desc: 'Extreme vertical drop tower visible across the whole city.'
    },
    {
      id: 'launch_tower', name: 'Sky Rocket Launch Tower', cat: 'thrill_rides', type: 'ride',
      price: 4200, upkeep: 64, ticketPrice: 30, capacity: 10, duration: 9, excitement: 94, nausea: 48,
      size: [9, 9], model: 'launch_tower', unlockRating: 150, icon: '🔥',
      desc: 'Blasts riders straight skyward at breathtaking G-force.'
    },
    {
      id: 'pendulum_ride', name: 'Titan Pendulum', cat: 'thrill_rides', type: 'ride',
      price: 3400, upkeep: 52, ticketPrice: 26, capacity: 12, duration: 10, excitement: 90, nausea: 55,
      size: [11, 10], model: 'pendulum_ride', unlockRating: 100, icon: '⏱️',
      desc: 'Giant swinging arm with a spinning passenger gondola.'
    },
    {
      id: 'giant_swing', name: 'Galaxy Giant Swing', cat: 'thrill_rides', type: 'ride',
      price: 2900, upkeep: 44, ticketPrice: 22, capacity: 12, duration: 9, excitement: 82, nausea: 36,
      size: [12, 12], model: 'giant_swing', unlockRating: 50, icon: '🌠',
      desc: 'Tall soaring wave-swinger with panoramic park views.'
    },
    // ---------- ADDITIONAL FAMILY RIDES ----------
    {
      id: 'mini_train', name: 'Grand Park Express', cat: 'family_rides', type: 'ride',
      price: 1650, upkeep: 26, ticketPrice: 12, capacity: 12, duration: 11, excitement: 60, nausea: 4,
      size: [13, 10], model: 'mini_train', unlockRating: 0, icon: '🚂',
      desc: 'Charming sightseeing locomotive loved by every age.'
    },
    {
      id: 'flying_chairs', name: 'Meadow Flying Chairs', cat: 'family_rides', type: 'ride',
      price: 1450, upkeep: 22, ticketPrice: 14, capacity: 8, duration: 8, excitement: 68, nausea: 22,
      size: [9, 9], model: 'flying_chairs', unlockRating: 50, icon: '🪑',
      desc: 'Breezy rotating chair swing tilted over the plaza.'
    },
    // ---------- ADDITIONAL WATER RIDES ----------
    {
      id: 'log_flume', name: 'Canyon Log Flume', cat: 'water_rides', type: 'ride',
      price: 3200, upkeep: 48, ticketPrice: 24, capacity: 6, duration: 11, excitement: 80, nausea: 14,
      size: [14, 10], model: 'log_flume', unlockRating: 50, icon: '🛶',
      desc: 'Winding water trough ending in a huge splash drop.'
    },
    {
      id: 'river_rapids', name: 'Wild River Rapids', cat: 'water_rides', type: 'ride',
      price: 3800, upkeep: 56, ticketPrice: 26, capacity: 8, duration: 12, excitement: 82, nausea: 20,
      size: [13, 12], model: 'river_rapids', unlockRating: 100, icon: '🌀',
      desc: 'Circular rafts spinning through foaming whitewater.'
    },
    {
      id: 'splash_ride', name: 'Tidal Wave Splash', cat: 'water_rides', type: 'ride',
      price: 2700, upkeep: 42, ticketPrice: 20, capacity: 8, duration: 9, excitement: 76, nausea: 12,
      size: [12, 10], model: 'splash_ride', unlockRating: 50, icon: '💧',
      desc: 'Giant plunge boat creating a refreshing soaking wave.'
    },
    // ---------- GIANT OBSERVATION WHEEL ----------
    {
      id: 'giant_observation_wheel', name: 'Skyline Observation Wheel', cat: 'ferris_wheels', type: 'ride',
      price: 7600, upkeep: 92, ticketPrice: 36, capacity: 16, duration: 15, excitement: 88, nausea: 8,
      size: [14, 12], model: 'giant_observation_wheel', unlockRating: 250, icon: '🌐',
      desc: 'Massive illuminated landmark wheel overlooking the entire city.'
    },
    // ---------- CHILDREN'S RIDES ----------
    {
      id: 'mini_ferris', name: 'Junior Ferris Wheel', cat: 'childrens_rides', type: 'ride',
      price: 950, upkeep: 16, ticketPrice: 8, capacity: 8, duration: 9, excitement: 52, nausea: 4,
      size: [7, 7], model: 'mini_ferris', unlockRating: 0, icon: '🌼',
      desc: 'Gentle kid-sized wheel with bright pastel gondolas.'
    },
    {
      id: 'kiddie_train', name: 'Sunny Kiddie Train', cat: 'childrens_rides', type: 'ride',
      price: 820, upkeep: 14, ticketPrice: 7, capacity: 8, duration: 9, excitement: 48, nausea: 2,
      size: [9, 7], model: 'kiddie_train', unlockRating: 0, icon: '🚃',
      desc: 'Colorful slow loop train designed for young visitors.'
    },
    {
      id: 'mini_drop', name: 'Frog Hopper Mini Drop', cat: 'childrens_rides', type: 'ride',
      price: 1100, upkeep: 18, ticketPrice: 10, capacity: 6, duration: 7, excitement: 58, nausea: 10,
      size: [5, 5], model: 'mini_drop', unlockRating: 0, icon: '🐸',
      desc: 'Bouncy mini tower giving kids safe giggles and hops.'
    },
    {
      id: 'playground', name: 'Adventure Playground', cat: 'childrens_rides', type: 'ride',
      price: 780, upkeep: 12, ticketPrice: 6, capacity: 10, duration: 10, excitement: 54, nausea: 0,
      size: [8, 7], model: 'playground', unlockRating: 0, icon: '🛝',
      desc: 'Slides, climbing fort, and spinning merry-go-round.'
    },
    // ---------- UNIQUE ATTRACTIONS ----------
    {
      id: 'haunted_house', name: 'Phantom Haunted House', cat: 'unique_attractions', type: 'ride',
      price: 2600, upkeep: 38, ticketPrice: 20, capacity: 8, duration: 11, excitement: 79, nausea: 10,
      size: [9, 8], model: 'haunted_house', unlockRating: 50, icon: '👻',
      desc: 'Spooky mansion full of glowing windows & surprise thrills.'
    },
    {
      id: 'dark_ride', name: 'Mystic Dark Ride', cat: 'unique_attractions', type: 'ride',
      price: 3400, upkeep: 46, ticketPrice: 24, capacity: 8, duration: 12, excitement: 83, nausea: 12,
      size: [10, 9], model: 'dark_ride', unlockRating: 100, icon: '🔮',
      desc: 'Indoor themed story attraction with dramatic lights.'
    },
    {
      id: 'cinema_4d', name: 'Turbo 4D Cinema', cat: 'unique_attractions', type: 'ride',
      price: 3900, upkeep: 52, ticketPrice: 26, capacity: 14, duration: 12, excitement: 86, nausea: 14,
      size: [10, 9], model: 'cinema_4d', unlockRating: 150, icon: '🎬',
      desc: 'Motion-seat theater with wind, mist & dazzling screen FX.'
    },
    {
      id: 'fun_house', name: 'Wacky Fun House', cat: 'unique_attractions', type: 'ride',
      price: 1950, upkeep: 28, ticketPrice: 15, capacity: 10, duration: 9, excitement: 72, nausea: 18,
      size: [8, 7], model: 'fun_house', unlockRating: 50, icon: '🤡',
      desc: 'Tilted floors, spinning tunnels & nonstop laughs.'
    },
    {
      id: 'mirror_maze', name: 'Crystal Mirror Maze', cat: 'unique_attractions', type: 'ride',
      price: 1750, upkeep: 24, ticketPrice: 14, capacity: 8, duration: 9, excitement: 70, nausea: 8,
      size: [7, 7], model: 'mirror_maze', unlockRating: 50, icon: '💎',
      desc: 'Dazzling prism labyrinth reflecting every direction.'
    },
    {
      id: 'motion_simulator', name: 'StarFlight Simulator', cat: 'unique_attractions', type: 'ride',
      price: 4800, upkeep: 64, ticketPrice: 32, capacity: 10, duration: 10, excitement: 91, nausea: 28,
      size: [9, 8], model: 'motion_simulator', unlockRating: 200, icon: '🛸',
      desc: 'Hydraulic capsule launching guests on a cosmic adventure.'
    },
    // ---------- 12 NEW RIDES & ATTRACTIONS ----------
    {
      id: 'pirate_ship', name: 'Pirate Ship', cat: 'thrill_rides', type: 'ride',
      price: 2100, upkeep: 42, ticketPrice: 18, capacity: 12, duration: 10, excitement: 82, quality: 86, nausea: 36,
      size: [11, 7], model: 'pirate_ship', unlockRating: 0, icon: '🏴‍☠️',
      desc: 'Swinging wooden galleon soaring high above the plaza.'
    },
    {
      id: 'spinning_coaster', name: 'Spinning Coaster', cat: 'roller_coasters', type: 'ride',
      price: 4600, upkeep: 70, ticketPrice: 28, capacity: 8, duration: 12, excitement: 89, quality: 88, nausea: 44,
      size: [18, 13], model: 'spinning_coaster', unlockRating: 50, icon: '🌀',
      desc: 'High-speed coaster with freely rotating passenger cars.'
    },
    {
      id: 'sky_loop', name: 'Sky Loop', cat: 'roller_coasters', type: 'ride',
      price: 5800, upkeep: 88, ticketPrice: 36, capacity: 8, duration: 11, excitement: 95, quality: 92, nausea: 50,
      size: [18, 12], model: 'sky_loop', unlockRating: 100, icon: '🔁',
      desc: 'Towering vertical loop coaster with dramatic inversions.'
    },
    {
      id: 'flying_saucers', name: 'Flying Saucers', cat: 'family_rides', type: 'ride',
      price: 1650, upkeep: 28, ticketPrice: 12, capacity: 8, duration: 10, excitement: 70, quality: 84, nausea: 22,
      size: [9, 9], model: 'flying_saucers', unlockRating: 0, icon: '🛸',
      desc: 'Spinning neon saucer pods orbiting a glowing cosmic hub.'
    },
    {
      id: 'splash_battle', name: 'Splash Battle', cat: 'water_rides', type: 'ride',
      price: 2600, upkeep: 44, ticketPrice: 18, capacity: 8, duration: 11, excitement: 78, quality: 86, nausea: 10,
      size: [12, 10], model: 'splash_battle', unlockRating: 50, icon: '💦',
      desc: 'Interactive boat battle through fountains and water cannons.'
    },
    {
      id: 'mini_log_flume', name: 'Mini Log Flume', cat: 'water_rides', type: 'ride',
      price: 1900, upkeep: 32, ticketPrice: 14, capacity: 6, duration: 10, excitement: 72, quality: 84, nausea: 10,
      size: [10, 8], model: 'mini_log_flume', unlockRating: 0, icon: '🪵',
      desc: 'Family-friendly log chute ending with a cheerful splash.'
    },
    {
      id: 'haunted_train', name: 'Haunted Train', cat: 'unique_attractions', type: 'ride',
      price: 2850, upkeep: 42, ticketPrice: 20, capacity: 8, duration: 12, excitement: 80, quality: 86, nausea: 12,
      size: [12, 9], model: 'haunted_train', unlockRating: 50, icon: '👻',
      desc: 'Spooky ghost locomotive winding through glowing ruins.'
    },
    {
      id: 'enterprise_ride', name: 'Enterprise Ride', cat: 'thrill_rides', type: 'ride',
      price: 3100, upkeep: 50, ticketPrice: 24, capacity: 12, duration: 11, excitement: 88, quality: 87, nausea: 48,
      size: [11, 11], model: 'enterprise_ride', unlockRating: 50, icon: '⭕',
      desc: 'Giant spinning wheel that tilts upright into the sky.'
    },
    {
      id: 'top_spin', name: 'Top Spin', cat: 'thrill_rides', type: 'ride',
      price: 3300, upkeep: 54, ticketPrice: 26, capacity: 10, duration: 10, excitement: 91, quality: 89, nausea: 52,
      size: [10, 8], model: 'top_spin', unlockRating: 100, icon: '🔄',
      desc: 'Twin hydraulic arms flipping riders head-over-heels.'
    },
    {
      id: 'sky_swing', name: 'Sky Swing', cat: 'thrill_rides', type: 'ride',
      price: 2750, upkeep: 46, ticketPrice: 22, capacity: 8, duration: 11, excitement: 85, quality: 88, nausea: 30,
      size: [10, 10], model: 'sky_swing', unlockRating: 50, icon: '🪂',
      desc: 'Tall star-tower swing spinning riders high in the breeze.'
    },
    {
      id: 'water_playground', name: 'Water Playground', cat: 'water_rides', type: 'ride',
      price: 1350, upkeep: 22, ticketPrice: 10, capacity: 10, duration: 12, excitement: 66, quality: 85, nausea: 0,
      size: [10, 9], model: 'water_playground', unlockRating: 0, icon: '🏖️',
      desc: 'Splash pad with tipping bucket, mini slides & water jets.'
    },
    {
      id: 'interactive_dark_ride', name: 'Interactive Dark Ride', cat: 'unique_attractions', type: 'ride',
      price: 3750, upkeep: 52, ticketPrice: 26, capacity: 8, duration: 12, excitement: 87, quality: 90, nausea: 10,
      size: [11, 9], model: 'interactive_dark_ride', unlockRating: 100, icon: '🎯',
      desc: 'Indoor laser-target adventure with animated glowing scenes.'
    },
    {
      id: 'souvenir_shop',
      cat: 'shops',
      name: 'Gift Boutique',
      price: 650,
      upkeep: 28,
      ticketPrice: 14,
      capacity: 4,
      quality: 82,
      size: [4.2, 3.2],
      type: 'shop',
      model: 'shop_gift',
      desc: 'Compact souvenir shop with striped awning & display window.'
    },
    {
      id: 'balloon_stall',
      cat: 'shops',
      name: 'Balloon Stand',
      price: 380,
      upkeep: 16,
      ticketPrice: 8,
      capacity: 3,
      quality: 78,
      size: [2.8, 2.4],
      type: 'shop',
      model: 'shop_balloon',
      desc: 'Bright balloon kiosk loved by families and kids.'
    },

    // 7. Restaurants (realistic compact diner/bistro ~6m x 4.5m)
    {
      id: 'burger_diner',
      cat: 'restaurants',
      name: 'Parkside Diner',
      price: 1150,
      upkeep: 48,
      ticketPrice: 16,
      capacity: 6,
      quality: 85,
      size: [6.0, 4.4],
      type: 'restaurant',
      model: 'restaurant_diner',
      desc: 'Warm brick bistro serving burgers, fries, and patio seating.'
    },
    {
      id: 'pizza_bistro',
      cat: 'restaurants',
      name: 'Bella Pizza',
      price: 1250,
      upkeep: 52,
      ticketPrice: 18,
      capacity: 6,
      quality: 88,
      size: [6.2, 4.4],
      type: 'restaurant',
      model: 'restaurant_pizza',
      desc: 'Cozy Italian pizzeria with terracotta roof and outdoor tables.'
    },

    // 8. Cafés (compact ~4.4m x 3.4m)
    {
      id: 'coffee_cafe',
      cat: 'cafes',
      name: 'Sunny Café',
      price: 750,
      upkeep: 30,
      ticketPrice: 10,
      capacity: 4,
      quality: 86,
      size: [4.4, 3.4],
      type: 'cafe',
      model: 'cafe_coffee',
      desc: 'Charming coffee bar with umbrella tables & fresh pastries.'
    },
    {
      id: 'ice_cream_cafe',
      cat: 'cafes',
      name: 'Gelato Corner',
      price: 680,
      upkeep: 26,
      ticketPrice: 9,
      capacity: 4,
      quality: 87,
      size: [3.8, 3.0],
      type: 'cafe',
      model: 'cafe_gelato',
      desc: 'Pastel gelato parlor that boosts guest happiness on sunny days.'
    },

    // 9. Toilets (realistic ~3.8m x 3.0m)
    {
      id: 'restroom',
      cat: 'toilets',
      name: 'Park Restrooms',
      price: 420,
      upkeep: 18,
      ticketPrice: 0,
      capacity: 6,
      quality: 80,
      size: [3.8, 3.0],
      type: 'facility',
      model: 'toilet',
      desc: 'Clean, modern male & female restroom pavilion.'
    },

    // 10. First Aid
    {
      id: 'first_aid',
      cat: 'first_aid',
      name: 'First Aid Clinic',
      price: 620,
      upkeep: 28,
      ticketPrice: 0,
      capacity: 4,
      quality: 90,
      size: [4.4, 3.4],
      type: 'facility',
      model: 'first_aid',
      desc: 'Treats dizzy or nauseous guests so they recover happily.'
    },

    // 11. Security Facilities
    {
      id: 'security_post',
      cat: 'security',
      name: 'Security Post',
      price: 580,
      upkeep: 25,
      ticketPrice: 0,
      capacity: 2,
      quality: 88,
      size: [3.4, 3.0],
      type: 'facility',
      model: 'security_post',
      desc: 'Raises park safety and boosts visitor satisfaction.'
    },

    // 12. Entrances
    {
      id: 'park_entrance',
      cat: 'entrances',
      name: 'Grand Entrance Gate',
      price: 900,
      upkeep: 35,
      ticketPrice: 0,
      capacity: 10,
      quality: 90,
      size: [10, 4.2],
      type: 'entrance',
      model: 'entrance_gate',
      desc: 'Required gate with twin ticket booths where visitors arrive.'
    },

    // 13. Paths and Roads
    {
      id: 'path_stone',
      cat: 'paths',
      name: 'Stone Walkway',
      price: 25,
      upkeep: 0,
      size: [3, 3],
      type: 'path',
      model: 'path_stone',
      desc: 'Cobblestone visitor path tile.'
    },
    {
      id: 'path_road',
      cat: 'paths',
      name: 'Park Avenue Road',
      price: 35,
      upkeep: 0,
      size: [4, 4],
      type: 'path',
      model: 'path_road',
      desc: 'Wide asphalt promenade with curbs.'
    },

    // 14. Decorations
    {
      id: 'deco_arch',
      cat: 'decorations',
      name: 'Festival Arch',
      price: 220,
      upkeep: 4,
      size: [5, 1.4],
      type: 'decoration',
      model: 'deco_arch',
      beauty: 12,
      desc: 'Floral celebration arch for plazas & entrances.'
    },
    {
      id: 'deco_statue',
      cat: 'decorations',
      name: 'Golden Star Statue',
      price: 340,
      upkeep: 5,
      size: [2.4, 2.4],
      type: 'decoration',
      model: 'deco_statue',
      beauty: 16,
      desc: 'Marble pedestal sculpture that delights guests.'
    },

    // 15. Trees and Plants
    {
      id: 'tree_oak',
      cat: 'trees',
      name: 'Shady Oak Tree',
      price: 75,
      upkeep: 0,
      size: [2.6, 2.6],
      type: 'decoration',
      model: 'tree_oak',
      beauty: 6,
      desc: 'Lush layered park oak tree.'
    },
    {
      id: 'tree_palm',
      cat: 'trees',
      name: 'Resort Palm Tree',
      price: 95,
      upkeep: 0,
      size: [2.4, 2.4],
      type: 'decoration',
      model: 'tree_palm',
      beauty: 8,
      desc: 'Tall tropical palm with curved fronds.'
    },
    {
      id: 'flower_bed',
      cat: 'trees',
      name: 'Flower Planter',
      price: 55,
      upkeep: 0,
      size: [2.6, 1.6],
      type: 'decoration',
      model: 'flower_bed',
      beauty: 5,
      desc: 'Stone-edged garden bed filled with colorful blooms.'
    },

    // 16. Fountains
    {
      id: 'fountain_grand',
      cat: 'fountains',
      name: 'Plaza Fountain',
      price: 480,
      upkeep: 10,
      size: [4.6, 4.6],
      type: 'decoration',
      model: 'fountain_grand',
      beauty: 20,
      desc: 'Tiered stone fountain with animated water jets.'
    },

    // 17. Lights
    {
      id: 'lamp_post',
      cat: 'lights',
      name: 'Classic Lamp Post',
      price: 65,
      upkeep: 2,
      size: [0.9, 0.9],
      type: 'decoration',
      model: 'lamp_post',
      beauty: 4,
      desc: 'Warm glowing street lamp that lights up at night.'
    },

    // 18. Benches
    {
      id: 'bench_wood',
      cat: 'benches',
      name: 'Park Bench',
      price: 80,
      upkeep: 0,
      size: [2.0, 0.9],
      type: 'bench',
      model: 'bench_wood',
      beauty: 2,
      desc: 'Wooden slat bench where tired visitors sit and rest.'
    },

    // 19. Trash Bins
    {
      id: 'trash_bin',
      cat: 'trash_bins',
      name: 'Park Trash Bin',
      price: 45,
      upkeep: 0,
      size: [0.8, 0.8],
      type: 'trash',
      model: 'trash_bin',
      beauty: 1,
      desc: 'Keeps paths tidy and prevents littering penalties.'
    },

    // 20. Other Park Buildings
    {
      id: 'info_kiosk',
      cat: 'other_buildings',
      name: 'Guest Info Pavilion',
      price: 520,
      upkeep: 20,
      ticketPrice: 0,
      capacity: 4,
      quality: 86,
      size: [3.6, 3.6],
      type: 'facility',
      model: 'info_kiosk',
      beauty: 10,
      desc: 'Octagonal map pavilion that helps visitors navigate.'
    },
    {
      id: 'ticket_office',
      cat: 'other_buildings',
      name: 'Staff Break Office',
      price: 780,
      upkeep: 24,
      ticketPrice: 0,
      capacity: 6,
      quality: 85,
      size: [5.0, 3.8],
      type: 'facility',
      model: 'staff_office',
      desc: 'Improves employee morale and speeds up repairs.'
    }
  ];

  const EMPLOYEE_TYPES = [
    { id: 'mechanic', label: 'Mechanic', icon: '🔧', salary: 65, color: '#ea580c', desc: 'Maintains & repairs broken rides.' },
    { id: 'cleaner', label: 'Cleaner', icon: '🧹', salary: 40, color: '#0284c7', desc: 'Sweeps paths & empties bins.' },
    { id: 'security', label: 'Security Guard', icon: '🛡️', salary: 55, color: '#1e3a8a', desc: 'Keeps guests safe & calm.' },
    { id: 'entertainer', label: 'Entertainer', icon: '🤡', salary: 50, color: '#db2777', desc: 'Cheers up visitors & raises rating.' },
    { id: 'shop_worker', label: 'Shop Worker', icon: '🛍️', salary: 42, color: '#16a34a', desc: 'Boosts shop & food service speed.' },
    { id: 'operator', label: 'Ride Operator', icon: '🎛️', salary: 48, color: '#7c3aed', desc: 'Improves ride throughput & reliability.' }
  ];

  function getItem(id) {
    return ITEMS.find(i => i.id === id) || null;
  }

  function getByCategory(catId) {
    return ITEMS.filter(i => i.cat === catId);
  }

  return {
    STARTING_MONEY: 10000,
    CATEGORIES,
    ITEMS,
    EMPLOYEE_TYPES,
    getItem,
    getByCategory
  };
})();
