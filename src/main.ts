import 'cesium/Build/Cesium/Widgets/widgets.css';
import './style.css';
import * as Cesium from 'cesium';
import {
  AUSTIN_GROUND_ELEVATION_M,
  AUSTIN_TOWERS,
  CONGRESS_BRIDGE,
  TEXAS_CAPITOL,
  distanceMeters,
  type AustinLandmark,
} from './locations';

type Mode = 'orbit' | 'walk' | 'drop';

const STORAGE_KEY = 'atx_3d_google_maps_key';

const tileStatusEl = document.getElementById('tileStatus') as HTMLSpanElement;
const modeBadgeEl = document.getElementById('modeBadge') as HTMLSpanElement;
const altReadoutEl = document.getElementById('altReadout') as HTMLElement;
const distReadoutEl = document.getElementById('distReadout') as HTMLElement;

const btnOrbit = document.getElementById('btnOrbit') as HTMLButtonElement;
const btnWalk = document.getElementById('btnWalk') as HTMLButtonElement;
const btnDrop = document.getElementById('btnDrop') as HTMLButtonElement;
const btnKey = document.getElementById('btnKey') as HTMLButtonElement;
const towerButtonsEl = document.getElementById('towerButtons') as HTMLDivElement;

const keyModal = document.getElementById('keyModal') as HTMLDivElement;
const apiKeyInput = document.getElementById('apiKeyInput') as HTMLInputElement;
const keyErrorEl = document.getElementById('keyError') as HTMLDivElement;
const saveKeyBtn = document.getElementById('saveKeyBtn') as HTMLButtonElement;
const cancelKeyBtn = document.getElementById('cancelKeyBtn') as HTMLButtonElement;

const minimapCanvas = document.getElementById('minimapCanvas') as HTMLCanvasElement;
const mmCtx = minimapCanvas.getContext('2d')!;

// Initialize Cesium Viewer optimized for Google Photorealistic 3D Tiles
const viewer = new Cesium.Viewer('cesiumContainer', {
  globe: false, // Required when Google Photorealistic 3D Tiles cover the globe
  geocoder: false,
  baseLayerPicker: false,
  homeButton: false,
  sceneModePicker: false,
  navigationHelpButton: false,
  animation: false,
  timeline: false,
  fullscreenButton: false,
  infoBox: false,
  selectionIndicator: false,
  skyAtmosphere: new Cesium.SkyAtmosphere(),
});

// Golden-hour late afternoon Austin lighting
viewer.scene.light = new Cesium.SunLight();
viewer.clock.currentTime = Cesium.JulianDate.fromIso8601('2026-05-15T23:10:00Z'); // ~6:10 PM CDT
viewer.scene.highDynamicRange = true;
viewer.scene.postProcessStages.fxaa.enabled = true;

// Draw the 1-mile Texas State Capitol escape ring right over downtown Austin
viewer.entities.add({
  name: '1-Mile Capitol Escape Ring',
  position: Cesium.Cartesian3.fromDegrees(TEXAS_CAPITOL.lng, TEXAS_CAPITOL.lat, AUSTIN_GROUND_ELEVATION_M),
  ellipse: {
    semiMajorAxis: TEXAS_CAPITOL.escapeRadiusMeters,
    semiMinorAxis: TEXAS_CAPITOL.escapeRadiusMeters,
    material: Cesium.Color.fromCssColorString('#f97316').withAlpha(0.06),
    outline: true,
    outlineColor: Cesium.Color.fromCssColorString('#f97316').withAlpha(0.9),
    outlineWidth: 3,
    classificationType: Cesium.ClassificationType.CESIUM_3D_TILE,
  },
});

viewer.entities.add({
  name: TEXAS_CAPITOL.name,
  position: Cesium.Cartesian3.fromDegrees(TEXAS_CAPITOL.lng, TEXAS_CAPITOL.lat, AUSTIN_GROUND_ELEVATION_M + 115),
  point: {
    pixelSize: 10,
    color: Cesium.Color.fromCssColorString('#f97316'),
    outlineColor: Cesium.Color.WHITE,
    outlineWidth: 2,
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  },
  label: {
    text: 'Texas State Capitol',
    font: '600 12px Inter, sans-serif',
    fillColor: Cesium.Color.WHITE,
    outlineColor: Cesium.Color.BLACK,
    outlineWidth: 3,
    style: Cesium.LabelStyle.FILL_AND_OUTLINE,
    pixelOffset: new Cesium.Cartesian2(0, -18),
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  },
});

let tileset: Cesium.Cesium3DTileset | null = null;
let selectedTower: AustinLandmark = AUSTIN_TOWERS[0];
let mode: Mode = 'orbit';
let chuteDeployed = false;
let verticalSpeed = 0;

// Movement state for Street Walk & BASE Drop
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if (document.activeElement === apiKeyInput) return;
  keys.add(e.code);
  if (e.code === 'Space' && mode === 'drop') {
    e.preventDefault();
    chuteDeployed = !chuteDeployed;
    modeBadgeEl.textContent = chuteDeployed ? 'Parachute Open' : 'Freefall';
  }
  if (e.code === 'KeyR') {
    flyToTowerOrbit(selectedTower);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

function setMode(next: Mode) {
  mode = next;
  btnOrbit.classList.toggle('active', mode === 'orbit');
  btnWalk.classList.toggle('active', mode === 'walk');
  btnDrop.classList.toggle('active', mode === 'drop');

  const controller = viewer.scene.screenSpaceCameraController;
  if (mode === 'orbit') {
    controller.enableRotate = true;
    controller.enableTranslate = true;
    controller.enableZoom = true;
    controller.enableTilt = true;
    modeBadgeEl.textContent = 'Orbit / Free';
  } else if (mode === 'walk') {
    controller.enableRotate = true;
    controller.enableTranslate = false;
    controller.enableZoom = false;
    controller.enableTilt = false;
    modeBadgeEl.textContent = 'Street Walk (WASD)';
    moveCameraToStreetLevel();
  } else {
    controller.enableRotate = true;
    controller.enableTranslate = false;
    controller.enableZoom = false;
    controller.enableTilt = false;
    chuteDeployed = false;
    verticalSpeed = -6;
    modeBadgeEl.textContent = 'Freefall — Space for Chute';
    startDropFromTower(selectedTower);
  }
}

function flyToTowerOrbit(tower: AustinLandmark) {
  selectedTower = tower;
  updateTowerButtonHighlight();
  setMode('orbit');

  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(
      tower.lng + 0.0022,
      tower.lat - 0.0028,
      AUSTIN_GROUND_ELEVATION_M + tower.heightMeters + 140
    ),
    orientation: {
      heading: Cesium.Math.toRadians(325),
      pitch: Cesium.Math.toRadians(-24),
      roll: 0,
    },
    duration: 1.6,
  });
}

function moveCameraToStreetLevel() {
  // Position on Congress Ave near 6th St looking south toward the skyline/bridge
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(-97.7433, 30.2681, AUSTIN_GROUND_ELEVATION_M + 4.5),
    orientation: {
      heading: Cesium.Math.toRadians(196),
      pitch: Cesium.Math.toRadians(2),
      roll: 0,
    },
  });
}

function startDropFromTower(tower: AustinLandmark) {
  const dropAlt = AUSTIN_GROUND_ELEVATION_M + tower.heightMeters + 18;
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(tower.lng - 0.0005, tower.lat - 0.0008, dropAlt),
    orientation: {
      heading: Cesium.Math.toRadians(335),
      pitch: Cesium.Math.toRadians(-36), // Angled horizon view for 3D parallax
      roll: 0,
    },
  });
}

function updateTowerButtonHighlight() {
  towerButtonsEl.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === selectedTower.id);
  });
}

AUSTIN_TOWERS.forEach((tower) => {
  const b = document.createElement('button');
  b.className = 'btn tower-btn';
  b.dataset.id = tower.id;
  b.textContent = `${tower.name} (${tower.heightFeet} ft)`;
  b.title = `${tower.floors} fl · ${tower.year} · ${tower.note}`;
  b.addEventListener('click', () => flyToTowerOrbit(tower));
  towerButtonsEl.appendChild(b);
});
updateTowerButtonHighlight();

btnOrbit.addEventListener('click', () => setMode('orbit'));
btnWalk.addEventListener('click', () => setMode('walk'));
btnDrop.addEventListener('click', () => setMode('drop'));
btnKey.addEventListener('click', () => {
  keyErrorEl.hidden = true;
  cancelKeyBtn.hidden = false;
  keyModal.hidden = false;
});
cancelKeyBtn.addEventListener('click', () => {
  keyModal.hidden = true;
});

async function loadGoogleTiles(apiKey: string) {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    keyErrorEl.textContent = 'Please paste a Google Maps Platform API key.';
    keyErrorEl.hidden = false;
    return;
  }

  tileStatusEl.textContent = 'Loading 3D Tiles…';
  tileStatusEl.className = 'badge badge-warn';
  keyErrorEl.hidden = true;

  try {
    if (tileset) {
      viewer.scene.primitives.remove(tileset);
      tileset = null;
    }

    tileset = await Cesium.createGooglePhotorealistic3DTileset({
      key: cleanKey,
      onlyUsingWithGoogleGeocoder: false,
    });
    viewer.scene.primitives.add(tileset);

    try {
      localStorage.setItem(STORAGE_KEY, cleanKey);
    } catch {
      // Ignore storage errors in restricted previews
    }

    tileStatusEl.textContent = 'Real 3D Austin Live';
    tileStatusEl.className = 'badge badge-ok';
    keyModal.hidden = true;
    flyToTowerOrbit(selectedTower);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load Google 3D Tiles.';
    tileStatusEl.textContent = 'Tile load failed';
    tileStatusEl.className = 'badge badge-warn';
    keyErrorEl.textContent = `${msg} Make sure Map Tiles API is enabled and billing is active on this key.`;
    keyErrorEl.hidden = false;
    keyModal.hidden = false;
  }
}

saveKeyBtn.addEventListener('click', () => {
  void loadGoogleTiles(apiKeyInput.value);
});

apiKeyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    void loadGoogleTiles(apiKeyInput.value);
  }
});

// Minimap renderer centered on Texas State Capitol
function drawMinimap(playerLat: number, playerLng: number, headingRad: number) {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const radiusPx = 62;
  const metersPerPx = TEXAS_CAPITOL.escapeRadiusMeters / radiusPx;

  mmCtx.clearRect(0, 0, w, h);
  mmCtx.fillStyle = '#0c1320';
  mmCtx.fillRect(0, 0, w, h);

  // Subtle radar rings
  mmCtx.strokeStyle = 'rgba(255,255,255,0.08)';
  mmCtx.lineWidth = 1;
  for (const frac of [0.33, 0.66, 1.0]) {
    mmCtx.beginPath();
    mmCtx.arc(cx, cy, radiusPx * frac, 0, Math.PI * 2);
    mmCtx.stroke();
  }

  // 1-mile escape boundary
  mmCtx.strokeStyle = '#f97316';
  mmCtx.lineWidth = 2;
  mmCtx.beginPath();
  mmCtx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
  mmCtx.stroke();

  const toXY = (lat: number, lng: number) => {
    const dxMeters = (lng - TEXAS_CAPITOL.lng) * 111320 * Math.cos((TEXAS_CAPITOL.lat * Math.PI) / 180);
    const dyMeters = (lat - TEXAS_CAPITOL.lat) * 110540;
    return {
      x: cx + dxMeters / metersPerPx,
      y: cy - dyMeters / metersPerPx,
    };
  };

  // Congress Ave Bridge dot
  const bridge = toXY(CONGRESS_BRIDGE.lat, CONGRESS_BRIDGE.lng);
  mmCtx.fillStyle = '#38bdf8';
  mmCtx.beginPath();
  mmCtx.arc(bridge.x, bridge.y, 2.5, 0, Math.PI * 2);
  mmCtx.fill();

  // Towers
  mmCtx.fillStyle = 'rgba(255,255,255,0.45)';
  for (const t of AUSTIN_TOWERS) {
    const p = toXY(t.lat, t.lng);
    mmCtx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
  }

  // Capitol origin
  mmCtx.fillStyle = '#f97316';
  mmCtx.beginPath();
  mmCtx.arc(cx, cy, 4, 0, Math.PI * 2);
  mmCtx.fill();

  // Player directional arrow
  const pl = toXY(playerLat, playerLng);
  mmCtx.save();
  mmCtx.translate(pl.x, pl.y);
  mmCtx.rotate(headingRad);
  mmCtx.fillStyle = '#22c55e';
  mmCtx.beginPath();
  mmCtx.moveTo(0, -6);
  mmCtx.lineTo(4.5, 5);
  mmCtx.lineTo(0, 2.5);
  mmCtx.lineTo(-4.5, 5);
  mmCtx.closePath();
  mmCtx.fill();
  mmCtx.restore();
}

// Per-frame physics & telemetry loop
let lastMs = performance.now();
viewer.scene.preUpdate.addEventListener(() => {
  const now = performance.now();
  const dt = Math.min((now - lastMs) / 1000, 0.05);
  lastMs = now;

  const cam = viewer.camera;
  const carto = cam.positionCartographic;
  if (!carto) return;

  const lat = Cesium.Math.toDegrees(carto.latitude);
  const lng = Cesium.Math.toDegrees(carto.longitude);
  const aglMeters = Math.max(0, carto.height - AUSTIN_GROUND_ELEVATION_M);

  if (mode === 'walk') {
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 16 : 6.5;
    if (keys.has('KeyW') || keys.has('ArrowUp')) cam.moveForward(speed * dt);
    if (keys.has('KeyS') || keys.has('ArrowDown')) cam.moveBackward(speed * dt);
    if (keys.has('KeyA') || keys.has('ArrowLeft')) cam.moveLeft(speed * dt);
    if (keys.has('KeyD') || keys.has('ArrowRight')) cam.moveRight(speed * dt);
  } else if (mode === 'drop') {
    const targetFall = chuteDeployed ? -8.5 : -54;
    verticalSpeed += (targetFall - verticalSpeed) * Math.min(1, dt * (chuteDeployed ? 4 : 1.4));
    const glideSpeed = chuteDeployed ? 26 : 14;

    if (keys.has('KeyW') || keys.has('ArrowUp')) cam.moveForward(glideSpeed * dt);
    if (keys.has('KeyS') || keys.has('ArrowDown')) cam.moveBackward(glideSpeed * 0.6 * dt);
    if (keys.has('KeyA') || keys.has('ArrowLeft')) cam.moveLeft(glideSpeed * dt);
    if (keys.has('KeyD') || keys.has('ArrowRight')) cam.moveRight(glideSpeed * dt);

    const nextCarto = cam.positionCartographic;
    const nextHeight = Math.max(AUSTIN_GROUND_ELEVATION_M + 2.5, nextCarto.height + verticalSpeed * dt);
    cam.position = Cesium.Cartesian3.fromRadians(nextCarto.longitude, nextCarto.latitude, nextHeight);

    if (nextHeight <= AUSTIN_GROUND_ELEVATION_M + 3.0) {
      setMode('walk');
    }
  }

  const distMi = distanceMeters(lat, lng, TEXAS_CAPITOL.lat, TEXAS_CAPITOL.lng) / TEXAS_CAPITOL.escapeRadiusMeters;
  altReadoutEl.textContent = `${Math.round(aglMeters * 3.28084)} ft`;
  distReadoutEl.textContent = `${distMi.toFixed(2)} mi`;
  distReadoutEl.style.color = distMi >= 1.0 ? '#86efac' : '#f3f6fb';

  drawMinimap(lat, lng, cam.heading);
});

// Boot: check env variable first, then localStorage, otherwise show modal
const envKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';
let savedKey = '';
try {
  savedKey = localStorage.getItem(STORAGE_KEY) ?? '';
} catch {
  savedKey = '';
}

const initialKey = envKey || savedKey;
if (initialKey) {
  apiKeyInput.value = initialKey;
  void loadGoogleTiles(initialKey);
} else {
  // Center on downtown Austin while waiting for the user's API key
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(-97.7431, 30.2645, 780),
    orientation: {
      heading: Cesium.Math.toRadians(355),
      pitch: Cesium.Math.toRadians(-35),
      roll: 0,
    },
  });
  keyModal.hidden = false;
}
