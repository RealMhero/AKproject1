import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { GameHUD, type PortalTransitionState } from './components/GameHUD';
import { HomeScreen } from './components/HomeScreen';
import {
  auth,
  formatFirebaseAuthError,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutAccount,
} from './firebase/client';
import {
  ensureInitialPlayerSave,
  loadWorldMapForPortal,
  type MapLoadSource,
  preloadUiAndMediaAssets,
  preloadWorldMap,
  publishAllWorldMapsToFirebase,
  savePlayerProgress,
  subscribeToPlayerSave,
  subscribeToWorldMap,
} from './firebase/mapService';
import type { WeaponMode } from './game/character';
import { type BagItemId, DEFAULT_INVENTORY } from './game/inventory';
import {
  type AtmosphereMode,
  type CameraPreset,
  FantasyGameEngine,
  type HudSnapshot,
} from './game/GameEngine';
import {
  ACTIVE_MAP_ID,
  getFallbackWorldMap,
  isAdminEmail,
  type PlayerSaveData,
  type PortalDef,
  VILLAGE_MAP_ID,
  type WorldMapData,
} from './game/mapData';
import {
  type GameSettings,
  loadGameSettings,
  saveGameSettings,
} from './game/settings';
import type { ArmorSetTier } from './game/progression';
import type { SkillSlot } from './game/skills';

const INITIAL_HUD: HudSnapshot = {
  locomotion: 'idle',
  speedMps: 0,
  manaHits: 0,
  monstersSlain: 0,
  bossesSlain: 0,
  highestDamage: 0,
  playerHp: 100,
  playerMaxHp: 100,
  playerLevel: 1,
  playerExp: 0,
  playerExpToNext: 95,
  playerAtk: 10,
  playerDef: 4,
  levelUpFlash: false,
  zoomMultiplier: 1.0,
  boss: {
    alive: false,
    name: 'ไม่มีบอสในเขตปลอดภัย',
    level: 0,
    hp: 0,
    maxHp: 1,
    nextSpawnSec: 0,
    distanceM: 0,
  },
  lockedTarget: {
    active: false,
    name: '',
    level: 0,
    hp: 0,
    maxHp: 1,
    distanceM: 0,
    isBoss: false,
    kind: 'lv3_leopard',
  },
  hasLockedTarget: false,
  autoAttackActive: false,
  damagePopups: [],
  hurtFlash: 0,
  comboStep: 0,
  weaponMode: 'sword',
  armorEquipped: true,
  equippedSet: 'starter',
  recentLootPopup: null,
  isAirborne: false,
  isSliding: false,
  isPlunging: false,
  isTransformed: false,
  isTransforming: false,
  isDead: false,
  canRespawn: false,
  coords: { x: 0, z: 12 },
  skillKit: 'normal_sword',
  skillCooldowns: [0, 0, 0, 0],
  skillMaxCooldowns: [2.5, 4.5, 6.0, 10.0],
  activeSkillActive: false,
  currentMapId: ACTIVE_MAP_ID,
  currentMapName: getFallbackWorldMap(ACTIVE_MAP_ID).name,
  nearbyPortal: null,
  inventory: { ...DEFAULT_INVENTORY },
};

const IDLE_PORTAL_TRANSITION: PortalTransitionState = {
  active: false,
  targetMapId: ACTIVE_MAP_ID,
  targetMapName: getFallbackWorldMap(ACTIVE_MAP_ID).name,
  targetBiome: getFallbackWorldMap(ACTIVE_MAP_ID).biome,
  progressPct: 0,
  statusLabel: '',
};

const yieldToBrowserFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FantasyGameEngine | null>(null);
  const userRef = useRef<User | null>(null);
  const screenRef = useRef<'home' | 'playing'>('home');
  const mapSourceRef = useRef<MapLoadSource | null>(null);
  const autoSeededRef = useRef(false);
  const mapWarpBusyRef = useRef(false);
  const appliedSaveUidRef = useRef<string | null>(null);
  const lastSavedDigestRef = useRef('');
  const lastSaveWriteMsRef = useRef(0);
  const autoFsAttemptedRef = useRef(false);
  const lastSavedCountersRef = useRef<{
    level: number;
    bossesSlain: number;
    monstersSlain: number;
    mapId: string;
    posX: number;
    posZ: number;
  }>({
    level: 1,
    bossesSlain: 0,
    monstersSlain: 0,
    mapId: ACTIVE_MAP_ID,
    posX: 0,
    posZ: 14,
  });

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [screen, setScreen] = useState<'home' | 'playing'>('home');
  const [mapData, setMapData] = useState<WorldMapData | null>(null);
  const [mapSource, setMapSource] = useState<MapLoadSource | null>(null);
  const [preloadPct, setPreloadPct] = useState(8);
  const [preloadLabel, setPreloadLabel] = useState('กำลังเชื่อมต่อข้อมูลแผนที่จาก Firebase...');
  const [engineReady, setEngineReady] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [playerSave, setPlayerSave] = useState<PlayerSaveData | null>(null);
  const [portalTransition, setPortalTransition] = useState<PortalTransitionState>(
    IDLE_PORTAL_TRANSITION,
  );

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('standard');
  const [atmosphere, setAtmosphere] = useState<AtmosphereMode>('day');
  const armorEquippedRef = useRef(true);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [entryPromptOpen, setEntryPromptOpen] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadGameSettings());

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    mapSourceRef.current = mapSource;
  }, [mapSource]);

  useEffect(() => {
    armorEquippedRef.current = hud.armorEquipped;
  }, [hud.armorEquipped]);

  const flushPlayerProgress = useCallback((force = false) => {
    const activeUser = userRef.current;
    const engine = engineRef.current;
    if (!activeUser || !engine) return;

    const snap = engine.getPlayerSaveSnapshot(
      activeUser.uid,
      activeUser.displayName || activeUser.email?.split('@')[0] || 'Knight',
    );
    const digest = `${snap.displayName}|${snap.level}|${snap.exp}|${snap.monstersSlain}|${snap.bossesSlain}|${snap.manaHits}|${snap.highestDamage}|${snap.gold}|${snap.hpPotions}|${snap.divineElixirs}|${snap.manaShards}|${snap.beastTrophies}|${snap.bossCores}|${snap.starterSets}|${snap.kings1Sets}|${snap.kings2Sets}|${snap.equippedSet}|${snap.armorEquipped}|${snap.weaponMode}|${snap.lastMapId}|${snap.lastPosX}|${snap.lastPosZ}|${snap.lastYaw}|${snap.playerHp}`;
    if (!force && digest === lastSavedDigestRef.current) return;

    const now = Date.now();
    const prev = lastSavedCountersRef.current;
    const movedDist = Math.hypot(snap.lastPosX - prev.posX, snap.lastPosZ - prev.posZ);
    const majorMilestone =
      force ||
      snap.level > prev.level ||
      snap.bossesSlain > prev.bossesSlain ||
      snap.lastMapId !== prev.mapId ||
      snap.playerHp <= 0;

    if (!majorMilestone && now - lastSaveWriteMsRef.current < (movedDist >= 4 ? 5000 : 8000)) {
      return;
    }

    lastSavedDigestRef.current = digest;
    lastSaveWriteMsRef.current = now;
    lastSavedCountersRef.current = {
      level: snap.level,
      bossesSlain: snap.bossesSlain,
      monstersSlain: snap.monstersSlain,
      mapId: snap.lastMapId,
      posX: snap.lastPosX,
      posZ: snap.lastPosZ,
    };

    void savePlayerProgress(snap).catch(() => {});
  }, []);

  // Preload World Map & UI Media + Boot 3D Engine Asynchronously
  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      try {
        const preloaded = await preloadWorldMap(ACTIVE_MAP_ID, (pct, label) => {
          if (!cancelled) {
            setPreloadPct(pct);
            setPreloadLabel(label);
          }
        });
        if (cancelled) return;
        setMapData(preloaded.mapData);
        setMapSource(preloaded.source);

        await preloadUiAndMediaAssets((pct, label) => {
          if (!cancelled) {
            setPreloadPct(pct);
            setPreloadLabel(label);
          }
        });
        if (cancelled) return;

        const host = canvasHostRef.current;
        if (!host) return;

        const engine = await FantasyGameEngine.createAsync(host, setHud, {
          mapData: preloaded.mapData,
          initialPaused: true,
          yieldFrame: yieldToBrowserFrame,
          onProgress: (pct, label) => {
            if (!cancelled) {
              setPreloadPct(pct);
              setPreloadLabel(label);
            }
          },
          isCancelled: () => cancelled,
        });

        if (cancelled) {
          engine.dispose();
          return;
        }

        engine.applySettings(settings);
        engineRef.current = engine;
        setPreloadPct(100);
        setPreloadLabel(`พร้อมเข้าสู่โลก ${preloaded.mapData.name}`);
        setEngineReady(true);
      } catch (err) {
        console.error('Engine bootstrap error:', err);
      }
    };

    void boot();

    return () => {
      cancelled = true;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync engine settings when user updates preferences
  useEffect(() => {
    saveGameSettings(settings);
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Real-Time Subscription to Active World Map on Firebase
  const activeMapId = mapData?.mapId ?? ACTIVE_MAP_ID;
  useEffect(() => {
    const unsubMap = subscribeToWorldMap(activeMapId, (remoteMap, source) => {
      setMapData(remoteMap);
      setMapSource(source);
    });
    return () => unsubMap();
  }, [activeMapId]);

  // Firebase Auth State + Real-Time Player Save Subscription (stable single subscription)
  useEffect(() => {
    let unsubSave: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      if (unsubSave) {
        unsubSave();
        unsubSave = null;
      }

      userRef.current = nextUser;
      setUser(nextUser);

      if (!nextUser) {
        appliedSaveUidRef.current = null;
        lastSavedDigestRef.current = '';
        setPlayerSave(null);
        setSyncFeedback(null);
        if (screenRef.current === 'playing') {
          engineRef.current?.setPaused(true);
          setScreen('home');
        }
        return;
      }

      setAuthError(null);

      try {
        const initialSave = await ensureInitialPlayerSave(nextUser);
        setPlayerSave(initialSave);

        unsubSave = subscribeToPlayerSave(nextUser, (liveSave) => {
          setPlayerSave(liveSave);
        });
      } catch (err) {
        console.error('Player save real-time sync error:', err);
      }

      // Admin Auto-Publish World Maps once if not yet synced from server
      if (
        nextUser.emailVerified &&
        isAdminEmail(nextUser.email) &&
        mapSourceRef.current !== 'firebase' &&
        !autoSeededRef.current
      ) {
        autoSeededRef.current = true;
        try {
          await publishAllWorldMapsToFirebase();
          setSyncFeedback('ซิงค์แผนที่ทั้ง 4 แมพขึ้น Firebase อัตโนมัติแล้ว');
        } catch {
          // Ignore non-critical background sync errors
        }
      }
    });

    return () => {
      unsubAuth();
      if (unsubSave) unsubSave();
    };
  }, []);

  // Hydrate loaded playerSave into engine (exact map, coordinates, yaw, stats & HP) once per user login
  useEffect(() => {
    const engine = engineRef.current;
    if (!engineReady || !engine || !user || !playerSave) return;
    if (appliedSaveUidRef.current === user.uid || mapWarpBusyRef.current) return;

    appliedSaveUidRef.current = user.uid;

    // If the user closed while dead (HP <= 0), return them safely to the Village spawn with full HP
    const diedBeforeClose = playerSave.playerHp <= 0;
    const targetMapId = diedBeforeClose ? VILLAGE_MAP_ID : (playerSave.lastMapId || VILLAGE_MAP_ID);
    const currentEngineMap = engine.getCurrentMapId();

    lastSavedCountersRef.current = {
      level: playerSave.level,
      bossesSlain: playerSave.bossesSlain,
      monstersSlain: playerSave.monstersSlain,
      mapId: targetMapId,
      posX: playerSave.lastPosX,
      posZ: playerSave.lastPosZ,
    };

    if (screen === 'home' && targetMapId !== currentEngineMap) {
      mapWarpBusyRef.current = true;
      void (async () => {
        try {
          const loaded = await loadWorldMapForPortal(targetMapId, (pct, label) => {
            setPreloadPct(pct);
            setPreloadLabel(label);
          });
          setMapData(loaded.mapData);
          setMapSource(loaded.source);
          const spawnTarget = diedBeforeClose
            ? loaded.mapData.playerSpawn
            : { x: playerSave.lastPosX, z: playerSave.lastPosZ, yaw: playerSave.lastYaw };
          await engine.transitionToMap(loaded.mapData, spawnTarget, yieldToBrowserFrame, (pct, label) => {
            setPreloadPct(pct);
            setPreloadLabel(label);
          });
          engine.applyPlayerSave(playerSave, !diedBeforeClose);
          if (diedBeforeClose) {
            engine.completeVillageRespawn();
            flushPlayerProgress(true);
          }
        } finally {
          mapWarpBusyRef.current = false;
        }
      })();
    } else {
      engine.applyPlayerSave(playerSave, !diedBeforeClose);
      if (diedBeforeClose) {
        engine.respawnPlayer();
        flushPlayerProgress(true);
      }
    }
  }, [engineReady, user, playerSave, screen, flushPlayerProgress]);

  // Real-time autosave when gameplay stats, equipment, or position change + save on tab hide/leave
  useEffect(() => {
    if (screen !== 'playing' || !user) return;
    flushPlayerProgress(false);
  }, [
    screen,
    user,
    hud.playerLevel,
    hud.playerExp,
    hud.playerHp,
    hud.monstersSlain,
    hud.bossesSlain,
    hud.manaHits,
    hud.highestDamage,
    hud.currentMapId,
    hud.coords.x,
    hud.coords.z,
    hud.inventory.gold,
    hud.inventory.hpPotions,
    hud.inventory.divineElixirs,
    hud.inventory.manaShards,
    hud.inventory.beastTrophies,
    hud.inventory.bossCores,
    hud.inventory.starterSets,
    hud.inventory.kings1Sets,
    hud.inventory.kings2Sets,
    hud.equippedSet,
    hud.armorEquipped,
    hud.weaponMode,
    flushPlayerProgress,
  ]);

  useEffect(() => {
    const handleBeforeLeave = () => flushPlayerProgress(true);
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushPlayerProgress(true);
      }
    };
    window.addEventListener('pagehide', handleBeforeLeave);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', handleBeforeLeave);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushPlayerProgress]);

  // Handle Portal Warp with Map Scene Loading Overlay & Steady Bottom Progress Bar
  const handlePortalWarp = useCallback(
    async (portal: PortalDef) => {
      const engine = engineRef.current;
      if (!engine || mapWarpBusyRef.current) return;
      mapWarpBusyRef.current = true;

      const targetMeta = getFallbackWorldMap(portal.targetMapId);
      setPortalTransition({
        active: true,
        targetMapId: portal.targetMapId,
        targetMapName: portal.label || targetMeta.name,
        targetBiome: targetMeta.biome,
        progressPct: 8,
        statusLabel: `กำลังเตรียมเปิดประตูวาปสู่ "${portal.label || targetMeta.name}"...`,
      });

      try {
        const res = await loadWorldMapForPortal(portal.targetMapId, (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            progressPct: pct,
            statusLabel,
          }));
        });
        setMapData(res.mapData);
        setMapSource(res.source);

        await engine.transitionToMap(
          res.mapData,
          { x: portal.spawnX, z: portal.spawnZ, yaw: portal.spawnYaw },
          yieldToBrowserFrame,
          (pct, statusLabel) => {
            setPortalTransition((prev) => ({
              ...prev,
              targetMapId: res.mapData.mapId,
              targetMapName: res.mapData.name,
              targetBiome: res.mapData.biome,
              progressPct: pct,
              statusLabel,
            }));
          },
        );
        flushPlayerProgress(true);
      } catch (err) {
        console.error('Portal transition failed:', err);
        engine.setPortalTransitionBusy(false);
      } finally {
        setTimeout(() => {
          setPortalTransition(IDLE_PORTAL_TRANSITION);
          mapWarpBusyRef.current = false;
        }, 280);
      }
    },
    [flushPlayerProgress],
  );

  // On Death Respawn -> Always Return to Starter Safe Village (หมู่บ้านสเตมิน่า)
  const handleRespawn = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || mapWarpBusyRef.current) return;

    if (engine.getCurrentMapId() === VILLAGE_MAP_ID) {
      engine.respawnPlayer();
      flushPlayerProgress(true);
      return;
    }

    mapWarpBusyRef.current = true;
    const villageMeta = getFallbackWorldMap(VILLAGE_MAP_ID);
    setPortalTransition({
      active: true,
      targetMapId: VILLAGE_MAP_ID,
      targetMapName: villageMeta.name,
      targetBiome: villageMeta.biome,
      progressPct: 12,
      statusLabel: `กำลังนำอัศวินกลับไปฟื้นคืนพลังที่ "${villageMeta.name}"...`,
    });

    try {
      const res = await loadWorldMapForPortal(VILLAGE_MAP_ID, (pct, statusLabel) => {
        setPortalTransition((prev) => ({
          ...prev,
          progressPct: pct,
          statusLabel,
        }));
      });
      setMapData(res.mapData);
      setMapSource(res.source);

      await engine.transitionToMap(
        res.mapData,
        res.mapData.playerSpawn,
        yieldToBrowserFrame,
        (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            targetMapId: res.mapData.mapId,
            targetMapName: res.mapData.name,
            targetBiome: res.mapData.biome,
            progressPct: pct,
            statusLabel,
          }));
        },
      );
      engine.completeVillageRespawn();
      flushPlayerProgress(true);
    } catch (err) {
      console.error('Village respawn warp failed:', err);
      engine.respawnPlayer();
    } finally {
      setTimeout(() => {
        setPortalTransition(IDLE_PORTAL_TRANSITION);
        mapWarpBusyRef.current = false;
      }, 280);
    }
  }, [flushPlayerProgress]);

  useEffect(() => {
    engineRef.current?.setOnPortalEnter((portal) => {
      void handlePortalWarp(portal);
    });
  }, [handlePortalWarp, engineReady]);

  // Fullscreen status sync
  useEffect(() => {
    const syncFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  const requestLandscapeFullscreenAuto = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframe/browser policies
    }
    try {
      const orientation = window.screen?.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
      } | undefined;
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock requires fullscreen + mobile browser support
    }
  }, []);

  const enterLandscapeFullscreen = useCallback(async () => {
    await requestLandscapeFullscreenAuto();
    setEntryPromptOpen(false);
  }, [requestLandscapeFullscreenAuto]);

  // Fallback first-pointer auto landscape fullscreen once logged into gameplay
  useEffect(() => {
    if (screen !== 'playing' || isFullscreen || autoFsAttemptedRef.current) return;
    const onFirstPointer = () => {
      autoFsAttemptedRef.current = true;
      void requestLandscapeFullscreenAuto();
    };
    window.addEventListener('pointerdown', onFirstPointer, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onFirstPointer);
  }, [screen, isFullscreen, requestLandscapeFullscreenAuto]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await requestLandscapeFullscreenAuto();
      }
    } catch {
      // Ignore fullscreen denial in embedded iframes
    }
  }, [requestLandscapeFullscreenAuto]);

  // Auth Actions (kick off landscape fullscreen within the click gesture + silent fallback)
  const handleSignInGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    void requestLandscapeFullscreenAuto();
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, [requestLandscapeFullscreenAuto]);

  const handleSignInEmail = useCallback(async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    void requestLandscapeFullscreenAuto();
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, [requestLandscapeFullscreenAuto]);

  const handleRegisterEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      setAuthBusy(true);
      setAuthError(null);
      void requestLandscapeFullscreenAuto();
      try {
        const registered = await registerWithEmail(email, password, displayName);
        const ensured = await ensureInitialPlayerSave(registered, displayName);
        setPlayerSave(ensured);
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
      } finally {
        setAuthBusy(false);
      }
    },
    [requestLandscapeFullscreenAuto],
  );

  const handleSignOut = useCallback(async () => {
    flushPlayerProgress(true);
    autoFsAttemptedRef.current = false;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOutAccount();
    } finally {
      setAuthBusy(false);
    }
  }, [flushPlayerProgress]);

  const handlePublishMap = useCallback(async () => {
    setSyncBusy(true);
    setSyncFeedback(null);
    try {
      const published = await publishAllWorldMapsToFirebase();
      setSyncFeedback(`ซิงค์ ${published.length} แผนที่ขึ้น Firebase สำเร็จแล้ว`);
    } catch (err) {
      setSyncFeedback(err instanceof Error ? err.message : 'ไม่สามารถซิงค์แผนที่ได้');
    } finally {
      setSyncBusy(false);
    }
  }, []);

  const handleStartGame = useCallback(() => {
    if (!engineReady || !engineRef.current || !userRef.current || mapWarpBusyRef.current) return;
    if (playerSave && appliedSaveUidRef.current !== userRef.current.uid) {
      appliedSaveUidRef.current = userRef.current.uid;
      engineRef.current.applyPlayerSave(playerSave, playerSave.playerHp > 0);
    }
    engineRef.current.startGameplay();
    setScreen('playing');
    setEntryPromptOpen(false);
    autoFsAttemptedRef.current = false;
    void requestLandscapeFullscreenAuto();
  }, [engineReady, playerSave, requestLandscapeFullscreenAuto]);

  // HUD Callbacks
  const handleJoystickMove = useCallback((x: number, y: number) => {
    engineRef.current?.setJoystickInput(x, y);
  }, []);
  const handlePunch = useCallback(() => engineRef.current?.triggerAttack(), []);
  const handleJump = useCallback(() => engineRef.current?.triggerJump(), []);
  const handleSlide = useCallback(() => engineRef.current?.triggerSlide(), []);
  const handleToggleTransform = useCallback(() => engineRef.current?.triggerTransform(), []);
  const handleSkillTrigger = useCallback((slot: SkillSlot) => engineRef.current?.triggerSkill(slot), []);
  const handleCameraPresetChange = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    engineRef.current?.setCameraPreset(preset);
  }, []);
  const handleZoomStep = useCallback((delta: number) => engineRef.current?.adjustZoomMultiplier(delta), []);
  const handleSetZoom = useCallback((mult: number) => engineRef.current?.setZoomMultiplier(mult), []);
  const handleAtmosphereChange = useCallback((mode: AtmosphereMode) => {
    setAtmosphere(mode);
    engineRef.current?.setAtmosphere(mode);
  }, []);
  const handleToggleArmor = useCallback(() => {
    const next = !armorEquippedRef.current;
    engineRef.current?.setArmorEquipped(next);
    flushPlayerProgress(true);
  }, [flushPlayerProgress]);
  const handleEquipArmorSet = useCallback(
    (tier: ArmorSetTier): { ok: boolean; message: string } => {
      const res = engineRef.current?.equipArmorSet(tier) ?? {
        ok: false,
        message: 'ยังไม่พร้อมสวมใส่',
      };
      if (res.ok) {
        flushPlayerProgress(true);
      }
      return res;
    },
    [flushPlayerProgress],
  );
  const handleWeaponModeChange = useCallback((mode: WeaponMode) => {
    engineRef.current?.setWeaponMode(mode);
    flushPlayerProgress(true);
  }, [flushPlayerProgress]);
  const handleUseItem = useCallback((itemId: BagItemId) => {
    const ok = engineRef.current?.useInventoryItem(itemId) ?? false;
    if (ok) {
      flushPlayerProgress(true);
    }
    return ok;
  }, [flushPlayerProgress]);
  const handleBuyShopItem = useCallback((itemId: 'hp_potion' | 'divine_elixir') => {
    const ok = engineRef.current?.buyShopItem(itemId, 1) ?? false;
    if (ok) flushPlayerProgress(true);
    return ok;
  }, [flushPlayerProgress]);
  const handleSellInventoryItem = useCallback(
    (
      itemId: 'mana_shard' | 'beast_trophy' | 'boss_core' | 'set_starter' | 'set_kings1' | 'set_kings2',
      sellAll = false,
    ) => {
      const ok = engineRef.current?.sellInventoryItem(itemId, sellAll) ?? false;
      if (ok) flushPlayerProgress(true);
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (engineRef.current) {
        engineRef.current.sound.muted = next;
      }
      return next;
    });
  }, []);
  const handleResetPosition = useCallback(() => engineRef.current?.resetCharacterPosition(), []);
  const handleDismissEntryPrompt = useCallback(() => setEntryPromptOpen(false), []);

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#07090e]">
      {/* Live 3D Three.js Viewport */}
      <div
        ref={canvasHostRef}
        className="h-full w-full"
        aria-label="พื้นที่เล่นเกม 3D Aetherknight"
      />

      {/* Home / Required Auth Gate & Map Preload Overlay */}
      {screen === 'home' && (
        <HomeScreen
          mapData={mapData}
          mapSource={mapSource}
          preloadPct={preloadPct}
          preloadLabel={preloadLabel}
          isReady={engineReady}
          user={user}
          isAdminUser={Boolean(user && user.emailVerified && isAdminEmail(user.email))}
          authBusy={authBusy}
          authError={authError}
          syncBusy={syncBusy}
          syncFeedback={syncFeedback}
          playerSave={playerSave}
          onStartGame={handleStartGame}
          onSignInGoogle={handleSignInGoogle}
          onSignInEmail={handleSignInEmail}
          onRegisterEmail={handleRegisterEmail}
          onSignOut={handleSignOut}
          onPublishMap={handlePublishMap}
        />
      )}

      {/* Active In-Game HUD + Map Loading Overlay */}
      {screen === 'playing' && (
        <GameHUD
          hud={hud}
          cameraPreset={cameraPreset}
          atmosphere={atmosphere}
          armorEquipped={hud.armorEquipped}
          muted={muted}
          isFullscreen={isFullscreen}
          entryPromptOpen={entryPromptOpen}
          portalTransition={portalTransition}
          settings={settings}
          onSettingsChange={setSettings}
          onEnterLandscapeFullscreen={enterLandscapeFullscreen}
          onDismissEntryPrompt={handleDismissEntryPrompt}
          onUsePortal={(portal) => {
            void handlePortalWarp(portal);
          }}
          onJoystickMove={handleJoystickMove}
          onPunch={handlePunch}
          onJump={handleJump}
          onSlide={handleSlide}
          onToggleTransform={handleToggleTransform}
          onSkillTrigger={handleSkillTrigger}
          onCameraPresetChange={handleCameraPresetChange}
          onZoomStep={handleZoomStep}
          onSetZoom={handleSetZoom}
          onToggleFullscreen={toggleFullscreen}
          onAtmosphereChange={handleAtmosphereChange}
          onToggleArmor={handleToggleArmor}
          onWeaponModeChange={handleWeaponModeChange}
          onUseItem={handleUseItem}
          onEquipArmorSet={handleEquipArmorSet}
          onBuyShopItem={handleBuyShopItem}
          onSellInventoryItem={handleSellInventoryItem}
          onToggleMute={handleToggleMute}
          onResetPosition={handleResetPosition}
          onRespawn={handleRespawn}
        />
      )}
    </main>
  );
}

export default App;
