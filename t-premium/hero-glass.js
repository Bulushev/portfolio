import { getGlassEngine } from "./liquid-glass/engine.js";

// Sample only the region behind the lens, in page coordinates.
function createBackdrop(mapView, gradientOnly) {
  const ctx = document.createElement("canvas").getContext("2d");
  const range = document.createRange();
  const layers = mapView ? [mapView] : document.querySelectorAll(".hero, main, .footer");
  const main = document.querySelector("main");
  let top, bottom, leftEdge, rightEdge;
  const padding = 40;

  function paintText(node, style) {
    if (!node.textContent.trim()) return;
    range.selectNodeContents(node);
    const lines = range.getClientRects();
    ctx.fillStyle = style.color;
    ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
    ctx.textBaseline = "middle";
    if (lines.length === 1) {
      const line = lines[0];
      ctx.fillText(node.textContent.trim(), line.left, line.top + line.height / 2, line.width);
      return;
    }
    // Use the browser's word positions when lines wrap at different widths.
    for (const word of node.textContent.matchAll(/\S+/gu)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const box = range.getBoundingClientRect();
      if (box.top >= bottom) break;
      if (box.bottom > top) ctx.fillText(word[0], box.left, box.top + box.height / 2, box.width);
    }
  }

  function paint(element) {
    if (element.matches(".navigation, [hidden], script, dialog:not([open])")) return;
    const rect = element.getBoundingClientRect();
    const { left, width, height } = rect;
    if (height && (rect.top >= bottom || rect.bottom <= top)) return;
    if (element.classList.contains("pin") && (rect.left > rightEdge || rect.right < leftEdge)) return;
    const style = getComputedStyle(element);
    if (style.visibility === "hidden" || style.opacity === "0" || style.display === "none") return;
    ctx.save();
    ctx.globalAlpha *= Number(style.opacity);
    if (style.overflow !== "visible" || style.backgroundColor !== "rgba(0, 0, 0, 0)") {
      ctx.beginPath();
      ctx.roundRect(left, rect.top, width, height, parseFloat(style.borderTopLeftRadius) || 0);
      ctx.fillStyle = style.backgroundColor;
      ctx.fill();
      if (style.overflow !== "visible") ctx.clip();
    }
    if (element.matches(".primary")) {
      const button = ctx.createLinearGradient(left, 0, rect.right, 0);
      button.addColorStop(.074, "#ff9842");
      button.addColorStop(.926, "#fff");
      ctx.fillStyle = button;
      ctx.beginPath();
      ctx.roundRect(left, rect.top, width, height, height / 2);
      ctx.fill();
    }
    if (element === main) {
      const angle = parseFloat(style.getPropertyValue("--page-gradient-angle") || "151.52") * Math.PI / 180;
      const dx = Math.sin(angle), dy = -Math.cos(angle);
      const mobile = matchMedia("(max-width: 599px)").matches;
      let gradient;
      if (mobile) {
        // Use the full CSS gradient even when a short page clips its last stop.
        const stops = [...style.backgroundImage.matchAll(/(rgb\([^)]+\)) ([\d.]+)px/g)];
        const length = Number(stops.at(-1)[2]);
        gradient = ctx.createLinearGradient(rect.right, rect.bottom,
          rect.right + dx * length, rect.bottom + dy * length);
        for (const [, color, offset] of stops) {
          gradient.addColorStop(Number(offset) / length, color);
        }
      } else {
        const h = height + parseFloat(style.backgroundSize.match(/([\d.]+)px/)[1]);
        const half = (Math.abs(width * dx) + Math.abs(h * dy)) / 2;
        const x = left + width / 2, y = rect.top + h / 2 + parseFloat(style.backgroundPositionY);
        gradient = ctx.createLinearGradient(x - dx * half, y - dy * half, x + dx * half, y + dy * half);
        gradient.addColorStop(.0659, "#ebf2f7");
        gradient.addColorStop(.232, "#fff9ed");
        gradient.addColorStop(.5853, "#ffdc8a");
        gradient.addColorStop(.8023, "#ff9842");
      }
      ctx.fillStyle = gradient;
      ctx.fillRect(left, rect.top, width, height);
      if (gradientOnly) {
        ctx.restore();
        return;
      }
    }
    // The blurred controls only need the small relief, even at maximum zoom.
    const preview = element.classList.contains("terrain") && element.querySelector(".terrain-preview");
    if (preview?.naturalWidth) {
      const image = element.querySelector("img[data-src]:not(.regional-fill)");
      const bounds = (preview.offsetWidth ? preview : image).getBoundingClientRect();
      ctx.drawImage(preview, bounds.left, bounds.top, bounds.width, bounds.height);
    } else if (element instanceof HTMLCanvasElement) {
      ctx.drawImage(element, left, rect.top, width, height);
    } else if (element instanceof HTMLImageElement && element.naturalWidth) {
      if (style.objectFit === "cover") {
        const scale = Math.max(width / element.naturalWidth, height / element.naturalHeight);
        const w = element.naturalWidth * scale, h = element.naturalHeight * scale;
        ctx.drawImage(element, left + (width - w) / 2, rect.top + (height - h) / 2, w, h);
      } else {
        ctx.drawImage(element, left, rect.top, width, height);
      }
    } else {
      for (const child of element.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          // Soften only the page copy behind the navigation, keeping photos clear.
          ctx.save();
          if (!mapView) ctx.globalAlpha *= .35;
          paintText(child, style);
          ctx.restore();
        } else if (child.nodeType === Node.ELEMENT_NODE) paint(child);
      }
    }
    ctx.restore();
  }

  return rect => {
    leftEdge = rect.left - padding;
    rightEdge = rect.right + padding;
    top = rect.top - padding;
    bottom = rect.bottom + padding;
    const w = Math.ceil(rect.width + padding * 2), h = Math.ceil(rect.height + padding * 2);
    if (ctx.canvas.width !== w) ctx.canvas.width = w;
    if (ctx.canvas.height !== h) ctx.canvas.height = h;
    ctx.setTransform(1, 0, 0, 1, padding - rect.left, -top);
    ctx.fillStyle = "#fffaf5";
    ctx.fillRect(rect.left - padding, top, w, h);
    if (gradientOnly) paint(main);
    else layers.forEach(paint);
    return { strip: ctx.canvas, padding };
  };
}

const photo = document.querySelector(".hero-photo");
const mapView = document.querySelector(".map-view");
const engine = getGlassEngine();
const views = new WeakMap();

function refresh(view) {
  view.dirty = true;
  if (view.visible) engine.wake();
}

const visibility = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const view = views.get(entry.target);
    view.visible = entry.isIntersecting;
    if (view.visible) refresh(view);
  }
}, { rootMargin: "120px" });

const sizes = new ResizeObserver(entries => {
  for (const entry of entries) refresh(views.get(entry.target));
});

function paintPhoto(ctx, rect) {
  const box = photo.getBoundingClientRect();
  const cover = Math.max(box.width / photo.naturalWidth, box.height / photo.naturalHeight);
  const w = photo.naturalWidth * cover;
  const h = photo.naturalHeight * cover;
  ctx.drawImage(photo, box.left - rect.left + (box.width - w) / 2,
    box.top - rect.top + (box.height - h) / 2, w, h);
}

function mountGlass(card) {
  if (views.has(card)) return;
  const countdown = card.matches(".sunset");
  const header = card.matches(".navigation");
  const benefit = Boolean(card.closest(".benefits"));
  const onMap = Boolean(card.closest(".map"));
  const backdrop = countdown ? null : createBackdrop(onMap ? mapView : null, benefit);
  const canvas = document.createElement("canvas");
  canvas.className = "hero-glass-surface";
  canvas.setAttribute("aria-hidden", "true");
  if (card.matches(".glass-panel")) card.append(canvas);
  else card.prepend(canvas);

  function lens() {
    const rect = card.getBoundingClientRect();
    const { width, height } = rect;
    if (!width || !height || (countdown && !photo.naturalWidth)) return null;
    const size = Math.min(width, height);
    const radius = Math.min(parseFloat(getComputedStyle(card).borderTopLeftRadius), size / 2);
    const unit = size / 120;
    // Fit the lens curve to the timer's measured edge displacement in Figma.
    const compactTimer = countdown && matchMedia("(max-width: 1199px)").matches;
    const edge = countdown
      ? { depth: size * (compactTimer ? .46 : .38), bend: size * (compactTimer ? .68 : .55) }
      : {
          depth: Math.min(size * (header ? .42 : .3), 36),
          bend: Math.min(24, size * (header ? .32 : .19)),
        };
    return {
      left: -card.clientLeft, top: -card.clientTop, width, height, unit,
      cx: width / 2, cy: height / 2, hx: width / 2, hy: height / 2,
      screenX: rect.left + width / 2, screenY: rect.top + height / 2,
      radius, bodyX: 0, bevel: 25, band: 12.35,
      shadow: 0, shadowSoftness: 20, shadowOffset: 11,
      strength: .0001, cursorLight: false, surface: [1, 1, 1],
      color: onMap ? [51 / 255, 15 / 255, 0] : [1, 249 / 255, 237 / 255],
      edgeClear: .2, borderAlpha: 0,
      outline: { color: [0, 0, 0], width: .1, alpha: .17 },
      tune: { saturation: 1.08, frostEdge: 1 },
      refraction: {
        paint(ctx) {
          if (countdown) return paintPhoto(ctx, rect);
          const { strip, padding } = backdrop(rect);
          ctx.drawImage(strip, -padding, -padding);
        },
        refract: 44, magnify: 0, dispersion: 0, blurCenter: .35, blurEdge: 2.2,
        frost: countdown ? 0 : benefit ? .3 : header ? .09 : .18,
        blur: header ? 2.5 : 4, blurMix: 1,
        bezel: { ...edge, zoom: 1, split: 0, shine: .95 },
      },
    };
  }

  const view = {
    canvas, ctx: canvas.getContext("2d"), lens, dirty: true, visible: countdown || header,
    step: () => false,
    drawn: () => card.classList.add("has-hero-glass"),
    lost: () => card.classList.remove("has-hero-glass"),
  };
  views.set(card, view);
  engine.add(view);
  sizes.observe(card);
  visibility.observe(card);
  return view;
}

function mountPanel(card) {
  card.classList.add("glass-panel");
  mountGlass(card);
}

function startGlass() {
  const navigation = document.querySelector(".navigation");
  const header = mountGlass(navigation);
  const countdown = mountGlass(document.querySelector(".sunset"));
  const updateHeader = () => refresh(header);
  window.addEventListener("scroll", updateHeader, { passive: true });
  document.addEventListener("load", updateHeader, true);
  document.fonts.ready.then(updateHeader);
  photo.addEventListener("load", () => refresh(countdown));
  new ResizeObserver(() => refresh(countdown)).observe(photo);
  new ResizeObserver(updateHeader).observe(document.querySelector(".event-list"));

  const controls = document.querySelectorAll(".legend-row, .legend-arrow, .map-controls button, .map-scale, .edge-arrow");
  for (const card of controls) {
    if (card.matches(".map-scale, .edge-arrow")) mountPanel(card);
    else mountGlass(card);
  }
  function updateMap() {
    for (const card of controls) refresh(views.get(card));
    const map = mapView.getBoundingClientRect();
    const nav = navigation.getBoundingClientRect();
    if (map.top < nav.bottom && map.bottom > nav.top) updateHeader();
  }
  mapView.addEventListener("load", updateMap, true);
  const changes = new MutationObserver(updateMap);
  changes.observe(mapView, { childList: true, attributeFilter: ["style", "hidden", "class"], subtree: true });
  for (const edge of document.querySelectorAll(".map-edge")) {
    changes.observe(edge, { attributeFilter: ["style", "hidden"] });
  }

  const phone = matchMedia("(max-width: 599px)");
  function mountBenefits() {
    const selector = phone.matches
      ? ".benefit.travel, .benefit.finance, .benefit.lifestyle > div, .benefit.business > div"
      : ".benefit";
    document.querySelectorAll(selector).forEach(mountPanel);
  }
  mountBenefits();
  phone.addEventListener("change", mountBenefits);
  new ResizeObserver(() => {
    document.querySelectorAll(".benefits .glass-panel").forEach(card => refresh(views.get(card)));
  }).observe(document.querySelector("main"));
}

if (engine) startGlass();
