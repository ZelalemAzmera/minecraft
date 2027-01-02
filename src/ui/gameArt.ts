/** Small original pixel-style UI sprites, drawn as inline SVG so no asset fetch is needed. */
function sprite(markup: string, viewBox = '0 0 182 22'): string {
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" shape-rendering="crispEdges">${markup}</svg>`)}")`;
}

function icon(markup: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9" shape-rendering="crispEdges">${markup}</svg>`)}")`;
}

function localHudSprite(path: string): string | null {
  return import.meta.env?.DEV ? `url("/local-minecraft-textures/gui/sprites/hud/${path}.png")` : null;
}

const hotbarSlots = Array.from({ length: 9 }, (_, i) =>
  `<rect x="${i * 20 + 1}" y="1" width="20" height="20" fill="#24201c"/><rect x="${i * 20 + 2}" y="2" width="18" height="18" fill="#615b52"/><path d="M${i * 20 + 2} 18h18v2H${i * 20 + 2}z" fill="#302c28"/>`,
).join('');

export const UI_SPRITES = {
  crosshair: localHudSprite('crosshair') ?? sprite('<path d="M6 1h3v4h4v3H9v4H6V8H2V5h4z" fill="#181614"/><path d="M7 2h1v4h4v1H8v4H7V7H3V6h4z" fill="#f5f0df"/>', '0 0 15 15'),
  hotbar: localHudSprite('hotbar') ?? sprite(`<rect x="0" y="0" width="182" height="22" fill="#15120f"/><rect x="1" y="1" width="180" height="20" fill="#827b70"/>${hotbarSlots}`),
  hotbarSelection: localHudSprite('hotbar_selection') ?? sprite('<rect x="0.5" y="0.5" width="23" height="21" fill="#e1d9c8"/><rect x="2" y="2" width="20" height="18" fill="#4b463e"/>'),
  heartFull: localHudSprite('heart/full') ?? icon('<path d="M1 2h2V1h3v1h2v3L5 8H4L1 5z" fill="#8b2334"/><path d="M2 2h2V2h1v1h1v2L4 7 2 5z" fill="#ed5962"/><path d="M2 2h1v1H2z" fill="#ffd1bc"/>'),
  heartHalf: localHudSprite('heart/half') ?? icon('<path d="M1 2h2V1h3v1h2v3L5 8H4L1 5z" fill="#49413a"/><path d="M2 2h2V2h1v4L4 7 2 5z" fill="#ed5962"/><path d="M2 2h1v1H2z" fill="#ffd1bc"/>'),
  heartEmpty: localHudSprite('heart/container') ?? icon('<path d="M1 2h2V1h3v1h2v3L5 8H4L1 5z" fill="#49413a"/><path d="M2 2h2V2h1v1h1v2L4 6 2 4z" fill="#28231f"/>'),
  foodFull: localHudSprite('food_full') ?? icon('<path d="M1 2h2V1h4v1h1v2H7v2H5v2H3V6H2V4H1z" fill="#55402b"/><path d="M2 2h4v1h1v2H6v1H4V5H3V4H2z" fill="#d59a59"/><path d="M3 2h2v1H3z" fill="#f0ce8a"/>'),
  foodHalf: localHudSprite('food_half') ?? icon('<path d="M1 2h2V1h4v1h1v2H7v2H5v2H3V6H2V4H1z" fill="#55402b"/><path d="M2 2h3v1h1v2H5v1H4V5H3V4H2z" fill="#d59a59"/>'),
  foodEmpty: localHudSprite('food_empty') ?? icon('<path d="M1 2h2V1h4v1h1v2H7v2H5v2H3V6H2V4H1z" fill="#3d3933"/><path d="M2 2h4v1h1v2H6v1H4V5H3V4H2z" fill="#28231f"/>'),
  // Armor chestplate icons (9x9 vest: wide shoulders, narrow body, neck notch).
  armorFull: icon('<rect x="1" y="1" width="7" height="2" fill="#c9c9c9"/><rect x="2" y="3" width="5" height="4" fill="#c9c9c9"/><rect x="1" y="1" width="7" height="1" fill="#e6e6e6"/><rect x="2" y="6" width="5" height="1" fill="#8f8f8f"/><rect x="4" y="1" width="1" height="2" fill="#2a2620"/>'),
  armorHalf: icon('<rect x="1" y="1" width="4" height="2" fill="#c9c9c9"/><rect x="5" y="1" width="3" height="2" fill="#3a352e"/><rect x="2" y="3" width="3" height="4" fill="#c9c9c9"/><rect x="5" y="3" width="2" height="4" fill="#3a352e"/><rect x="4" y="1" width="1" height="2" fill="#2a2620"/>'),
  armorEmpty: icon('<rect x="1" y="1" width="7" height="2" fill="#3a352e"/><rect x="2" y="3" width="5" height="4" fill="#3a352e"/><rect x="4" y="1" width="1" height="2" fill="#211d18"/>'),
  // Breath bubbles (slice 1.6): light-blue bubble with a highlight, and a dark
  // empty container shown as oxygen drains.
  bubbleFull: icon('<circle cx="4" cy="4" r="3" fill="#9fcdec"/><circle cx="3" cy="3" r="1" fill="#eaf6fd"/>'),
  bubbleEmpty: icon('<circle cx="4" cy="4" r="3" fill="#2a2620"/>'),
  experienceBackground: localHudSprite('experience_bar_background') ?? sprite('<rect x="0" y="0" width="182" height="5" fill="#171512"/><rect x="1" y="1" width="180" height="3" fill="#4a5144"/>'),
  experienceProgress: localHudSprite('experience_bar_progress') ?? sprite('<rect x="0" y="0" width="182" height="5" fill="#c6e760"/><rect x="0" y="0" width="182" height="2" fill="#e4f593"/>'),
};
