const radians = Math.PI / 180;
const dayMs = 86_400_000;
const resortDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Moscow", year: "numeric", month: "numeric", day: "numeric",
});

// NOAA General Solar Position Calculations, using the Rosa Chalet coordinates.
function sunsetAt(day) {
  const year = new Date(day).getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const daysInYear = (Date.UTC(year + 1, 0, 1) - yearStart) / dayMs;
  const gamma = 2 * Math.PI * ((day - yearStart) / dayMs) / daysInYear;
  const equationOfTime = 229.18 * (
    .000075 + .001868 * Math.cos(gamma) - .032077 * Math.sin(gamma) -
    .014615 * Math.cos(2 * gamma) - .040849 * Math.sin(2 * gamma)
  );
  const declination = .006918 - .399912 * Math.cos(gamma) + .070257 * Math.sin(gamma) -
    .006758 * Math.cos(2 * gamma) + .000907 * Math.sin(2 * gamma) -
    .002697 * Math.cos(3 * gamma) + .00148 * Math.sin(3 * gamma);
  const latitude = 43.658042 * radians;
  const longitude = 40.317119;
  const hourAngle = Math.acos(
    Math.cos(90.833 * radians) / (Math.cos(latitude) * Math.cos(declination)) -
    Math.tan(latitude) * Math.tan(declination),
  ) / radians;
  return day + (720 - 4 * (longitude - hourAngle) - equationOfTime) * 60_000;
}

const countdown = document.querySelector("#sunset");
const secondMs = 1_000;
function updateCountdown() {
  const now = new Date();
  const date = Object.fromEntries(resortDate.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
  const day = Date.UTC(date.year, date.month - 1, date.day);
  let sunset = sunsetAt(day);
  if (sunset <= now.getTime()) sunset = sunsetAt(day + dayMs);
  const remaining = sunset - now.getTime();
  const totalSeconds = Math.ceil(remaining / secondMs);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;
  const pad = (value) => String(value).padStart(2, "0");
  countdown.textContent = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  countdown.dateTime = `PT${hours}H${minutes}M${seconds}S`;
  setTimeout(updateCountdown, Math.ceil(remaining - (totalSeconds - 1) * secondMs));
}
updateCountdown();

const events = [...document.querySelectorAll(".event")];
const filters = [...document.querySelectorAll("[data-filter]")];
const expand = document.querySelector(".event-expand");
const extraEvents = document.getElementById("extra-events");
const eventByKey = new Map(events.map(event => [event.dataset.event, event]));
let eventKind = "regular";
let expanded = true;

function updateEventList() {
  const matching = events.filter(event => event.dataset.kind === eventKind);
  for (const event of events) event.hidden = event.dataset.kind !== eventKind;
  expand.hidden = !extraEvents.querySelector(".event:not([hidden])");
  extraEvents.inert = !expanded;
  expand.setAttribute("aria-expanded", String(expanded));
  expand.querySelector("span").textContent = expanded ? "Свернуть" : "Раскрыть";
  if (!matching.some(event => event.open && !event.closest("[inert]"))) matching[0].open = true;
}

for (const filter of filters) {
  filter.addEventListener("click", () => {
    if (eventKind === filter.dataset.filter) return;
    eventKind = filter.dataset.filter;
    expanded = true;
    for (const other of filters) other.setAttribute("aria-pressed", String(filter === other));
    updateEventList();
  });
}
expand.addEventListener("click", () => {
  expanded = !expanded;
  updateEventList();
});

const view = document.querySelector(".map-view");
const scene = document.querySelector(".map-scene");
const popup = document.querySelector(".map-popup");
const popupMarker = popup.querySelector(".map-popup-marker");
const locationDialog = document.querySelector(".location-dialog");
const pins = [...document.querySelectorAll("[data-pin]")];
const pinsky = scene.querySelector('[data-map-event="pinsky"]');
// Origin and units express each Figma crop in the coordinate system of the plateau.
const allLevels = [
  { key: "overview", units: 10.49, origin: [-3975, -3390],
    label: "1 км", size: [1840, 1420], centers: [[920, 710], [1222, 803], [1019, 595]] },
  { key: "valley", units: 5.26, origin: [-2732, -2676],
    label: "500 м", size: [3260, 2560], centers: [[2331, 1298], [2379, 1413], [2368, 1276]] },
  { key: "resort", units: 2.63, origin: [-1125, -1102],
    label: "250 м", size: [5210, 3920], centers: [[4083, 2020], [4277, 2155], [4255, 2090]] },
  { key: "plateau", units: 1, origin: [0, 0],
    label: "100 м", size: [11350, 8110], centers: [[10124, 4258], [10243, 4423], [10218, 4458]] },
  { key: "garden", units: 1 / 3, origin: [29230 / 3, 11209 / 3],
    label: "50 м", size: [2500, 3090], centers: [[1503, 1704], [1613, 1769], [1605, 1835]] },
];
// Mirror coordinates use their own five Figma crops, aligned to the plateau.
const mirrorLevels = [
  { key: "overview", asset: 1087, units: 10.5, origin: [-10026, -7219],
    size: [2730, 1900], centers: [[1365, 950], [1406, 1023], [1363, 1060]] },
  { key: "valley", asset: 1166, units: 5.25, origin: [-3390, -2702],
    size: [2934, 2072], centers: [[1605, 1357], [1506, 1360], [1387, 1332]] },
  { key: "resort", asset: 1256, units: 2.625, origin: [-2441, -1770],
    size: [5134, 3424], centers: [[2562, 2117], [2454, 2120], [2411, 2092]] },
  { key: "plateau", asset: 1360, units: 1, origin: [0, 0],
    size: [8578, 5434], centers: [[3902, 3590], [3786, 3593], [3683, 3354]] },
  { key: "garden", asset: 1496, units: 1 / 3, origin: [3340, 318],
    size: [5690, 14400], centers: [[1127, 9036], [1065, 9039], [1022, 9011]] },
];
let levels = allLevels;
const plateauLevel = levels.findIndex(item => item.key === "plateau");
const allLayers = [...view.querySelectorAll(".terrain")];
let layers = allLayers;
const mirrorLayers = mirrorLevels.map(({ asset, size: [width, height] }) => {
  const layer = document.createElement("div");
  layer.className = "terrain";
  layer.setAttribute("aria-hidden", "true");
  const preview = new Image();
  preview.alt = "";
  preview.className = "terrain-preview";
  preview.style.cssText = `--x:0;--y:0;--w:${width};--h:${height}`;
  preview.decoding = "async";
  layer.dataset.base = `assets/terrain/mirrors/${asset}`;
  preview.onload = () => revealLayer(layer);
  layer.append(preview);
  return layer;
});
const mapPadding = 200;
const cropFade = 96;
const surface = document.createElement("div");
surface.className = "terrain-surface";
layers[0].before(surface);
surface.append(...layers);
const controls = document.querySelectorAll("[data-zoom]");
const scaleLabel = document.querySelector(".map-scale");
const legend = document.querySelector(".map-legend");
const legendToggle = legend.querySelector(".legend-toggle");
const legendItems = legend.querySelector("#legend-items");

const legendOptions = [...legendItems.querySelectorAll("[data-category]")];
const locations = pins.filter(pin => !pin.hasAttribute("data-mirror") && !pin.hasAttribute("data-group"));
// Plateau includes the garden, whose individual pins appear at maximum zoom.
const groups = pins.filter(pin => pin.dataset.group).map(pin => ({
  pin,
  members: locations.filter(place => pin.dataset.group === "plateau"
    ? !place.dataset.overview : !place.dataset.plateau)
}));
const emptyGroups = new Set();
let category = "all";

function matchesCategory(pin) {
  if (pin.hasAttribute("data-mirror")) return levels === mirrorLevels;
  if (levels === mirrorLevels) return false;
  if (pin.hasAttribute("data-group")) return !emptyGroups.has(pin);
  // The Velvet terrace and sunset viewpoint share one location.
  if (category === "all") return !pin.hasAttribute("data-sunset-only");
  return category === (pin.dataset.mapEvent ? "integration" : "sunset");
}

for (const option of legendOptions) {
  option.addEventListener("click", () => {
    stopPan?.();
    cancelZoom();
    closePin();
    category = option.dataset.category;
    const label = option.querySelector(".legend-content");
    legendToggle.querySelector(".legend-content").replaceWith(label.cloneNode(true));
    for (const item of legendOptions) item.hidden = item === option;
    setLegendOpen(false);
    legendToggle.focus({ preventScroll: true });
    emptyGroups.clear();
    for (const { pin, members } of groups) {
      const count = members.filter(matchesCategory).length;
      pin.firstElementChild.textContent = count;
      if (!count) emptyGroups.add(pin);
    }
    for (const edge of edges) edge.pin = undefined;
    drawMap();
  });
}

legend.addEventListener("keydown", event => {
  if (event.key === "Escape" && !legendItems.hidden) {
    legendToggle.click();
    legendToggle.focus({ preventScroll: true });
  }
});

function setLegendOpen(open) {
  legendToggle.setAttribute("aria-expanded", String(open));
  legendItems.hidden = !open;
}

legendToggle.addEventListener("click", () => {
  setLegendOpen(legendItems.hidden);
  measureLegend();
  const frame = camera();
  updateEdges(frame.x, frame.y);
});

const zoomPanel = document.querySelector(".map-controls");
const edges = ["left", "right", "top", "bottom"].map(side => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `map-edge edge-${side}`;
  button.hidden = true;
  const arrow = document.createElement("span");
  arrow.className = "edge-arrow";
  arrow.setAttribute("aria-hidden", "true");
  button.append(arrow);
  legend.before(button);
  return { button, side, arrow };
});
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let level = 0;
let targetLevel = 0;
const previews = allLayers.map(layer => layer.querySelector(".terrain-preview"));
let zoomAnimations = [];
let outgoingLayer;
let stopPan;
let dragFrame;
let painted;
let panX = 0;
let panY = 0;
let drag;
let suppressClick = false;
let selectedPin;

function project(coords, from, to) {
  const source = levels[from];
  const target = levels[to];
  return coords.map((value, axis) =>
    (value * source.units + source.origin[axis] - target.origin[axis]) / target.units);
}

function point(pin, index) {
  const key = levels[index].key;
  const coords = pin.dataset[key];
  if (coords) return coords.split(" ").map(Number);
  if (key === "garden" && pin.dataset.plateau && !pin.hasAttribute("data-group")) {
    return project(point(pin, plateauLevel), plateauLevel, index);
  }
}

// A grouped location still has a position at the current scale.
function locationPoint(pin) {
  const pos = point(pin, level);
  if (pos) return pos;
  const source = levels.findIndex((_, i) => point(pin, i));
  return project(point(pin, source), source, level);
}

function camera() {
  const mobile = matchMedia("(max-width: 599px)").matches;
  const tablet = matchMedia("(max-width: 1199px)").matches;
  const scale = tablet ? 1 : view.clientWidth / 1840;
  const [cx, cy] = levels[level].centers[mobile ? 2 : tablet ? 1 : 0];
  const [minX, minY] = project([0, 0], 0, level);
  const [maxX, maxY] = project(levels[0].size, 0, level);
  const left = view.clientWidth / 2 - cx * scale;
  const top = view.clientHeight / 2 - cy * scale;
  panX = Math.min(-minX * scale, Math.max(view.clientWidth - maxX * scale, left + panX)) - left;
  panY = Math.min(-minY * scale, Math.max(view.clientHeight - maxY * scale, top + panY)) - top;
  return { mobile, tablet, scale, x: left + panX, y: top + panY };
}

// Move the already painted surface until the viewport approaches its edges.
function moveMap() {
  dragFrame = undefined;
  const frame = camera();
  const dx = frame.x - painted.x;
  const dy = frame.y - painted.y;
  if (dx < painted.minX || dx > painted.maxX || dy < painted.minY || dy > painted.maxY) {
    drawMap();
    return;
  }
  updateEdges(frame.x, frame.y);
  const shift = `${dx}px ${dy}px`;
  painted.layer.style.translate = shift;
  scene.style.translate = shift;
  positionPopup(frame.mobile, frame.tablet);
}

function warmMirrorPreview(layer) {
  const preview = layer.firstElementChild;
  if (preview.hasAttribute("src")) return;
  preview.src = layer.dataset.base + ".webp";
  preview.decode().catch(error => {
    if (preview.naturalWidth) return;
    preview.removeAttribute("src");
    console.warn("Не удалось загрузить превью зеркал", error);
  });
}

let nearMap = false;
const mapEntry = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return;
  warmMirrorPreview(mirrorLayers[0]);
  nearMap = true;
  previews.slice(1).forEach(warmPreview);
  drawMap();
  mapEntry.disconnect();
}, { rootMargin: "300px" });
mapEntry.observe(view);

// Only request tiles intersecting the padded viewport. The preview fills gaps during motion.
function drawTerrainTiles(layer, index, left, top, unit, right, bottom, padX, padY) {
  const { size: [width, height], key } = levels[index];
  const base = layer.dataset.base ?? `assets/terrain/points/${key}`;
  const tileSize = levels === mirrorLevels || index === 0 ? 2048 : 1536;
  const firstTile = offset => Math.max(0, Math.floor(-offset / unit / tileSize) * tileSize);
  const unused = new Set(layer.querySelectorAll(".terrain-tile"));
  for (let y = firstTile(top + padY); y < height && top + y * unit < bottom; y += tileSize) {
    for (let x = firstTile(left + padX); x < width && left + x * unit < right; x += tileSize) {
      const src = `${base}-${x}-${y}.webp`;
      let tile = layer.querySelector(`img[src="${src}"]`);
      if (!tile) {
        tile = new Image();
        tile.className = "terrain-tile";
        tile.alt = "";
        tile.decoding = "async";
        tile.style.cssText = `--x:${x};--y:${y};--w:${Math.min(tileSize, width - x)};--h:${Math.min(tileSize, height - y)}`;
        tile.src = src;
        layer.append(tile);
      }
      unused.delete(tile);
    }
  }
  for (const tile of unused) tile.remove();
}

function drawMap(travelX = 0, travelY = 0) {
  // Translate the existing preview directly instead of copying a full route into a canvas.
  surface.classList.toggle("panning", Boolean(travelX || travelY || (drag && suppressClick)));
  const { mobile, tablet, scale, x, y } = camera();
  surface.style.translate = "";
  scene.style.translate = "";
  // Prepare the route in the direction of travel, bounding memory on long trips.
  const width = view.clientWidth;
  const height = view.clientHeight;
  // Cover the complete flight so no SVG has to be redrawn between frames.
  const pad = travelX || travelY ? 1 : mapPadding;
  const minX = Math.min(0, travelX) - pad;
  const maxX = Math.max(0, travelX) + pad;
  const minY = Math.min(0, travelY) - pad;
  const maxY = Math.max(0, travelY) + pad;
  surface.style.inset = `${-maxY}px ${minX}px ${minY}px ${-maxX}px`;
  surface.style.setProperty("--pad-x", `${maxX}px`);
  surface.style.setProperty("--pad-y", `${maxY}px`);
  const right = width - minX;
  const bottom = height - minY;
  painted = { layer: surface, mobile, tablet, x, y, minX, maxX, minY, maxY, width, height, points: [] };
  surface.dataset.layer = level;
  surface.classList.toggle("detailed", level >= 2);
  surface.style.setProperty("--terrain-unit", `${scale}px`);
  surface.style.setProperty("--terrain-x", `${x}px`);
  surface.style.setProperty("--terrain-y", `${y}px`);

  // Keep each crop fixed in world coordinates. Only paint wider maps under exposed edges.
  let covered = false;
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    if (i > level || covered) {
      if (!layer.hidden) layer.hidden = true;
      continue;
    }
    const [dx, dy] = project([0, 0], i, level);
    const unit = scale * levels[i].units / levels[level].units;
    const left = x + dx * scale;
    const top = y + dy * scale;
    const endX = left + levels[i].size[0] * unit;
    const endY = top + levels[i].size[1] * unit;
    const outside = left >= right || top >= bottom || endX <= -maxX || endY <= -maxY;
    if (layer.hidden !== outside) layer.hidden = outside;
    if (outside) continue;
    if (levels === mirrorLevels) warmMirrorPreview(layer);
    // Keep vectors for overzoomed crops and the compact final level.
    const tiled = levels === mirrorLevels || (i === level && i < levels.length - 1);
    if (nearMap && !travelX && !travelY && !drag && !preparations.has(layer)) {
      if (tiled) {
        drawTerrainTiles(layer, i, left, top, unit, right, bottom, maxX, maxY);
      } else if (i === level || layers[level].querySelector(".terrain-preview").naturalWidth) {
        preloadLayer(i);
      }
    }
    // Keep wider relief underneath until the requested crop is available.
    if (!layer.querySelector(".terrain-preview").naturalWidth && !layer.classList.contains("ready")) {
      layer.hidden = true;
      continue;
    }
    layer.style.setProperty("--terrain-unit", `${unit}px`);
    layer.style.setProperty("--terrain-x", `${left}px`);
    layer.style.setProperty("--terrain-y", `${top}px`);
    covered = !i || (left + cropFade <= -maxX && top + cropFade <= -maxY &&
      endX - cropFade >= right && endY - cropFade >= bottom);
    if (covered) {
      layer.style.maskImage = "";
    } else {
      const edge = (axis, from, to, margin) =>
        `linear-gradient(to ${axis}, transparent ${from + margin}px, black ${from + margin + cropFade}px, black ${to + margin - cropFade}px, transparent ${to + margin}px)`;
      layer.style.maskImage = `${edge("right", left, endX, maxX)}, ${edge("bottom", top, endY, maxY)}`;
    }
  }
  scene.style.left = `${x}px`;
  scene.style.top = `${y}px`;
  for (const pin of pins) {
    if (!matchesCategory(pin)) {
      pin.hidden = true;
      continue;
    }
    const pos = pin === selectedPin && !popup.hidden ? locationPoint(pin) : point(pin, level);
    if (pin.hidden === Boolean(pos)) pin.hidden = !pos;
    if (!pos) continue;
    const px = pos[0] * scale;
    const py = pos[1] * scale;
    pin.style.left = `${px}px`;
    pin.style.top = `${py}px`;
    if (!pin.hasAttribute("data-group") || !scene.classList.contains("showing-group-member")) {
      painted.points.push({ pin, px, py });
    }
  }
  // Measure only after all marker positions have been written.
  for (const point of painted.points) {
    point.radius = mobile ? point.pin.firstElementChild.offsetWidth / 2 + 3 : 0;
  }
  const inset = parseFloat(getComputedStyle(view.parentElement).getPropertyValue("--edge-inset"));
  painted.inset = inset;
  measureLegend();
  painted.zoomLeft = zoomPanel.offsetLeft;
  painted.zoomTop = zoomPanel.offsetTop;
  painted.zoomBottom = zoomPanel.offsetTop + zoomPanel.offsetHeight;
  updateEdges(x, y);
  positionPopup(mobile, tablet);
  return surface;
}

function measureLegend() {
  painted.legendTop = legend.hidden ? view.clientHeight : legend.offsetTop;
  painted.legendBottom = legend.offsetTop + legend.offsetHeight;
  painted.legendRight = legend.offsetLeft + legend.offsetWidth;
}

// Show the nearest offscreen location on each side, including real groups.
function updateEdges(x, y) {
  const { width, height, inset, points, legendTop, legendBottom, legendRight, zoomLeft, zoomTop, zoomBottom } = painted;
  const nearest = {};
  for (const { pin, px, py, radius } of points) {
    const sx = x + px;
    const sy = y + py;
    // A pin hidden by the legend or controls needs a reachable edge indicator.
    const underLegend = painted.mobile && sx - radius < legendRight && sy + radius > legendTop;
    const underZoom = painted.mobile && sx + radius > zoomLeft && sy + radius > zoomTop;
    const offX = Math.max(radius - sx, sx + radius - width, 0);
    const offY = Math.max(radius - sy, sy + radius - height,
      underLegend ? sy + radius - legendTop : 0, underZoom ? sy + radius - zoomTop : 0);
    const outside = offX > 0 || offY > 0;
    const tabIndex = outside ? -1 : 0;
    if (pin.tabIndex !== tabIndex) pin.tabIndex = tabIndex;
    if (!outside) continue;
    const side = offX / width > offY / height
      ? (sx < 0 ? "left" : "right")
      : (sy < 0 ? "top" : "bottom");
    const distance = offX ** 2 + offY ** 2;
    if (!nearest[side] || distance < nearest[side].distance) {
      nearest[side] = { pin, sx, sy, distance };
    }
  }

  for (const edge of edges) {
    const { button, side } = edge;
    const target = nearest[side];
    if (button.hidden !== !target) button.hidden = !target;
    if (!target) continue;
    const { pin, sx, sy } = target;
    if (edge.pin !== pin) {
      edge.pin = pin;
      button.replaceChildren(pin.firstElementChild.cloneNode(true), edge.arrow);
      button.setAttribute("aria-label", pin.dataset.pin);
      button.onclick = () => focusPin(pin);
    }
    const vertical = side === "left" || side === "right";
    let low = inset * 1.6;
    let high = (vertical ? height : width) - low;
    if (!legend.hidden && (side === "left" || (side === "right" && painted.mobile && width - inset - 16 < legendRight))) {
      if (painted.tablet) high = Math.min(high, legendTop - inset / 2);
      else low = legendBottom + inset / 2;
    }
    if (side === "right") {
      if (zoomTop < height / 2) low = zoomBottom + inset / 2;
      else high = Math.min(high, zoomTop - inset / 2);
    }
    if (side === (painted.tablet ? "bottom" : "top")) low = Math.max(low, legendRight + inset / 2);
    if (!vertical && (side === "top") === (zoomTop < height / 2)) {
      high = Math.min(high, zoomLeft - inset / 2);
    }
    if (side === "bottom") {
      button.style.top = low > high ? `${legendTop - inset}px` : "";
      if (low > high) {
        low = inset;
        if (painted.mobile) high = width - 2 * inset;
      }
    }
    let position = Math.max(low, Math.min(high, vertical ? sy : sx));
    if (vertical) {
      const edgeX = side === "left" ? inset : width - inset;
      for (const point of points) {
        const px = x + point.px;
        const py = y + point.py;
        if (px < 0 || px > width || Math.abs(px - edgeX) >= inset || Math.abs(py - position) >= inset) continue;
        position = py - inset >= low ? py - inset : Math.min(high, py + inset);
      }
    }
    button.style.transform = vertical ? `translateY(${position}px)` : `translateX(${position}px)`;
  }
}

// Keep the overview preview during the first scroll into the map.
if (matchMedia("(pointer: coarse)").matches) {
  view.classList.add("entering");
  let settleTimer;
  function showDetails() {
    clearTimeout(settleTimer);
    entry.disconnect();
    window.removeEventListener("scroll", waitForScroll);
    view.removeEventListener("pointerdown", showDetails);
    view.classList.remove("entering");
  }
  function waitForScroll() {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(showDetails, 150);
  }
  const entry = new IntersectionObserver(([state]) => {
    if (state.isIntersecting) {
      window.addEventListener("scroll", waitForScroll, { passive: true });
      waitForScroll();
    } else {
      window.removeEventListener("scroll", waitForScroll);
      clearTimeout(settleTimer);
    }
  });
  entry.observe(view);
  view.addEventListener("pointerdown", showDetails);
}

async function loadTerrainImage(image) {
  image.loading = "eager";
  image.src = image.dataset.src;
  try {
    await image.decode();
  } catch (error) {
    if (image.naturalWidth) throw error;
    // WebKit can reuse the failed response for the same URL.
    const retry = new URL(image.src);
    retry.searchParams.set("retry", "1");
    image.src = retry.href;
    await image.decode();
  }
}

// Share the in-flight requests between background loading and zoom.
const preparations = new Map();
function prepareLayer(layer) {
  if (preparations.has(layer)) return preparations.get(layer);
  const images = [...layer.querySelectorAll("img[data-src]")].filter(image => !image.naturalWidth);
  const preparation = Promise.all(images.map(loadTerrainImage)).then(() => {
    layer.classList.add("ready");
    revealLayer(layer);
  }).catch(error => {
    preparations.delete(layer);
    throw error;
  });
  preparations.set(layer, preparation);
  return preparation;
}

function preloadLayer(index) {
  const layer = layers[index];
  if (!layer || levels === mirrorLevels) return;
  return prepareLayer(layer).catch(error => {
    console.warn("Не удалось заранее загрузить рельеф карты", error);
  });
}

function revealLayer(layer) {
  if (painted && layer.hidden && layers.includes(layer) && layers.indexOf(layer) <= level && !stopPan) drawMap();
}

function warmPreview(preview) {
  if (preview.dataset.preview) {
    preview.src = preview.dataset.preview;
    delete preview.dataset.preview;
  }
  function previewReady() {
    preview.parentElement.classList.add("has-preview");
    revealLayer(preview.parentElement);
  }
  // Decode the small previews before the first animated frame needs them.
  preview.decode().then(previewReady).catch(error => {
    if (preview.naturalWidth) previewReady();
    else console.warn("Не удалось загрузить превью карты", error);
  });
}

warmPreview(previews[0]);

function cancelZoom() {
  for (const animation of zoomAnimations) animation.cancel();
  zoomAnimations = [];
  outgoingLayer?.remove();
  outgoingLayer = undefined;
  surface.style.willChange = "";
  surface.classList.remove("zooming");
}

const mapModes = document.querySelectorAll("[data-map-mode]");
for (const button of mapModes) {
  button.addEventListener("click", () => {
    if (button.getAttribute("aria-pressed") === "true") return;
    stopPan?.();
    cancelZoom();
    closePin();
    const mirrors = button.dataset.mapMode === "mirrors";
    for (const mode of mapModes) mode.setAttribute("aria-pressed", String(mode === button));
    levels = mirrors ? mirrorLevels : allLevels;
    layers = mirrors ? mirrorLayers : allLayers;
    surface.replaceChildren(...layers);
    view.parentElement.classList.toggle("mirrors", mirrors);
    legend.hidden = mirrors;
    setLegendOpen(false);
    if (mirrors) mirrorLayers.forEach(warmMirrorPreview);
    level = 0;
    setLevel(0);
  });
}

function setLevel(index, pin, anchor) {
  stopPan?.();
  targetLevel = index;
  for (const control of controls) control.disabled = !levels[index + Number(control.dataset.zoom)];
  const start = visibleCamera();
  cancelZoom();
  if (index !== level && !reducedMotion.matches) {
    outgoingLayer = start.layer.cloneNode(false);
    for (const crop of start.layer.children) {
      if (crop.hidden) continue;
      const preview = crop.querySelector(".terrain-preview");
      const copy = crop.cloneNode(!preview.naturalWidth);
      if (preview.naturalWidth) {
        copy.classList.remove("ready");
        copy.append(preview.cloneNode());
      }
      outgoingLayer.append(copy);
    }
    surface.before(outgoingLayer);
  }
  closePin();
  const previous = level;
  const current = camera();
  const centerY = current.mobile && pin && !legend.hidden
    ? Math.min(view.clientHeight / 2, legend.offsetTop - 28)
    : view.clientHeight / 2;
  const [ax, ay] = anchor ?? [view.clientWidth / 2, centerY];
  const target = anchor
    ? project([(ax - current.x) / current.scale, (ay - current.y) / current.scale], previous, index)
    : pin && project(locationPoint(pin), previous, index);
  level = index;
  panX = panY = 0;
  if (target) {
    const { scale, x, y } = camera();
    panX = ax - target[0] * scale - x;
    panY = ay - target[1] * scale - y;
  }
  if (pin && previous === level && !reducedMotion.matches) {
    const end = camera();
    const dx = end.x - current.x;
    const dy = end.y - current.y;
    if (Math.hypot(dx, dy) > 1) {
      panToPin(pin, dx, dy);
      return;
    }
  }
  scaleLabel.firstChild.data = allLevels[level].label;
  if (outgoingLayer) surface.classList.add("zooming");
  if (pin && canOpenPin(pin)) showPin(pin);
  else drawMap();
  if (outgoingLayer) animateLevel(start, surface);
}

// Move the live map so long trips also show terrain between the two markers.
function panToPin(pin, dx, dy) {
  const endX = panX;
  const endY = panY;
  const duration = Math.min(1100, 360 + Math.hypot(dx, dy) * .32);
  panX -= dx;
  panY -= dy;
  drawMap(dx, dy);
  // The browser moves both surfaces on the same timeline. Only edge indicators
  // need per-frame work on the main thread.
  let frame;
  let motions;
  function syncPosition() {
    const progress = motions[0].effect.getComputedTiming().progress ?? 0;
    panX = endX - dx * (1 - progress);
    panY = endY - dy * (1 - progress);
    // WebKit can present the translated pins one frame ahead of the animation clock.
    const markers = scene.getBoundingClientRect();
    const viewport = view.getBoundingClientRect();
    updateEdges(markers.left - viewport.left, markers.top - viewport.top);
    positionPopup(painted.mobile, painted.tablet);
    return progress;
  }

  stopPan = () => {
    cancelAnimationFrame(frame);
    if (motions) {
      syncPosition();
      for (const motion of motions) motion.cancel();
      moveMap();
    }
    stopPan = undefined;
  };

  function tick() {
    if (syncPosition() < 1) {
      frame = requestAnimationFrame(tick);
      return;
    }
    stopPan = undefined;
    for (const motion of motions) motion.cancel();
    if (canOpenPin(pin)) {
      showPin(pin);
      popup.animate([{ opacity: 0 }, { opacity: 1 }], 160);
    } else {
      drawMap();
    }
  }

  frame = requestAnimationFrame(() => {
    motions = [surface, scene].map(item => item.animate(
      [{ translate: "0px 0px" }, { translate: `${dx}px ${dy}px` }],
      { duration, easing: "cubic-bezier(.33333, 0, .66667, 1)", fill: "both" }
    ));
    frame = requestAnimationFrame(tick);
  });
}

// Read the rendered position before interrupting a zoom, including its partial scale.
function visibleCamera() {
  const viewRect = view.getBoundingClientRect();
  const visible = [surface];
  if (outgoingLayer) visible.push(outgoingLayer);
  const layer = visible.reduce((best, item) =>
    Number(getComputedStyle(item).opacity) > Number(getComputedStyle(best).opacity) ? item : best);
  const rect = layer.getBoundingClientRect();
  const transform = new DOMMatrix(getComputedStyle(layer).transform);
  const index = Number(layer.dataset.layer);
  const { units, origin } = levels[index];
  const scale = parseFloat(layer.style.getPropertyValue("--terrain-unit")) * transform.a / units;
  const offsetX = parseFloat(layer.style.getPropertyValue("--terrain-x"));
  const offsetY = parseFloat(layer.style.getPropertyValue("--terrain-y"));
  return {
    x: rect.left - viewRect.left + (offsetX - layer.offsetLeft) * transform.a - origin[0] * scale,
    y: rect.top - viewRect.top + (offsetY - layer.offsetTop) * transform.a - origin[1] * scale,
    scale,
    index,
    layer,
    style: layer.style.cssText,
  };
}

function animateLevel(start, layer) {
  const end = visibleCamera();
  const ratio = end.scale / start.scale;
  const distance = Math.abs(Math.log(ratio));
  const duration = ratio > 1
    ? Math.min(1050, 360 + 240 * distance)
    : Math.min(650, 310 + 130 * distance);
  // Equal time intervals cover equal zoom ratios. Keep the same focal point throughout.
  const frames = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    const eased = t * t * (3 - 2 * t);
    const factor = ratio ** eased;
    const progress = Math.abs(ratio - 1) < .0001 ? eased : (factor - 1) / (ratio - 1);
    return {
      x: start.x + (end.x - start.x) * progress,
      y: start.y + (end.y - start.y) * progress,
      scale: start.scale * factor,
      blend: eased,
    };
  });

  const previous = outgoingLayer;
  previous.style.cssText = start.style;
  previous.style.translate = "";
  for (const item of [previous, layer]) {
    const index = item === previous ? start.index : level;
    const { units, origin } = levels[index];
    const unit = parseFloat(item.style.getPropertyValue("--terrain-unit"));
    item.hidden = false;
    const left = item.offsetLeft;
    const top = item.offsetTop;
    const offsetX = parseFloat(item.style.getPropertyValue("--terrain-x")) - left;
    const offsetY = parseFloat(item.style.getPropertyValue("--terrain-y")) - top;
    item.style.transformOrigin = "0 0";
    item.style.willChange = "transform";
    const motion = item.animate(frames.map(frame => {
      const zoom = frame.scale * units / unit;
      const x = frame.x + origin[0] * frame.scale - left - offsetX * zoom;
      const y = frame.y + origin[1] * frame.scale - top - offsetY * zoom;
      const blend = ratio > 1
        ? Math.max(0, 18 * frame.blend - 17)
        : Math.min(1, frame.blend * 18);
      return {
        transform: `translate(${x}px, ${y}px) scale(${zoom})`,
        opacity: item === layer ? blend : 1 - blend,
      };
    }), duration);
    motion.onfinish = () => {
      if (!zoomAnimations.includes(motion)) return;
      if (item === outgoingLayer) {
        item.remove();
        outgoingLayer = undefined;
      }
      item.classList.remove("zooming");
      item.style.willChange = "";
    };
    zoomAnimations.push(motion);
  }

  // A marker beyond the same edge at both ends never enters the viewport.
  const margin = mapPadding;
  const outside = (a, b, size) => (a < -margin && b < -margin) ||
    (a > size + margin && b > size + margin);
  for (const pin of pins) {
    if (pin.hidden || pin.getAttribute("aria-expanded") === "true") continue;
    const [px, py] = project(point(pin, level), level, plateauLevel);
    if (outside(start.x + px * start.scale, end.x + px * end.scale, painted.width) ||
        outside(start.y + py * start.scale, end.y + py * end.scale, painted.height)) continue;
    const entering = ratio > 1 && level > 0 && !point(pin, level - 1);
    zoomAnimations.push(pin.animate(frames.map(frame => {
      const dx = frame.x - end.x + px * (frame.scale - end.scale);
      const dy = frame.y - end.y + py * (frame.scale - end.scale);
      return {
        transform: `translate(${dx}px, ${dy}px)`,
        opacity: entering ? Math.max(0, frame.blend * 2 - 1) : 1,
      };
    }), duration));
  }
  if (!popup.hidden) zoomAnimations.push(popup.animate(
    [{ opacity: 0 }, { opacity: 0, offset: .65 }, { opacity: 1 }], duration));
}

function focusPin(pin) {
  if (pin.hasAttribute("data-group")) {
    const expanded = levels.findIndex((_, i) => i > level && !point(pin, i));
    setLevel(expanded, pin);
    view.focus({ preventScroll: true });
    return;
  }
  setLevel(level, pin);
}

function changeZoom(step, anchor = [view.clientWidth / 2, view.clientHeight / 2]) {
  if (levels[targetLevel + step]) setLevel(targetLevel + step, null, anchor);
}

function positionPopup(mobile, tablet) {
  if (popup.hidden) return;
  const marker = selectedPin.firstElementChild.getBoundingClientRect();
  const map = view.getBoundingClientRect();
  if (marker.right < map.left || marker.left > map.right || marker.bottom < map.top || marker.top > map.bottom) {
    closePin();
    return;
  }
  const inset = parseFloat(getComputedStyle(popup).paddingLeft);
  const iconCenter = mobile ? inset + popup.querySelector(".map-popup-marker").offsetWidth / 2 : 0;
  const offsetY = mobile ? iconCenter : inset * 1.8125;
  const width = popup.getBoundingClientRect().width;
  let x = marker.left - map.left;
  if (tablet) {
    x += marker.width / 2 - (mobile ? iconCenter : inset * 2);
  } else if (selectedPin.classList.contains("pin-left")) {
    x = marker.right - map.left - width;
  }
  const y = marker.top - map.top + marker.height / 2 - offsetY;
  const left = Math.max(8, Math.min(view.clientWidth - width - 8, x));
  const top = Math.max(8, Math.min(view.clientHeight - popup.offsetHeight - 8, y));
  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;
}

function closePin() {
  scene.classList.remove("showing-group-member");
  popup.hidden = true;
  if (selectedPin) {
    selectedPin.setAttribute("aria-expanded", "false");
    selectedPin.hidden = !point(selectedPin, level);
    selectedPin = undefined;
  }
}

function canOpenPin(pin) {
  return !pin.hasAttribute("data-group");
}

function locationTitle(pin) {
  if (pin === pinsky) return pin.lastElementChild.cloneNode(true);
  return pin.dataset.cardTitle ?? pin.dataset.pin;
}

function showPin(pin) {
  selectedPin?.setAttribute("aria-expanded", "false");
  selectedPin = pin;
  scene.classList.toggle("showing-group-member", !point(pin, level));
  pin.setAttribute("aria-expanded", "true");
  popupMarker.replaceChildren(pin.firstElementChild.cloneNode(true));
  const event = eventByKey.get(pin.dataset.mapEvent);
  popup.querySelector("strong").replaceChildren(locationTitle(pin));
  popup.querySelector(".map-popup-more").setAttribute("aria-label",
    event ? "Подробнее о локации" : "Открыть в Яндекс Картах");
  const meta = popup.querySelector(".map-popup-meta");
  popup.querySelector(".map-popup-more").hidden = pin.hasAttribute("data-mirror");
  meta.textContent = pin.dataset.description ?? event?.querySelector(".event-meta")?.textContent ?? "";
  meta.hidden = !meta.textContent;
  popup.hidden = false;
  drawMap();
}

function openLocation(pin) {
  const event = eventByKey.get(pin.dataset.mapEvent);
  const content = locationDialog.querySelector(".location-dialog-content");
  locationDialog.querySelector("h3").replaceChildren(locationTitle(pin));
  const details = event.querySelectorAll(".event-meta, .event-description");
  content.replaceChildren(...Array.from(details, element => element.cloneNode(true)));
  const dialogCopy = content.querySelector("template");
  if (dialogCopy) dialogCopy.parentElement.replaceChildren(dialogCopy.content);
  locationDialog.querySelector("a").href = event.querySelector("a").href;
  locationDialog.showModal();
}

popup.querySelector(".map-popup-more").addEventListener("click", () => {
  if (selectedPin.dataset.mapEvent) openLocation(selectedPin);
  else window.open(selectedPin.dataset.location, "_blank", "noopener");
});
locationDialog.querySelector("a").addEventListener("click", () => locationDialog.close());
for (const pin of pins) {
  pin.setAttribute("aria-label", pin.dataset.pin);
  pin.setAttribute("aria-expanded", "false");
  pin.addEventListener("click", () => {
    if (suppressClick) return;
    if (selectedPin === pin && !popup.hidden) closePin();
    else focusPin(pin);
  });
}
view.addEventListener("click", (event) => {
  if (!suppressClick && !event.target.closest("[data-pin]")) closePin();
});
for (const button of controls) {
  const step = Number(button.dataset.zoom);
  if (step > 0) {
    const warmZoom = () => {
      if (targetLevel + step === allLevels.length - 1) preloadLayer(targetLevel + step);
    };
    button.addEventListener("pointerenter", warmZoom);
    button.addEventListener("focus", warmZoom);
  }
  button.addEventListener("click", () => changeZoom(step));
}
view.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || event.target.closest("[data-pin]")) return;
  stopPan?.();
  if (surface.classList.contains("panning")) drawMap();
  suppressClick = false;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, panX, panY };
  view.setPointerCapture(event.pointerId);
  view.classList.add("dragging");
});
view.addEventListener("pointermove", (event) => {
  if (!drag || event.pointerId !== drag.id) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  // Let the browser claim vertical scrolling before moving the map.
  if (event.pointerType === "touch" && !suppressClick &&
      (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy))) return;
  suppressClick ||= Math.hypot(dx, dy) > 4;
  panX = drag.panX + dx;
  panY = drag.panY + dy;
  dragFrame ??= requestAnimationFrame(moveMap);
});
view.addEventListener("lostpointercapture", () => {
  cancelAnimationFrame(dragFrame);
  dragFrame = undefined;
  const moved = drag && suppressClick;
  drag = undefined;
  if (moved) drawMap();
  view.classList.remove("dragging");
  setTimeout(() => { suppressClick = false; }, 0);
});
view.addEventListener("wheel", (event) => {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  if (level !== targetLevel || !event.deltaY) return;
  const rect = view.getBoundingClientRect();
  changeZoom(event.deltaY < 0 ? 1 : -1, [event.clientX - rect.left, event.clientY - rect.top]);
}, { passive: false });
view.addEventListener("keydown", (event) => {
  const offsets = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
  if (event.key === "Escape") {
    stopPan?.();
    closePin();
    drawMap();
  }
  if (event.key === "+" || event.key === "=") changeZoom(1);
  else if (event.key === "-") changeZoom(-1);
  else if (offsets[event.key]) {
    stopPan?.();
    const [dx, dy] = offsets[event.key];
    panX += dx;
    panY += dy;
    drawMap();
  } else return;
  event.preventDefault();
});
new ResizeObserver(() => {
  stopPan?.();
  drawMap();
}).observe(view);
drawMap();

const menuToggle = document.querySelector(".menu-toggle");
const menuLinks = document.querySelector("#primary-links");

function closeMenu() {
  menuToggle.setAttribute("aria-expanded", "false");
}

menuToggle.addEventListener("click", () => {
  const open = menuToggle.getAttribute("aria-expanded") === "false";
  menuToggle.setAttribute("aria-expanded", String(open));
  if (open) menuToggle.focus({ preventScroll: true });
});

menuLinks.addEventListener("click", (event) => {
  if (event.target.closest("a")) closeMenu();
});

document.querySelector(".navigation").addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menuToggle.focus();
  }
});
