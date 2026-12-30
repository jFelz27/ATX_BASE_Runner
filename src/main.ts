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

type GamePhase = 'orbit' | 'rooftop' | 'freefall' | 'chute' | 'ground' | 'ended';

interface CopUnit {
  lat: number;
  lng: number;
  alt: number;
  speedMps: number;
  entity: Cesium.Entity;
}

const STORAGE_KEY = 'atx_3d_google_maps_key';

const tileStatusEl = document.getElementById('tileStatus') as HTMLSpanElement;
const modeBadgeEl = document.getElementById('modeBadge') as HTMLSpanElement;
const altReadoutEl = document.getElementById('altReadout') as HTMLElement;
const speedReadoutEl = document.getElementById('speedReadout') as HTMLElement;
const distReadoutEl = document.getElementById('distReadout') as HTMLElement;

const btnPlay = document.getElementById('btnPlay') as HTMLButtonElement;
const btnOrbit = document.getElementById('btnOrbit') as HTMLButtonElement;
const btnKey = document.getElementById('btnKey') as HTMLButtonElement;
const towerButtonsEl = document.getElementById('towerButtons') as HTMLDivElement;

const actionBanner = document.getElementById('actionBanner') as HTMLDivElement;
const actionBannerText = document.getElementById('actionBannerText') as HTMLSpanElement;
const actionBannerBtn = document.getElementById('actionBannerBtn') as HTMLButtonElement;

const outcomeOverlay = document.getElementById('outcomeOverlay') as HTMLDivElement;
const outcomeEyebrow = document.getElementById('outcomeEyebrow') as HTMLDivElement;
const outcomeTitle = document.getElementById('outcomeTitle') as HTMLHeadingElement;
const outcomeDesc = document.getElementById('outcomeDesc') as HTMLParagraphElement;
const retryBtn = document.getElementById('retryBtn') as HTMLButtonElement;
const switchOrbitBtn = document.getElementById('switchOrbitBtn') as HTMLButtonElement;

const touchActionBtn = document.getElementById('touchActionBtn') as HTMLButtonElement;

const keyModal = document.getElementById('keyModal') as HTMLDivElement;
const apiKeyInput = document.getElementById('apiKeyInput') as HTMLInputElement;
const keyErrorEl = document.getElementById('keyError') as HTMLDivElement;
const saveKeyBtn = document.getElementById('saveKeyBtn') as HTMLButtonElement;
const cancelKeyBtn = document.getElementById('cancelKeyBtn') as HTMLButtonElement;

const minimapCanvas = document.getElementById('minimapCanvas') as HTMLCanvasElement;
const mmCtx = minimapCanvas.getContext('2d')!;

// Initialize Cesium Viewer for Google Photorealistic 3D Tiles
const viewer = new Cesium.Viewer('cesiumContainer', {
  globe: false,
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

// Golden-hour Austin sun & crisp anti-aliasing
viewer.scene.light = new Cesium.SunLight();
viewer.clock.currentTime = Cesium.JulianDate.fromIso8601('2026-05-15T23:10:00Z');
viewer.scene.highDynamicRange = true;
viewer.scene.postProcessStages.fxaa.enabled = true;

// 1-mile Texas State Capitol escape boundary ring
viewer.entities.add({
  name: '1-Mile Capitol Escape Ring',
  position: Cesium.Cartesian3.fromDegrees(TEXAS_CAPITOL.lng, TEXAS_CAPITOL.lat, AUSTIN_GROUND_ELEVATION_M),
  ellipse: {
    semiMajorAxis: TEXAS_CAPITOL.escapeRadiusMeters,
    semiMinorAxis: TEXAS_CAPITOL.escapeRadiusMeters,
    material: Cesium.Color.fromCssColorString('#f97316').withAlpha(0.05),
    outline: true,
    outlineColor: Cesium.Color.fromCssColorString('#f97316').withAlpha(0.92),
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
let skydiverModel: Cesium.Model | null = null;
let parachuteModel: Cesium.Model | null = null;

// Load physical 3D skydiver & 7-cell ram-air parachute GLB models
async function loadPlayerModels() {
  try {
    const startPos = Cesium.Cartesian3.fromDegrees(
      AUSTIN_TOWERS[0].lng,
      AUSTIN_TOWERS[0].lat,
      AUSTIN_GROUND_ELEVATION_M + AUSTIN_TOWERS[0].heightMeters
    );
    const initialMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(startPos);

    skydiverModel = await Cesium.Model.fromGltfAsync({
      url: '/models/skydiver.glb',
      modelMatrix: initialMatrix,
      scale: 1.0,
      minimumPixelSize: 28,
      maximumScale: 3.0,
    });
    viewer.scene.primitives.add(skydiverModel);

    parachuteModel = await Cesium.Model.fromGltfAsync({
      url: '/models/parachute.glb',
      modelMatrix: initialMatrix,
      scale: 1.0,
      show: false,
    });
    viewer.scene.primitives.add(parachuteModel);
  } catch (err) {
    console.error('Failed to load 3D character models:', err);
  }
}
void loadPlayerModels();

// Player & chase state
let selectedTower: AustinLandmark = AUSTIN_TOWERS[0];
let phase: GamePhase = 'rooftop';
let playerLat = selectedTower.lat;
let playerLng = selectedTower.lng;
let playerAlt = AUSTIN_GROUND_ELEVATION_M + selectedTower.heightMeters + 6;
let headingRad = Cesium.Math.toRadians(200); // Facing downtown / south
let bodyPitchRad = 0;
let bodyRollRad = 0;
let forwardSpeed = 0; // m/s
let verticalSpeed = 0; // m/s
let chuteInflate = 0; // 0..1 smooth canopy bloom
let runStartTime = 0;
let surfaceSampleTick = 0;
let cachedGroundAlt = AUSTIN_GROUND_ELEVATION_M;
let cops: CopUnit[] = [];

// Keyboard + touch state
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if (document.activeElement === apiKeyInput) return;
  keys.add(e.code);
  if (e.code === 'Space') {
    e.preventDefault();
    triggerPrimaryAction();
  }
  if (e.code === 'KeyR') {
    spawnOnRooftop(selectedTower);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// Wire mobile touch buttons
document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((btn) => {
  const code = btn.dataset.key!;
  const down = (e: Event) => {
    e.preventDefault();
    keys.add(code);
    btn.classList.add('pressed');
  };
  const up = (e: Event) => {
    e.preventDefault();
    keys.delete(code);
    btn.classList.remove('pressed');
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('pointerleave', up);
});

touchActionBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  triggerPrimaryAction();
});
actionBannerBtn.addEventListener('click', () => triggerPrimaryAction());

function triggerPrimaryAction() {
  if (phase === 'rooftop') {
    // Leap off the building!
    phase = 'freefall';
    forwardSpeed = 14;
    verticalSpeed = -4;
    runStartTime = performance.now();
    updatePhaseUI();
  } else if (phase === 'freefall') {
    // Deploy the 7-cell ram-air parachute!
    phase = 'chute';
    chuteInflate = 0.15;
    if (parachuteModel) parachuteModel.show = true;
    updatePhaseUI();
  } else if (phase === 'chute') {
    // Cutaway back to freefall if desired
    phase = 'freefall';
    if (parachuteModel) parachuteModel.show = false;
    updatePhaseUI();
  } else if (phase === 'ended') {
    spawnOnRooftop(selectedTower);
  }
}

function clearCops() {
  for (const c of cops) {
    viewer.entities.remove(c.entity);
  }
  cops = [];
}

function spawnCopsAroundPlayer() {
  clearCops();
  const count = 4;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + 0.5;
    const dist = 135 + i * 35; // meters away on surrounding streets
    const dLat = (Math.cos(ang) * dist) / 110540;
    const dLng = (Math.sin(ang) * dist) / (111320 * Math.cos((playerLat * Math.PI) / 180));
    const lat = playerLat + dLat;
    const lng = playerLng + dLng;
    const alt = cachedGroundAlt + 2;

    const entity = viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(lng, lat, alt),
      point: {
        pixelSize: 13,
        color: Cesium.Color.fromCssColorString('#ef4444'),
        outlineColor: Cesium.Color.fromCssColorString('#3b82f6'),
        outlineWidth: 3,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: `APD ${i + 1}`,
        font: '700 11px Inter, sans-serif',
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, -16),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    cops.push({ lat, lng, alt, speedMps: 10.2 + i * 0.7, entity });
  }
}

function endRun(type: 'wasted' | 'busted' | 'escaped') {
  phase = 'ended';
  if (parachuteModel) parachuteModel.show = false;
  outcomeOverlay.hidden = false;
  actionBanner.hidden = true;

  const elapsedSec = ((performance.now() - runStartTime) / 1000).toFixed(1);
  if (type === 'wasted') {
    outcomeEyebrow.textContent = 'HARD IMPACT';
    outcomeTitle.textContent = 'WASTED';
    outcomeTitle.style.color = '#f87171';
    outcomeDesc.textContent = 'You hit downtown Austin without deploying your parachute in time.';
  } else if (type === 'busted') {
    outcomeEyebrow.textContent = 'APD INTERCEPT';
    outcomeTitle.textContent = 'BUSTED';
    outcomeTitle.style.color = '#60a5fa';
    outcomeDesc.textContent = 'Austin Police units closed in before you cleared the 1-mile Capitol perimeter.';
  } else {
    outcomeEyebrow.textContent = `ESCAPED IN ${elapsedSec}s`;
    outcomeTitle.textContent = 'ESCAPED!';
    outcomeTitle.style.color = '#86efac';
    outcomeDesc.textContent = `You jumped off ${selectedTower.name}, landed in downtown Austin, and cleared the 1.00-mile Capitol radius!`;
  }
  updatePhaseUI();
}

function updatePhaseUI() {
  btnPlay.classList.toggle('active', phase !== 'orbit');
  btnOrbit.classList.toggle('active', phase === 'orbit');

  const controller = viewer.scene.screenSpaceCameraController;
  const freeCam = phase === 'orbit';
  controller.enableRotate = freeCam;
  controller.enableTranslate = freeCam;
  controller.enableZoom = freeCam;
  controller.enableTilt = freeCam;

  if (phase === 'orbit') {
    modeBadgeEl.textContent = 'Free Orbit';
    modeBadgeEl.className = 'badge';
    actionBanner.hidden = true;
    touchActionBtn.textContent = 'JUMP';
  } else if (phase === 'rooftop') {
    modeBadgeEl.textContent = `${selectedTower.name} Roof`;
    modeBadgeEl.className = 'badge badge-ok';
    actionBannerText.textContent = `Ready on ${selectedTower.name} (${selectedTower.heightFeet} ft)`;
    actionBannerBtn.textContent = 'JUMP OFF';
    touchActionBtn.textContent = 'JUMP';
    actionBanner.hidden = false;
  } else if (phase === 'freefall') {
    modeBadgeEl.textContent = 'FREEFALL';
    modeBadgeEl.className = 'badge badge-warn';
    actionBannerText.textContent = 'Steer with WASD · Pull chute before impact!';
    actionBannerBtn.textContent = 'DEPLOY CHUTE';
    touchActionBtn.textContent = 'CHUTE';
    actionBanner.hidden = false;
  } else if (phase === 'chute') {
    modeBadgeEl.textContent = 'PARACHUTE OPEN';
    modeBadgeEl.className = 'badge badge-ok';
    actionBannerText.textContent = 'Glide to the streets · Land to start escape';
    actionBannerBtn.textContent = 'CUTAWAY';
    touchActionBtn.textContent = 'CUT';
    actionBanner.hidden = false;
  } else if (phase === 'ground') {
    modeBadgeEl.textContent = 'APD PURSUIT!';
    modeBadgeEl.className = 'badge badge-danger';
    actionBannerText.textContent = 'Cops on your tail — Sprint outside the 1.00 mi orange ring!';
    actionBannerBtn.textContent = 'RESET';
    touchActionBtn.textContent = 'RUN';
    actionBanner.hidden = false;
  }
}

function spawnOnRooftop(tower: AustinLandmark) {
  selectedTower = tower;
  updateTowerButtonHighlight();
  clearCops();
  outcomeOverlay.hidden = true;

  // Slightly offset to the south-west edge of the rooftop so the jump clears the facade
  playerLat = tower.lat - 0.00012;
  playerLng = tower.lng - 0.00008;
  playerAlt = AUSTIN_GROUND_ELEVATION_M + tower.heightMeters + 8;
  cachedGroundAlt = AUSTIN_GROUND_ELEVATION_M;
  headingRad = Cesium.Math.toRadians(200);
  bodyPitchRad = 0;
  bodyRollRad = 0;
  forwardSpeed = 0;
  verticalSpeed = 0;
  chuteInflate = 0;
  phase = 'rooftop';

  if (skydiverModel) skydiverModel.show = true;
  if (parachuteModel) parachuteModel.show = false;

  updatePhaseUI();
  updatePlayerTransforms();
  updateChaseCamera();
}

function enterOrbitMode() {
  phase = 'orbit';
  outcomeOverlay.hidden = true;
  updatePhaseUI();
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(
      selectedTower.lng + 0.0022,
      selectedTower.lat - 0.0028,
      AUSTIN_GROUND_ELEVATION_M + selectedTower.heightMeters + 140
    ),
    orientation: {
      heading: Cesium.Math.toRadians(325),
      pitch: Cesium.Math.toRadians(-24),
      roll: 0,
    },
    duration: 1.3,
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
  b.addEventListener('click', () => spawnOnRooftop(tower));
  towerButtonsEl.appendChild(b);
});
updateTowerButtonHighlight();

btnPlay.addEventListener('click', () => spawnOnRooftop(selectedTower));
btnOrbit.addEventListener('click', () => enterOrbitMode());
retryBtn.addEventListener('click', () => spawnOnRooftop(selectedTower));
switchOrbitBtn.addEventListener('click', () => enterOrbitMode());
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
      // Ignore storage errors
    }

    tileStatusEl.textContent = 'Real 3D Austin Live';
    tileStatusEl.className = 'badge badge-ok';
    keyModal.hidden = true;
    spawnOnRooftop(selectedTower);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load Google 3D Tiles.';
    tileStatusEl.textContent = 'Tile load failed';
    tileStatusEl.className = 'badge badge-warn';
    keyErrorEl.textContent = `${msg} Make sure Map Tiles API is enabled and billing is active on this key.`;
    keyErrorEl.hidden = false;
    keyModal.hidden = false;
  }
}

saveKeyBtn.addEventListener('click', () => void loadGoogleTiles(apiKeyInput.value));
apiKeyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') void loadGoogleTiles(apiKeyInput.value);
});

// Sync 3D skydiver & parachute model matrices to player GPS + pose
function updatePlayerTransforms() {
  const pos = Cesium.Cartesian3.fromDegrees(playerLng, playerLat, playerAlt);
  // In Cesium, heading=0 points East (+X in our GLB). Our player headingRad=0 points North,
  // so modelHeading = headingRad - Math.PI/2 aligns +X with the movement direction.
  const modelHeading = headingRad - Math.PI / 2;

  if (skydiverModel) {
    const hpr = new Cesium.HeadingPitchRoll(modelHeading, bodyPitchRad, bodyRollRad);
    skydiverModel.modelMatrix = Cesium.Transforms.headingPitchRollToFixedFrame(pos, hpr);
  }

  if (parachuteModel && parachuteModel.show) {
    const hpr = new Cesium.HeadingPitchRoll(modelHeading, bodyPitchRad * 0.25, bodyRollRad * 0.65);
    const mat = Cesium.Transforms.headingPitchRollToFixedFrame(pos, hpr);
    const s = Math.max(0.1, chuteInflate);
    Cesium.Matrix4.multiplyByScale(mat, new Cesium.Cartesian3(s, s, s), mat);
    parachuteModel.modelMatrix = mat;
  }
}

// Smooth angled 3rd-person chase camera looking right over the jumper into 3D Austin
function updateChaseCamera() {
  if (phase === 'orbit') return;

  const pos = Cesium.Cartesian3.fromDegrees(playerLng, playerLat, playerAlt);
  const enu = Cesium.Transforms.eastNorthUpToFixedFrame(pos);

  // Local ENU direction vector for player's heading (0 = North, PI/2 = East)
  const fx = Math.sin(headingRad);
  const fy = Math.cos(headingRad);

  let backDist = 11;
  let upDist = 5.5;
  let lookAhead = 14;
  let lookDown = -2;

  if (phase === 'rooftop') {
    backDist = 9.5;
    upDist = 4.8;
    lookAhead = 22;
    lookDown = -4;
  } else if (phase === 'freefall') {
    backDist = 13;
    upDist = 9.5;
    lookAhead = 18;
    lookDown = -14; // Steep 3D parallax view down into downtown streets
  } else if (phase === 'chute') {
    backDist = 18;
    upDist = 9.5;
    lookAhead = 24;
    lookDown = -8;
  } else if (phase === 'ground') {
    backDist = 10.5;
    upDist = 4.6;
    lookAhead = 18;
    lookDown = 1.6;
  }

  const camLocal = new Cesium.Cartesian3(-fx * backDist, -fy * backDist, upDist);
  const targetLocal = new Cesium.Cartesian3(fx * lookAhead, fy * lookAhead, lookDown);

  const camWorld = Cesium.Matrix4.multiplyByPoint(enu, camLocal, new Cesium.Cartesian3());
  const targetWorld = Cesium.Matrix4.multiplyByPoint(enu, targetLocal, new Cesium.Cartesian3());
  const upWorld = Cesium.Cartesian3.normalize(pos, new Cesium.Cartesian3());
  const dirWorld = Cesium.Cartesian3.normalize(
    Cesium.Cartesian3.subtract(targetWorld, camWorld, new Cesium.Cartesian3()),
    new Cesium.Cartesian3()
  );

  viewer.camera.setView({
    destination: camWorld,
    orientation: {
      direction: dirWorld,
      up: upWorld,
    },
  });
}

// Minimap renderer centered on Texas State Capitol
function drawMinimap(lat: number, lng: number, heading: number) {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const radiusPx = 60;
  const metersPerPx = TEXAS_CAPITOL.escapeRadiusMeters / radiusPx;

  mmCtx.clearRect(0, 0, w, h);
  mmCtx.fillStyle = '#0c1320';
  mmCtx.fillRect(0, 0, w, h);

  mmCtx.strokeStyle = 'rgba(255,255,255,0.08)';
  mmCtx.lineWidth = 1;
  for (const frac of [0.33, 0.66, 1.0]) {
    mmCtx.beginPath();
    mmCtx.arc(cx, cy, radiusPx * frac, 0, Math.PI * 2);
    mmCtx.stroke();
  }

  mmCtx.strokeStyle = '#f97316';
  mmCtx.lineWidth = 2;
  mmCtx.beginPath();
  mmCtx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
  mmCtx.stroke();

  const toXY = (la: number, ln: number) => {
    const dxMeters = (ln - TEXAS_CAPITOL.lng) * 111320 * Math.cos((TEXAS_CAPITOL.lat * Math.PI) / 180);
    const dyMeters = (la - TEXAS_CAPITOL.lat) * 110540;
    return { x: cx + dxMeters / metersPerPx, y: cy - dyMeters / metersPerPx };
  };

  // Congress Bridge
  const bridge = toXY(CONGRESS_BRIDGE.lat, CONGRESS_BRIDGE.lng);
  mmCtx.fillStyle = '#38bdf8';
  mmCtx.beginPath();
  mmCtx.arc(bridge.x, bridge.y, 2.5, 0, Math.PI * 2);
  mmCtx.fill();

  // Towers
  mmCtx.fillStyle = 'rgba(255,255,255,0.4)';
  for (const t of AUSTIN_TOWERS) {
    const p = toXY(t.lat, t.lng);
    mmCtx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
  }

  // Flashing APD cops on minimap
  const flashBlue = Math.floor(performance.now() / 180) % 2 === 0;
  for (const c of cops) {
    const cp = toXY(c.lat, c.lng);
    mmCtx.fillStyle = flashBlue ? '#3b82f6' : '#ef4444';
    mmCtx.beginPath();
    mmCtx.arc(cp.x, cp.y, 4, 0, Math.PI * 2);
    mmCtx.fill();
  }

  // Capitol
  mmCtx.fillStyle = '#f97316';
  mmCtx.beginPath();
  mmCtx.arc(cx, cy, 3.5, 0, Math.PI * 2);
  mmCtx.fill();

  // Player arrow
  const pl = toXY(lat, lng);
  mmCtx.save();
  mmCtx.translate(pl.x, pl.y);
  mmCtx.rotate(heading);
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

// Main 60fps simulation loop
let lastMs = performance.now();
viewer.scene.preUpdate.addEventListener(() => {
  const now = performance.now();
  const dt = Math.min((now - lastMs) / 1000, 0.05);
  lastMs = now;

  const steerLeft = keys.has('KeyA') || keys.has('ArrowLeft');
  const steerRight = keys.has('KeyD') || keys.has('ArrowRight');
  const moveFwd = keys.has('KeyW') || keys.has('ArrowUp');
  const moveBack = keys.has('KeyS') || keys.has('ArrowDown');
  const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');

  if (phase !== 'orbit' && phase !== 'ended') {
    const turnInput = (steerRight ? 1 : 0) - (steerLeft ? 1 : 0);

    // Periodically sample the real Google Photorealistic 3D Tiles surface height under the player
    surfaceSampleTick++;
    if (tileset && surfaceSampleTick % 6 === 0 && (phase === 'freefall' || phase === 'chute' || phase === 'ground')) {
      try {
        const exclude: unknown[] = [];
        if (skydiverModel) exclude.push(skydiverModel);
        if (parachuteModel) exclude.push(parachuteModel);
        const sampled = viewer.scene.sampleHeight(
          Cesium.Cartographic.fromDegrees(playerLng, playerLat),
          exclude
        );
        if (typeof sampled === 'number' && Number.isFinite(sampled) && sampled > 100 && sampled < 650) {
          cachedGroundAlt = sampled;
        }
      } catch {
        // Keep previous cachedGroundAlt if tile not yet loaded
      }
    }

    if (phase === 'rooftop') {
      headingRad += turnInput * 1.6 * dt;
      bodyPitchRad += (0 - bodyPitchRad) * Math.min(1, dt * 8);
      bodyRollRad += (0 - bodyRollRad) * Math.min(1, dt * 8);
      forwardSpeed = 0;
      verticalSpeed = 0;
    } else if (phase === 'freefall') {
      headingRad += turnInput * 1.9 * dt;
      const targetFwd = moveFwd ? 32 : moveBack ? 10 : 18;
      forwardSpeed += (targetFwd - forwardSpeed) * Math.min(1, dt * 3);
      verticalSpeed = Math.max(-54, verticalSpeed - 18 * dt); // Accelerate to terminal velocity

      // Horizontal skydiving belly-to-earth pose + banking into turns
      bodyPitchRad += (-1.28 - bodyPitchRad) * Math.min(1, dt * 5);
      bodyRollRad += (turnInput * 0.55 - bodyRollRad) * Math.min(1, dt * 6);
    } else if (phase === 'chute') {
      chuteInflate = Math.min(1, chuteInflate + dt * 2.4);
      headingRad += turnInput * 1.45 * dt;
      const targetFwd = moveFwd ? 24 : moveBack ? 8 : 16;
      forwardSpeed += (targetFwd - forwardSpeed) * Math.min(1, dt * 3.5);
      verticalSpeed += (-6.8 - verticalSpeed) * Math.min(1, dt * 4.5);

      // Upright in harness, gentle banking
      bodyPitchRad += (-0.12 - bodyPitchRad) * Math.min(1, dt * 5);
      bodyRollRad += (turnInput * 0.35 - bodyRollRad) * Math.min(1, dt * 5);
    } else if (phase === 'ground') {
      headingRad += turnInput * 2.4 * dt;
      const maxGroundSpeed = sprinting ? 14.5 : 8.5;
      const targetFwd = moveFwd ? maxGroundSpeed : moveBack ? -4.5 : 0;
      forwardSpeed += (targetFwd - forwardSpeed) * Math.min(1, dt * 10);
      verticalSpeed = 0;

      // Subtle running lean
      const runBob = Math.abs(forwardSpeed) > 1 ? Math.sin(now * 0.016) * 0.08 : 0;
      bodyPitchRad += ((forwardSpeed > 1 ? -0.18 : 0) - bodyPitchRad) * Math.min(1, dt * 8);
      bodyRollRad += (runBob - bodyRollRad) * Math.min(1, dt * 10);
    }

    // Integrate GPS position
    const metersNorth = Math.cos(headingRad) * forwardSpeed * dt;
    const metersEast = Math.sin(headingRad) * forwardSpeed * dt;
    playerLat += metersNorth / 110540;
    playerLng += metersEast / (111320 * Math.cos((playerLat * Math.PI) / 180));

    if (phase === 'freefall' || phase === 'chute') {
      playerAlt += verticalSpeed * dt;
      const touchAlt = Math.max(AUSTIN_GROUND_ELEVATION_M, cachedGroundAlt);
      if (playerAlt <= touchAlt + 0.5) {
        playerAlt = touchAlt + 0.5;
        if (phase === 'freefall' && verticalSpeed < -18) {
          endRun('wasted');
        } else {
          phase = 'ground';
          if (parachuteModel) parachuteModel.show = false;
          spawnCopsAroundPlayer();
          updatePhaseUI();
        }
      }
    } else if (phase === 'ground') {
      // Smoothly follow sampled 3D tile elevation on streets
      const targetAlt = Math.max(AUSTIN_GROUND_ELEVATION_M, cachedGroundAlt) + 0.4;
      playerAlt += (targetAlt - playerAlt) * Math.min(1, dt * 8);

      // Update pursuing APD units
      const flashBlue = Math.floor(now / 180) % 2 === 0;
      for (const c of cops) {
        const dLatM = (playerLat - c.lat) * 110540;
        const dLngM = (playerLng - c.lng) * 111320 * Math.cos((playerLat * Math.PI) / 180);
        const dist = Math.hypot(dLatM, dLngM);
        if (dist < 15) {
          endRun('busted');
          break;
        }
        const step = c.speedMps * dt;
        c.lat += ((dLatM / dist) * step) / 110540;
        c.lng += ((dLngM / dist) * step) / (111320 * Math.cos((playerLat * Math.PI) / 180));
        c.alt = playerAlt + 2.5;
        c.entity.position = new Cesium.ConstantPositionProperty(
          Cesium.Cartesian3.fromDegrees(c.lng, c.lat, c.alt)
        );
        if (c.entity.point) {
          c.entity.point.color = new Cesium.ConstantProperty(
            Cesium.Color.fromCssColorString(flashBlue ? '#3b82f6' : '#ef4444')
          );
        }
      }

      // Check 1.00-mile Capitol escape win condition!
      const distFromCap = distanceMeters(playerLat, playerLng, TEXAS_CAPITOL.lat, TEXAS_CAPITOL.lng);
      if (distFromCap >= TEXAS_CAPITOL.escapeRadiusMeters) {
        endRun('escaped');
      }
    }

    updatePlayerTransforms();
    updateChaseCamera();
  }

  // Update HUD readouts & radar
  let hudLat = playerLat;
  let hudLng = playerLng;
  let hudHeading = headingRad;
  let aglM = Math.max(0, playerAlt - Math.max(AUSTIN_GROUND_ELEVATION_M, cachedGroundAlt));
  let totalSpeedMps = Math.hypot(forwardSpeed, verticalSpeed);

  if (phase === 'orbit') {
    const carto = viewer.camera.positionCartographic;
    if (carto) {
      hudLat = Cesium.Math.toDegrees(carto.latitude);
      hudLng = Cesium.Math.toDegrees(carto.longitude);
      hudHeading = viewer.camera.heading;
      aglM = Math.max(0, carto.height - AUSTIN_GROUND_ELEVATION_M);
      totalSpeedMps = 0;
    }
  }

  const distMi = distanceMeters(hudLat, hudLng, TEXAS_CAPITOL.lat, TEXAS_CAPITOL.lng) / TEXAS_CAPITOL.escapeRadiusMeters;
  altReadoutEl.textContent = `${Math.round(aglM * 3.28084)} ft`;
  speedReadoutEl.textContent = `${Math.round(totalSpeedMps * 2.23694)} mph`;
  distReadoutEl.textContent = `${distMi.toFixed(2)} mi`;
  distReadoutEl.style.color = distMi >= 1.0 ? '#86efac' : '#f3f6fb';

  drawMinimap(hudLat, hudLng, hudHeading);
});

// Boot: check env variable first, then localStorage, otherwise show API key modal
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
