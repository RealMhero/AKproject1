import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import type { AtmosphereMode, CameraPreset, HudSnapshot } from '../game/GameEngine';
import type { WeaponMode } from '../game/character';
import type { BagItemId } from '../game/inventory';
import type { MapBiome, PortalDef } from '../game/mapData';
import type { GameSettings } from '../game/settings';
import type { ArmorSetTier } from '../game/progression';
import type { SkillSlot } from '../game/skills';
import { MapLoadingOverlay } from './MapLoadingOverlay';
import { CombatControls } from './hud/CombatControls';
import { InventoryModal } from './hud/InventoryModal';
import { KnightMenuModal, type KnightMenuTab } from './hud/KnightMenuModal';
import { SettingsModal } from './hud/SettingsModal';
import {
  BossStatusFrame,
  DamagePopupsLayer,
  EntryFullscreenModal,
  LootDropBanner,
  PlayerStatusFrame,
  RespawnModal,
} from './hud/StatusBars';
import { VirtualJoystick } from './hud/VirtualJoystick';

export interface PortalTransitionState {
  active: boolean;
  targetMapId: string;
  targetMapName: string;
  targetBiome?: MapBiome;
  progressPct: number;
  statusLabel: string;
}

export interface GameHUDProps {
  hud: HudSnapshot;
  cameraPreset: CameraPreset;
  atmosphere: AtmosphereMode;
  armorEquipped: boolean;
  muted: boolean;
  isFullscreen: boolean;
  entryPromptOpen: boolean;
  portalTransition: PortalTransitionState;
  settings: GameSettings;
  onSettingsChange: (next: GameSettings) => void;
  onEnterLandscapeFullscreen: () => void;
  onDismissEntryPrompt: () => void;
  onUsePortal: (portal: PortalDef) => void;
  onJoystickMove: (x: number, y: number) => void;
  onPunch: () => void;
  onJump: () => void;
  onSlide: () => void;
  onToggleTransform: () => void;
  onSkillTrigger: (slot: SkillSlot) => void;
  onCameraPresetChange: (preset: CameraPreset) => void;
  onZoomStep: (delta: number) => void;
  onSetZoom: (mult: number) => void;
  onToggleFullscreen: () => void;
  onAtmosphereChange: (mode: AtmosphereMode) => void;
  onToggleArmor: () => void;
  onWeaponModeChange: (mode: WeaponMode) => void;
  onUseItem: (itemId: BagItemId) => boolean;
  onEquipArmorSet: (tier: ArmorSetTier) => { ok: boolean; message: string };
  onBuyShopItem: (itemId: 'hp_potion' | 'divine_elixir') => boolean;
  onSellInventoryItem: (
    itemId: 'mana_shard' | 'beast_trophy' | 'boss_core' | 'set_starter' | 'set_kings1' | 'set_kings2',
    sellAll?: boolean,
  ) => boolean;
  onToggleMute: () => void;
  onResetPosition: () => void;
  onRespawn: () => void;
}

const KNIGHT_MENU_ITEMS: ReadonlyArray<{
  id: 'bag' | 'equip' | KnightMenuTab;
  label: string;
  iconSrc: string;
}> = [
  { id: 'bag', label: 'กระเป๋า', iconSrc: '/ui/menu-bag.webp' },
  { id: 'equip', label: 'อุปกรณ์', iconSrc: '/ui/menu-knight.webp' },
  { id: 'skills', label: 'สกิล', iconSrc: '/ui/menu-skills.webp' },
  { id: 'quests', label: 'ภารกิจ', iconSrc: '/ui/menu-quests.webp' },
  { id: 'shop', label: 'ร้านค้า', iconSrc: '/ui/menu-shop.webp' },
  { id: 'rank', label: 'เกียรติยศ', iconSrc: '/ui/menu-rank.webp' },
];

export const GameHUD: React.FC<GameHUDProps> = React.memo(({
  hud,
  atmosphere,
  armorEquipped,
  muted,
  isFullscreen,
  entryPromptOpen,
  portalTransition,
  settings,
  onSettingsChange,
  onEnterLandscapeFullscreen,
  onDismissEntryPrompt,
  onUsePortal,
  onJoystickMove,
  onPunch,
  onJump,
  onSlide,
  onToggleTransform,
  onSkillTrigger,
  onZoomStep,
  onSetZoom,
  onToggleFullscreen,
  onAtmosphereChange,
  onToggleArmor,
  onWeaponModeChange,
  onUseItem,
  onEquipArmorSet,
  onBuyShopItem,
  onSellInventoryItem,
  onToggleMute,
  onResetPosition,
  onRespawn,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [knightModalTab, setKnightModalTab] = useState<KnightMenuTab | null>(null);

  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const closeBag = useCallback(() => setBagOpen(false), []);
  const closeKnightModal = useCallback(() => setKnightModalTab(null), []);

  // Keyboard shortcuts: B / I = Bag Window, M = Toggle Knight Menu Bar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'KeyB' || e.code === 'KeyI') {
        e.preventDefault();
        setSettingsOpen(false);
        setMenuOpen(false);
        setKnightModalTab(null);
        setBagOpen((prev) => !prev);
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        setSettingsOpen(false);
        setMenuOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleMenuPick = useCallback((id: 'bag' | 'equip' | KnightMenuTab) => {
    setMenuOpen(false);
    setSettingsOpen(false);
    if (id === 'bag' || id === 'equip') {
      setKnightModalTab(null);
      setBagOpen(true);
    } else {
      setBagOpen(false);
      setKnightModalTab(id);
    }
  }, []);

  const isDivine = hud.isTransformed || hud.isTransforming;
  const totalConsumables = hud.inventory.hpPotions + hud.inventory.divineElixirs;

  return (
    <div
      className="hud-safe-pad pointer-events-none fixed inset-0 z-10 flex flex-col justify-between"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Floating Combat Damage Numbers */}
      <DamagePopupsLayer popups={hud.damagePopups} />

      {/* Rare 1.5% Armor Set Drop Notification */}
      <LootDropBanner popup={hud.recentLootPopup} />

      {/* Subtle Crimson Damage Vignette */}
      {(hud.hurtFlash > 0.02 || hud.isDead) && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 transition-opacity duration-300"
          style={{
            opacity: hud.isDead ? 0.62 : hud.hurtFlash * 0.45,
            boxShadow: 'inset 0 0 110px 32px rgba(153, 27, 27, 0.92)',
          }}
        />
      )}

      {/* Map Transition Overlay showing Map Scene, Map Name & Steady Bottom Loading Line */}
      {portalTransition.active && (
        <MapLoadingOverlay
          mapId={portalTransition.targetMapId}
          mapName={portalTransition.targetMapName}
          biome={portalTransition.targetBiome}
          progressPct={portalTransition.progressPct}
          statusLabel={portalTransition.statusLabel}
        />
      )}

      {/* Immediate Landscape Fullscreen Entry Prompt */}
      {entryPromptOpen && !isFullscreen && !hud.isDead && (
        <EntryFullscreenModal
          isDivine={isDivine}
          onEnterLandscapeFullscreen={onEnterLandscapeFullscreen}
          onDismiss={onDismissEntryPrompt}
        />
      )}

      {/* Fallen Knight Respawn Overlay */}
      {hud.isDead && (
        <RespawnModal
          canRespawn={hud.canRespawn}
          isDivine={isDivine}
          onRespawn={onRespawn}
        />
      )}

      {/* Bag & Equipment Window (3404 Asset Frame) */}
      {bagOpen && (
        <InventoryModal
          inventory={hud.inventory}
          weaponMode={hud.weaponMode}
          armorEquipped={armorEquipped}
          equippedSet={hud.equippedSet}
          isDivine={isDivine}
          playerLevel={hud.playerLevel}
          playerHp={hud.playerHp}
          playerMaxHp={hud.playerMaxHp}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          onClose={closeBag}
          onUseItem={onUseItem}
          onEquipArmorSet={onEquipArmorSet}
          onToggleArmor={onToggleArmor}
          onWeaponModeChange={onWeaponModeChange}
          onOpenShop={() => {
            setBagOpen(false);
            setKnightModalTab('shop');
          }}
        />
      )}

      {/* Knight Menu Codex / Quests / Merchant Shop / Honor Rank Modal */}
      {knightModalTab && (
        <KnightMenuModal
          initialTab={knightModalTab}
          inventory={hud.inventory}
          equippedSet={hud.equippedSet}
          playerLevel={hud.playerLevel}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          playerMaxHp={hud.playerMaxHp}
          monstersSlain={hud.monstersSlain}
          bossesSlain={hud.bossesSlain}
          manaHits={hud.manaHits}
          highestDamage={hud.highestDamage}
          skillKit={hud.skillKit}
          weaponMode={hud.weaponMode}
          isDivine={isDivine}
          onClose={closeKnightModal}
          onOpenBag={() => {
            setKnightModalTab(null);
            setBagOpen(true);
          }}
          onBuyItem={onBuyShopItem}
          onSellItem={onSellInventoryItem}
        />
      )}

      {/* Settings Backdrop & Centered Ornate Modal */}
      {settingsOpen && (
        <SettingsModal
          zoomMultiplier={hud.zoomMultiplier}
          atmosphere={atmosphere}
          armorEquipped={armorEquipped}
          muted={muted}
          isFullscreen={isFullscreen}
          settings={settings}
          onClose={closeSettings}
          onSettingsChange={onSettingsChange}
          onZoomStep={onZoomStep}
          onSetZoom={onSetZoom}
          onAtmosphereChange={onAtmosphereChange}
          onToggleArmor={onToggleArmor}
          onToggleMute={onToggleMute}
          onResetPosition={onResetPosition}
          onToggleFullscreen={onToggleFullscreen}
        />
      )}

      {/* Click-outside dismiss backdrop for expanded Knight Menu */}
      {menuOpen && (
        <div
          aria-hidden="true"
          className="pointer-events-auto fixed inset-0 z-30"
          onPointerDown={(e) => {
            e.stopPropagation();
            setMenuOpen(false);
          }}
        />
      )}

      {/* TOP BAR */}
      <div className="relative z-30 flex w-full items-start justify-between gap-1.5 max-[519px]:flex-wrap">
        <div className="flex shrink-0 flex-col items-start gap-0.5">
          <PlayerStatusFrame
            playerLevel={hud.playerLevel}
            playerHp={hud.playerHp}
            playerMaxHp={hud.playerMaxHp}
            playerExp={hud.playerExp}
            playerExpToNext={hud.playerExpToNext}
            playerAtk={hud.playerAtk}
            playerDef={hud.playerDef}
            monstersSlain={hud.monstersSlain}
            manaHits={hud.manaHits}
            isDivine={isDivine}
          />
          <span className="px-2 text-[10.5px] font-bold tracking-wide text-amber-200/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {hud.currentMapName}
          </span>
        </div>

        <BossStatusFrame
          lockedTarget={hud.lockedTarget}
          levelUpFlash={hud.levelUpFlash}
          playerLevel={hud.playerLevel}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          playerMaxHp={hud.playerMaxHp}
        />

        {/* Top-Right: Direct Bag Medallion + Expandable 6-Icon Knight Menu + Gear Settings */}
        <div
          className={`pointer-events-auto relative order-2 flex shrink-0 items-center gap-1 landscape:order-3 sm:gap-1.5 ${
            menuOpen ? 'z-40' : ''
          }`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Direct Bag Shortcut Button (B) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              setMenuOpen(false);
              setSettingsOpen(false);
              setKnightModalTab(null);
              setBagOpen((prev) => !prev);
            }}
            aria-label="เปิดกระเป๋าและอุปกรณ์ (B)"
            aria-expanded={bagOpen}
            className={`tactile-hud-btn relative flex h-9 w-9 items-center justify-center rounded-full p-0.5 drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] transition-transform sm:h-11 sm:w-11 ${
              bagOpen ? 'scale-105 brightness-125' : 'hover:scale-105 hover:brightness-110'
            }`}
          >
            <img
              src="/ui/menu-bag.webp"
              alt=""
              draggable={false}
              className="h-full w-full select-none object-contain"
            />
            {totalConsumables > 0 && (
              <span className="font-display pointer-events-none absolute -bottom-0.5 -right-0.5 rounded-full border border-amber-300/80 bg-stone-950/95 px-1 text-[9px] font-extrabold leading-tight tabular-nums text-amber-200 shadow">
                {totalConsumables}
              </span>
            )}
          </button>

          {/* Expandable Knight Menu Button (M) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              setSettingsOpen(false);
              setMenuOpen((prev) => !prev);
            }}
            aria-label="เปิดเมนูอัศวิน (M)"
            aria-expanded={menuOpen}
            className={`knight-btn inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-xs font-extrabold drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] transition-all sm:h-10 sm:px-2.5 ${
              menuOpen
                ? 'border-amber-300 bg-gradient-to-b from-amber-800 to-stone-950 text-amber-100'
                : 'border-amber-500/65 bg-stone-950/88 text-amber-200 hover:border-amber-300 hover:brightness-110'
            }`}
          >
            <img
              src="/ui/menu-knight.webp"
              alt=""
              draggable={false}
              className="h-5 w-5 shrink-0 select-none object-contain sm:h-6 sm:w-6"
            />
            <span className="hidden min-[520px]:inline">เมนู</span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {/* Ornate Brass Gear Settings Button */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              setMenuOpen(false);
              setSettingsOpen((prev) => !prev);
            }}
            aria-label="ตั้งค่าเกม"
            aria-expanded={settingsOpen}
            className="tactile-hud-btn relative flex h-9 w-9 items-center justify-center rounded-full p-0.5 drop-shadow-[0_4px_10px_rgba(0,0,0,0.8)] sm:h-11 sm:w-11 sm:p-1"
          >
            <img
              src="/ui/gear-btn.webp"
              alt=""
              draggable={false}
              className={`h-full w-full select-none object-contain transition-transform duration-300 ${
                settingsOpen ? 'rotate-90 brightness-125' : 'hover:brightness-110'
              }`}
            />
          </button>

          {/* Expanded 6-Medallion Menu Bar (from 3403 Asset) */}
          {menuOpen && (
            <div
              className="knight-panel absolute right-0 top-[calc(100%+8px)] z-40 grid w-[min(92vw,390px)] grid-cols-3 gap-1.5 rounded-xl border border-amber-400/55 p-2 shadow-[0_14px_34px_rgba(0,0,0,0.92)] sm:w-auto sm:grid-cols-6 sm:gap-2"
              role="menu"
              aria-label="เมนูหลักอัศวิน"
            >
              {KNIGHT_MENU_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleMenuPick(item.id);
                  }}
                  className="tactile-hud-btn flex min-w-[58px] flex-col items-center gap-1 rounded-lg border border-amber-500/25 bg-stone-950/75 px-1.5 py-1.5 transition-all hover:border-amber-300/75 hover:bg-amber-950/55 hover:brightness-110"
                >
                  <img
                    src={item.iconSrc}
                    alt=""
                    draggable={false}
                    className="h-10 w-10 select-none object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.9)]"
                  />
                  <span className="whitespace-nowrap text-[10.5px] font-extrabold text-amber-100">
                    {item.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Nearby Warp Portal Tap Button */}
      {hud.nearbyPortal && !portalTransition.active && (
        <div
          className="pointer-events-auto relative z-30 mx-auto my-auto flex justify-center"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onUsePortal(hud.nearbyPortal!)}
            className="knight-btn inline-flex items-center gap-2 rounded-xl border border-sky-300/80 bg-stone-950/90 px-4 py-2 text-xs font-extrabold text-sky-100 shadow-[0_8px_24px_rgba(14,165,233,0.4)] hover:brightness-110 sm:text-sm"
          >
            <Sparkles className="h-4 w-4 text-sky-300" aria-hidden="true" />
            <span>เข้าประตูวาป: {hud.nearbyPortal.label}</span>
          </button>
        </div>
      )}

      {/* BOTTOM HUD */}
      <div className="relative z-20 flex w-full items-end justify-between gap-2">
        <VirtualJoystick isDivine={isDivine} onJoystickMove={onJoystickMove} />

        <CombatControls
          weaponMode={hud.weaponMode}
          isTransformed={hud.isTransformed}
          isDivine={isDivine}
          isSliding={hud.isSliding}
          isAirborne={hud.isAirborne}
          isPlunging={hud.isPlunging}
          armorEquipped={armorEquipped}
          comboStep={hud.comboStep}
          hasLockedTarget={hud.hasLockedTarget}
          autoAttackActive={hud.autoAttackActive}
          skillKit={hud.skillKit}
          skillCooldowns={hud.skillCooldowns}
          skillMaxCooldowns={hud.skillMaxCooldowns}
          onToggleTransform={onToggleTransform}
          onWeaponModeChange={onWeaponModeChange}
          onSkillTrigger={onSkillTrigger}
          onSlide={onSlide}
          onJump={onJump}
          onPunch={onPunch}
        />
      </div>
    </div>
  );
});

export default GameHUD;
