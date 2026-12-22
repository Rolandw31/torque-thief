// Shared numbers. World convention: the runner is always at z = 0 and faces -Z (away from the camera).
// Everything else has a track position `s` (metres down the track) and is drawn at z = -(s - playerS).
export const LANE_W = 2.4;                 // lane centres at x = -2.4, 0, 2.4
export const TRACK_W = 7.6;                // drivable floor, x in [-3.8, 3.8]
export const CHUNK_LEN = 40;               // scenery chunk length in metres
export const PLATFORM_H = 2.6;             // roof height of anything you can run on top of
export const BAR_CLEAR = 1.0;              // clearance under a "roll under" obstacle
export const LOW_H = 0.95;                 // max height of a "jump over" obstacle
export const ZONES = [
  { id: 'shop',      name: 'The Shop',        sub: 'Mind the wet carbon' },
  { id: 'tech',      name: 'Tech Inspection', sub: 'TSAL on. Stickers out.' },
  { id: 'paddock',   name: 'The Paddock',     sub: 'Haulers everywhere' },
  { id: 'autocross', name: 'Autocross',       sub: 'Cones cost two seconds' },
  { id: 'endurance', name: 'Endurance',       sub: 'Save some battery' },
];
export const ZONE_LEN = 480;               // metres per zone (12 chunks), then the next one, looping
