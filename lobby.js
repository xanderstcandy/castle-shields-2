const HOUR_MS = 60 * 60 * 1000;
const DAILY_UNLOCK_MS = 22 * HOUR_MS;
const DAILY_EXPIRE_MS = 26 * HOUR_MS;
const DAILY_DAYS = 7;

function createDefaultProfile() {
  return {
    gold: 0,
    daily: { day: 1, lastClaimAt: null },
    tutorialDone: false,
    highestUnlockedLevel: 1,
    selectedLevel: 1,
    clearedLevels: [],
    abilities: {},
    slots: 1,
    equipped: [],
    fortStylesOwned: ["classic"],
    fortStyle: "classic",
    legendaryDeal: false
  };
}

function clampInt(value, min, max, fallback) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function normalizeProfile(raw) {
  const profile = createDefaultProfile();
  if (!raw || typeof raw !== "object") return profile;

  profile.gold = clampInt(raw.gold, 0, Number.MAX_SAFE_INTEGER, 0);
  profile.daily = {
    day: clampInt(raw.daily?.day, 1, DAILY_DAYS, 1),
    lastClaimAt: Number.isFinite(raw.daily?.lastClaimAt) ? raw.daily.lastClaimAt : null
  };
  profile.tutorialDone = Boolean(raw.tutorialDone);
  profile.highestUnlockedLevel = clampInt(raw.highestUnlockedLevel, 1, LEVEL_COUNT, 1);
  profile.selectedLevel = clampInt(raw.selectedLevel, 1, LEVEL_COUNT, profile.highestUnlockedLevel);
  profile.clearedLevels = Array.isArray(raw.clearedLevels)
    ? [...new Set(raw.clearedLevels.map(Number).filter((level) => Number.isInteger(level) && level >= 1 && level <= LEVEL_COUNT))]
    : [];

  if (raw.abilities && typeof raw.abilities === "object") {
    for (const [abilityId, progress] of Object.entries(raw.abilities)) {
      if (!getAbilityDef(abilityId)) continue;
      profile.abilities[abilityId] = {
        powerLevel: clampInt(progress?.powerLevel, 0, ABILITY_MAX_UPGRADE, 0),
        durationLevel: clampInt(progress?.durationLevel, 0, ABILITY_MAX_UPGRADE, 0)
      };
    }
  }

  profile.slots = clampInt(raw.slots, 1, ABILITY_MAX_SLOTS, 1);
  profile.equipped = Array.isArray(raw.equipped)
    ? [...new Set(raw.equipped)].filter((abilityId) => profile.abilities[abilityId]).slice(0, profile.slots)
    : [];

  const ownedStyles = Array.isArray(raw.fortStylesOwned) ? raw.fortStylesOwned : [];
  profile.fortStylesOwned = FORT_STYLES.filter((style) => style.price === 0 || ownedStyles.includes(style.id)).map((style) => style.id);
  profile.fortStyle = profile.fortStylesOwned.includes(raw.fortStyle) ? raw.fortStyle : "classic";
  profile.legendaryDeal = Boolean(raw.legendaryDeal);
  return applyLobbyProgressRules(profile);
}

function openLobby() {
  state.screen = "lobby";
  state.lobbyTab = "home";
  state.homeView = "main";
  state.abilitiesView = "abilities";
  state.dailyOpen = false;
  state.packReveal = null;
  state.selectedAbility = null;
  state.lobbyNotice = "";
  render();
}

function getDailyReward(day) {
  return day === DAILY_DAYS ? { kind: "pack", packId: "common" } : { kind: "gold", amount: 50 + 10 * (day - 1) };
}

function getDailyStatus(now = Date.now()) {
  const { day, lastClaimAt } = state.profile.daily;
  if (lastClaimAt === null) return { day, claimable: true, deadlineMs: null };

  const elapsed = now - lastClaimAt;
  if (elapsed < DAILY_UNLOCK_MS) return { day, claimable: false, waitMs: DAILY_UNLOCK_MS - elapsed };
  if (elapsed <= DAILY_EXPIRE_MS) return { day, claimable: true, deadlineMs: DAILY_EXPIRE_MS - elapsed };
  return { day: 1, claimable: true, deadlineMs: null, reset: true };
}

function claimDailyReward() {
  const now = Date.now();
  const status = getDailyStatus(now);
  if (!status.claimable) return;

  const reward = getDailyReward(status.day);
  state.profile.daily = status.day === DAILY_DAYS
    ? { day: 1, lastClaimAt: null }
    : { day: status.day + 1, lastClaimAt: now };

  if (reward.kind === "gold") {
    state.profile.gold += reward.amount;
    state.lobbyNotice = `Day ${status.day} reward: +${reward.amount} gold`;
  } else {
    state.dailyOpen = false;
    openPack(reward.packId, { free: true, title: "Day 7 Reward" });
  }
}

function formatDuration(ms) {
  const totalMinutes = Math.max(0, Math.ceil(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function grantAbility(abilityId) {
  const profile = state.profile;
  const owned = profile.abilities[abilityId];

  if (!owned) {
    profile.abilities[abilityId] = { powerLevel: 0, durationLevel: 0 };
    if (profile.equipped.length < profile.slots) profile.equipped.push(abilityId);
    markProfileDirty();
    return { abilityId, result: "new" };
  }

  if (owned.powerLevel < ABILITY_MAX_UPGRADE) {
    owned.powerLevel += 1;
    markProfileDirty();
    return { abilityId, result: "power" };
  }

  const refund = getAbilityUpgradeCost(abilityId, ABILITY_MAX_UPGRADE);
  profile.gold += refund;
  markProfileDirty();
  return { abilityId, result: "refund", refund };
}

function openPack(packId, options = {}) {
  const pack = getPackDef(packId);
  if (!pack) return;

  const profile = state.profile;
  const price = options.deal ? LEGENDARY_DEAL_PRICE : pack.price;
  if (!options.free) {
    if (profile.gold < price) {
      state.lobbyNotice = `You need ${price - profile.gold} more gold for the ${pack.label}.`;
      return;
    }
    profile.gold -= price;
  }
  if (options.deal) profile.legendaryDeal = false;

  const cards = [];
  let dealUnlocked = false;
  for (let i = 0; i < pack.cards; i += 1) {
    const rarity = rollRarity(pack.odds);
    cards.push(grantAbility(rollAbilityOfRarity(rarity)));
    if (pack.dealChance && rarity === "legendary" && Math.random() * pack.odds.legendary < pack.dealChance) {
      dealUnlocked = true;
    }
  }
  if (dealUnlocked) profile.legendaryDeal = true;

  state.packReveal = { title: options.title || pack.label, cards, dealUnlocked };
}

function buyAbilitySlot() {
  const profile = state.profile;
  if (profile.slots >= ABILITY_MAX_SLOTS) return;
  if (profile.gold < ABILITY_SLOT_COST) {
    state.lobbyNotice = `A new slot costs ${ABILITY_SLOT_COST} gold.`;
    return;
  }
  profile.gold -= ABILITY_SLOT_COST;
  profile.slots += 1;
}

function toggleEquipAbility(abilityId) {
  const profile = state.profile;
  if (!profile.abilities[abilityId]) return;

  if (profile.equipped.includes(abilityId)) {
    profile.equipped = profile.equipped.filter((entry) => entry !== abilityId);
    return;
  }
  if (profile.equipped.length >= profile.slots) {
    state.lobbyNotice = "All slots are full. Unequip an ability or buy another slot.";
    return;
  }
  profile.equipped.push(abilityId);
}

function upgradeAbility(abilityId, track) {
  const progress = state.profile.abilities[abilityId];
  if (!progress) return;

  const key = track === "duration" ? "durationLevel" : "powerLevel";
  if (progress[key] >= ABILITY_MAX_UPGRADE) return;

  const cost = getAbilityUpgradeCost(abilityId, progress[key]);
  if (state.profile.gold < cost) {
    state.lobbyNotice = `You need ${cost - state.profile.gold} more gold for that upgrade.`;
    return;
  }
  state.profile.gold -= cost;
  progress[key] += 1;
}

function buyFortStyle(styleId) {
  const style = getFortStyleDef(styleId);
  const profile = state.profile;
  if (profile.fortStylesOwned.includes(style.id)) return;
  if (profile.gold < style.price) {
    state.lobbyNotice = `You need ${style.price - profile.gold} more gold for ${style.label}.`;
    return;
  }
  profile.gold -= style.price;
  profile.fortStylesOwned.push(style.id);
  profile.fortStyle = style.id;
}

function selectFortStyle(styleId) {
  if (state.profile.fortStylesOwned.includes(styleId)) state.profile.fortStyle = styleId;
}

function getShowcaseTentLevel() {
  return Math.min(10, 1 + Math.floor(state.profile.clearedLevels.length / 10));
}

function getFortDims(level) {
  if (level >= 6) return { w: 270, h: 300 };
  if (level >= 4) return { w: 110, h: 290 };
  if (level === 3) return { w: 128, h: 230 };
  if (level === 2) return { w: 122, h: 190 };
  return { w: 118, h: 150 };
}

function fortStyleOrnaments(styleId, level) {
  const { w, h } = getFortDims(level);
  const side = (x, art) => `<g transform="translate(${x} 0)">${art}</g>`;
  const pair = (art) => `${side(-w, art)}${side(w, art)}`;

  if (styleId === "stone") {
    const pillar = `
      <rect class="orn-stone" x="-18" y="-120" width="36" height="122" rx="2"/>
      <rect class="orn-stone-dark" x="-18" y="-120" width="8" height="122"/>
      <path class="orn-stone-line" d="M -18 -90 h 36 M -18 -60 h 36 M -18 -30 h 36 M 0 -120 v 30 M -8 -90 v 30 M 8 -60 v 30 M 0 -30 v 30"/>
      <path class="orn-stone" d="M -24 -120 h 48 v -10 h -9 v 8 h -10 v -8 h -10 v 8 h -10 v -8 h -9 Z"/>
      <rect class="orn-iron" x="-19" y="-76" width="38" height="5"/>
    `;
    return `
      <g class="fort-ornaments fort-ornaments-stone">
        <ellipse class="orn-flagstone" cx="0" cy="8" rx="${w + 40}" ry="22"/>
        ${pair(pillar)}
        <path class="orn-stone" d="M ${-w + 18} -24 h ${w - 50} v 26 h ${-(w - 50)} Z M 32 -24 h ${w - 50} v 26 h ${-(w - 50)} Z"/>
        <path class="orn-stone-line" d="M ${-w + 18} -11 h ${w - 50} M 32 -11 h ${w - 50}"/>
      </g>
    `;
  }

  if (styleId === "frost") {
    const spire = `
      <polygon class="orn-ice" points="0,-170 16,-40 0,4 -16,-40"/>
      <polygon class="orn-ice-light" points="0,-170 6,-40 0,4"/>
      <polygon class="orn-ice" points="-22,-96 -12,-30 -22,2 -32,-30"/>
      <polygon class="orn-ice" points="22,-80 31,-24 22,2 13,-24"/>
    `;
    return `
      <g class="fort-ornaments fort-ornaments-frost">
        <ellipse class="orn-snow" cx="0" cy="6" rx="${w + 50}" ry="20"/>
        ${pair(spire)}
        <path class="orn-snow" d="M ${-w * 0.55} ${-h + 18} q ${w * 0.55} -34 ${w * 1.1} 0 q -12 14 -28 6 q -14 12 -30 2 q -18 12 -34 0 q -16 10 -30 -2 Z"/>
        ${Array.from({ length: 6 }, (_, index) => {
          const x = -w * 0.5 + index * (w / 5);
          return `<polygon class="orn-icicle" points="${x - 4},${-h + 26} ${x + 4},${-h + 26} ${x},${-h + 46}"/>`;
        }).join("")}
        <circle class="orn-frost-glow" cx="0" cy="${-h}" r="20"/>
      </g>
    `;
  }

  if (styleId === "desert") {
    const minaret = `
      <rect class="orn-sand" x="-14" y="-150" width="28" height="152"/>
      <rect class="orn-sand-dark" x="6" y="-150" width="8" height="152"/>
      <rect class="orn-sand-trim" x="-18" y="-108" width="36" height="8"/>
      <path class="orn-dome" d="M -20 -150 q 0 -30 20 -42 q 20 12 20 42 Z"/>
      <rect class="orn-gold" x="-1.5" y="-206" width="3" height="16"/>
      <circle class="orn-gold" cx="0" cy="-208" r="4"/>
      <path class="orn-arch" d="M -7 -60 v -18 a 7 7 0 0 1 14 0 v 18 Z"/>
    `;
    return `
      <g class="fort-ornaments fort-ornaments-desert">
        <path class="orn-dune" d="M ${-w - 70} 10 q ${w * 0.5} -30 ${w} -6 q ${w * 0.6} -24 ${w + 140} 2 v 10 H ${-w - 70} Z"/>
        ${pair(minaret)}
        <path class="orn-dome" d="M -40 ${-h + 10} q 0 -48 40 -66 q 40 18 40 66 Z"/>
        <rect class="orn-gold" x="-2" y="${-h - 76}" width="4" height="22"/>
        <path class="orn-gold" d="M 0 ${-h - 92} a 9 9 0 1 0 6 16 a 7 7 0 1 1 -6 -16 Z"/>
      </g>
    `;
  }

  if (styleId === "shadow") {
    const obelisk = `
      <polygon class="orn-obsidian" points="-16,2 16,2 10,-150 0,-176 -10,-150"/>
      <polygon class="orn-obsidian-light" points="0,-176 10,-150 16,2 4,2"/>
      <path class="orn-rune" d="M -4 -120 l 8 10 -8 10 8 10 M -4 -70 h 8 M 0 -76 v 12"/>
      <ellipse class="orn-violet-flame" cx="0" cy="-188" rx="9" ry="16"/>
      <ellipse class="orn-violet-core" cx="0" cy="-184" rx="4" ry="8"/>
    `;
    return `
      <g class="fort-ornaments fort-ornaments-shadow">
        <ellipse class="orn-shadow-pool" cx="0" cy="6" rx="${w + 40}" ry="22"/>
        ${pair(obelisk)}
        ${Array.from({ length: 9 }, (_, index) => {
          const x = -w * 0.8 + index * (w * 1.6 / 8);
          return `<polygon class="orn-spike" points="${x - 6},6 ${x + 6},6 ${x},-26"/>`;
        }).join("")}
        <path class="orn-spike" d="M -34 ${-h + 8} l 8 -34 8 22 10 -36 8 36 10 -22 8 34 Z"/>
      </g>
    `;
  }

  if (styleId === "golden") {
    const pillar = `
      <rect class="orn-marble" x="-13" y="-130" width="26" height="132"/>
      <path class="orn-marble-line" d="M -6 -128 v 128 M 6 -128 v 128"/>
      <rect class="orn-gold" x="-19" y="-138" width="38" height="10" rx="2"/>
      <rect class="orn-gold" x="-19" y="-4" width="38" height="8" rx="2"/>
      <path class="orn-gold" d="M -16 -138 q 16 -26 32 0 Z"/>
      <rect class="orn-gold" x="-1.5" y="-176" width="3" height="40"/>
      <path class="orn-royal-banner" d="M 1.5 -174 h 26 l -7 9 7 9 h -26 Z"/>
    `;
    return `
      <g class="fort-ornaments fort-ornaments-golden">
        <path class="orn-marble" d="M ${-w - 30} 10 h ${w * 2 + 60} l -14 -10 h ${-(w * 2 + 32)} Z"/>
        <rect class="orn-royal-carpet" x="-18" y="-4" width="36" height="16"/>
        ${pair(pillar)}
        <path class="orn-gold" d="M -24 ${-h + 4} l 6 -22 10 14 8 -24 8 24 10 -14 6 22 Z"/>
        <circle class="orn-gem" cx="0" cy="${-h - 14}" r="4"/>
        <circle class="orn-gold-glow" cx="0" cy="${-h - 10}" r="26"/>
      </g>
    `;
  }

  return "";
}

function fortWallOrnaments(styleId, wallLevel) {
  const top = wallLevel >= 3 ? -86 : wallLevel === 2 ? -60 : -54;
  const posts = (art) => `<g transform="translate(-80 0)">${art}</g><g transform="translate(80 0)">${art}</g>`;

  if (styleId === "stone") {
    return `<g class="fort-ornaments">${posts(`<rect class="orn-stone" x="-9" y="${top - 6}" width="18" height="${-top + 8}"/><path class="orn-stone" d="M -12 ${top - 6} h 24 v -8 h -6 v 5 h -5 v -5 h -2 v 5 h -5 v -5 h -6 Z"/>`)}</g>`;
  }
  if (styleId === "frost") {
    return `<g class="fort-ornaments"><path class="orn-snow" d="M -88 ${top + 2} q 88 -16 176 0 q -10 8 -22 2 q -20 8 -44 0 q -22 8 -44 0 q -22 8 -44 0 q -12 6 -22 -2 Z"/>${posts(`<polygon class="orn-ice" points="0,${top - 40} 8,${top + 10} 0,${top + 24} -8,${top + 10}"/>`)}</g>`;
  }
  if (styleId === "desert") {
    return `<g class="fort-ornaments">${posts(`<rect class="orn-sand" x="-9" y="${top - 10}" width="18" height="${-top + 12}"/><path class="orn-dome" d="M -11 ${top - 10} q 0 -16 11 -22 q 11 6 11 22 Z"/>`)}</g>`;
  }
  if (styleId === "shadow") {
    return `<g class="fort-ornaments">${Array.from({ length: 7 }, (_, index) => {
      const x = -72 + index * 24;
      return `<polygon class="orn-spike" points="${x - 5},${top + 4} ${x + 5},${top + 4} ${x},${top - 18}"/>`;
    }).join("")}${posts(`<ellipse class="orn-violet-flame" cx="0" cy="${top - 14}" rx="6" ry="11"/>`)}</g>`;
  }
  if (styleId === "golden") {
    return `<g class="fort-ornaments">${posts(`<rect class="orn-gold" x="-2" y="${top - 30}" width="4" height="34"/><circle class="orn-gold" cx="0" cy="${top - 32}" r="5"/><path class="orn-royal-banner" d="M 2 ${top - 28} h 18 l -5 7 5 7 h -18 Z"/>`)}</g>`;
  }
  return "";
}

function abilityIconSvg(abilityId) {
  const def = getAbilityDef(abilityId);
  const effect = def.effects[0];
  let art;

  if (effect.type === "freeze") {
    art = `<path d="M 0 -14 V 14 M -12 -7 L 12 7 M -12 7 L 12 -7 M -4 -11 L 0 -7 L 4 -11 M -4 11 L 0 7 L 4 11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`;
  } else if (effect.type === "slow") {
    art = `<path d="M -9 -13 H 9 M -9 13 H 9 M -7 -13 Q -7 -3 0 0 Q 7 3 7 13 M 7 -13 Q 7 -3 0 0 Q -7 3 -7 13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M -4 10 h 8 l -4 -5 Z" fill="currentColor"/>`;
  } else if (effect.type === "burn") {
    art = `<path d="M 0 -14 C 6 -6 11 -2 9 6 C 7 12 -7 12 -9 6 C -10 0 -5 -3 -4 -8 C -2 -4 0 -3 1 -1 C 3 -5 2 -9 0 -14 Z" fill="currentColor"/>`;
  } else if (effect.type === "damage" && effect.target === "nearest") {
    art = `<path d="M 3 -14 L -8 2 H -1 L -4 14 L 8 -3 H 1 Z" fill="currentColor"/>`;
  } else if (effect.type === "damage") {
    art = `<path d="M 0 -14 L 3 -5 L 12 -8 L 6 0 L 13 6 L 4 5 L 2 14 L -2 6 L -11 9 L -6 1 L -13 -5 L -4 -5 Z" fill="currentColor"/>`;
  } else if (effect.type === "knockback") {
    art = `<path d="M -13 -7 H 5 a 5 5 0 1 0 -5 -5 M -13 1 H 9 a 5 5 0 1 1 -5 5 M -10 9 H 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`;
  } else if (effect.type === "healTent") {
    art = `<path d="M -4 -12 H 4 V -4 H 12 V 4 H 4 V 12 H -4 V 4 H -12 V -4 H -4 Z" fill="currentColor"/>`;
  } else if (effect.type === "shieldTent") {
    art = `<path d="M 0 -13 L 11 -8 V 0 C 11 7 6 11 0 14 C -6 11 -11 7 -11 0 V -8 Z" fill="currentColor"/><path d="M 0 -8 V 9" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>`;
  } else if (effect.type === "crossbowHaste") {
    art = `<path d="M -10 10 L 9 -9 M 9 -9 L 2 -9 M 9 -9 L 9 -2 M -12 0 h 6 M -8 6 h 5 M -4 -6 h 4" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`;
  } else if (effect.type === "crossbowHoming") {
    art = `<path d="M -11 9 L 8 -10 M 8 -10 L 2 -10 M 8 -10 L 8 -4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M -6 5 Q 8 -9 14 -4 Q 6 0 10 9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="-2" r="2.5" fill="currentColor"/>`;
  } else if (effect.type === "coins" || effect.type === "coinBoost") {
    art = `<circle cx="0" cy="0" r="11" fill="currentColor"/><path d="M 0 -6 V 6 M -3.5 -3 H 3.5 M -3.5 3 H 3.5" stroke="rgba(0,0,0,0.4)" stroke-width="2" stroke-linecap="round"/>`;
  } else {
    art = `<path d="M -11 4 C -11 -8 -6 -13 0 -13 C 6 -13 11 -8 11 4 L 8 12 H 3 V 2 H -3 V 12 H -8 Z" fill="currentColor"/><path d="M -11 -2 H 11" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>`;
  }

  return `<svg class="ability-icon" viewBox="-17 -17 34 34" aria-hidden="true">${art}</svg>`;
}

function goldPill() {
  return `
    <div class="lobby-gold" aria-label="Lobby gold">
      <img src="coin.png" alt="" width="26" height="26">
      <span>${state.profile.gold}</span>
    </div>
  `;
}

function calendarIcon() {
  return `
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect x="4" y="7" width="24" height="21" rx="3" fill="#f8fafc"/>
      <rect x="4" y="7" width="24" height="7" rx="3" fill="#ef4444"/>
      <rect x="9" y="3" width="3" height="8" rx="1.5" fill="#475569"/>
      <rect x="20" y="3" width="3" height="8" rx="1.5" fill="#475569"/>
      <path d="M 9 19 h 3 M 15 19 h 3 M 21 19 h 2 M 9 24 h 3 M 15 24 h 3" stroke="#64748b" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `;
}

function lobbyLockIcon() {
  return `<svg class="lock-icon" viewBox="0 0 20 20" aria-hidden="true"><rect x="4" y="9" width="12" height="9" rx="2" fill="currentColor"/><path d="M 6.5 9 V 6.5 a 3.5 3.5 0 0 1 7 0 V 9" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
}

function fortShowcaseSvg(level, styleId, className) {
  const viewBox = level >= 6 ? "-360 -390 720 440" : "-210 -340 420 390";
  return `
    <svg class="${className} fort-style-${styleId}" viewBox="${viewBox}" aria-hidden="true">
      <ellipse cx="0" cy="12" rx="${level >= 6 ? 330 : 190}" ry="30" fill="rgba(34, 85, 34, 0.55)"/>
      ${renderStyledHomeSvg(level, styleId)}
    </svg>
  `;
}

function renderLobbyHome() {
  if (state.homeView === "levels") return renderLevelSelect();

  const profile = state.profile;
  const style = getFortStyleDef(profile.fortStyle);
  return `
    <section class="lobby-home">
      <div class="lobby-showcase">
        ${fortShowcaseSvg(getShowcaseTentLevel(), profile.fortStyle, "lobby-tent")}
        <p class="lobby-showcase-label">${style.label} · ${profile.clearedLevels.length}/${LEVEL_COUNT} levels cleared</p>
      </div>
      <button class="lobby-play" type="button" data-action="lobby-play">Play</button>
      ${profile.tutorialDone ? "" : `<p class="lobby-hint">Your first battle is the tutorial on level 1.</p>`}
    </section>
  `;
}

function renderLevelSelect() {
  const profile = state.profile;
  const tiles = Array.from({ length: LEVEL_COUNT }, (_, index) => {
    const level = index + 1;
    const locked = level > profile.highestUnlockedLevel;
    const cleared = profile.clearedLevels.includes(level);
    const reward = cleared ? Math.floor(getLevelReward(level) / 2) : getLevelReward(level);
    return `
      <button
        class="level-tile${locked ? " is-locked" : ""}${cleared ? " is-cleared" : ""}"
        type="button"
        data-action="start-level"
        data-level="${level}"
        ${locked ? "disabled" : ""}
        aria-label="Level ${level}${locked ? " locked" : ""}"
        style="--heat: ${(level - 1) / (LEVEL_COUNT - 1)}"
      >
        <span class="level-tile-number">${locked ? lobbyLockIcon() : level}</span>
        <span class="level-tile-meta">${locked ? "Locked" : `${getWavesToWin(level)} waves · ${reward}g`}</span>
        ${cleared ? `<span class="level-tile-check" aria-hidden="true">✓</span>` : ""}
      </button>
    `;
  }).join("");

  return `
    <section class="level-select">
      <div class="lobby-section-head">
        <button class="lobby-back" type="button" data-action="levels-back">Back</button>
        <h2>Choose Difficulty</h2>
        <span class="lobby-section-sub">Higher levels are harder and pay more</span>
      </div>
      <div class="level-grid">${tiles}</div>
    </section>
  `;
}

function renderAbilityCard(abilityId) {
  const def = getAbilityDef(abilityId);
  const progress = state.profile.abilities[abilityId];
  const equipped = state.profile.equipped.includes(abilityId);

  if (!progress) {
    return `
      <div class="ability-card rarity-${def.rarity} is-unowned" aria-label="${def.name} not owned">
        <span class="ability-card-icon">${abilityIconSvg(abilityId)}</span>
        <span class="ability-card-name">${def.name}</span>
        <span class="ability-card-meta">${RARITIES[def.rarity].label}</span>
      </div>
    `;
  }

  return `
    <button class="ability-card rarity-${def.rarity}${equipped ? " is-equipped" : ""}" type="button" data-action="select-ability" data-ability-id="${abilityId}">
      <span class="ability-card-icon">${abilityIconSvg(abilityId)}</span>
      <span class="ability-card-name">${def.name}</span>
      <span class="ability-card-meta">P${progress.powerLevel} · D${progress.durationLevel}</span>
      ${equipped ? `<span class="ability-card-badge">Equipped</span>` : ""}
    </button>
  `;
}

function renderAbilitiesTab() {
  const profile = state.profile;
  const fortView = state.abilitiesView === "fort";

  const head = `
    <div class="lobby-section-head">
      <h2>${fortView ? "Fort Style" : "Ability Selection"}</h2>
      <button class="lobby-toggle-view" type="button" data-action="toggle-fort-view">${fortView ? "Ability Selection" : "Fort Style"}</button>
    </div>
  `;

  if (fortView) {
    const level = getShowcaseTentLevel();
    const cards = FORT_STYLES.map((style) => {
      const owned = profile.fortStylesOwned.includes(style.id);
      const selected = profile.fortStyle === style.id;
      const action = selected
        ? `<span class="fort-card-state">Selected</span>`
        : owned
          ? `<button class="lobby-small-button" type="button" data-action="select-fort-style" data-style-id="${style.id}">Use</button>`
          : `<button class="lobby-small-button is-buy${profile.gold < style.price ? " is-broke" : ""}" type="button" data-action="buy-fort-style" data-style-id="${style.id}">${style.price} gold</button>`;
      return `
        <div class="fort-card${selected ? " is-selected" : ""}">
          ${fortShowcaseSvg(level, style.id, "fort-card-art")}
          <h3>${style.label}</h3>
          <p>${style.blurb}</p>
          ${action}
        </div>
      `;
    }).join("");
    return `<section class="abilities-tab">${head}<div class="fort-grid">${cards}</div></section>`;
  }

  const slots = Array.from({ length: ABILITY_MAX_SLOTS }, (_, index) => {
    if (index < profile.slots) {
      const abilityId = profile.equipped[index];
      if (!abilityId) return `<div class="ability-slot is-empty">Empty</div>`;
      const def = getAbilityDef(abilityId);
      return `
        <button class="ability-slot rarity-${def.rarity}" type="button" data-action="select-ability" data-ability-id="${abilityId}">
          <span class="ability-card-icon">${abilityIconSvg(abilityId)}</span>
          <span>${def.name}</span>
        </button>
      `;
    }
    if (index === profile.slots) {
      return `
        <button class="ability-slot is-buyable${profile.gold < ABILITY_SLOT_COST ? " is-broke" : ""}" type="button" data-action="buy-slot">
          <span class="ability-slot-plus">+</span>
          <span>${ABILITY_SLOT_COST} gold</span>
        </button>
      `;
    }
    return `<div class="ability-slot is-locked">${lobbyLockIcon()}</div>`;
  }).join("");

  const ownedCount = Object.keys(profile.abilities).length;
  const sorted = [...ABILITIES].sort((a, b) => {
    const ownedDiff = Number(Boolean(profile.abilities[b.id])) - Number(Boolean(profile.abilities[a.id]));
    return ownedDiff || RARITIES[a.rarity].order - RARITIES[b.rarity].order;
  });

  return `
    <section class="abilities-tab">
      ${head}
      <div class="ability-slots">${slots}</div>
      <p class="lobby-section-sub">Collection ${ownedCount}/${ABILITIES.length} · Tap an ability to equip or upgrade it</p>
      <div class="ability-grid">${sorted.map((entry) => renderAbilityCard(entry.id)).join("")}</div>
    </section>
  `;
}

function renderOddsLine(odds) {
  return RARITY_ORDER.filter((rarity) => odds[rarity])
    .map((rarity) => `<span class="odds-chip rarity-${rarity}">${odds[rarity]}% ${RARITIES[rarity].label}</span>`)
    .join("");
}

function renderShopTab() {
  const profile = state.profile;
  const deal = profile.legendaryDeal
    ? `
      <div class="pack-card is-deal rarity-legendary">
        <span class="pack-card-ribbon">Limited Deal</span>
        <h3>Legendary Pack</h3>
        <p>One legendary ability for a fraction of the price.</p>
        <div class="pack-odds">${renderOddsLine(getPackDef("legendary").odds)}</div>
        <button class="lobby-small-button is-buy${profile.gold < LEGENDARY_DEAL_PRICE ? " is-broke" : ""}" type="button" data-action="buy-legendary-deal">${LEGENDARY_DEAL_PRICE} gold</button>
      </div>
    `
    : "";

  const packs = PACKS.map((pack) => {
    const topRarity = RARITY_ORDER.reduce((best, rarity) => ((pack.odds[rarity] || 0) > (pack.odds[best] || 0) ? rarity : best), "common");
    return `
      <div class="pack-card rarity-${topRarity}">
        <span class="pack-card-count">${pack.cards}x</span>
        <h3>${pack.label}</h3>
        <p>${pack.blurb}</p>
        <div class="pack-odds">${renderOddsLine(pack.odds)}</div>
        ${pack.dealChance ? `<p class="pack-note">${pack.dealChance}% chance to unlock a ${LEGENDARY_DEAL_PRICE} gold Legendary Pack deal</p>` : ""}
        <button class="lobby-small-button is-buy${profile.gold < pack.price ? " is-broke" : ""}" type="button" data-action="buy-pack" data-pack-id="${pack.id}">${pack.price} gold</button>
      </div>
    `;
  }).join("");

  return `
    <section class="shop-tab">
      <div class="lobby-section-head">
        <h2>Shop</h2>
        <span class="lobby-section-sub">Duplicates give a free Power upgrade</span>
      </div>
      <div class="pack-grid">${deal}${packs}</div>
    </section>
  `;
}

function renderDailyPanel() {
  if (!state.dailyOpen) return "";

  const status = getDailyStatus();
  const tiles = Array.from({ length: DAILY_DAYS }, (_, index) => {
    const day = index + 1;
    const reward = getDailyReward(day);
    const claimed = day < status.day;
    const current = day === status.day;
    return `
      <div class="daily-tile${claimed ? " is-claimed" : ""}${current ? " is-current" : ""}${day === DAILY_DAYS ? " is-final" : ""}">
        <span class="daily-day">Day ${day}</span>
        ${reward.kind === "gold"
          ? `<img src="coin.png" alt="" width="34" height="34"><span class="daily-amount">${reward.amount}</span>`
          : `<span class="daily-pack">${abilityIconSvg("spark_bolt")}</span><span class="daily-amount">Ability Pack</span>`}
        ${claimed ? `<span class="daily-check" aria-hidden="true">✓</span>` : ""}
      </div>
    `;
  }).join("");

  const footer = status.claimable
    ? `
      <button class="auth-button" type="button" data-action="claim-daily">Claim Day ${status.day}</button>
      <p class="daily-note">${status.deadlineMs !== null ? `Claim within ${formatDuration(status.deadlineMs)} or your streak restarts.` : "No rush. Claim whenever you like."}</p>
    `
    : `<p class="daily-note">Next reward in ${formatDuration(status.waitMs)}. Claim it within 4 hours after that or your streak restarts.</p>`;

  return `
    <div class="lobby-modal" role="dialog" aria-label="Daily rewards">
      <div class="lobby-modal-panel daily-panel">
        <button class="lobby-modal-close" type="button" data-action="close-daily" aria-label="Close">×</button>
        <h2>Daily Rewards</h2>
        ${status.reset ? `<p class="daily-note is-warning">You missed a day, so your streak restarted.</p>` : ""}
        <div class="daily-grid">${tiles}</div>
        ${footer}
      </div>
    </div>
  `;
}

function renderPackReveal() {
  const reveal = state.packReveal;
  if (!reveal) return "";

  const cards = reveal.cards.map((card, index) => {
    const def = getAbilityDef(card.abilityId);
    const note = card.result === "new"
      ? "New!"
      : card.result === "power"
        ? `Duplicate: +1 Power (P${state.profile.abilities[card.abilityId].powerLevel})`
        : `Duplicate: +${card.refund} gold`;
    return `
      <div class="reveal-card rarity-${def.rarity}" style="--delay: ${index * 0.25}s">
        <span class="reveal-card-rarity">${RARITIES[def.rarity].label}</span>
        <span class="ability-card-icon">${abilityIconSvg(card.abilityId)}</span>
        <span class="reveal-card-name">${def.name}</span>
        <span class="reveal-card-note">${note}</span>
      </div>
    `;
  }).join("");

  return `
    <div class="lobby-modal" role="dialog" aria-label="Pack opened">
      <div class="lobby-modal-panel reveal-panel">
        <h2>${reveal.title}</h2>
        <div class="reveal-grid">${cards}</div>
        ${reveal.dealUnlocked ? `<p class="reveal-deal">Lucky! A ${LEGENDARY_DEAL_PRICE} gold Legendary Pack deal is waiting in the shop.</p>` : ""}
        <button class="auth-button" type="button" data-action="close-pack-reveal">Collect</button>
      </div>
    </div>
  `;
}

function renderAbilityDetail() {
  const abilityId = state.selectedAbility;
  const progress = abilityId ? state.profile.abilities[abilityId] : null;
  if (!progress) return "";

  const def = getAbilityDef(abilityId);
  const profile = state.profile;
  const equipped = profile.equipped.includes(abilityId);
  const effects = getScaledAbilityEffects(abilityId, progress.powerLevel);
  const nextEffects = progress.powerLevel < ABILITY_MAX_UPGRADE ? getScaledAbilityEffects(abilityId, progress.powerLevel + 1) : null;
  const cooldown = getAbilityCooldownMs(abilityId, progress.durationLevel) / 1000;
  const nextCooldown = progress.durationLevel < ABILITY_MAX_UPGRADE ? getAbilityCooldownMs(abilityId, progress.durationLevel + 1) / 1000 : null;

  const track = (key, label, level, preview) => {
    const maxed = level >= ABILITY_MAX_UPGRADE;
    const cost = maxed ? 0 : getAbilityUpgradeCost(abilityId, level);
    return `
      <div class="upgrade-track">
        <div class="upgrade-track-head">
          <span class="upgrade-track-label">${label}</span>
          <span class="upgrade-track-level">${level}/${ABILITY_MAX_UPGRADE}</span>
        </div>
        <div class="upgrade-pips">${Array.from({ length: ABILITY_MAX_UPGRADE }, (_, index) => `<span class="${index < level ? "is-on" : ""}"></span>`).join("")}</div>
        <p class="upgrade-preview">${preview}</p>
        <button class="lobby-small-button is-buy${!maxed && profile.gold < cost ? " is-broke" : ""}" type="button" data-action="upgrade-ability" data-track="${key}" ${maxed ? "disabled" : ""}>${maxed ? "Maxed" : `Upgrade · ${cost} gold`}</button>
      </div>
    `;
  };

  return `
    <div class="lobby-modal" role="dialog" aria-label="${def.name}">
      <div class="lobby-modal-panel ability-detail rarity-${def.rarity}">
        <button class="lobby-modal-close" type="button" data-action="close-ability" aria-label="Close">×</button>
        <span class="ability-detail-icon">${abilityIconSvg(abilityId)}</span>
        <p class="ability-detail-rarity">${RARITIES[def.rarity].label}</p>
        <h2>${def.name}</h2>
        <p class="ability-detail-blurb">${def.blurb}</p>
        <ul class="ability-detail-effects">
          ${effects.map((effect) => `<li>${describeAbilityEffect(effect)}</li>`).join("")}
          <li>Reload ${Number(cooldown.toFixed(1))}s</li>
        </ul>
        <div class="upgrade-tracks">
          ${track("power", "Power", progress.powerLevel, nextEffects ? `Next: ${nextEffects.map(describeAbilityEffect).join(", ")}` : "Fully powered")}
          ${track("duration", "Duration · Reload", progress.durationLevel, nextCooldown !== null ? `Next: reload ${Number(nextCooldown.toFixed(1))}s` : "Fastest reload")}
        </div>
        <button class="auth-button" type="button" data-action="toggle-equip">${equipped ? "Unequip" : "Equip"}</button>
      </div>
    </div>
  `;
}

function renderLobby() {
  const profile = state.profile;
  const locked = !profile.tutorialDone;
  const tab = state.lobbyTab;
  const dailyReady = getDailyStatus().claimable;
  const body = tab === "abilities" ? renderAbilitiesTab() : tab === "shop" ? renderShopTab() : renderLobbyHome();

  const navButton = (id, label, isLocked) => `
    <button class="lobby-nav-button${tab === id ? " is-active" : ""}${isLocked ? " is-locked" : ""}" type="button" data-action="lobby-tab" data-tab="${id}" aria-pressed="${tab === id}">
      ${isLocked ? lobbyLockIcon() : ""}
      <span>${label}</span>
    </button>
  `;

  template(`
    <svg class="lobby-defs" width="0" height="0" aria-hidden="true">${sceneDefs()}</svg>
    <header class="lobby-top">
      <div class="lobby-top-left">
        ${tab === "home" ? `
          <button class="lobby-calendar" type="button" data-action="open-daily" aria-label="Daily rewards">
            ${calendarIcon()}
            <span>Daily</span>
            ${dailyReady ? `<span class="lobby-calendar-badge" aria-hidden="true"></span>` : ""}
          </button>
        ` : ""}
      </div>
      <div class="lobby-title">
        <span class="lobby-title-name">Castle Shields 2</span>
        <span class="lobby-title-user">${escapeHtml(state.username)}</span>
      </div>
      <div class="lobby-top-right">
        ${goldPill()}
        <button class="lobby-signout" type="button" data-action="show-sign-in">Sign Out</button>
      </div>
    </header>
    ${state.lobbyNotice ? `<p class="lobby-notice">${escapeHtml(state.lobbyNotice)}</p>` : ""}
    <main class="lobby-body">${body}</main>
    <nav class="lobby-nav" aria-label="Lobby">
      ${navButton("abilities", "Abilities", locked)}
      ${navButton("home", "Home", false)}
      ${navButton("shop", "Shop", locked)}
    </nav>
    ${renderDailyPanel()}
    ${renderPackReveal()}
    ${renderAbilityDetail()}
  `, "lobby-screen");
}

function handleLobbyAction(action, target, event) {
  if (state.screen !== "lobby") return false;

  const profileActions = {
    "claim-daily": () => claimDailyReward(),
    "buy-slot": () => buyAbilitySlot(),
    "toggle-equip": () => toggleEquipAbility(state.selectedAbility),
    "upgrade-ability": () => upgradeAbility(state.selectedAbility, target.dataset.track),
    "buy-fort-style": () => buyFortStyle(target.dataset.styleId),
    "select-fort-style": () => selectFortStyle(target.dataset.styleId),
    "buy-pack": () => openPack(target.dataset.packId),
    "buy-legendary-deal": () => {
      if (state.profile.legendaryDeal) openPack("legendary", { deal: true, title: "Legendary Deal" });
    }
  };

  const viewActions = {
    "lobby-tab": () => {
      const tab = target.dataset.tab;
      if (tab !== "home" && !state.profile.tutorialDone) {
        state.lobbyNotice = "Finish the tutorial on level 1 to unlock Abilities and the Shop.";
        return;
      }
      state.lobbyTab = tab;
      state.homeView = "main";
      state.abilitiesView = "abilities";
    },
    "lobby-play": () => {
      if (!state.profile.tutorialDone) {
        startLevelRun(1);
        return "started";
      }
      state.homeView = "levels";
    },
    "levels-back": () => {
      state.homeView = "main";
    },
    "start-level": () => {
      const level = Number(target.dataset.level);
      if (!Number.isInteger(level) || level < 1 || level > state.profile.highestUnlockedLevel) return;
      startLevelRun(level);
      return "started";
    },
    "open-daily": () => {
      state.dailyOpen = true;
    },
    "close-daily": () => {
      state.dailyOpen = false;
    },
    "toggle-fort-view": () => {
      state.abilitiesView = state.abilitiesView === "fort" ? "abilities" : "fort";
    },
    "select-ability": () => {
      state.selectedAbility = target.dataset.abilityId;
    },
    "close-ability": () => {
      state.selectedAbility = null;
    },
    "close-pack-reveal": () => {
      state.packReveal = null;
    }
  };

  const handler = profileActions[action] || viewActions[action];
  if (!handler) return false;

  event.stopPropagation();
  state.lobbyNotice = "";
  if (handler() === "started") return true;
  if (profileActions[action]) saveAccountProgress();
  render();
  return true;
}
