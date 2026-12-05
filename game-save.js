const LEVEL_COUNT_MAX = 100;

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

function legacyCampSaveToProfile(save) {
  const tentLevel = Math.max(1, Math.floor(Number(save.tentLevel) || 1));
  const coins = Math.max(0, Math.floor(Number(save.coins) || 0));
  const gems = Math.max(0, Math.floor(Number(save.gems) || 0));
  return {
    gold: coins + gems * 10,
    daily: { day: 1, lastClaimAt: null },
    tutorialDone: tentLevel >= 2,
    highestUnlockedLevel: Math.min(LEVEL_COUNT_MAX, Math.max(1, tentLevel)),
    clearedLevels: [],
    abilities: {},
    slots: 1,
    equipped: [],
    fortStylesOwned: ["classic"],
    fortStyle: "classic",
    legendaryDeal: false
  };
}

function coerceGameSave(save) {
  const parsed = parseSave(save);
  if (!parsed || typeof parsed !== "object") return { profile: null };
  if (parsed.profile && typeof parsed.profile === "object") {
    return { profile: parsed.profile };
  }
  if (isLegacyCampSave(parsed)) {
    return { profile: legacyCampSaveToProfile(parsed) };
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
    coerceGameSave,
    formatSaveForStorage,
    isLegacyCampSave,
    legacyCampSaveToProfile,
    parseSave,
    saveRawNeedsNormalization
  };
}