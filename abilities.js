const RARITIES = {
  common: { label: "Common", upgradeBase: 30, order: 0 },
  rare: { label: "Rare", upgradeBase: 37, order: 1 },
  epic: { label: "Epic", upgradeBase: 44, order: 2 },
  legendary: { label: "Legendary", upgradeBase: 50, order: 3 }
};
const RARITY_ORDER = ["common", "rare", "epic", "legendary"];
const ABILITY_MAX_UPGRADE = 10;
const ABILITY_UPGRADE_STEP_COST = 10;
const ABILITY_BASE_RELOAD_SEC = 20;
const ABILITY_RELOAD_STEP = 0.06;
const ABILITY_SLOT_COST = 500;
const ABILITY_MAX_SLOTS = 5;
const TIMED_EFFECTS = ["freeze", "slow", "burn", "shieldTent", "crossbowHaste", "crossbowHoming", "coinBoost"];

function ability(id, name, rarity, cooldown, effects, blurb) {
  return { id, name, rarity, cooldown, effects, blurb };
}

const ABILITIES = [
  ability("ice_shot", "Ice Shot", "common", 10, [{ type: "freeze", target: "nearest", duration: 0.75, durationStep: 0.25 }], "Freezes the enemy closest to your base."),
  ability("spark_bolt", "Spark Bolt", "common", 8, [{ type: "damage", target: "nearest", amount: 3 }], "Zaps the closest enemy."),
  ability("pebble_toss", "Pebble Toss", "common", 9, [{ type: "damage", target: "random", count: 3, amount: 1 }], "Pelts three random enemies."),
  ability("quick_heal", "Quick Heal", "common", 25, [{ type: "healTent", amount: 0.15 }], "Patches up your fort."),
  ability("mud_trap", "Mud Trap", "common", 14, [{ type: "slow", target: "area", radius: 90, factor: 0.5, duration: 3 }], "Bogs down a group near your base."),
  ability("gust", "Gust", "common", 12, [{ type: "knockback", target: "nearest", steps: 1 }], "Blows the closest enemy back down the road."),
  ability("ember", "Ember", "common", 10, [{ type: "burn", target: "nearest", dps: 1, duration: 4 }], "Sets the closest enemy alight."),
  ability("tripwire", "Tripwire", "common", 14, [{ type: "freeze", target: "random", count: 2, duration: 0.6 }], "Trips two random enemies."),
  ability("small_shield", "Small Shield", "common", 30, [{ type: "shieldTent", duration: 2 }], "Your fort ignores hits for a moment."),
  ability("arrow_volley", "Arrow Volley", "common", 12, [{ type: "damage", target: "random", count: 4, amount: 1.5 }], "Rains arrows on four enemies."),
  ability("coin_pouch", "Coin Pouch", "common", 30, [{ type: "coins", amount: 10 }], "A little pocket money."),
  ability("thorn_patch", "Thorn Patch", "common", 15, [{ type: "burn", target: "area", radius: 80, dps: 0.6, duration: 4 }], "Thorns prick a group near your base."),
  ability("shove", "Shove", "common", 18, [{ type: "knockback", target: "area", radius: 70, steps: 1 }], "Pushes a small group back."),
  ability("smoke_puff", "Smoke Puff", "common", 20, [{ type: "slow", target: "all", factor: 0.75, duration: 2 }], "Every enemy stumbles in the smoke."),
  ability("frost_nip", "Frost Nip", "common", 9, [{ type: "damage", target: "nearest", amount: 1.5 }, { type: "slow", target: "nearest", factor: 0.6, duration: 2 }], "A chilly jab that slows."),
  ability("homing_shot", "Homing Shot", "common", 22, [{ type: "crossbowHoming", duration: 8, strength: 9 }], "Your crossbow bolts chase enemies."),

  ability("frost_nova", "Frost Nova", "rare", 18, [{ type: "freeze", target: "area", radius: 110, duration: 1.2 }], "Freezes a whole group near your base."),
  ability("chain_spark", "Chain Spark", "rare", 14, [{ type: "damage", target: "random", count: 5, amount: 3 }], "Lightning jumps between five enemies."),
  ability("fire_ring", "Fire Ring", "rare", 18, [{ type: "burn", target: "area", radius: 120, dps: 2, duration: 4 }], "A ring of fire near your base."),
  ability("healing_rain", "Healing Rain", "rare", 35, [{ type: "healTent", amount: 0.3 }], "Restores a good chunk of fort health."),
  ability("tar_pit", "Tar Pit", "rare", 18, [{ type: "slow", target: "area", radius: 130, factor: 0.35, duration: 4 }], "Sticky tar nearly stops a group."),
  ability("boulder", "Boulder", "rare", 16, [{ type: "damage", target: "area", radius: 70, amount: 8 }], "Crushes a tight group."),
  ability("iron_wall", "Iron Wall", "rare", 40, [{ type: "shieldTent", duration: 4 }], "Your fort ignores hits for a while."),
  ability("rapid_fire", "Rapid Fire", "rare", 30, [{ type: "crossbowHaste", factor: 0.5, duration: 6 }], "Your weapon fires twice as fast."),
  ability("poison_cloud", "Poison Cloud", "rare", 24, [{ type: "burn", target: "all", dps: 0.8, duration: 5 }], "Poisons every enemy."),
  ability("war_horn", "War Horn", "rare", 35, [{ type: "crossbowHaste", factor: 0.65, duration: 10 }], "Rallies your weapon crew."),
  ability("gold_rush", "Gold Rush", "rare", 45, [{ type: "coinBoost", multiplier: 2, duration: 10 }], "Enemies drop double coins."),
  ability("squire_call", "Squire Call", "rare", 40, [{ type: "summon", unit: "warrior", count: 2 }], "Two warriors join the fight."),
  ability("wind_wall", "Wind Wall", "rare", 30, [{ type: "knockback", target: "all", steps: 1 }], "Blows every enemy back."),
  ability("flash_bang", "Flash Bang", "rare", 30, [{ type: "freeze", target: "all", duration: 0.6 }], "Stuns every enemy briefly."),
  ability("spike_field", "Spike Field", "rare", 16, [{ type: "damage", target: "area", radius: 100, amount: 4 }, { type: "slow", target: "area", radius: 100, factor: 0.7, duration: 2 }], "Spikes wound and slow a group."),

  ability("blizzard", "Blizzard", "epic", 30, [{ type: "freeze", target: "all", duration: 1.5 }, { type: "damage", target: "all", amount: 2 }], "Freezes and chills every enemy."),
  ability("thunderstrike", "Thunderstrike", "epic", 14, [{ type: "damage", target: "nearest", amount: 30 }], "A massive bolt on the closest enemy."),
  ability("meteor", "Meteor", "epic", 22, [{ type: "damage", target: "area", radius: 130, amount: 18 }, { type: "burn", target: "area", radius: 130, dps: 2, duration: 3 }], "A flaming rock smashes a group."),
  ability("sanctuary", "Sanctuary", "epic", 45, [{ type: "healTent", amount: 0.5 }, { type: "shieldTent", duration: 3 }], "Heals and shields your fort."),
  ability("quicksand", "Quicksand", "epic", 28, [{ type: "slow", target: "all", factor: 0.3, duration: 5 }], "Every enemy sinks and crawls."),
  ability("earthquake", "Earthquake", "epic", 26, [{ type: "damage", target: "all", amount: 6 }], "Shakes every enemy."),
  ability("aegis", "Aegis", "epic", 50, [{ type: "shieldTent", duration: 7 }], "A long-lasting fort shield."),
  ability("ballista_fury", "Ballista Fury", "epic", 35, [{ type: "crossbowHaste", factor: 0.35, duration: 8 }], "Your weapon fires almost three times as fast."),
  ability("plague", "Plague", "epic", 30, [{ type: "burn", target: "all", dps: 2, duration: 6 }], "A sickness spreads through every enemy."),
  ability("knight_charge", "Knight Charge", "epic", 45, [{ type: "summon", unit: "knight", count: 2 }], "Two knights ride to your aid."),
  ability("treasure_hoard", "Treasure Hoard", "epic", 60, [{ type: "coins", amount: 60 }, { type: "coinBoost", multiplier: 2, duration: 8 }], "A pile of coins and double drops."),
  ability("tornado", "Tornado", "epic", 28, [{ type: "knockback", target: "area", radius: 150, steps: 2 }, { type: "damage", target: "area", radius: 150, amount: 5 }], "Hurls a group far back."),
  ability("inferno", "Inferno", "epic", 26, [{ type: "burn", target: "area", radius: 160, dps: 4, duration: 5 }], "A raging blaze near your base."),
  ability("time_slow", "Time Slow", "epic", 34, [{ type: "slow", target: "all", factor: 0.45, duration: 6 }], "Time drags for every enemy."),
  ability("shatter", "Shatter", "epic", 22, [{ type: "damage", target: "random", count: 6, amount: 12 }], "Shards strike six enemies."),

  ability("absolute_zero", "Absolute Zero", "legendary", 45, [{ type: "freeze", target: "all", duration: 3 }], "Freezes the entire battlefield."),
  ability("storm_of_ages", "Storm of Ages", "legendary", 30, [{ type: "damage", target: "random", count: 12, amount: 20 }], "A storm strikes twelve enemies."),
  ability("armageddon", "Armageddon", "legendary", 60, [{ type: "damage", target: "all", amount: 40 }], "Devastates every enemy."),
  ability("phoenix_rebirth", "Phoenix Rebirth", "legendary", 70, [{ type: "healTent", amount: 1 }, { type: "burn", target: "all", dps: 3, duration: 4 }], "Fully heals your fort in a burst of flame."),
  ability("black_hole", "Black Hole", "legendary", 50, [{ type: "knockback", target: "all", steps: 3 }, { type: "slow", target: "all", factor: 0.5, duration: 3 }], "Drags every enemy far away."),
  ability("titan_stomp", "Titan Stomp", "legendary", 35, [{ type: "damage", target: "area", radius: 200, amount: 50 }, { type: "freeze", target: "area", radius: 200, duration: 1 }], "Crushes and stuns a huge area."),
  ability("divine_shield", "Divine Shield", "legendary", 75, [{ type: "shieldTent", duration: 12 }], "Your fort is untouchable."),
  ability("dragon_breath", "Dragon Breath", "legendary", 40, [{ type: "burn", target: "all", dps: 8, duration: 5 }], "Dragonfire engulfs every enemy."),
  ability("army_of_kings", "Army of Kings", "legendary", 70, [{ type: "summon", unit: "man_at_arms", count: 2 }, { type: "summon", unit: "knight", count: 2 }], "An elite squad joins your side."),
  ability("midas_touch", "Midas Touch", "legendary", 80, [{ type: "coins", amount: 100 }, { type: "coinBoost", multiplier: 3, duration: 15 }], "Riches and triple coin drops."),
  ability("eclipse", "Eclipse", "legendary", 50, [{ type: "slow", target: "all", factor: 0.25, duration: 6 }, { type: "burn", target: "all", dps: 3, duration: 6 }], "Darkness slows and scorches every enemy."),
  ability("time_stop", "Time Stop", "legendary", 70, [{ type: "freeze", target: "all", duration: 5 }], "Time stands still for every enemy."),
  ability("judgement", "Judgement", "legendary", 25, [{ type: "damage", target: "nearest", amount: 150 }], "Smites the closest enemy."),
  ability("void_rift", "Void Rift", "legendary", 40, [{ type: "damage", target: "area", radius: 170, amount: 30 }, { type: "knockback", target: "area", radius: 170, steps: 2 }], "Tears a group apart and flings it back."),
  ability("castle_wrath", "Castle Wrath", "legendary", 60, [{ type: "crossbowHaste", factor: 0.25, duration: 12 }, { type: "shieldTent", duration: 4 }], "Your fort shields up and fires four times as fast.")
];

const ABILITY_BY_ID = Object.fromEntries(ABILITIES.map((entry) => [entry.id, entry]));

const PACKS = [
  { id: "common", label: "Common Pack", price: 400, cards: 1, odds: { common: 95, rare: 5 }, blurb: "One low rarity ability." },
  { id: "rare", label: "Rare Pack", price: 800, cards: 1, odds: { rare: 92, epic: 5, common: 3 }, blurb: "One rare ability." },
  { id: "rare-bundle", label: "Rare Bundle", price: 1400, cards: 3, odds: { rare: 92, epic: 5, common: 3 }, blurb: "Three rare abilities." },
  { id: "epic", label: "Epic Pack", price: 1200, cards: 1, odds: { epic: 91, legendary: 5, rare: 3, common: 1 }, blurb: "One epic ability." },
  { id: "hero", label: "Hero 3-Pack", price: 2000, cards: 3, odds: { epic: 75, legendary: 25 }, blurb: "Three high rarity abilities." },
  { id: "legendary", label: "Legendary Pack", price: 3000, cards: 1, odds: { legendary: 96, epic: 3, rare: 1 }, dealChance: 5, blurb: "One legendary ability." }
];
const LEGENDARY_DEAL_PRICE = 1000;

const FORT_STYLES = [
  { id: "classic", label: "Classic", price: 0, blurb: "Canvas, timber and grey stone." },
  { id: "stone", label: "Stone Keep", price: 400, blurb: "Heavy granite, iron bands and battlements." },
  { id: "frost", label: "Frost Fortress", price: 800, blurb: "Packed ice, snow caps and crystal spires." },
  { id: "desert", label: "Desert Citadel", price: 1200, blurb: "Sandstone walls and onion domes." },
  { id: "shadow", label: "Shadow Castle", price: 2000, blurb: "Black stone, iron spikes and violet fire." },
  { id: "golden", label: "Golden Palace", price: 4000, blurb: "Marble, gold roofs and royal banners." }
];

function getAbilityDef(abilityId) {
  return ABILITY_BY_ID[abilityId] || null;
}

function getFortStyleDef(styleId) {
  return FORT_STYLES.find((entry) => entry.id === styleId) || FORT_STYLES[0];
}

function getPackDef(packId) {
  return PACKS.find((entry) => entry.id === packId) || null;
}

function getAbilityUpgradeCost(abilityId, level) {
  const def = getAbilityDef(abilityId);
  return RARITIES[def.rarity].upgradeBase + ABILITY_UPGRADE_STEP_COST * level;
}

function getAbilityCooldownMs(abilityId, durationLevel) {
  if (!getAbilityDef(abilityId)) return ABILITY_BASE_RELOAD_SEC * 1000;
  return Math.round(ABILITY_BASE_RELOAD_SEC * 1000 * (1 - ABILITY_RELOAD_STEP * durationLevel));
}

function scaleAbilityEffect(effect, powerLevel) {
  const scaled = { ...effect };
  if (TIMED_EFFECTS.includes(effect.type)) {
    const step = effect.durationStep ?? effect.duration * 0.15;
    scaled.duration = effect.duration + step * powerLevel;
  }
  if (effect.type === "damage") scaled.amount = effect.amount * (1 + 0.2 * powerLevel);
  if (effect.type === "burn") scaled.dps = effect.dps * (1 + 0.15 * powerLevel);
  if (effect.type === "healTent") scaled.amount = Math.min(1, effect.amount * (1 + 0.15 * powerLevel));
  if (effect.type === "coins") scaled.amount = Math.round(effect.amount * (1 + 0.2 * powerLevel));
  if (effect.type === "summon") scaled.count = effect.count + Math.floor(powerLevel / 3);
  if (effect.type === "knockback") scaled.steps = effect.steps + Math.floor(powerLevel / 4);
  if (effect.type === "freeze" && effect.target === "random") scaled.count = effect.count + Math.floor(powerLevel / 4);
  if (effect.type === "crossbowHoming") scaled.strength = effect.strength + powerLevel * 0.8;
  return scaled;
}

function getScaledAbilityEffects(abilityId, powerLevel) {
  return getAbilityDef(abilityId).effects.map((effect) => scaleAbilityEffect(effect, powerLevel));
}

function describeAbilityEffect(effect) {
  const who = effect.target === "nearest"
    ? "the closest enemy"
    : effect.target === "all"
      ? "every enemy"
      : effect.target === "random"
        ? `${effect.count} random enemies`
        : "a group near your base";
  const secs = (value) => `${Number(value.toFixed(2))}s`;

  if (effect.type === "freeze") return `Freeze ${who} for ${secs(effect.duration)}`;
  if (effect.type === "slow") return `Slow ${who} by ${Math.round((1 - effect.factor) * 100)}% for ${secs(effect.duration)}`;
  if (effect.type === "burn") return `Burn ${who} for ${Number(effect.dps.toFixed(1))}/s over ${secs(effect.duration)}`;
  if (effect.type === "damage") return `Deal ${Number(effect.amount.toFixed(1))} damage to ${who}`;
  if (effect.type === "knockback") return `Push ${who} back ${effect.steps} step${effect.steps === 1 ? "" : "s"}`;
  if (effect.type === "healTent") return `Heal your fort ${Math.round(effect.amount * 100)}%`;
  if (effect.type === "shieldTent") return `Shield your fort for ${secs(effect.duration)}`;
  if (effect.type === "crossbowHaste") return `Weapon fires ${Number((1 / effect.factor).toFixed(1))}x faster for ${secs(effect.duration)}`;
  if (effect.type === "crossbowHoming") return `Crossbow bolts home on enemies for ${secs(effect.duration)}`;
  if (effect.type === "coinBoost") return `${effect.multiplier}x coin drops for ${secs(effect.duration)}`;
  if (effect.type === "coins") return `Gain ${effect.amount} coins`;
  if (effect.type === "summon") return `Summon ${effect.count} ${effect.unit.replaceAll("_", " ")}${effect.count === 1 ? "" : "s"}`;
  return "";
}

function rollRarity(odds) {
  const entries = Object.entries(odds);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const [rarity, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return rarity;
  }
  return entries[0][0];
}

function rollAbilityOfRarity(rarity) {
  const pool = ABILITIES.filter((entry) => entry.rarity === rarity);
  return pool[Math.floor(Math.random() * pool.length)].id;
}
