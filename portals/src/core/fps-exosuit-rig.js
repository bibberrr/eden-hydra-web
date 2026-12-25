// Procedural 3D First-Person Sci-Fi Explorer Exosuit Rig for AI Portals (Three.js r170)
// 100% isolated from host Three.js 0.159.0; all meshes tagged `viewmodel` + `userData.noCollide = true`
// so Triangle-BVH & aim raycasts never self-collide.

import * as THREE from "three";

export function createFpsExosuitRig() {
  const state = {
    visible: false,
    userVisible: true,
    activeSlot: 0,
    prevSlot: 0,
    equipProgress: 1,
    visorMode: "off",
    flashlightOn: false,
    time: 0,
    stridePhase: 0,
    lastFootParity: -1,
    swimPhase: 0,
    wallPullback: 0,
    throwAnim: 0,
    interactAnim: 0,
    placeAnim: 0,
    visorTapAnim: 0,
    flashFlickAnim: 0,
    grappleBlend: 0,
    slideBlend: 0,
    mantleBlend: 0,
    wallRunBlend: 0,
    wallRunSide: 0,
    swimBlend: 0,
    flyBlend: 0,
    crouchBlend: 0,
    airBlend: 0,
    sprintBlend: 0,
    speedSmooth: 0,
    landDipSmooth: 0,
    recoilSmooth: 0,
    swayX: 0,
    swayY: 0,
    arsenalMode: false,
    arsenalWeapon: 1,
    arsenalAlt: false,
  };

  const visorColors = {
    off: 0x24f2da,
    nvg: 0x42ff7a,
    thermal: 0xff6e2e,
    sonar: 0x4cb8ff,
    heatmap: 0xff9a1f,
  };
  const accentColor = new THREE.Color(0x24f2da);
  const targetAccent = new THREE.Color(0x24f2da);

  const mats = {
    underSuit: new THREE.MeshStandardMaterial({
      color: 0x161f2b,
      roughness: 0.82,
      metalness: 0.14,
      emissive: 0x101824,
      emissiveIntensity: 0.55,
    }),
    armorWhite: new THREE.MeshStandardMaterial({
      color: 0xb6c6d8,
      roughness: 0.42,
      metalness: 0.42,
      emissive: 0x6c8098,
      emissiveIntensity: 0.58,
    }),
    armorDark: new THREE.MeshStandardMaterial({
      color: 0x263445,
      roughness: 0.44,
      metalness: 0.62,
      emissive: 0x1c293a,
      emissiveIntensity: 0.56,
    }),
    jointMetal: new THREE.MeshStandardMaterial({
      color: 0x5d748c,
      roughness: 0.3,
      metalness: 0.82,
      emissive: 0x3b4f66,
      emissiveIntensity: 0.55,
    }),
    gloveGrip: new THREE.MeshStandardMaterial({
      color: 0x1a222d,
      roughness: 0.78,
      metalness: 0.18,
      emissive: 0x131c27,
      emissiveIntensity: 0.52,
    }),
    bootSole: new THREE.MeshStandardMaterial({
      color: 0x121820,
      roughness: 0.9,
      metalness: 0.15,
      emissive: 0x0c1118,
      emissiveIntensity: 0.45,
    }),
    accentGlow: new THREE.MeshStandardMaterial({
      color: 0x24f2da,
      emissive: 0x24f2da,
      emissiveIntensity: 1.55,
      roughness: 0.2,
      metalness: 0.2,
    }),
    thrusterGlow: new THREE.MeshBasicMaterial({
      color: 0x58fff0,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    shadowOnly: new THREE.MeshBasicMaterial({
      color: 0x000000,
      colorWrite: false,
      depthWrite: false,
      transparent: true,
      opacity: 0,
    }),
  };

  function tagNoCollide(obj) {
    obj.traverse((c) => {
      c.userData = c.userData || {};
      c.userData.noCollide = true;
      c.frustumCulled = false;
      if (!c.name) c.name = "eden-fps-viewmodel-part";
    });
    return obj;
  }

  function buildFinger(len1, len2, rad, xOff, zOff, side) {
    const knuckle = new THREE.Group();
    knuckle.position.set(xOff, 0.004, zOff);

    const kCap = new THREE.Mesh(new THREE.SphereGeometry(rad * 1.15, 8, 6), mats.jointMetal);
    kCap.scale.set(1.0, 0.82, 1.0);
    kCap.position.set(0, rad * 0.25, 0);
    knuckle.add(kCap);

    const pGeo = new THREE.CapsuleGeometry(rad, Math.max(0.005, len1 - rad * 1.3), 6, 8);
    pGeo.rotateX(Math.PI * 0.5);
    const prox = new THREE.Mesh(pGeo, mats.gloveGrip);
    prox.position.set(0, 0, -len1 * 0.5);
    knuckle.add(prox);

    const pPlate = new THREE.Mesh(
      new THREE.BoxGeometry(rad * 1.65, rad * 0.65, len1 * 0.68),
      mats.armorWhite,
    );
    pPlate.position.set(0, rad * 0.85, -len1 * 0.48);
    knuckle.add(pPlate);

    const midJoint = new THREE.Group();
    midJoint.position.set(0, 0, -len1);
    knuckle.add(midJoint);

    const mPin = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.92, 6, 6), mats.armorDark);
    midJoint.add(mPin);

    const dGeo = new THREE.CapsuleGeometry(rad * 0.86, Math.max(0.004, len2 - rad * 1.1), 6, 8);
    dGeo.rotateX(Math.PI * 0.5);
    const dist = new THREE.Mesh(dGeo, mats.gloveGrip);
    dist.position.set(0, 0, -len2 * 0.5);
    midJoint.add(dist);

    const tipPad = new THREE.Mesh(
      new THREE.BoxGeometry(rad * 1.38, rad * 0.52, len2 * 0.55),
      mats.armorWhite,
    );
    tipPad.position.set(0, rad * 0.62, -len2 * 0.55);
    midJoint.add(tipPad);

    return { knuckle, midJoint, side };
  }

  function buildArm(side) {
    const root = new THREE.Group();
    root.name = side < 0 ? "eden-fps-viewmodel-arm-L" : "eden-fps-viewmodel-arm-R";

    const forearmPivot = new THREE.Group();
    root.add(forearmPivot);

    const upperSleeveGeo = new THREE.CapsuleGeometry(0.052, 0.24, 6, 12);
    upperSleeveGeo.rotateX(Math.PI * 0.5);
    const upperSleeve = new THREE.Mesh(upperSleeveGeo, mats.underSuit);
    upperSleeve.position.set(side * 0.028, -0.04, 0.21);
    upperSleeve.rotation.set(0.22, -side * 0.18, 0);
    forearmPivot.add(upperSleeve);

    const elbowCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.058, 0.068, 12),
      mats.armorDark,
    );
    elbowCuff.rotation.x = Math.PI * 0.5;
    elbowCuff.position.set(side * 0.008, -0.008, 0.078);
    forearmPivot.add(elbowCuff);

    const foreCoreGeo = new THREE.CylinderGeometry(0.036, 0.048, 0.225, 14);
    foreCoreGeo.rotateX(Math.PI * 0.5);
    const foreCore = new THREE.Mesh(foreCoreGeo, mats.underSuit);
    foreCore.position.set(0, -0.002, -0.048);
    forearmPivot.add(foreCore);

    const gauntRear = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.049, 0.11, 10, 1, false, -0.7, Math.PI * 1.45),
      mats.armorWhite,
    );
    gauntRear.rotation.x = Math.PI * 0.5;
    gauntRear.rotation.z = side * 0.12;
    gauntRear.position.set(0, 0.007, 0.002);
    forearmPivot.add(gauntRear);

    const gauntFront = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.044, 0.095, 10, 1, false, -0.65, Math.PI * 1.4),
      mats.armorWhite,
    );
    gauntFront.rotation.x = Math.PI * 0.5;
    gauntFront.rotation.z = side * 0.08;
    gauntFront.position.set(0, 0.007, -0.098);
    forearmPivot.add(gauntFront);

    const midSeam = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.0045, 8, 16), mats.armorDark);
    midSeam.position.set(0, 0.004, -0.052);
    forearmPivot.add(midSeam);

    const gauntRail = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.032, 0.16), mats.armorDark);
    gauntRail.position.set(side * 0.042, 0.005, -0.052);
    forearmPivot.add(gauntRail);

    const innerPlate = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.044, 0.142), mats.armorWhite);
    innerPlate.position.set(-side * 0.033, -0.01, -0.048);
    innerPlate.rotation.z = side * 0.34;
    forearmPivot.add(innerPlate);

    const innerBand1 = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.004, 8, 16), mats.jointMetal);
    innerBand1.position.set(0, 0.001, -0.095);
    forearmPivot.add(innerBand1);

    const innerBand2 = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.004, 8, 16), mats.jointMetal);
    innerBand2.position.set(0, 0.001, -0.005);
    forearmPivot.add(innerBand2);

    const conduit = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.007, 0.148), mats.accentGlow);
    conduit.position.set(side * 0.049, 0.012, -0.054);
    forearmPivot.add(conduit);

    const innerConduit = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.006, 0.132), mats.accentGlow);
    innerConduit.position.set(-side * 0.042, -0.008, -0.054);
    forearmPivot.add(innerConduit);

    const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.0085, 8, 16), mats.jointMetal);
    wristRing.position.set(0, 0.002, -0.158);
    forearmPivot.add(wristRing);

    const wristLed = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.0032, 6, 16), mats.accentGlow);
    wristLed.position.set(0, 0.002, -0.167);
    forearmPivot.add(wristLed);

    const handPivot = new THREE.Group();
    handPivot.position.set(0, 0.003, -0.175);
    forearmPivot.add(handPivot);

    const palmCore = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.025, 0.082), mats.gloveGrip);
    palmCore.position.set(0, -0.002, -0.041);
    handPivot.add(palmCore);

    const palmGripPad = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.006, 0.052), mats.jointMetal);
    palmGripPad.position.set(0, -0.014, -0.042);
    handPivot.add(palmGripPad);

    const dorsalPlate = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.013, 0.064), mats.armorWhite);
    dorsalPlate.position.set(0, 0.012, -0.038);
    dorsalPlate.rotation.x = -0.08;
    handPivot.add(dorsalPlate);

    const knuckleBar = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.014, 0.018), mats.armorDark);
    knuckleBar.position.set(0, 0.013, -0.076);
    handPivot.add(knuckleBar);

    const handDot = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.0045, 0.007), mats.accentGlow);
    handDot.position.set(0, 0.02, -0.044);
    handPivot.add(handDot);

    const palmThruster = new THREE.Mesh(new THREE.CircleGeometry(0.025, 16), mats.thrusterGlow);
    palmThruster.rotation.x = Math.PI * 0.5;
    palmThruster.position.set(0, -0.017, -0.042);
    handPivot.add(palmThruster);

    const fingerSpecs = [
      { x: -side * 0.029, z: -0.081, l1: 0.046, l2: 0.036, r: 0.0084 },
      { x: -side * 0.009, z: -0.085, l1: 0.052, l2: 0.039, r: 0.0088 },
      { x: side * 0.011, z: -0.082, l1: 0.048, l2: 0.036, r: 0.0082 },
      { x: side * 0.029, z: -0.075, l1: 0.038, l2: 0.029, r: 0.0072 },
    ];
    const fingers = fingerSpecs.map((sp) => {
      const f = buildFinger(sp.l1, sp.l2, sp.r, sp.x, sp.z, side);
      handPivot.add(f.knuckle);
      return f;
    });

    const thumbBase = new THREE.Group();
    thumbBase.position.set(-side * 0.041, -0.003, -0.03);
    thumbBase.rotation.set(0.14, side * 0.48, side * 0.32);
    handPivot.add(thumbBase);

    const t1Geo = new THREE.CapsuleGeometry(0.01, 0.026, 6, 8);
    t1Geo.rotateX(Math.PI * 0.5);
    const t1 = new THREE.Mesh(t1Geo, mats.gloveGrip);
    t1.position.set(0, 0, -0.022);
    thumbBase.add(t1);

    const t1Plate = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.0075, 0.024), mats.armorWhite);
    t1Plate.position.set(0, 0.0085, -0.019);
    thumbBase.add(t1Plate);

    const thumbTip = new THREE.Group();
    thumbTip.position.set(0, 0, -0.042);
    thumbBase.add(thumbTip);

    const t2Geo = new THREE.CapsuleGeometry(0.0088, 0.02, 6, 8);
    t2Geo.rotateX(Math.PI * 0.5);
    const t2 = new THREE.Mesh(t2Geo, mats.gloveGrip);
    t2.position.set(0, 0, -0.017);
    thumbTip.add(t2);

    tagNoCollide(root);
    return { root, forearmPivot, handPivot, fingers, thumbBase, thumbTip, palmThruster };
  }

  // Root container attached to active Portal world scene (so it works across all 471 worlds
  // and stays invisible inside portal reflection passes!)
  const rigRoot = new THREE.Group();
  rigRoot.name = "eden-fps-viewmodel-root";
  rigRoot.visible = false;

  // Arms mount synced to camera position + quaternion every frame
  const armsRoot = new THREE.Group();
  armsRoot.name = "eden-fps-viewmodel-arms";
  rigRoot.add(armsRoot);

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  armsRoot.add(leftArm.root, rightArm.root);

  // Live 3D holographic wrist-display floating cleanly above left gauntlet
  const wristCanvas = document.createElement("canvas");
  wristCanvas.width = 256;
  wristCanvas.height = 128;
  const wristCtx = wristCanvas.getContext("2d");
  const wristTex = new THREE.CanvasTexture(wristCanvas);
  wristTex.needsUpdate = true;

  const holoGroup = new THREE.Group();
  holoGroup.position.set(0.056, 0.028, -0.076);
  holoGroup.rotation.set(-0.24, 0.16, -0.96);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.024, 0.016), mats.armorDark);
  stem.position.set(0, -0.024, -0.004);
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.046, 0.006), mats.armorDark);
  bezel.position.set(0, 0, -0.004);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.08, 0.04),
    new THREE.MeshBasicMaterial({
      map: wristTex,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  screen.position.set(0, 0, 0.003);
  const wristHoloBackMat = new THREE.MeshBasicMaterial({
    color: 0x24f2da,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const holoBack = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.047), wristHoloBackMat);
  holoBack.position.set(0, 0, 0.001);
  holoGroup.add(stem, bezel, screen, holoBack);
  tagNoCollide(holoGroup);
  leftArm.forearmPivot.add(holoGroup);

  // --- 6 Explorer Tools ---
  // Slot 2: Energie-Orb Werper
  const orbGroup = new THREE.Group();
  orbGroup.position.set(0, -0.062, -0.054);
  orbGroup.visible = false;
  const orbCore = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.032, 1),
    new THREE.MeshStandardMaterial({
      color: 0x72fff0,
      emissive: 0x1ee6c8,
      emissiveIntensity: 1.8,
      roughness: 0.14,
    }),
  );
  const orbRing1 = new THREE.Mesh(
    new THREE.TorusGeometry(0.048, 0.0032, 6, 20),
    new THREE.MeshBasicMaterial({
      color: 0x84fff5,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const orbRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(0.042, 0.0028, 6, 20),
    new THREE.MeshBasicMaterial({
      color: 0x58a8ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  orbRing2.rotation.x = Math.PI * 0.45;
  orbGroup.add(orbCore, orbRing1, orbRing2);
  tagNoCollide(orbGroup);
  rightArm.handPivot.add(orbGroup);

  // Slot 3: Pols-Grappling Hook
  const grapGroup = new THREE.Group();
  grapGroup.position.set(0, 0.052, -0.145);
  grapGroup.visible = false;
  const grapBody = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.028, 0.092), mats.armorDark);
  const grapNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, 0.038, 10), mats.jointMetal);
  grapNozzle.rotation.x = Math.PI * 0.5;
  grapNozzle.position.set(0, 0.002, -0.056);
  const grapTipGlow = new THREE.Mesh(new THREE.TorusGeometry(0.015, 0.0035, 6, 14), mats.accentGlow);
  grapTipGlow.position.set(0, 0.002, -0.074);
  const laserGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 3.2, 6);
  laserGeo.rotateX(Math.PI * 0.5);
  laserGeo.translate(0, 0, -1.6);
  const laserMat = new THREE.MeshBasicMaterial({
    color: 0x38ffe6,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const laserBeam = new THREE.Mesh(laserGeo, laserMat);
  laserBeam.position.set(0, 0.002, -0.075);
  const grappleEmitNode = new THREE.Group();
  grappleEmitNode.position.set(0, 0.002, -0.078);
  grapGroup.add(grapBody, grapNozzle, grapTipGlow, laserBeam, grappleEmitNode);
  tagNoCollide(grapGroup);
  leftArm.forearmPivot.add(grapGroup);

  // Slot 4: Holo-Zaklamp & Biome-Scanner (real THREE.SpotLight + volumetric cone!)
  const flashGroup = new THREE.Group();
  flashGroup.position.set(0.018, 0.048, -0.145);
  const flashMount = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.092, 10), mats.armorDark);
  flashMount.rotation.x = Math.PI * 0.5;
  const flashLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.016, 14),
    new THREE.MeshBasicMaterial({ color: 0xf4fcff, side: THREE.DoubleSide }),
  );
  flashLens.position.set(0, 0, -0.048);
  const coneGeo = new THREE.ConeGeometry(0.56, 5.2, 16, 1, true);
  coneGeo.rotateX(Math.PI * 0.5);
  coneGeo.translate(0, 0, -2.65);
  const flashCone = new THREE.Mesh(
    coneGeo,
    new THREE.MeshBasicMaterial({
      color: 0xdaf6ff,
      transparent: true,
      opacity: 0.075,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  flashCone.visible = false;

  const innerConeGeo = new THREE.ConeGeometry(0.24, 4.4, 14, 1, true);
  innerConeGeo.rotateX(Math.PI * 0.5);
  innerConeGeo.translate(0, 0, -2.25);
  const flashInnerCone = new THREE.Mesh(
    innerConeGeo,
    new THREE.MeshBasicMaterial({
      color: 0xf4fcff,
      transparent: true,
      opacity: 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  flashInnerCone.visible = false;
  flashGroup.add(flashInnerCone);

  // Zero-hitch BVH-projected 3D radial spotlight pool decal (illuminates ALL 471 custom-shader worlds with 0ms shader recompile!)
  const spotCanvas = document.createElement("canvas");
  spotCanvas.width = 128;
  spotCanvas.height = 128;
  const sCtx = spotCanvas.getContext("2d");
  const sGrad = sCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  sGrad.addColorStop(0, "rgba(245, 252, 255, 0.85)");
  sGrad.addColorStop(0.35, "rgba(210, 242, 255, 0.45)");
  sGrad.addColorStop(0.75, "rgba(150, 215, 255, 0.14)");
  sGrad.addColorStop(1, "rgba(120, 200, 255, 0)");
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const spotTex = new THREE.CanvasTexture(spotCanvas);
  const flashPoolMat = new THREE.MeshBasicMaterial({
    map: spotTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flashPool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flashPoolMat);
  flashPool.name = "eden-fps-viewmodel-flashpool";
  flashPool.userData.noCollide = true;
  flashPool.visible = false;
  rigRoot.add(flashPool);
  const _tmpSpotFwd = new THREE.Vector3();
  const _tmpSpotNorm = new THREE.Vector3();
  const _tmpSpotZ = new THREE.Vector3(0, 0, 1);

  const scanRing = new THREE.Group();
  scanRing.position.set(-0.018, 0.015, -0.14);
  scanRing.visible = false;
  const sr1 = new THREE.Mesh(
    new THREE.RingGeometry(0.042, 0.048, 24),
    new THREE.MeshBasicMaterial({
      color: 0x3cf5e4,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const sr2 = new THREE.Mesh(
    new THREE.RingGeometry(0.026, 0.03, 16),
    new THREE.MeshBasicMaterial({
      color: 0x70c8ff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  scanRing.add(sr1, sr2);
  flashGroup.add(flashMount, flashLens, flashCone, scanRing);
  tagNoCollide(flashGroup);
  rightArm.forearmPivot.add(flashGroup);

  // Slot 5: Kristal-Bouwer
  const crysGroup = new THREE.Group();
  crysGroup.position.set(0, -0.064, -0.056);
  crysGroup.visible = false;
  const cMat = new THREE.MeshStandardMaterial({
    color: 0x76eeff,
    emissive: 0x20a4cc,
    emissiveIntensity: 1.25,
    roughness: 0.12,
    transparent: true,
    opacity: 0.9,
    flatShading: true,
  });
  const cTop = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.058, 6), cMat);
  cTop.position.y = 0.029;
  const cBot = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.036, 6), cMat);
  cBot.rotation.x = Math.PI;
  cBot.position.y = -0.018;
  const cRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.044, 0.0028, 6, 18),
    new THREE.MeshBasicMaterial({
      color: 0x76eeff,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  cRing.rotation.x = Math.PI * 0.5;
  crysGroup.add(cTop, cBot, cRing);
  tagNoCollide(crysGroup);
  rightArm.handPivot.add(crysGroup);

  // Slot 6: Visor & Sonar-Puls
  const visorGroup = new THREE.Group();
  visorGroup.position.set(0, 0.024, -0.055);
  visorGroup.visible = false;
  const vArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.038, 0.0035, 6, 20, Math.PI * 1.35),
    new THREE.MeshBasicMaterial({
      color: 0x4cb8ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  vArc.rotation.x = Math.PI * 0.4;
  visorGroup.add(vArc);
  tagNoCollide(visorGroup);
  rightArm.handPivot.add(visorGroup);

  // Slot 7 (index 6): Rick & Morty Dimensional Portal Gun (Three.js r170, Desktop FPS + Quest 3 VR!)
  const pgGroup = new THREE.Group();
  pgGroup.position.set(0, 0.022, -0.056);
  pgGroup.visible = false;
  const pgWhiteMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f5, roughness: 0.28, metalness: 0.22 });
  const pgDarkMat = new THREE.MeshStandardMaterial({ color: 0x1a222d, roughness: 0.44, metalness: 0.62 });
  const pgChromeMat = new THREE.MeshStandardMaterial({ color: 0x9aaec2, roughness: 0.2, metalness: 0.85 });

  const pgChassis = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.054, 0.168), pgWhiteMat);
  pgChassis.position.set(0, 0.008, -0.01);
  pgChassis.castShadow = true;
  const pgRearHood = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.048, 0.024), pgDarkMat);
  pgRearHood.position.set(0, 0.012, 0.072);
  pgRearHood.rotation.x = -0.18;
  const pgGrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.088, 0.044), pgDarkMat);
  pgGrip.position.set(0, -0.046, 0.024);
  pgGrip.rotation.x = 0.26;
  const pgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.029, 0.058, 14), pgWhiteMat);
  pgBarrel.rotation.x = Math.PI * 0.5;
  pgBarrel.position.set(0, 0.008, -0.106);
  const pgEmitterRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.005, 8, 20), pgChromeMat);
  pgEmitterRing.position.set(0, 0.008, -0.132);
  const pgRailL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.016, 0.138), pgDarkMat);
  pgRailL.position.set(-0.03, 0.006, -0.014);
  const pgRailR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.016, 0.138), pgDarkMat);
  pgRailR.position.set(0.03, 0.006, -0.014);
  const pgCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.03, 0.016, 16), pgChromeMat);
  pgCollar.position.set(0, 0.04, 0.006);

  const pgFluidUniforms = {
    uTime: { value: 0 },
    uFluidCol: { value: new THREE.Color(0x39ff14) },
    uFluidBright: { value: new THREE.Color(0xb8ff70) },
    uCharge: { value: 0 },
    uSlosh: { value: 0 },
  };
  const pgFluidMat = new THREE.ShaderMaterial({
    uniforms: pgFluidUniforms,
    vertexShader: `
      varying vec3 vPos;
      varying vec3 vNorm;
      void main() {
        vPos = position;
        vNorm = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uFluidCol;
      uniform vec3 uFluidBright;
      uniform float uCharge;
      uniform float uSlosh;
      varying vec3 vPos;
      varying vec3 vNorm;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      void main() {
        float yNorm = clamp(vPos.y * 18.0 + 0.55 + sin(vPos.x * 45.0 + uTime * 3.8) * (0.08 + uSlosh * 0.18), 0.0, 1.0);
        vec2 cell = vec2(atan(vPos.z, vPos.x) * 3.5, vPos.y * 42.0 - uTime * 2.6);
        vec2 gid = floor(cell);
        vec2 f = fract(cell) - 0.5;
        float rnd = hash(gid);
        float bub = smoothstep(0.32, 0.08, length(f - vec2(rnd - 0.5) * 0.35)) * step(0.45, rnd);
        float fres = pow(1.0 - abs(vNorm.z), 1.8);
        vec3 baseCol = mix(uFluidCol * 0.62, uFluidBright, bub * 0.85 + fres * 0.55 + uCharge * 0.45);
        float topCap = smoothstep(0.95, 0.72, yNorm);
        vec3 col = mix(uFluidCol * 0.25, baseCol * (1.25 + uCharge * 0.8), topCap);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const pgFluidCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.025, 2), pgFluidMat);
  pgFluidCore.scale.set(0.94, 1.38, 0.94);
  pgFluidCore.position.set(0, 0.072, 0.006);
  const pgGlassBulb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.031, 2),
    new THREE.MeshStandardMaterial({
      color: 0xe6fff2,
      roughness: 0.06,
      metalness: 0.12,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  pgGlassBulb.scale.set(0.98, 1.44, 0.98);
  pgGlassBulb.position.set(0, 0.072, 0.006);

  const pgDial = new THREE.Group();
  pgDial.position.set(0, 0.04, -0.052);
  const pgDialNotchMat = new THREE.MeshBasicMaterial({ color: 0x39ff14 });
  const pgDialBody = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.012, 12), pgDarkMat);
  const pgDialNotch = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.006, 0.015), pgDialNotchMat);
  pgDialNotch.position.set(0, 0.007, -0.004);
  pgDial.add(pgDialBody, pgDialNotch);

  const pgProngGlowMat = new THREE.MeshBasicMaterial({ color: 0x52ff38 });
  const pgProngs = [];
  for (let pi = 0; pi < 3; pi++) {
    const ang = (pi * Math.PI * 2) / 3 + Math.PI * 0.5;
    const pHolder = new THREE.Group();
    pHolder.position.set(0, 0.008, -0.132);
    pHolder.rotation.z = ang;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.024, 0.034), pgChromeMat);
    fin.position.set(0, 0.026, -0.012);
    fin.rotation.x = 0.25;
    const tip = new THREE.Mesh(new THREE.IcosahedronGeometry(0.0065, 1), pgProngGlowMat);
    tip.position.set(0, 0.03, -0.03);
    pHolder.add(fin, tip);
    pgGroup.add(pHolder);
    pgProngs.push(pHolder);
  }

  const pgCoreMat = new THREE.MeshBasicMaterial({
    color: 0x8dff72,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pgCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.014, 1), pgCoreMat);
  pgCore.position.set(0, 0.008, -0.138);
  const pgFlashMat = new THREE.MeshBasicMaterial({
    color: 0x52ff38,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const pgFlashRing = new THREE.Mesh(new THREE.RingGeometry(0.014, 0.048, 24), pgFlashMat);
  pgFlashRing.position.set(0, 0.008, -0.156);
  const pgMuzzleNode = new THREE.Group();
  pgMuzzleNode.position.set(0, 0.008, -0.16);

  const pgLedCanvas = document.createElement("canvas");
  pgLedCanvas.width = 192;
  pgLedCanvas.height = 96;
  const pgLedCtx = pgLedCanvas.getContext("2d");
  const pgLedTex = new THREE.CanvasTexture(pgLedCanvas);
  const pgLedScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.048, 0.024),
    new THREE.MeshBasicMaterial({ map: pgLedTex, side: THREE.DoubleSide }),
  );
  pgLedScreen.position.set(0, 0.014, 0.086);
  pgLedScreen.rotation.x = -0.18;

  pgGroup.add(
    pgChassis, pgRearHood, pgGrip, pgBarrel, pgEmitterRing, pgRailL, pgRailR,
    pgCollar, pgFluidCore, pgGlassBulb, pgDial, pgCore, pgFlashRing, pgMuzzleNode, pgLedScreen,
  );
  tagNoCollide(pgGroup);
  rightArm.handPivot.add(pgGroup);

  let pgFireAnim = 0;
  let pgDialTarget = 0;
  let pgDialAngle = 0;
  let pgLedSig = "";
  let pgCurColor = "#39ff14";
  let pgCurCode = "C-137";
  let pgCurSub = "HOP";

  function redrawPortalGunLed(code = "C-137", sub = "HOP", colorHex = "#39ff14") {
    if (!pgLedCtx) return;
    const sig = `${code}|${sub}|${colorHex}`;
    if (sig === pgLedSig) return;
    pgLedSig = sig;
    pgLedCtx.fillStyle = "#040b08";
    pgLedCtx.fillRect(0, 0, 192, 96);
    pgLedCtx.strokeStyle = colorHex;
    pgLedCtx.lineWidth = 4;
    pgLedCtx.strokeRect(3, 3, 186, 90);
    pgLedCtx.fillStyle = colorHex;
    pgLedCtx.font = "bold 40px monospace";
    pgLedCtx.textAlign = "center";
    pgLedCtx.fillText(String(code).slice(0, 7), 96, 50);
    pgLedCtx.fillStyle = "#d9ffe8";
    pgLedCtx.font = "bold 20px monospace";
    pgLedCtx.fillText(String(sub).slice(0, 12), 96, 80);
    pgLedTex.needsUpdate = true;
  }
  redrawPortalGunLed("C-137", "HOP", "#39ff14");

  function setPortalGunVisual(spec = {}) {
    const hex = spec.colorHex || pgCurColor;
    const brightHex = spec.brightHex || "#c6ff99";
    const code = spec.code || pgCurCode;
    const sub = spec.sub || pgCurSub;
    if (spec.dialStep != null) pgDialTarget = Number(spec.dialStep) * (Math.PI / 3);
    pgCurColor = hex;
    pgCurCode = code;
    pgCurSub = sub;
    pgFluidUniforms.uFluidCol.value.set(hex);
    pgFluidUniforms.uFluidBright.value.set(brightHex);
    pgProngGlowMat.color.set(hex);
    pgDialNotchMat.color.set(hex);
    pgCoreMat.color.set(brightHex);
    pgFlashMat.color.set(hex);
    redrawPortalGunLed(code, sub, hex);
  }

  function triggerPortalGunFire(colorHex) {
    if (colorHex) pgFlashMat.color.set(colorHex);
    pgFireAnim = 1;
    state.recoilSmooth = Math.max(state.recoilSmooth, 0.085);
  }

  function getPortalGunMuzzleWorldPos(out = new THREE.Vector3()) {
    if (state.visible && pgMuzzleNode) {
      if (vrHandsActive) rightArm.root.updateMatrixWorld(true);
      else rigRoot.updateMatrixWorld(true);
      pgMuzzleNode.getWorldPosition(out);
      return out;
    }
    return null;
  }

  // Slot 8 (index 7): Gravimetric 3D Voxel Multi-Tool (Three.js r170, Desktop FPS + Quest 3 VR!)
  const vtGroup = new THREE.Group();
  vtGroup.name = "eden-fps-voxel-multitool";
  vtGroup.position.set(0.0, 0.012, -0.056);
  vtGroup.visible = false;

  const vtBodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.34,
    metalness: 0.72,
  });
  const vtWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.28,
    metalness: 0.35,
  });
  const vtAccentMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.8,
    roughness: 0.16,
    metalness: 0.2,
  });
  const vtGlassMat = new THREE.MeshStandardMaterial({
    color: 0x99f6e4,
    transparent: true,
    opacity: 0.36,
    roughness: 0.06,
    metalness: 0.15,
    depthWrite: false,
  });

  const vtChassis = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.048, 0.152), vtWhiteMat);
  vtChassis.position.set(0, 0.008, -0.004);
  vtChassis.castShadow = true;
  const vtSpine = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.014, 0.162), vtBodyMat);
  vtSpine.position.set(0, 0.036, -0.008);
  const vtGrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.072, 0.042), vtBodyMat);
  vtGrip.position.set(0, -0.038, 0.03);
  vtGrip.rotation.x = 0.24;

  const vtForkL = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.022, 0.102), vtBodyMat);
  vtForkL.position.set(-0.028, 0.01, -0.104);
  const vtForkR = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.022, 0.102), vtBodyMat);
  vtForkR.position.set(0.028, 0.01, -0.104);
  const vtRailGlowL = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.006, 0.094), vtAccentMat);
  vtRailGlowL.position.set(-0.021, 0.01, -0.104);
  const vtRailGlowR = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.006, 0.094), vtAccentMat);
  vtRailGlowR.position.set(0.021, 0.01, -0.104);

  const vtChamberMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.4,
    roughness: 0.22,
    metalness: 0.2,
  });
  const vtChamberCore = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, 0.026), vtChamberMat);
  vtChamberCore.position.set(0, 0.064, -0.006);
  const vtChamberCase = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.038), vtGlassMat);
  vtChamberCase.position.set(0, 0.064, -0.006);

  const vtHoloCubeMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.0,
    roughness: 0.15,
    metalness: 0.1,
  });
  const vtHoloCube = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.022), vtHoloCubeMat);
  vtHoloCube.position.set(0, 0.01, -0.132);
  const vtHoloRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const vtHoloRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0026, 6, 20), vtHoloRingMat);
  vtHoloRing.position.set(0, 0.01, -0.132);

  const vtFlashMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const vtFlashRing = new THREE.Mesh(new THREE.RingGeometry(0.015, 0.052, 20), vtFlashMat);
  vtFlashRing.position.set(0, 0.01, -0.158);
  const vtMuzzleNode = new THREE.Group();
  vtMuzzleNode.position.set(0, 0.01, -0.165);

  const vtLedCanvas = document.createElement("canvas");
  vtLedCanvas.width = 192;
  vtLedCanvas.height = 96;
  const vtLedCtx = vtLedCanvas.getContext("2d");
  const vtLedTex = new THREE.CanvasTexture(vtLedCanvas);
  const vtLedScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.048, 0.024),
    new THREE.MeshBasicMaterial({ map: vtLedTex, side: THREE.DoubleSide }),
  );
  vtLedScreen.position.set(0, 0.012, 0.076);
  vtLedScreen.rotation.x = -0.18;

  vtGroup.add(
    vtChassis,
    vtSpine,
    vtGrip,
    vtForkL,
    vtForkR,
    vtRailGlowL,
    vtRailGlowR,
    vtChamberCore,
    vtChamberCase,
    vtHoloCube,
    vtHoloRing,
    vtFlashRing,
    vtMuzzleNode,
    vtLedScreen,
  );
  tagNoCollide(vtGroup);
  rightArm.handPivot.add(vtGroup);

  let vtFireAnim = 0;
  let vtLedSig = "";
  let vtCurMode = "CRATER";
  let vtCurMatName = "BIOLUM";
  let vtCurColor = "#22d3ee";

  function redrawVoxelToolLed(mode = "CRATER", matName = "BIOLUM", colorHex = "#22d3ee") {
    if (!vtLedCtx) return;
    const sig = `${mode}|${matName}|${colorHex}`;
    if (sig === vtLedSig) return;
    vtLedSig = sig;
    vtLedCtx.fillStyle = "#050b16";
    vtLedCtx.fillRect(0, 0, 192, 96);
    vtLedCtx.strokeStyle = colorHex;
    vtLedCtx.lineWidth = 4;
    vtLedCtx.strokeRect(3, 3, 186, 90);
    vtLedCtx.fillStyle = colorHex;
    vtLedCtx.font = "bold 32px monospace";
    vtLedCtx.textAlign = "center";
    vtLedCtx.fillText(String(mode).toUpperCase().slice(0, 8), 96, 46);
    vtLedCtx.fillStyle = "#e0f2fe";
    vtLedCtx.font = "bold 20px monospace";
    vtLedCtx.fillText(String(matName).toUpperCase().slice(0, 12), 96, 78);
    vtLedTex.needsUpdate = true;
  }
  redrawVoxelToolLed("CRATER", "BIOLUM", "#22d3ee");

  function setVoxelToolVisual(spec = {}) {
    const hex = spec.colorHex || vtCurColor;
    const mode = spec.mode || vtCurMode;
    const matName = spec.matName || vtCurMatName;
    vtCurColor = hex;
    vtCurMode = mode;
    vtCurMatName = matName;
    vtAccentMat.color.set(hex);
    vtAccentMat.emissive.set(hex);
    vtChamberMat.color.set(hex);
    vtChamberMat.emissive.set(hex);
    vtHoloCubeMat.color.set(hex);
    vtHoloCubeMat.emissive.set(hex);
    vtHoloRingMat.color.set(hex);
    vtFlashMat.color.set(hex);
    redrawVoxelToolLed(mode, matName, hex);
  }

  function triggerVoxelToolFire(colorHex) {
    if (colorHex) vtFlashMat.color.set(colorHex);
    vtFireAnim = 1;
    state.recoilSmooth = Math.max(state.recoilSmooth, 0.068);
  }

  function getVoxelToolMuzzleWorldPos(out = new THREE.Vector3()) {
    if (state.visible && vtMuzzleNode) {
      if (vrHandsActive) rightArm.root.updateMatrixWorld(true);
      else rigRoot.updateMatrixWorld(true);
      vtMuzzleNode.getWorldPosition(out);
      return out;
    }
    return null;
  }

  // --- Arsenal Mode: Morphing 3D Exosuit Arm-Cannon (parity with Planet Eden's 8 weapons) ---
  const ARSENAL_SPECS = [
    { id: "chainsaw", short: "RIPPER", color: 0xff3b30, style: "blade", recoil: 0.045, spin: 28 },
    { id: "shotgun", short: "SHOTGUN", color: 0xff9500, style: "twin", recoil: 0.095, spin: 1.5 },
    { id: "minigun", short: "MINIGUN", color: 0xffcc00, style: "rotary", recoil: 0.032, spin: 24 },
    { id: "railgun", short: "RAILGUN", color: 0x38e8ff, style: "fork", recoil: 0.09, spin: 2.2 },
    { id: "rocket", short: "ROCKET", color: 0xff5f2e, style: "mortar", recoil: 0.115, spin: 1.2 },
    { id: "flamethrower", short: "NAPALM", color: 0xff6b1a, style: "twin", recoil: 0.025, spin: 4.0 },
    { id: "plasma", short: "PLASMA", color: 0xb066ff, style: "fork", recoil: 0.042, spin: 9.0 },
    { id: "nuke", short: "NUKE", color: 0xffe066, style: "mortar", recoil: 0.145, spin: 1.8 },
  ];
  const ARSENAL_ID_MAP = new Map(ARSENAL_SPECS.map((sp, idx) => [sp.id, idx]));

  function resolveArsenalIdx(indexOrId) {
    if (indexOrId && typeof indexOrId === "object") {
      if (indexOrId.id != null) {
        const byId = String(indexOrId.id).toLowerCase().trim();
        if (ARSENAL_ID_MAP.has(byId)) return ARSENAL_ID_MAP.get(byId);
      }
      if (Number.isFinite(indexOrId.index)) return resolveArsenalIdx(indexOrId.index);
      if (Number.isFinite(indexOrId.slot)) return resolveArsenalIdx(indexOrId.slot);
    }
    if (typeof indexOrId === "number" && Number.isFinite(indexOrId)) {
      return ((indexOrId | 0) % ARSENAL_SPECS.length + ARSENAL_SPECS.length) % ARSENAL_SPECS.length;
    }
    const key = String(indexOrId ?? "").toLowerCase().trim();
    if (ARSENAL_ID_MAP.has(key)) return ARSENAL_ID_MAP.get(key);
    const num = Number(key);
    if (Number.isFinite(num) && key !== "") return resolveArsenalIdx(num);
    return state.arsenalWeapon;
  }

  const arsenalGroup = new THREE.Group();
  arsenalGroup.name = "eden-fps-viewmodel-arm-cannon";
  arsenalGroup.position.set(0.0, 0.018, -0.042);
  arsenalGroup.scale.setScalar(0.48);
  arsenalGroup.visible = false;

  const acChassisMat = new THREE.MeshStandardMaterial({
    color: 0x1a2029,
    roughness: 0.36,
    metalness: 0.78,
    emissive: 0x0e141c,
    emissiveIntensity: 0.45,
  });
  const acTrimMat = new THREE.MeshStandardMaterial({
    color: 0x3b4452,
    roughness: 0.28,
    metalness: 0.86,
    emissive: 0x1a222d,
    emissiveIntensity: 0.38,
  });
  const acCoreMat = new THREE.MeshBasicMaterial({
    color: ARSENAL_SPECS[1].color,
  });
  const acFlashMat = new THREE.MeshBasicMaterial({
    color: 0xfff0b3,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const acGlowRingMat = new THREE.MeshBasicMaterial({
    color: ARSENAL_SPECS[1].color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  // Armored forearm housing
  const acChassis = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.44), acChassisMat);
  acChassis.position.set(0, -0.01, -0.18);
  const acGuardTop = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.04, 0.34), acTrimMat);
  acGuardTop.position.set(0, 0.085, -0.17);
  const acFinGeo = new THREE.BoxGeometry(0.025, 0.11, 0.28);
  const acFinL = new THREE.Mesh(acFinGeo, acTrimMat);
  acFinL.position.set(-0.105, -0.01, -0.18);
  const acFinR = new THREE.Mesh(acFinGeo, acTrimMat);
  acFinR.position.set(0.105, -0.01, -0.18);
  const acCoreRing = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.016, 8, 20), acCoreMat);
  acCoreRing.position.set(0, 0.01, -0.32);
  arsenalGroup.add(acChassis, acGuardTop, acFinL, acFinR, acCoreRing);

  // Morphing barrel sub-assemblies
  const acBarrelsRoot = new THREE.Group();
  acBarrelsRoot.position.set(0, 0.01, -0.38);
  arsenalGroup.add(acBarrelsRoot);

  // 1. Blade (Chainsaw Ripper)
  const acBladeGroup = new THREE.Group();
  const acBladeBar = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.09, 0.48), acTrimMat);
  acBladeBar.position.set(0, 0, -0.22);
  const acSawDisc = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 12), acCoreMat);
  acSawDisc.rotation.y = Math.PI * 0.5;
  acSawDisc.position.set(0, 0, -0.38);
  acBladeGroup.add(acBladeBar, acSawDisc);
  acBarrelsRoot.add(acBladeGroup);

  // 2. Twin barrel (Shotgun / Flamethrower)
  const acTwinGroup = new THREE.Group();
  const acTwinCylGeo = new THREE.CylinderGeometry(0.032, 0.036, 0.42, 10);
  acTwinCylGeo.rotateX(Math.PI * 0.5);
  const acTwinL = new THREE.Mesh(acTwinCylGeo, acTrimMat);
  acTwinL.position.set(-0.045, 0, -0.18);
  const acTwinR = new THREE.Mesh(acTwinCylGeo, acTrimMat);
  acTwinR.position.set(0.045, 0, -0.18);
  const acTwinBand = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.024, 0.06), acCoreMat);
  acTwinBand.position.set(0, 0, -0.34);
  acTwinGroup.add(acTwinL, acTwinR, acTwinBand);
  acBarrelsRoot.add(acTwinGroup);

  // 3. Rotary cluster (Minigun)
  const acRotaryGroup = new THREE.Group();
  const acRotGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.5, 8);
  acRotGeo.rotateX(Math.PI * 0.5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = new THREE.Mesh(acRotGeo, acTrimMat);
    b.position.set(Math.cos(a) * 0.052, Math.sin(a) * 0.052, -0.22);
    acRotaryGroup.add(b);
  }
  const acRotClamp = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 16), acCoreMat);
  acRotClamp.position.set(0, 0, -0.4);
  acRotaryGroup.add(acRotClamp);
  acBarrelsRoot.add(acRotaryGroup);

  // 4. Fork rails (Railgun / Plasma)
  const acForkGroup = new THREE.Group();
  const acRailGeo = new THREE.BoxGeometry(0.028, 0.032, 0.56);
  const acRailTop = new THREE.Mesh(acRailGeo, acTrimMat);
  acRailTop.position.set(0, 0.048, -0.26);
  const acRailBot = new THREE.Mesh(acRailGeo, acTrimMat);
  acRailBot.position.set(0, -0.048, -0.26);
  const acRailCoreGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.5, 8);
  acRailCoreGeo.rotateX(Math.PI * 0.5);
  const acRailCore = new THREE.Mesh(acRailCoreGeo, acCoreMat);
  acRailCore.position.set(0, 0, -0.25);
  acForkGroup.add(acRailTop, acRailBot, acRailCore);
  acBarrelsRoot.add(acForkGroup);

  // 5. Wide mortar tube (Rocket / Tactical Mini-Nuke)
  const acMortarGroup = new THREE.Group();
  const acTubeGeo = new THREE.CylinderGeometry(0.095, 0.088, 0.44, 14);
  acTubeGeo.rotateX(Math.PI * 0.5);
  const acTube = new THREE.Mesh(acTubeGeo, acTrimMat);
  acTube.position.set(0, 0.01, -0.18);
  const acMouthGlow = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.016, 8, 16), acCoreMat);
  acMouthGlow.position.set(0, 0.01, -0.4);
  acMortarGroup.add(acTube, acMouthGlow);
  acBarrelsRoot.add(acMortarGroup);

  // Muzzle flash octahedron + additive shock halo + muzzle anchor node
  const acMuzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), acFlashMat);
  acMuzzleFlash.position.set(0, 0.01, -0.92);
  acMuzzleFlash.scale.setScalar(0.001);
  const acMuzzleHalo = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.16, 18), acGlowRingMat);
  acMuzzleHalo.position.set(0, 0.01, -0.9);
  acMuzzleHalo.scale.setScalar(0.001);
  const acMuzzleNode = new THREE.Group();
  acMuzzleNode.position.set(0, 0.01, -0.95);
  arsenalGroup.add(acMuzzleFlash, acMuzzleHalo, acMuzzleNode);

  tagNoCollide(arsenalGroup);
  rightArm.handPivot.add(arsenalGroup);

  const _acBarrelList = [
    { style: "blade", grp: acBladeGroup },
    { style: "twin", grp: acTwinGroup },
    { style: "rotary", grp: acRotaryGroup },
    { style: "fork", grp: acForkGroup },
    { style: "mortar", grp: acMortarGroup },
  ];
  const _acCurCol = new THREE.Color(ARSENAL_SPECS[1].color);
  const _acTargetCol = new THREE.Color(ARSENAL_SPECS[1].color);
  const _acWhiteCol = new THREE.Color(0xffffff);
  let acFireAnim = 0;
  let acRecoil = 0;
  let acSpin = 0.6;
  let acMuzzleGlow = 0;
  let acLastFireTime = -10;
  let acAltGlow = false;

  function setArsenalMode(active) {
    const on = !!active;
    if (state.arsenalMode !== on) {
      state.arsenalMode = on;
      state.equipProgress = 0;
      if (!on) {
        arsenalGroup.visible = false;
        acFireAnim = 0;
        acRecoil = 0;
        acSpin = 0.6;
        acMuzzleGlow = 0;
        acAltGlow = false;
        state.arsenalAlt = false;
        acFlashMat.opacity = 0;
        acGlowRingMat.opacity = 0;
      } else {
        const sp = ARSENAL_SPECS[state.arsenalWeapon] || ARSENAL_SPECS[1];
        _acTargetCol.setHex(sp.color);
        _acCurCol.setHex(sp.color);
        acCoreMat.color.copy(_acCurCol);
        for (let i = 0; i < _acBarrelList.length; i++) {
          const item = _acBarrelList[i];
          const match = item.style === sp.style;
          item.grp.scale.setScalar(match ? 1 : 0.001);
          item.grp.visible = match;
        }
      }
      lastWristKey = "";
    }
    return state.arsenalMode;
  }

  function setArsenalWeapon(index) {
    const next = resolveArsenalIdx(index);
    if (next !== state.arsenalWeapon) {
      state.arsenalWeapon = next;
      state.equipProgress = Math.min(state.equipProgress, 0.35);
      acAltGlow = false;
      state.arsenalAlt = false;
      lastWristKey = "";
    }
    return state.arsenalWeapon;
  }

  function triggerArsenalFire(index, alt = false) {
    if (index !== undefined && index !== null) {
      state.arsenalWeapon = resolveArsenalIdx(index);
    }
    const sp = ARSENAL_SPECS[state.arsenalWeapon] || ARSENAL_SPECS[1];
    acAltGlow = !!alt;
    state.arsenalAlt = acAltGlow;
    acFireAnim = 1;
    acRecoil = Math.min(1.4, Math.max(acRecoil + 0.45, alt ? 1.1 : 0.85));
    acMuzzleGlow = Math.min(1.0, Math.max(acMuzzleGlow, alt ? 1.0 : 0.88));
    acSpin = Math.max(acSpin, sp.spin * (alt ? 1.15 : 1.0));
    acLastFireTime = state.time;
    state.recoilSmooth = Math.max(state.recoilSmooth, sp.recoil * (alt ? 1.2 : 1.0));
  }

  function getArsenalMuzzleWorldPos(out = new THREE.Vector3()) {
    if (state.visible && state.arsenalMode && acMuzzleNode) {
      if (vrHandsActive) rightArm.root.updateMatrixWorld(true);
      else rigRoot.updateMatrixWorld(true);
      acMuzzleNode.getWorldPosition(out);
      return out;
    }
    return null;
  }

  // --- Full First-Person Body (torso, hips, articulated legs, armored boots + shadow-only helmet) ---
  const bodyRoot = new THREE.Group();
  bodyRoot.name = "eden-fps-viewmodel-body";
  rigRoot.add(bodyRoot);

  const bodyInner = new THREE.Group();
  bodyInner.position.set(0, 0, 0.22);
  bodyRoot.add(bodyInner);

  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.88, 0);
  bodyInner.add(pelvis);

  const hipBlock = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.17), mats.armorDark);
  hipBlock.castShadow = true;
  hipBlock.receiveShadow = true;
  pelvis.add(hipBlock);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.052, 0.19), mats.armorWhite);
  belt.position.set(0, 0.052, 0);
  belt.castShadow = true;
  pelvis.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.04, 0.028), mats.accentGlow);
  buckle.position.set(0, 0.052, -0.095);
  pelvis.add(buckle);

  const torso = new THREE.Group();
  torso.position.set(0, 0.08, 0);
  pelvis.add(torso);

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.125, 0.2, 12), mats.underSuit);
  abdomen.position.set(0, 0.1, 0);
  abdomen.scale.set(1.08, 1, 0.68);
  abdomen.castShadow = true;
  torso.add(abdomen);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.23, 0.15), mats.armorWhite);
  chest.position.set(0, 0.28, 0.01);
  chest.rotation.x = 0.12;
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.165), mats.armorDark);
  chestTrim.position.set(0, 0.29, 0.008);
  chestTrim.rotation.x = 0.12;
  torso.add(chestTrim);

  const chestCore = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.008, 8, 16), mats.accentGlow);
  chestCore.position.set(0, 0.3, -0.075);
  torso.add(chestCore);

  const chestCoreInner = new THREE.Mesh(new THREE.CircleGeometry(0.022, 14), mats.accentGlow);
  chestCoreInner.position.set(0, 0.3, -0.076);
  chestCoreInner.rotation.y = Math.PI;
  torso.add(chestCoreInner);

  const backPack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.11), mats.armorDark);
  backPack.position.set(0, 0.3, 0.13);
  backPack.castShadow = true;
  torso.add(backPack);

  for (const s of [-1, 1]) {
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), mats.armorWhite);
    sh.scale.set(1.12, 0.82, 1.0);
    sh.position.set(s * 0.22, 0.4, 0.04);
    sh.castShadow = true;
    torso.add(sh);
  }

  // Shadow-only helmet + upper-arms silhouette (casts full shadow, zero camera obstruction)
  const shadowHead = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), mats.shadowOnly);
  shadowHead.position.set(0, 0.62, 0.01);
  shadowHead.castShadow = true;
  torso.add(shadowHead);

  for (const s of [-1, 1]) {
    const shArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.38, 4, 8), mats.shadowOnly);
    shArm.position.set(s * 0.25, 0.24, -0.05);
    shArm.rotation.x = 0.35;
    shArm.castShadow = true;
    torso.add(shArm);
  }

  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.132, -0.03, 0);
    pelvis.add(hip);

    const thighCore = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.28, 6, 10), mats.underSuit);
    thighCore.position.set(0, -0.21, 0);
    thighCore.castShadow = true;
    hip.add(thighCore);

    const thighPlate = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.27, 0.135), mats.armorWhite);
    thighPlate.position.set(side * 0.008, -0.205, -0.022);
    thighPlate.castShadow = true;
    thighPlate.receiveShadow = true;
    hip.add(thighPlate);

    const thighStripe = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.22, 0.014), mats.accentGlow);
    thighStripe.position.set(side * 0.064, -0.205, -0.035);
    hip.add(thighStripe);

    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.095, 0.11), mats.armorDark);
    kneeCap.position.set(0, 0, -0.038);
    kneeCap.castShadow = true;
    knee.add(kneeCap);

    const shinCore = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.26, 6, 10), mats.underSuit);
    shinCore.position.set(0, -0.2, 0);
    shinCore.castShadow = true;
    knee.add(shinCore);

    const shinGreave = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.28, 0.118), mats.armorWhite);
    shinGreave.position.set(0, -0.195, -0.025);
    shinGreave.castShadow = true;
    shinGreave.receiveShadow = true;
    knee.add(shinGreave);

    const shinLed = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.18, 0.012), mats.accentGlow);
    shinLed.position.set(0, -0.19, -0.086);
    knee.add(shinLed);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.37, 0);
    knee.add(ankle);

    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.085, 0.22), mats.armorDark);
    bootUpper.position.set(0, -0.022, -0.045);
    bootUpper.castShadow = true;
    bootUpper.receiveShadow = true;
    ankle.add(bootUpper);

    const bootToe = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.062, 0.11), mats.armorWhite);
    bootToe.position.set(0, -0.034, -0.125);
    bootToe.castShadow = true;
    ankle.add(bootToe);

    const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.124, 0.032, 0.265), mats.bootSole);
    bootSole.position.set(0, -0.068, -0.058);
    bootSole.castShadow = true;
    ankle.add(bootSole);

    const bootTrim = new THREE.Mesh(new THREE.BoxGeometry(0.126, 0.012, 0.06), mats.accentGlow);
    bootTrim.position.set(0, -0.042, -0.045);
    ankle.add(bootTrim);

    return { hip, knee, ankle };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  tagNoCollide(bodyRoot);

  // Expanding 3D bio-sonar pulse rings
  const sonarRoot = new THREE.Group();
  sonarRoot.name = "eden-fps-viewmodel-sonar-root";
  rigRoot.add(sonarRoot);
  const sonarPulses = [];

  let bodyYaw = 0;
  let bodyYawInit = false;
  let lastWristMs = 0;
  let lastWristKey = "";

  function poseFingerCurl(hand, curl, spread = 0, thumbCurl = 0.25) {
    for (let i = 0; i < hand.fingers.length; i++) {
      const f = hand.fingers[i];
      const c = curl + i * 0.045;
      f.knuckle.rotation.x = -c * 1.05;
      f.midJoint.rotation.x = -c * 1.15;
      f.knuckle.rotation.y = (i - 1.5) * spread * f.side * 0.14;
    }
    hand.thumbBase.rotation.x = 0.18 - thumbCurl * 0.55;
    hand.thumbTip.rotation.x = -thumbCurl * 0.85;
  }

  function updateWristDisplay(st) {
    if (!wristCtx) return;
    const now = performance.now();
    const slotNames = ["HANDS", "ORB", "GRAPPLE", "SCAN", "CRYSTAL", "VISOR", "P-GUN", "VOXEL"];
    const modeLabel = st.sliding
      ? "SLIDE"
      : st.mantling
        ? "CLIMB"
        : st.wallRunning
          ? "WALLRUN"
          : st.swimming
            ? "SWIM"
            : st.mode === "fly"
              ? "FLY"
              : st.sprinting
                ? "SPRINT"
                : st.crouching
                  ? "CROUCH"
                  : st.grounded
                    ? "WALK"
                    : "AIR";
    const altTxt = (st.altitude || 0).toFixed(1);
    const spdTxt = (st.speed || 0).toFixed(1);
    const visorTxt = (st.visor || "off").toUpperCase();
    const slotTxt = state.arsenalMode
      ? (ARSENAL_SPECS[state.arsenalWeapon]?.short || "CANNON")
      : (slotNames[state.activeSlot] || "HANDS");
    const slotPrefix = state.arsenalMode ? "ARS" : `S${state.activeSlot + 1}`;
    const flTxt = state.flashlightOn ? "L:ON" : "L:OFF";
    const key = `${modeLabel}|${altTxt}|${spdTxt}|${visorTxt}|${slotPrefix}|${slotTxt}|${flTxt}`;
    if (key === lastWristKey) return;
    if (now - lastWristMs < 110) return;
    lastWristMs = now;
    lastWristKey = key;

    const hex = state.arsenalMode
      ? "#" + _acCurCol.getHexString()
      : "#" + accentColor.getHexString();
    wristCtx.clearRect(0, 0, 256, 128);
    wristCtx.fillStyle = "rgba(5, 13, 22, 0.88)";
    wristCtx.fillRect(0, 0, 256, 128);
    wristCtx.strokeStyle = hex;
    wristCtx.lineWidth = 3;
    wristCtx.strokeRect(3, 3, 250, 122);
    wristCtx.fillStyle = hex;
    wristCtx.globalAlpha = 0.22;
    wristCtx.fillRect(6, 6, 244, 30);
    wristCtx.globalAlpha = 1;

    wristCtx.fillStyle = "#eef9ff";
    wristCtx.font = "bold 20px monospace";
    wristCtx.fillText(modeLabel, 14, 28);
    wristCtx.fillStyle = hex;
    wristCtx.font = "bold 16px monospace";
    wristCtx.textAlign = "right";
    wristCtx.fillText(`${slotPrefix} ${slotTxt}`, 242, 27);
    wristCtx.textAlign = "left";

    wristCtx.fillStyle = "#b8d6ea";
    wristCtx.font = "bold 17px monospace";
    wristCtx.fillText(`ALT ${altTxt}m`, 14, 62);
    wristCtx.fillText(`SPD ${spdTxt}`, 142, 62);

    wristCtx.fillStyle = "#7ea4be";
    wristCtx.font = "bold 14px monospace";
    wristCtx.fillText(`VISOR:${visorTxt}`, 14, 88);
    wristCtx.fillStyle = state.flashlightOn ? "#fff2a6" : "#647a8e";
    wristCtx.fillText(flTxt, 172, 88);

    wristCtx.fillStyle = "rgba(255,255,255,0.12)";
    wristCtx.fillRect(14, 102, 228, 12);
    const fill = Math.max(0.18, Math.min(1, 0.35 + (st.speed || 0) * 0.05));
    wristCtx.fillStyle = hex;
    wristCtx.fillRect(14, 102, Math.round(228 * fill), 12);
    wristTex.needsUpdate = true;
  }

  function spawnSonarRing(worldPos) {
    if (!worldPos) return;
    if (sonarPulses.length >= 4) {
      const old = sonarPulses.shift();
      if (old) {
        sonarRoot.remove(old.mesh);
        old.mesh.geometry.dispose();
        old.mat.dispose();
      }
    }
    const geo = new THREE.TorusGeometry(1, 0.05, 8, 48);
    const mat = new THREE.MeshBasicMaterial({
      color: accentColor.getHex(),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = "eden-fps-viewmodel-sonar";
    mesh.userData.noCollide = true;
    mesh.position.copy(worldPos);
    mesh.rotation.x = Math.PI * 0.5;
    mesh.scale.setScalar(0.35);
    sonarRoot.add(mesh);
    sonarPulses.push({ mesh, mat, age: 0, maxAge: 1.35, maxRadius: 26 });
  }

  function attachToScene(scene) {
    if (!scene) return;
    if (rigRoot.parent !== scene) {
      if (rigRoot.parent) rigRoot.parent.remove(rigRoot);
      scene.add(rigRoot);
    }
  }

  let vrHandsActive = false;

  function setVrHandsMode(leftMount, rightMount, active) {
    const on = !!(active && leftMount && rightMount);
    if (on) {
      vrHandsActive = true;
      if (leftArm.root.parent !== leftMount) leftMount.add(leftArm.root);
      if (rightArm.root.parent !== rightMount) rightMount.add(rightArm.root);
      leftArm.root.scale.setScalar(1);
      rightArm.root.scale.setScalar(1);
      armsRoot.visible = false;
      const show = !!(state.visible && state.userVisible);
      leftArm.root.visible = show;
      rightArm.root.visible = show;
    } else {
      vrHandsActive = false;
      if (leftArm.root.parent !== armsRoot) armsRoot.add(leftArm.root);
      if (rightArm.root.parent !== armsRoot) armsRoot.add(rightArm.root);
      leftArm.root.scale.setScalar(1);
      rightArm.root.scale.setScalar(1);
      leftArm.root.visible = true;
      rightArm.root.visible = true;
      armsRoot.visible = !!(state.visible && state.userVisible);
    }
    return vrHandsActive;
  }

  function setVisible(on) {
    const show = !!(on && state.userVisible);
    state.visible = show;
    rigRoot.visible = show;
    if (vrHandsActive) {
      armsRoot.visible = false;
      bodyRoot.visible = false;
      leftArm.root.visible = show;
      rightArm.root.visible = show;
    } else {
      armsRoot.visible = show;
      bodyRoot.visible = show;
      leftArm.root.visible = true;
      rightArm.root.visible = true;
    }
    if (!show) {
      flashCone.visible = false;
      flashInnerCone.visible = false;
      flashPool.visible = false;
      bodyYawInit = false;
    }
  }

  function setUserVisible(on) {
    state.userVisible = !!on;
    if (!state.userVisible) {
      leftArm.root.visible = false;
      rightArm.root.visible = false;
      setVisible(false);
    }
  }

  function setActiveSlot(slot) {
    const next = ((Math.floor(Number(slot) || 0) % 8) + 8) % 8;
    if (next !== state.activeSlot) {
      state.prevSlot = state.activeSlot;
      state.activeSlot = next;
      state.equipProgress = 0;
    }
    return state.activeSlot;
  }

  function setFlashlight(on) {
    const next = !!on;
    if (next !== state.flashlightOn) {
      state.flashlightOn = next;
      state.flashFlickAnim = 1;
    }
    return state.flashlightOn;
  }

  function toggleFlashlight() {
    return setFlashlight(!state.flashlightOn);
  }

  function getGrappleEmitWorldPos(out = new THREE.Vector3()) {
    if (state.visible && grappleEmitNode) {
      if (vrHandsActive) leftArm.root.updateMatrixWorld(true);
      else rigRoot.updateMatrixWorld(true);
      grappleEmitNode.getWorldPosition(out);
      return out;
    }
    return null;
  }

  function update(dt, st) {
    const d = Math.max(0.001, Math.min(0.06, dt || 0.016));
    state.time += d;

    for (let i = sonarPulses.length - 1; i >= 0; i--) {
      const p = sonarPulses[i];
      p.age += d;
      const t = p.age / p.maxAge;
      if (t >= 1) {
        sonarRoot.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mat.dispose();
        sonarPulses.splice(i, 1);
      } else {
        const ease = 1 - Math.pow(1 - t, 2.4);
        p.mesh.scale.setScalar(0.4 + ease * p.maxRadius);
        p.mat.opacity = (1 - t) * (1 - t) * 0.92;
      }
    }

    if (st && st.scene) attachToScene(st.scene);
    const active = !!(st && st.active && state.userVisible);
    setVisible(active);
    if (!active) return;

    const vMode = st.visor || "off";
    state.visorMode = vMode;
    targetAccent.setHex(visorColors[vMode] || 0x24f2da);
    accentColor.lerp(targetAccent, Math.min(1, d * 8));
    mats.accentGlow.color.copy(accentColor);
    mats.accentGlow.emissive.copy(accentColor);
    wristHoloBackMat.color.copy(accentColor);
    laserMat.color.copy(accentColor);

    const lerp = (cur, tgt, rate) => cur + (tgt - cur) * Math.min(1, d * rate);
    const spd = st.speed || 0;
    const normSpd = Math.min(1.5, spd / 6.2);
    state.speedSmooth = lerp(state.speedSmooth, normSpd, 10);
    state.sprintBlend = lerp(state.sprintBlend, st.sprinting && st.grounded && !st.sliding ? 1 : 0, 10);
    state.crouchBlend = lerp(state.crouchBlend, st.crouching && !st.sliding ? 1 : 0, 12);
    state.slideBlend = lerp(state.slideBlend, st.sliding ? 1 : 0, 14);
    state.mantleBlend = lerp(state.mantleBlend, st.mantling ? 1 : 0, 16);
    state.wallRunBlend = lerp(state.wallRunBlend, st.wallRunning ? 1 : 0, 14);
    if (st.wallRunning && st.wallRunSide) state.wallRunSide = st.wallRunSide;
    state.swimBlend = lerp(state.swimBlend, st.swimming ? 1 : 0, 8);
    state.flyBlend = lerp(state.flyBlend, st.mode === "fly" ? 1 : 0, 8);
    state.grappleBlend = lerp(state.grappleBlend, st.grappling ? 1 : 0, 14);
    state.airBlend = lerp(
      state.airBlend,
      !st.grounded && !st.swimming && st.mode !== "fly" && !st.mantling ? 1 : 0,
      10,
    );
    state.wallPullback = lerp(state.wallPullback, Math.max(0, Math.min(1, st.wallProximity || 0)), 14);
    state.landDipSmooth = lerp(state.landDipSmooth, st.landingDip || 0, 16);
    state.recoilSmooth = lerp(state.recoilSmooth, Math.max(0, st.recoilZ || 0), 16);

    state.equipProgress = Math.min(1, state.equipProgress + d * 4.8);
    state.throwAnim = Math.max(0, state.throwAnim - d * 3.1);
    state.interactAnim = Math.max(0, state.interactAnim - d * 3.4);
    state.placeAnim = Math.max(0, state.placeAnim - d * 2.8);
    state.visorTapAnim = Math.max(0, state.visorTapAnim - d * 2.3);
    state.flashFlickAnim = Math.max(0, state.flashFlickAnim - d * 4.5);

    if (st.grounded && !st.sliding && !st.swimming && normSpd > 0.08) {
      const freq = st.sprinting ? 10.6 : st.crouching ? 5.6 : 7.8;
      state.stridePhase += d * freq * Math.max(0.45, Math.min(1.45, normSpd));
    } else {
      const targetPhase = Math.round(state.stridePhase / Math.PI) * Math.PI;
      state.stridePhase += (targetPhase - state.stridePhase) * Math.min(1, d * 5);
    }
    if (state.swimBlend > 0.02) {
      state.swimPhase += d * (2.6 + normSpd * 3.2);
    }

    state.swayX = lerp(state.swayX, st.bobX || 0, 14);
    state.swayY = lerp(state.swayY, st.bobY || 0, 14);

    // Sync armsRoot to camera transform in world space
    if (st.camera) {
      armsRoot.position.copy(st.camera.position);
      armsRoot.quaternion.copy(st.camera.quaternion);
    }

    const breath = Math.sin(state.time * 1.9);
    const breath2 = Math.cos(state.time * 1.9);
    const strideSin = Math.sin(state.stridePhase);
    const strideCos = Math.cos(state.stridePhase);
    const moveAmt = Math.min(1, state.speedSmooth) * (st.grounded && !st.sliding ? 1 : 0);
    const eqSin = Math.sin(state.equipProgress * Math.PI);
    const equipDip = (1 - state.equipProgress) * 0.22;

    let lx = -0.255, ly = -0.205, lz = -0.185;
    let lrx = 0.1, lry = -0.24, lrz = 1.02;
    let lCurl = 0.28, lThumb = 0.14;

    let rx = 0.255, ry = -0.205, rz = -0.195;
    let rrx = 0.1, rry = 0.24, rrz = -1.02;
    let rCurl = 0.28, rThumb = 0.14;

    const lookDownTuck = Math.max(0, Math.min(1, (-(st.pitch || 0) - 0.55) / 0.65));
    lx -= lookDownTuck * 0.105;
    rx += lookDownTuck * 0.105;
    ly -= lookDownTuck * 0.085;
    ry -= lookDownTuck * 0.085;
    lz += lookDownTuck * 0.13;
    rz += lookDownTuck * 0.13;

    ly += breath * 0.006;
    ry += breath * 0.006;
    lx += breath2 * 0.003;
    rx -= breath2 * 0.003;

    const swingAmp = 0.032 + state.sprintBlend * 0.052;
    lz += strideSin * swingAmp * moveAmt;
    rz -= strideSin * swingAmp * moveAmt;
    ly += Math.abs(strideCos) * (0.012 + state.sprintBlend * 0.018) * moveAmt;
    ry += Math.abs(strideCos) * (0.012 + state.sprintBlend * 0.018) * moveAmt;
    lrx += strideSin * (0.14 + state.sprintBlend * 0.26) * moveAmt;
    rrx -= strideSin * (0.14 + state.sprintBlend * 0.26) * moveAmt;
    lx += state.sprintBlend * 0.03;
    rx -= state.sprintBlend * 0.03;
    lry -= state.sprintBlend * 0.22;
    rry += state.sprintBlend * 0.22;
    lCurl += state.sprintBlend * 0.58;
    rCurl += state.sprintBlend * 0.58;

    ly -= state.crouchBlend * 0.025;
    ry -= state.crouchBlend * 0.025;
    lx += state.crouchBlend * 0.02;
    rx -= state.crouchBlend * 0.02;

    ly += state.airBlend * 0.035 + state.landDipSmooth * 0.45;
    ry += state.airBlend * 0.035 + state.landDipSmooth * 0.45;
    lrx += state.airBlend * 0.18 + state.landDipSmooth * 0.55;
    rrx += state.airBlend * 0.18 + state.landDipSmooth * 0.55;

    const slot = state.activeSlot;
    const arsOn = !!state.arsenalMode;
    orbGroup.visible = !arsOn && slot === 1;
    grapGroup.visible = !arsOn && (slot === 2 || state.grappleBlend > 0.05);
    laserBeam.visible = !arsOn && slot === 2 && !st.grappling;
    scanRing.visible = !arsOn && slot === 3;
    flashMount.visible = !arsOn && (slot === 3 || state.flashlightOn);
    flashLens.visible = !arsOn && (slot === 3 || state.flashlightOn);
    flashCone.visible = !arsOn && state.flashlightOn;
    flashInnerCone.visible = !arsOn && state.flashlightOn;
    if (!arsOn && state.flashlightOn && (st.camera || (vrHandsActive && st.vrRightPos && st.vrRightDir))) {
      const fOrg = vrHandsActive && st.vrRightPos ? st.vrRightPos : st.camera.position;
      if (vrHandsActive && st.vrRightDir) {
        _tmpSpotFwd.copy(st.vrRightDir).normalize();
      } else {
        _tmpSpotFwd.set(0, 0, -1).applyQuaternion(st.camera.quaternion).normalize();
      }
      const hit =
        typeof st.bvhRaycast === "function"
          ? st.bvhRaycast(
              fOrg.x,
              fOrg.y,
              fOrg.z,
              _tmpSpotFwd.x,
              _tmpSpotFwd.y,
              _tmpSpotFwd.z,
              32,
            )
          : null;
      if (hit && hit.dist > 0.35) {
        const lenScale = Math.max(0.15, Math.min(1.0, (hit.dist - 0.1) / 5.2));
        flashCone.scale.set(1, 1, lenScale);
        flashInnerCone.scale.set(1, 1, lenScale);
        _tmpSpotNorm.set(hit.nx || 0, hit.ny || 1, hit.nz || 0);
        if (_tmpSpotNorm.lengthSq() < 1e-4) _tmpSpotNorm.copy(_tmpSpotFwd).negate();
        else _tmpSpotNorm.normalize();
        // Ensure pool faces the camera even on DoubleSide faces
        if (_tmpSpotNorm.dot(_tmpSpotFwd) > 0) _tmpSpotNorm.negate();
        flashPool.position.set(
          hit.x + _tmpSpotNorm.x * 0.04,
          hit.y + _tmpSpotNorm.y * 0.04,
          hit.z + _tmpSpotNorm.z * 0.04,
        );
        flashPool.quaternion.setFromUnitVectors(_tmpSpotZ, _tmpSpotNorm);
        const dia = 0.85 + hit.dist * 0.34;
        flashPool.scale.set(dia, dia, 1);
        flashPoolMat.opacity = Math.max(0.16, Math.min(0.78, 0.85 / (1 + hit.dist * 0.08)));
        flashPool.visible = true;
      } else {
        flashCone.scale.set(1, 1, 1);
        flashInnerCone.scale.set(1, 1, 1);
        flashPool.visible = false;
      }
    } else {
      flashPool.visible = false;
    }
    crysGroup.visible = !arsOn && slot === 4;
    visorGroup.visible = !arsOn && slot === 5;
    pgGroup.visible = !arsOn && slot === 6;
    if (pgFireAnim > 0) pgFireAnim = Math.max(0, pgFireAnim - d * 4.4);
    pgDialAngle += (pgDialTarget - pgDialAngle) * Math.min(1, d * 14);
    if (!arsOn && slot === 6) {
      pgFluidUniforms.uTime.value = state.time;
      pgFluidUniforms.uCharge.value = pgFireAnim;
      pgFluidUniforms.uSlosh.value = Math.min(1, (st.speed || 0) * 0.14 + pgFireAnim * 0.9);
      pgDial.rotation.y = pgDialAngle;
      pgCore.scale.setScalar(0.85 + Math.sin(state.time * 9.5) * 0.18 + pgFireAnim * 0.9);
      pgFlashMat.opacity = pgFireAnim * pgFireAnim * 0.95;
      pgFlashRing.scale.setScalar(0.55 + (1 - pgFireAnim) * 2.1);
      pgFlashRing.rotation.z = state.time * 6;
      for (let pi = 0; pi < pgProngs.length; pi++) {
        const baseAng = (pi * Math.PI * 2) / 3 + Math.PI * 0.5;
        pgProngs[pi].rotation.z = baseAng + Math.sin(state.time * 4 + pi) * 0.04 + pgFireAnim * 0.22;
      }
    }
    vtGroup.visible = !arsOn && slot === 7;
    if (vtFireAnim > 0) vtFireAnim = Math.max(0, vtFireAnim - d * 4.8);
    if (!arsOn && slot === 7) {
      const fa = vtFireAnim;
      vtChamberCore.rotation.y = state.time * 1.4;
      vtHoloCube.rotation.x = state.time * 2.3 + fa * 3.0;
      vtHoloCube.rotation.y = state.time * 2.9 + fa * 2.4;
      vtHoloCube.scale.setScalar(0.92 + Math.sin(state.time * 7.2) * 0.12 + fa * 0.55);
      vtHoloRing.rotation.z = -state.time * 3.6;
      vtHoloRing.rotation.x = Math.sin(state.time * 2.2) * 0.45;
      vtFlashMat.opacity = fa * fa * 0.92;
      vtFlashRing.scale.setScalar(0.5 + (1 - fa) * 2.3);
      vtFlashRing.rotation.z = -state.time * 7.0;
    }

    arsenalGroup.visible = arsOn;
    if (arsOn) {
      const sp = ARSENAL_SPECS[state.arsenalWeapon] || ARSENAL_SPECS[1];
      const recentlyFired = state.time - acLastFireTime < 0.22;
      if (acFireAnim > 0) acFireAnim = Math.max(0, acFireAnim - d * 6.0);
      acRecoil = Math.max(0, acRecoil - d * 4.6);
      acMuzzleGlow = Math.max(0, acMuzzleGlow - d * 12.5);
      if (!recentlyFired) acAltGlow = false;

      _acTargetCol.setHex(acAltGlow ? 0xff4d6d : sp.color);
      _acCurCol.lerp(_acTargetCol, Math.min(1, d * 12));
      acCoreMat.color.copy(_acCurCol);

      const morphRate = Math.min(1, d * 14);
      for (let i = 0; i < _acBarrelList.length; i++) {
        const item = _acBarrelList[i];
        const targetScale = item.style === sp.style ? 1 : 0.001;
        const s = item.grp.scale.x + (targetScale - item.grp.scale.x) * morphRate;
        item.grp.scale.setScalar(Math.max(0.001, s));
        item.grp.visible = s > 0.03;
      }

      const targetSpin = recentlyFired ? sp.spin : sp.id === "chainsaw" ? 3.2 : sp.id === "minigun" ? 1.1 : 0.6;
      acSpin += (targetSpin - acSpin) * Math.min(1, d * 9);
      acRotaryGroup.rotation.z += acSpin * d;
      acSawDisc.rotation.x += acSpin * 1.4 * d;
      acCoreRing.rotation.z += (recentlyFired ? 9.5 : 1.6) * d;

      arsenalGroup.position.set(0.0, 0.018, -0.042 + acRecoil * 0.038);
      arsenalGroup.rotation.x = acRecoil * 0.085;

      const flashAmt = Math.min(1, acMuzzleGlow);
      acFlashMat.color.copy(_acCurCol).lerp(_acWhiteCol, 0.45);
      acFlashMat.opacity = flashAmt;
      acMuzzleFlash.scale.setScalar(Math.max(0.001, flashAmt * (acAltGlow ? 1.55 : 1.05)));
      acMuzzleFlash.rotation.z += d * 25;
      acGlowRingMat.color.copy(_acCurCol);
      acGlowRingMat.opacity = flashAmt * 0.85;
      acMuzzleHalo.scale.setScalar(Math.max(0.001, (0.65 + (1 - flashAmt) * 1.65) * (acAltGlow ? 1.3 : 1.0)));
    }

    if (arsOn) {
      const kick = acRecoil * 0.042;
      rx -= 0.048;
      ry += 0.056 - equipDip + kick * 0.35;
      rz -= 0.072 - kick;
      rrx = -0.02 + kick * 4.8;
      rry = 0.09;
      rrz = -0.14;
      rCurl = 0.78;
      rThumb = 0.52;
    } else if (slot === 0) {
      ly += 0.012;
      ry += 0.012;
    } else if (slot === 1) {
      rx -= 0.035;
      ry += 0.048 - equipDip;
      rz -= 0.055;
      rrx += 0.12;
      rrz = -2.55;
      rCurl = 0.28;
      rThumb = 0.18;
      orbCore.rotation.y = state.time * 2.4;
      orbCore.rotation.x = state.time * 1.7;
      orbRing1.rotation.z = state.time * 3.8;
      orbRing2.rotation.y = -state.time * 3.1;
      const orbPulse = 1 + Math.sin(state.time * 7.5) * 0.12 + state.throwAnim * 0.35;
      orbGroup.scale.setScalar(state.throwAnim > 0.55 ? 0.15 : orbPulse);
    } else if (slot === 2) {
      lx += 0.06;
      ly += 0.055 - equipDip;
      lz -= 0.08;
      lrx = -0.05;
      lry = -0.14;
      lrz = 0.35;
      lCurl = 0.18;
    } else if (slot === 3) {
      rx -= 0.04;
      ry += 0.05 - equipDip;
      rz -= 0.07;
      rrx = -0.04;
      rry = 0.14;
      rrz = -0.35;
      rCurl = 0.42;
      sr1.rotation.z = state.time * 1.6;
      sr2.rotation.z = -state.time * 2.4;
    } else if (slot === 4) {
      rx -= 0.035;
      ry += 0.045 - equipDip;
      rz -= 0.055;
      rrx += 0.12;
      rrz = -2.6;
      rCurl = 0.22;
      crysGroup.rotation.y = state.time * 1.9;
      cRing.rotation.z = -state.time * 2.6;
      crysGroup.position.y = -0.064 - Math.sin(state.time * 3.2) * 0.008;
    } else if (slot === 5) {
      rx -= 0.02;
      ry += 0.055 - equipDip;
      rz -= 0.03;
      rrx += 0.26;
      rry += 0.15;
      rCurl = 0.15;
      vArc.rotation.z = state.time * 2.5;
    } else if (slot === 6) {
      const kick = Math.sin(pgFireAnim * Math.PI) * 0.048;
      rx -= 0.044;
      ry += 0.058 - equipDip + kick * 0.28;
      rz -= 0.068 - kick;
      rrx = -0.02 + kick * 5.2;
      rry = 0.11;
      rrz = -0.14;
      rCurl = 0.72;
      rThumb = 0.48;
    } else if (slot === 7) {
      const kick = Math.sin(vtFireAnim * Math.PI) * 0.042;
      rx -= 0.042;
      ry += 0.056 - equipDip + kick * 0.22;
      rz -= 0.066 - kick;
      rrx = -0.015 + kick * 4.2;
      rry = 0.1;
      rrz = -0.12;
      rCurl = 0.7;
      rThumb = 0.46;
    }

    if (state.grappleBlend > 0.01) {
      const g = state.grappleBlend;
      lx = lx * (1 - g) + (-0.12) * g;
      ly = ly * (1 - g) + (-0.1) * g;
      lz = lz * (1 - g) + (-0.34) * g;
      lrx = lrx * (1 - g) + (-0.08) * g;
      lry = lry * (1 - g) + 0.04 * g;
      lCurl = lCurl * (1 - g) + 0.85 * g;
    }

    if (state.slideBlend > 0.01) {
      const sl = state.slideBlend;
      ly -= sl * 0.04;
      ry -= sl * 0.03;
      lx -= sl * 0.04;
      rx += sl * 0.04;
      lrz -= sl * 0.32;
      rrz += sl * 0.28;
    }

    if (state.mantleBlend > 0.01) {
      const m = state.mantleBlend;
      lx = lx * (1 - m) + (-0.19) * m;
      rx = rx * (1 - m) + 0.19 * m;
      ly = ly * (1 - m) + (-0.05 + Math.sin(state.time * 12) * 0.03) * m;
      ry = ry * (1 - m) + (-0.05 + Math.sin(state.time * 12 + 0.5) * 0.03) * m;
      lz = lz * (1 - m) + (-0.35) * m;
      rz = rz * (1 - m) + (-0.35) * m;
      lrx = lrx * (1 - m) + (-0.52) * m;
      rrx = rrx * (1 - m) + (-0.52) * m;
      lCurl = 0.65;
      rCurl = 0.65;
    }

    if (state.wallRunBlend > 0.01) {
      const wr = state.wallRunBlend;
      if (state.wallRunSide < 0) {
        lx = lx * (1 - wr) + (-0.28) * wr;
        ly = ly * (1 - wr) + (-0.06) * wr;
        lz = lz * (1 - wr) + (-0.34) * wr;
        lrz = lrz * (1 - wr) + (-1.15) * wr;
        lCurl = 0.06;
      } else {
        rx = rx * (1 - wr) + 0.28 * wr;
        ry = ry * (1 - wr) + (-0.06) * wr;
        rz = rz * (1 - wr) + (-0.34) * wr;
        rrz = rrz * (1 - wr) + 1.15 * wr;
        rCurl = 0.06;
      }
    }

    if (state.swimBlend > 0.01) {
      const sw = state.swimBlend;
      const sp = state.swimPhase;
      const strokeOut = Math.sin(sp);
      const strokeFwd = Math.cos(sp);
      lx = lx * (1 - sw) + (-0.16 - Math.max(0, strokeOut) * 0.18) * sw;
      rx = rx * (1 - sw) + (0.16 + Math.max(0, strokeOut) * 0.18) * sw;
      ly = ly * (1 - sw) + (-0.14 + Math.sin(sp * 2) * 0.035) * sw;
      ry = ry * (1 - sw) + (-0.14 + Math.sin(sp * 2) * 0.035) * sw;
      lz = lz * (1 - sw) + (-0.29 - strokeFwd * 0.12) * sw;
      rz = rz * (1 - sw) + (-0.29 - strokeFwd * 0.12) * sw;
      lrx = lrx * (1 - sw) + (-0.12 + strokeFwd * 0.22) * sw;
      rrx = rrx * (1 - sw) + (-0.12 + strokeFwd * 0.22) * sw;
      lrz = lrz * (1 - sw) + (-0.35 - strokeOut * 0.45) * sw;
      rrz = rrz * (1 - sw) + (0.35 + strokeOut * 0.45) * sw;
      lCurl = 0.08;
      rCurl = 0.08;
    }

    if (state.flyBlend > 0.01) {
      const fl = state.flyBlend;
      ly -= fl * 0.025;
      ry -= fl * 0.025;
      lx -= fl * 0.03;
      rx += fl * 0.03;
      lrx -= fl * 0.35;
      rrx -= fl * 0.35;
      lrz -= fl * 0.45;
      rrz += fl * 0.45;
      lCurl = lCurl * (1 - fl) + 0.05 * fl;
      rCurl = rCurl * (1 - fl) + 0.05 * fl;
    }
    mats.thrusterGlow.opacity = state.flyBlend * (0.55 + Math.min(0.45, state.speedSmooth * 0.35));
    mats.thrusterGlow.color.copy(accentColor);

    if (state.throwAnim > 0) {
      const p = 1 - state.throwAnim;
      const curve =
        p < 0.25
          ? -Math.sin((p / 0.25) * Math.PI * 0.5) * 0.09
          : Math.sin(((p - 0.25) / 0.75) * Math.PI) * 0.16;
      rz -= curve;
      ry += curve * 0.45;
      rrx -= curve * 2.8;
      rCurl = p < 0.25 ? 0.55 : 0.05;
    }
    if (state.interactAnim > 0) {
      const p = Math.sin(state.interactAnim * Math.PI);
      rz -= p * 0.12;
      ry += p * 0.05;
      rx -= p * 0.04;
      rrx -= p * 0.35;
      rCurl = 0.1;
    }
    if (state.placeAnim > 0) {
      const p = Math.sin(state.placeAnim * Math.PI);
      rz -= p * 0.11;
      ry += p * 0.04;
      rrx -= p * 0.38;
    }
    if (state.visorTapAnim > 0) {
      const p = Math.sin(state.visorTapAnim * Math.PI);
      rx = rx * (1 - p) + 0.14 * p;
      ry = ry * (1 - p) + 0.03 * p;
      rz = rz * (1 - p) + (-0.16) * p;
      rrx += p * 0.82;
      rry += p * 0.65;
      rCurl = 0.15;
    }
    if (state.flashFlickAnim > 0) {
      rrx += Math.sin(state.flashFlickAnim * Math.PI) * 0.22;
    }

    if (state.wallPullback > 0.005) {
      const wp = state.wallPullback;
      lz += wp * 0.145;
      rz += wp * 0.145;
      ly -= wp * 0.035;
      ry -= wp * 0.035;
      lrx += wp * 0.52;
      rrx += wp * 0.52;
    }

    if (vrHandsActive) {
      leftArm.root.position.set(0, -0.014, 0.215);
      leftArm.root.rotation.set(-0.22, 0, 0.92);
      const vrLC = Number.isFinite(st.vrLeftCurl) ? st.vrLeftCurl : 0.28;
      poseFingerCurl(leftArm, Math.max(vrLC, state.grappleBlend * 0.8), 0.22, 0.24 + vrLC * 0.45);

      rightArm.root.position.set(0, -0.014, 0.215 + state.recoilSmooth * 0.55);
      const slotRoll = arsOn ? -0.18 : slot === 1 || slot === 4 ? -2.35 : -0.92;
      rightArm.root.rotation.set(-0.22 - state.throwAnim * 0.35 + (arsOn ? acRecoil * 0.08 : 0), 0, slotRoll);
      const vrRC = arsOn ? 0.78 : Number.isFinite(st.vrRightCurl) ? st.vrRightCurl : 0.28;
      poseFingerCurl(rightArm, vrRC, 0.22, 0.24 + vrRC * 0.45);
    } else {
      leftArm.root.position.set(
        lx + state.swayX * 0.32,
        ly + state.swayY * 0.35,
        lz + state.recoilSmooth * 0.35,
      );
      leftArm.root.rotation.set(lrx, lry, lrz);
      poseFingerCurl(leftArm, lCurl, 0.25, lThumb);

      rightArm.root.position.set(
        rx + state.swayX * 0.32,
        ry + state.swayY * 0.35 - eqSin * 0.04,
        rz + state.recoilSmooth * 0.72,
      );
      rightArm.root.rotation.set(rrx, rry, rrz);
      poseFingerCurl(rightArm, rCurl, 0.25, rThumb);
    }

    // --- Full Body Root (world +Y aligned at player feet, smooth torso follow-lag) ---
    if (st.playerPos) {
      const targetYaw = st.yaw || 0;
      if (!bodyYawInit) {
        bodyYaw = targetYaw;
        bodyYawInit = true;
      } else {
        let diff = targetYaw - bodyYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const rate = moveAmt > 0.1 || state.slideBlend > 0.1 || Math.abs(diff) > 0.62 ? 12 : 4.2;
        bodyYaw += diff * Math.min(1, d * rate);
      }

      const eyeH = st.eyeHeight || 1.65;
      bodyRoot.position.set(st.playerPos.x, st.playerPos.y - eyeH, st.playerPos.z);
      bodyRoot.rotation.set(0, bodyYaw, 0);
      bodyInner.position.z = 0.145;

      const pelvisDrop =
        state.crouchBlend * 0.24 +
        state.slideBlend * 0.48 -
        Math.min(0, state.landDipSmooth) * 0.35;
      pelvis.position.set(strideCos * 0.018 * moveAmt, 0.88 - pelvisDrop, 0);
      torso.position.set(0, 0.08, state.slideBlend * 0.16);
      torso.rotation.set(
        state.slideBlend * 0.32 -
          state.sprintBlend * 0.14 -
          state.swimBlend * 0.32 -
          state.flyBlend * 0.18,
        -strideSin * 0.07 * moveAmt,
        -strideCos * 0.03 * moveAmt,
      );

      const strideLeg = strideSin * (0.48 + state.sprintBlend * 0.32) * moveAmt;
      const leftKneeBend = Math.max(0, -strideCos) * (0.58 + state.sprintBlend * 0.35) * moveAmt;
      const rightKneeBend = Math.max(0, strideCos) * (0.58 + state.sprintBlend * 0.35) * moveAmt;

      let lHipX = strideLeg + state.crouchBlend * 0.68 + state.airBlend * 0.28 - state.flyBlend * 0.22;
      let lKneeX = -(leftKneeBend + state.crouchBlend * 1.18 + state.airBlend * 0.45 + state.flyBlend * 0.25);
      let lAnkleX = state.crouchBlend * 0.45;

      let rHipX = -strideLeg + state.crouchBlend * 0.68 + state.airBlend * 0.15 - state.flyBlend * 0.16;
      let rKneeX = -(rightKneeBend + state.crouchBlend * 1.18 + state.airBlend * 0.32 + state.flyBlend * 0.18);
      let rAnkleX = state.crouchBlend * 0.45;

      if (state.swimBlend > 0.01) {
        const sw = state.swimBlend;
        const kick = Math.sin(state.swimPhase * 2.0);
        lHipX = lHipX * (1 - sw) + (-0.35 + kick * 0.38) * sw;
        rHipX = rHipX * (1 - sw) + (-0.35 - kick * 0.38) * sw;
        lKneeX = lKneeX * (1 - sw) + (-0.28 - Math.max(0, -kick) * 0.42) * sw;
        rKneeX = rKneeX * (1 - sw) + (-0.28 - Math.max(0, kick) * 0.42) * sw;
      }

      if (state.slideBlend > 0.01) {
        const sl = state.slideBlend;
        rHipX = rHipX * (1 - sl) + 1.44 * sl;
        rKneeX = rKneeX * (1 - sl) + (-0.14) * sl;
        rAnkleX = rAnkleX * (1 - sl) + 0.38 * sl;
        lHipX = lHipX * (1 - sl) + 0.42 * sl;
        lKneeX = lKneeX * (1 - sl) + (-1.52) * sl;
      }

      leftLeg.hip.position.set(-0.132, -0.03, state.slideBlend * 0.04);
      leftLeg.hip.rotation.set(lHipX, 0, -state.slideBlend * 0.12);
      leftLeg.knee.rotation.set(lKneeX, 0, 0);
      leftLeg.ankle.rotation.set(lAnkleX, 0, 0);

      rightLeg.hip.position.set(0.132 + state.slideBlend * 0.02, -0.03 + state.slideBlend * 0.05, -state.slideBlend * 0.24);
      rightLeg.hip.rotation.set(rHipX, -state.slideBlend * 0.12, state.slideBlend * 0.06);
      rightLeg.knee.rotation.set(rKneeX, 0, 0);
      rightLeg.ankle.rotation.set(rAnkleX, 0, 0);
    }

    updateWristDisplay(st);
  }

  function dispose() {
    try {
      setVrHandsMode(null, null, false);
    } catch {}
    for (let i = sonarPulses.length - 1; i >= 0; i--) {
      const p = sonarPulses[i];
      p.mesh?.parent?.remove?.(p.mesh);
      p.mesh?.geometry?.dispose?.();
      p.mat?.dispose?.();
    }
    sonarPulses.length = 0;
    const geos = new Set();
    const matSet = new Set(Object.values(mats));
    const texSet = new Set([wristTex, spotTex, pgLedTex, vtLedTex]);
    const roots = [rigRoot, armsRoot, bodyRoot, leftArm?.root, rightArm?.root, flashPool, sonarRoot];
    for (const r of roots) {
      if (!r) continue;
      r.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === "function") geos.add(obj.geometry);
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of list) {
            if (!m) continue;
            matSet.add(m);
            for (const v of Object.values(m)) {
              if (v && v.isTexture) texSet.add(v);
            }
          }
        }
      });
    }
    if (rigRoot.parent) rigRoot.parent.remove(rigRoot);
    if (leftArm?.root?.parent && leftArm.root.parent !== armsRoot) leftArm.root.parent.remove(leftArm.root);
    if (rightArm?.root?.parent && rightArm.root.parent !== armsRoot) rightArm.root.parent.remove(rightArm.root);
    for (const tex of texSet) {
      try { tex?.dispose?.(); } catch {}
    }
    for (const m of matSet) {
      try { m?.dispose?.(); } catch {}
    }
    for (const g of geos) {
      try { g?.dispose?.(); } catch {}
    }
    state.visible = false;
  }

  return {
    state,
    rigRoot,
    armsRoot,
    bodyRoot,
    leftArm,
    rightArm,
    attachToScene,
    setVrHandsMode,
    setVisible,
    setUserVisible,
    setActiveSlot,
    setFlashlight,
    toggleFlashlight,
    triggerThrow() {
      state.throwAnim = 1;
      state.recoilSmooth = Math.max(state.recoilSmooth, 0.06);
    },
    triggerInteract() {
      state.interactAnim = 1;
    },
    triggerPlaceCrystal() {
      state.placeAnim = 1;
      state.recoilSmooth = Math.max(state.recoilSmooth, 0.04);
    },
    triggerVisorTap(worldPos) {
      state.visorTapAnim = 1;
      if (worldPos) spawnSonarRing(worldPos);
    },
    spawnSonarRing,
    getGrappleEmitWorldPos,
    setPortalGunVisual,
    triggerPortalGunFire,
    getPortalGunMuzzleWorldPos,
    setVoxelToolVisual,
    triggerVoxelToolFire,
    getVoxelToolMuzzleWorldPos,
    setArsenalMode,
    setArsenalWeapon,
    triggerArsenalFire,
    getArsenalMuzzleWorldPos,
    update,
    dispose,
    getDebugInfo() {
      return {
        visible: state.visible,
        userVisible: state.userVisible,
        vrHandsActive,
        armsVisible: vrHandsActive
          ? !!(leftArm.root.visible && rightArm.root.visible)
          : !!armsRoot.visible,
        bodyVisible: !!bodyRoot.visible,
        activeSlot: state.activeSlot,
        arsenalMode: state.arsenalMode,
        arsenalWeapon: state.arsenalWeapon,
        arsenalVisible: !!arsenalGroup.visible,
        flashlightOn: state.flashlightOn,
        visorMode: state.visorMode,
        wallPullback: Math.round(state.wallPullback * 100) / 100,
        slideBlend: Math.round(state.slideBlend * 100) / 100,
        swimBlend: Math.round(state.swimBlend * 100) / 100,
        flyBlend: Math.round(state.flyBlend * 100) / 100,
        sonarRings: sonarPulses.length,
      };
    },
  };
}
