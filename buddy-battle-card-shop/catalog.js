const CATALOG = {
  unihorn: { name: "unihorn", price: 40, energy: "A" },
  ant_army: { name: "A.N.T Army", price: 55, energy: "X" },
  powpow: { name: "powpow", price: 30, energy: "X" },
  power_pusher: { name: "Power Pusher", price: 35, energy: "X" },
  pure_power_crusher: { name: "Pure Power Crusher", price: 45, energy: "X" },
  portal_mage: { name: "Portal mage", price: 25, energy: "E" },
  archmage: { name: "Archmage", price: 125, energy: "E" },
  royal_archmage: { name: "Royal Archmage", price: 85, energy: "E" }
};

function getCard(cardId) {
  return CATALOG[cardId] || null;
}

module.exports = { CATALOG, getCard };