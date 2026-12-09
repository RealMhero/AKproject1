import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Sparkles, Shield, Swords } from 'lucide-react';
import {
  BAG_ITEM_DEFS,
  type BagGridEntry,
  type BagItemId,
  buildBagGridEntries,
  type EquipSlotId,
  type InventoryState,
  SET_PIECE_NAMES_TH,
  type SetPieceKey,
} from '../../game/inventory';
import { ARMOR_SET_DEFS, type ArmorSetTier } from '../../game/progression';
import type { WeaponMode } from '../../game/character';
import { BagItemIcon } from './BagItemIcon';

// Measured pixel-accurately from /public/ui/bag-window.webp (2544 x 1473)
const BAG_COL_LEFT_PCT = ['54.01%', '59.47%', '64.94%', '70.40%', '75.86%', '81.33%', '86.79%'] as const;
const BAG_ROW_TOP_PCT = ['35.17%', '44.81%', '54.45%', '64.15%', '73.73%'] as const;

interface EquipSlotLayout {
  slotId: EquipSlotId;
  leftPct: string;
  topPct: string;
  getItemId: (weaponMode: WeaponMode) => BagItemId;
  getPieceKey: (weaponMode: WeaponMode) => SetPieceKey;
  isEquipped: (armorEquipped: boolean) => boolean;
}

const EQUIP_SLOTS: readonly EquipSlotLayout[] = [
  {
    slotId: 'helm',
    leftPct: '24.30%',
    topPct: '24.10%',
    getItemId: () => 'knight_helm',
    getPieceKey: () => 'helm',
    isEquipped: (a) => a,
  },
  {
    slotId: 'arms',
    leftPct: '11.90%',
    topPct: '36.10%',
    getItemId: () => 'knight_gauntlets',
    getPieceKey: () => 'arms',
    isEquipped: (a) => a,
  },
  {
    slotId: 'neck',
    leftPct: '36.90%',
    topPct: '36.10%',
    getItemId: () => 'aether_pendant',
    getPieceKey: () => 'neck',
    isEquipped: () => true,
  },
  {
    slotId: 'armor',
    leftPct: '24.30%',
    topPct: '45.40%',
    getItemId: () => 'silver_plate_armor',
    getPieceKey: () => 'armor',
    isEquipped: (a) => a,
  },
  {
    slotId: 'weapon',
    leftPct: '10.20%',
    topPct: '56.00%',
    getItemId: (w) => (w === 'bow' ? 'celestial_bow' : 'knight_sword_set'),
    getPieceKey: (w) => (w === 'bow' ? 'bow' : 'sword'),
    isEquipped: () => true,
  },
  {
    slotId: 'ring',
    leftPct: '38.60%',
    topPct: '56.00%',
    getItemId: () => 'lion_ring',
    getPieceKey: () => 'ring',
    isEquipped: () => true,
  },
  {
    slotId: 'boots',
    leftPct: '24.30%',
    topPct: '66.80%',
    getItemId: () => 'knight_greaves',
    getPieceKey: () => 'boots',
    isEquipped: (a) => a,
  },
];

export interface InventoryModalProps {
  inventory: InventoryState;
  weaponMode: WeaponMode;
  armorEquipped: boolean;
  equippedSet: ArmorSetTier;
  isDivine: boolean;
  playerLevel: number;
  playerHp: number;
  playerMaxHp: number;
  playerAtk: number;
  playerDef: number;
  onClose: () => void;
  onUseItem: (itemId: BagItemId) => boolean;
  onEquipArmorSet: (tier: ArmorSetTier) => { ok: boolean; message: string };
  onToggleArmor: () => void;
  onWeaponModeChange: (mode: WeaponMode) => void;
  onOpenShop: () => void;
}

export const InventoryModal: React.FC<InventoryModalProps> = React.memo(
  ({
    inventory,
    weaponMode,
    armorEquipped,
    equippedSet,
    isDivine,
    playerLevel,
    playerHp,
    playerMaxHp,
    playerAtk,
    playerDef,
    onClose,
    onUseItem,
    onEquipArmorSet,
    onToggleArmor,
    onWeaponModeChange,
    onOpenShop,
  }) => {
    const [selectedItemId, setSelectedItemId] = useState<BagItemId>(
      equippedSet === 'kings2'
        ? 'set_kings2'
        : equippedSet === 'kings1'
          ? 'set_kings1'
          : 'set_starter',
    );
    const [actionHint, setActionHint] = useState<string | null>(null);

    useEffect(() => {
      const handleKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape' || e.code === 'KeyB' || e.code === 'KeyI') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', handleKey, true);
      return () => window.removeEventListener('keydown', handleKey, true);
    }, [onClose]);

    const bagEntries = useMemo(
      () => buildBagGridEntries(inventory, weaponMode, armorEquipped, equippedSet),
      [inventory, weaponMode, armorEquipped, equippedSet],
    );

    const entryBySlot = useMemo(() => {
      const map = new Map<number, BagGridEntry>();
      for (const entry of bagEntries) {
        map.set(entry.slotIndex, entry);
      }
      return map;
    }, [bagEntries]);

    const selectedDef = BAG_ITEM_DEFS[selectedItemId] ?? BAG_ITEM_DEFS.hp_potion;
    const activeSetDef = ARMOR_SET_DEFS[equippedSet];

    const triggerActionFeedback = (msg: string) => {
      setActionHint(msg);
      window.setTimeout(() => {
        setActionHint((curr) => (curr === msg ? null : curr));
      }, 2200);
    };

    const getOwnedCount = (id: BagItemId): number => {
      switch (id) {
        case 'hp_potion':
          return inventory.hpPotions;
        case 'divine_elixir':
          return inventory.divineElixirs;
        case 'mana_shard':
          return inventory.manaShards;
        case 'beast_trophy':
          return inventory.beastTrophies;
        case 'boss_core':
          return inventory.bossCores;
        case 'set_starter':
          return inventory.starterSets;
        case 'set_kings1':
          return inventory.kings1Sets;
        case 'set_kings2':
          return inventory.kings2Sets;
        default:
          return 1;
      }
    };

    const handlePrimaryAction = (itemId: BagItemId) => {
      const def = BAG_ITEM_DEFS[itemId];
      if (itemId === 'set_starter' || itemId === 'set_kings1' || itemId === 'set_kings2') {
        const tier: ArmorSetTier =
          itemId === 'set_kings2' ? 'kings2' : itemId === 'set_kings1' ? 'kings1' : 'starter';
        const res = onEquipArmorSet(tier);
        triggerActionFeedback(res.message);
        return;
      }
      if (itemId === 'knight_sword_set') {
        onWeaponModeChange('sword');
        triggerActionFeedback(`สวมใส่ ${SET_PIECE_NAMES_TH[equippedSet].sword} แล้ว`);
        return;
      }
      if (itemId === 'celestial_bow') {
        onWeaponModeChange('bow');
        triggerActionFeedback(`สวมใส่ ${SET_PIECE_NAMES_TH[equippedSet].bow} แล้ว`);
        return;
      }
      if (
        itemId === 'silver_plate_armor' ||
        itemId === 'knight_helm' ||
        itemId === 'knight_gauntlets' ||
        itemId === 'knight_greaves'
      ) {
        onToggleArmor();
        triggerActionFeedback(
          armorEquipped ? `ถอด ${activeSetDef.nameTh} ชั่วคราว` : `สวมใส่ ${activeSetDef.nameTh} แล้ว`,
        );
        return;
      }
      if (itemId === 'hp_potion' || itemId === 'divine_elixir') {
        if (playerHp >= playerMaxHp) {
          triggerActionFeedback('พลังชีวิตเต็ม 100% อยู่แล้ว');
          return;
        }
        const ok = onUseItem(itemId);
        triggerActionFeedback(ok ? `ใช้ ${def.nameTh} ฟื้นฟูพลังชีวิตแล้ว!` : 'ไม่มีไอเทมในกระเป๋า');
        return;
      }
      if (itemId === 'mana_shard' || itemId === 'boss_core') {
        const ok = onUseItem(itemId);
        triggerActionFeedback(ok ? `ดูดซับ ${def.nameTh} รับ +${def.expValue ?? 0} EXP!` : 'ไม่สามารถใช้ได้ในขณะนี้');
        return;
      }
      if (itemId === 'beast_trophy') {
        onOpenShop();
      }
    };

    const rarityTextClass =
      selectedDef.rarity === 'legendary'
        ? 'text-sky-300'
        : selectedDef.rarity === 'epic'
          ? 'text-amber-300'
          : selectedDef.rarity === 'rare'
            ? 'text-emerald-300'
            : 'text-amber-100';

    const ownedCount = getOwnedCount(selectedItemId);
    const selectedSetTier = selectedDef.setTier;
    const isLevelLockedSet = Boolean(
      selectedSetTier && playerLevel < ARMOR_SET_DEFS[selectedSetTier].requiredLevel,
    );
    const isSelectedSetEquipped = Boolean(
      selectedSetTier && armorEquipped && equippedSet === selectedSetTier,
    );

    const canUseSelected =
      selectedSetTier !== undefined
        ? ownedCount > 0 && !isLevelLockedSet && !isSelectedSetEquipped
        : selectedDef.category === 'equipment' ||
          ((selectedItemId === 'hp_potion' ||
            selectedItemId === 'divine_elixir' ||
            selectedItemId === 'mana_shard' ||
            selectedItemId === 'boss_core') &&
            ownedCount > 0) ||
          (selectedItemId === 'beast_trophy' && ownedCount > 0);

    const primaryButtonLabel = selectedSetTier
      ? isSelectedSetEquipped
        ? 'กำลังสวมใส่'
        : isLevelLockedSet
          ? `ต้องการ Lv.${ARMOR_SET_DEFS[selectedSetTier].requiredLevel}`
          : 'สวมใส่ชุดนี้'
      : selectedItemId === 'knight_sword_set'
        ? weaponMode === 'sword'
          ? 'กำลังสวมใส่'
          : 'สวมใส่ดาบโล่'
        : selectedItemId === 'celestial_bow'
          ? weaponMode === 'bow'
            ? 'กำลังสวมใส่'
            : 'สวมใส่ธนู'
          : selectedItemId === 'silver_plate_armor' ||
              selectedItemId === 'knight_helm' ||
              selectedItemId === 'knight_gauntlets' ||
              selectedItemId === 'knight_greaves'
            ? armorEquipped
              ? 'ถอดชุดเกราะ'
              : 'สวมใส่ชุดเกราะ'
            : selectedItemId === 'beast_trophy'
              ? 'ไปร้านค้าเพื่อขาย'
              : selectedItemId === 'mana_shard' || selectedItemId === 'boss_core'
                ? 'ดูดซับรับ EXP'
                : 'ใช้ฟื้นพลังทันที';

    const resolvedSelectedName = useMemo(() => {
      const pieceMap: Partial<Record<BagItemId, SetPieceKey>> = {
        knight_helm: 'helm',
        silver_plate_armor: 'armor',
        knight_gauntlets: 'arms',
        knight_greaves: 'boots',
        lion_ring: 'ring',
        aether_pendant: 'neck',
        knight_sword_set: 'sword',
        celestial_bow: 'bow',
      };
      const piece = pieceMap[selectedItemId];
      if (piece) {
        return SET_PIECE_NAMES_TH[equippedSet][piece];
      }
      return selectedDef.nameTh;
    }, [selectedItemId, equippedSet, selectedDef.nameTh]);

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-2 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="หน้าต่างกระเป๋าและอุปกรณ์อัศวิน"
      >
        {/* Proportioned cleanly for both portrait and short landscape viewports (no clipping/overlap) */}
        <div
          className="relative aspect-[2544/1473] w-[min(94vw,146dvh)] max-w-[1000px] select-none drop-shadow-[0_22px_48px_rgba(0,0,0,0.95)]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <img
            src="/ui/bag-window.webp"
            alt=""
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />

          {/* Top-Right Ornate Bronze Close Rosette (X) */}
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างกระเป๋า"
            className="tactile-hud-btn absolute left-[91.8%] top-[9.5%] h-[11.2%] w-[6.5%] rounded-full transition-colors hover:bg-amber-300/20 hover:ring-2 hover:ring-amber-300/65 focus-visible:outline-2 focus-visible:outline-amber-300"
          />

          {/* Left Panel Top: Compact Knight Combat + Active Armor Set Summary */}
          <div className="pointer-events-none absolute left-[7.2%] top-[16.4%] flex w-[40.5%] items-center justify-between gap-1.5 rounded border border-amber-500/25 bg-stone-950/75 px-2 py-0.5 text-[clamp(8px,1.08vw,11.5px)] font-bold text-amber-100">
            <span className="flex items-center gap-1 whitespace-nowrap text-amber-300">
              <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Lv.{playerLevel}</span>
              <span
                className="hidden min-[540px]:inline text-[clamp(7.5px,0.95vw,10.5px)]"
                style={{ color: activeSetDef.accentColor }}
              >
                · {activeSetDef.shortName}
              </span>
              {isDivine && <Sparkles className="h-3 w-3 text-sky-300" aria-hidden="true" />}
            </span>
            <span className="whitespace-nowrap tabular-nums text-emerald-200">
              HP {playerHp}/{playerMaxHp}
            </span>
            <span className="whitespace-nowrap tabular-nums text-amber-200">
              ATK {playerAtk} · DEF {playerDef}
            </span>
          </div>

          {/* Left Panel: 7 Drawn Equipment Slots */}
          {EQUIP_SLOTS.map((slot) => {
            const itemId = slot.getItemId(weaponMode);
            const pieceKey = slot.getPieceKey(weaponMode);
            const pieceName = SET_PIECE_NAMES_TH[equippedSet][pieceKey];
            const equipped = slot.isEquipped(armorEquipped);
            const selected = selectedItemId === itemId;

            return (
              <button
                key={slot.slotId}
                type="button"
                onClick={() => {
                  setSelectedItemId(itemId);
                  if (slot.slotId === 'weapon') {
                    const nextMode: WeaponMode = weaponMode === 'sword' ? 'bow' : 'sword';
                    onWeaponModeChange(nextMode);
                    const nextPieceName =
                      SET_PIECE_NAMES_TH[equippedSet][nextMode === 'bow' ? 'bow' : 'sword'];
                    triggerActionFeedback(`สลับเป็น ${nextPieceName} แล้ว`);
                  } else if (slot.slotId === 'armor') {
                    onToggleArmor();
                    triggerActionFeedback(
                      armorEquipped
                        ? `ถอด ${activeSetDef.nameTh} ชั่วคราว`
                        : `สวมใส่ ${activeSetDef.nameTh} แล้ว`,
                    );
                  }
                }}
                aria-label={`${pieceName} (${equipped ? 'สวมใส่อยู่' : 'ถอดออก'})`}
                className={`tactile-hud-btn absolute flex h-[11.0%] w-[6.4%] items-center justify-center rounded-sm p-[0.55%] transition-all ${
                  selected
                    ? 'bg-amber-400/20 ring-2 ring-amber-300'
                    : equipped
                      ? 'bg-amber-950/55 hover:bg-amber-400/15'
                      : 'bg-stone-950/75 opacity-60 grayscale hover:opacity-90'
                }`}
                style={{ left: slot.leftPct, top: slot.topPct }}
              >
                <BagItemIcon
                  itemId={itemId}
                  equippedSet={equippedSet}
                  className="h-full w-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                />
                {slot.slotId === 'weapon' && (
                  <span className="pointer-events-none absolute -bottom-0.5 right-0 rounded bg-stone-950/95 px-1 text-[clamp(6.5px,0.78vw,9px)] font-extrabold text-sky-300 ring-1 ring-sky-400/50">
                    {weaponMode === 'bow' ? 'ธนู' : 'ดาบ'}
                  </span>
                )}
              </button>
            );
          })}

          {/* Left Panel Bottom Margin: Selected Item Inspector & Use / Equip Action */}
          <div className="absolute left-[6.4%] top-[81.6%] flex h-[11.8%] w-[41.8%] items-center justify-between gap-2 rounded-md border border-amber-500/45 bg-stone-950/92 px-2.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,220,140,0.18)]">
            <div className="flex min-w-0 items-center gap-2">
              <div className="h-[clamp(22px,3.2vw,38px)] w-[clamp(22px,3.2vw,38px)] shrink-0 rounded border border-amber-400/45 bg-stone-900 p-0.5">
                <BagItemIcon itemId={selectedItemId} equippedSet={equippedSet} />
              </div>
              <div className="min-w-0">
                <div className={`truncate text-[clamp(9px,1.15vw,12.5px)] font-extrabold ${rarityTextClass}`}>
                  {resolvedSelectedName}
                  {(selectedDef.category !== 'equipment' || selectedSetTier) && (
                    <span className="ml-1.5 text-[clamp(8px,0.98vw,10.5px)] tabular-nums text-amber-200/85">
                      (x{ownedCount})
                    </span>
                  )}
                </div>
                <div className="truncate text-[clamp(7.5px,0.92vw,10.5px)] text-amber-100/80">
                  {actionHint ?? selectedDef.shortEffect}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={!canUseSelected}
              onClick={() => handlePrimaryAction(selectedItemId)}
              className="knight-btn inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-amber-300/80 bg-gradient-to-b from-amber-700 to-amber-950 px-2.5 py-1 text-[clamp(8px,1.02vw,11.5px)] font-extrabold text-amber-100 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isLevelLockedSet ? (
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <Swords className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <span>{primaryButtonLabel}</span>
            </button>
          </div>

          {/* Right Panel: 35-Slot (7 columns x 5 rows) Inventory Grid */}
          {Array.from({ length: 35 }, (_, idx) => {
            const row = Math.floor(idx / 7);
            const col = idx % 7;
            const entry = entryBySlot.get(idx);
            const isSelected = entry ? selectedItemId === entry.itemId : false;
            const entryDef = entry ? BAG_ITEM_DEFS[entry.itemId] : null;
            const entrySetReq = entryDef?.setTier ? ARMOR_SET_DEFS[entryDef.setTier].requiredLevel : 0;
            const entryLocked = entrySetReq > 0 && playerLevel < entrySetReq;

            return (
              <button
                key={idx}
                type="button"
                disabled={!entry}
                onClick={() => {
                  if (!entry) return;
                  if (
                    selectedItemId === entry.itemId &&
                    (entry.itemId === 'hp_potion' ||
                      entry.itemId === 'divine_elixir' ||
                      entry.itemId === 'set_starter' ||
                      entry.itemId === 'set_kings1' ||
                      entry.itemId === 'set_kings2')
                  ) {
                    handlePrimaryAction(entry.itemId);
                  } else {
                    setSelectedItemId(entry.itemId);
                    if (entryLocked) {
                      triggerActionFeedback(`ชุดนี้กำหนดเลเวล ${entrySetReq}+ (ปัจจุบัน Lv.${playerLevel})`);
                    }
                  }
                }}
                aria-label={entry ? `${BAG_ITEM_DEFS[entry.itemId].nameTh} จำนวน ${entry.count}` : `ช่องเก็บของว่าง ${idx + 1}`}
                className={`tactile-hud-btn absolute flex h-[7.26%] w-[4.17%] items-center justify-center rounded-[2px] p-[0.3%] transition-all ${
                  entry
                    ? isSelected
                      ? 'bg-amber-300/20 ring-2 ring-amber-300'
                      : entryLocked
                        ? 'opacity-65 hover:bg-rose-400/15'
                        : 'hover:bg-amber-300/12'
                    : 'cursor-default opacity-0'
                }`}
                style={{ left: BAG_COL_LEFT_PCT[col], top: BAG_ROW_TOP_PCT[row] }}
              >
                {entry && (
                  <>
                    <BagItemIcon
                      itemId={entry.itemId}
                      equippedSet={equippedSet}
                      className="h-full w-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]"
                    />
                    {entry.count > 1 && (
                      <span className="font-display pointer-events-none absolute -bottom-0.5 right-0 rounded bg-stone-950/90 px-0.5 text-[clamp(7px,0.85vw,10px)] font-extrabold leading-tight tabular-nums text-amber-100">
                        {entry.count}
                      </span>
                    )}
                    {entry.equipped && (
                      <span className="pointer-events-none absolute left-0 top-0 rounded-br bg-emerald-950/95 px-1 text-[clamp(6px,0.7vw,8.5px)] font-extrabold text-emerald-300">
                        ใช้
                      </span>
                    )}
                    {entryLocked && (
                      <span className="pointer-events-none absolute left-0 top-0 rounded-br bg-rose-950/95 px-0.5 text-[clamp(5.5px,0.65vw,8px)] font-extrabold text-rose-200">
                        Lv.{entrySetReq}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}

          {/* Bottom-Right Gold Coin Bar Display */}
          <div className="pointer-events-none absolute left-[68.1%] top-[82.7%] flex h-[4.4%] w-[10.8%] items-center justify-end pr-2">
            <span className="font-display truncate text-[clamp(9px,1.2vw,13.5px)] font-extrabold tabular-nums text-amber-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              {inventory.gold.toLocaleString()}
            </span>
          </div>
        </div>
      </div>
    );
  },
);
