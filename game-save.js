const LEVEL_COUNT_MAX = 100;

function clampInt(value, min, max, fallback) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function parseSave(save) {
  if (save == null) return null;
  if (typeof save === "string") {
    try {
      return JSON.parse(save);
    } catch {
      return null;
    }
  }
  if (typeof save === "object") return save;
  return null;
}

function isLegacyCampSave(save) {
  if (!save || typeof save !== "object") return false;
  if (save.profile && typeof save.profile === "object") return false;
  return (
    "tentLevel" in save
    || "coins" in save
    || "gems" in save
    || "combat" in save
    || "crossbow" in save
    || "buildings" in save
  );
}

function maxGoldBeforeTutorial(profile) {
  const day = clampInt(profile.daily?.day, 1, 7, 1);
  const lastClaimAt = profile.daily?.lastClaimAt;
  const claimedDays = lastClaimAt === null || lastClaimAt === undefined ? 0 : Math.max(0, day - 1);
  let total = 0;
  for (let rewardDay = 1; rewardDay <= claimedDays && rewardDay < 7; rewardDay += 1) {
    total += 50 + 10 * (rewardDay - 1);
  }
  return total;
}

function applyLobbyProgressRules(profile) {
  if (!profile || typeof profile !== "object") return profile;

  const cleared = Array.isArray(profile.clearedLevels) ? profile.clearedLevels : [];
  profile.tutorialDone = cleared.includes(1);

  if (!profile.tutorialDone) {
    profile.highestUnlockedLevel = 1;
    profile.selectedLevel = 1;
    profile.slots = 1;
    if (Array.isArray(profile.equipped)) profile.equipped = profile.equipped.slice(0, 1);
    profile.gold = Math.min(profile.gold, maxGoldBeforeTutorial(profile));
  }

  return profile;
}

function stripProfileForStorage(profile) {
  if (!profile || typeof profile !== "object") return null;

  const cleaned = {
    gold: clampInt(profile.gold, 0, Number.MAX_SAFE_INTEGER, 0),
    daily: {
      day: clampInt(profile.daily?.day, 1, 7, 1),
      lastClaimAt: Number.isFinite(profile.daily?.lastClaimAt) ? profile.daily.lastClaimAt : null
    },
    tutorialDone: Boolean(profile.tutorialDone),
    highestUnlockedLevel: clampInt(profile.highestUnlockedLevel, 1, LEVEL_COUNT_MAX, 1),
    clearedLevels: Array.isArray(profile.clearedLevels)
      ? [...new Set(profile.clearedLevels.map((level) => clampInt(level, 1, LEVEL_COUNT_MAX, 0)).filter(Boolean))]
      : [],
    selectedLevel: clampInt(profile.selectedLevel, 1, LEVEL_COUNT_MAX, 1),
    abilities: {},
    slots: clampInt(profile.slots, 1, 5, 1),
    equipped: [],
    fortStylesOwned: ["classic"],
    fortStyle: "classic",
    legendaryDeal: Boolean(profile.legendaryDeal)
  };

  if (profile.abilities && typeof profile.abilities === "object") {
    for (const [abilityId, progress] of Object.entries(profile.abilities)) {
      if (!abilityId || typeof abilityId !== "string" || !progress || typeof progress !== "object") continue;
      cleaned.abilities[abilityId] = {
        powerLevel: clampInt(progress.powerLevel, 0, 10, 0),
        durationLevel: clampInt(progress.durationLevel, 0, 10, 0)
      };
    }
  }

  if (Array.isArray(profile.fortStylesOwned)) {
    const owned = profile.fortStylesOwned.filter((styleId) => typeof styleId === "string");
    cleaned.fortStylesOwned = owned.includes("classic") ? owned : ["classic", ...owned];
  }
  if (typeof profile.fortStyle === "string" && cleaned.fortStylesOwned.includes(profile.fortStyle)) {
    cleaned.fortStyle = profile.fortStyle;
  }

  if (Array.isArray(profile.equipped)) {
    cleaned.equipped = [...new Set(profile.equipped)].filter((abilityId) => cleaned.abilities[abilityId]).slice(0, cleaned.slots);
  }

  return applyLobbyProgressRules(cleaned);
}

function coerceGameSave(save) {
  const parsed = parseSave(save);
  if (!parsed || typeof parsed !== "object") return { profile: null };
  if (isLegacyCampSave(parsed)) return { profile: null };
  if (parsed.profile && typeof parsed.profile === "object") {
    return { profile: stripProfileForStorage(parsed.profile) };
  }
  return { profile: null };
}

function formatSaveForStorage(save) {
  const { profile } = coerceGameSave(save);
  if (!profile) return null;
  return { profile };
}

function saveRawNeedsNormalization(save) {
  const parsed = parseSave(save);
  if (!parsed || typeof parsed !== "object") return false;
  if (!parsed.profile) return isLegacyCampSave(parsed);
  const keys = Object.keys(parsed);
  return keys.length !== 1 || keys[0] !== "profile";
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    applyLobbyProgressRules,
    coerceGameSave,
    formatSaveForStorage,
    isLegacyCampSave,
    parseSave,
    saveRawNeedsNormalization,
    stripProfileForStorage
  };
}