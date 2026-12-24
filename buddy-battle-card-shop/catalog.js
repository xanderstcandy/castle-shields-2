const PACK_OFFERS = [
  { packSize: 1, price: 44 },
  { packSize: 3, price: 126 },
  { packSize: 5, price: 190 }
];

const CATALOG = {};

for (const energy of ["A", "X", "E"]) {
  const suffix = energy.toLowerCase();
  for (const offer of PACK_OFFERS) {
    CATALOG[`buddy_pack_${offer.packSize}_${suffix}`] = {
      name: "Buddy Battle pack",
      price: offer.price,
      energy,
      packSize: offer.packSize
    };
  }
}

Object.assign(CATALOG, {
  unihorn: { name: "unihorn", price: 45, energy: "A" },
  red_runner: { name: "Red Runner", price: 55, energy: "A" },
  ant_army: { name: "A.N.T Army", price: 55, energy: "X" },
  powpow: { name: "powpow", price: 30, energy: "X" },
  power_pusher: { name: "Power Pusher", price: 35, energy: "X" },
  pure_power_crusher: { name: "Pure Power Crusher", price: 45, energy: "X" },
  energy_card: { name: "Energy", price: 15, energy: "E" },
  portal_mage: { name: "Portal mage", price: 25, energy: "E" },
  archmage: { name: "Archmage", price: 125, energy: "E" },
  royal_archmage: { name: "Royal Archmage", price: 85, energy: "E" }
});

function getCard(cardId) {
  return CATALOG[cardId] || null;
}

function getPurchaseLabel(card) {
  const column = `${card.energy} column`;
  if (card.packSize) {
    return `${card.packSize} pack · ${column}`;
  }
  return `${card.name} · ${column}`;
}

module.exports = { CATALOG, getCard, getPurchaseLabel };