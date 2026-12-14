// A Coming Soon row whose release date has passed in the Philippines.
//
// The upcoming record is not a catalogue game. Its slot numbers are the
// reservation capacity the owner typed, not linked PSN accounts. Release
// (lib/release.js) is what creates the real game and moves paid reservations.
// Doing that automatically would take rent money for an account that does not
// exist yet, so this only changes what the customer sees:
//   - date still ahead, or TBA → stay Coming soon
//   - date reached and at least one slot is configured → Available, Rent now
//     (the existing reserve checkout, which already holds those slots)
//   - date reached and no slots configured → Out now, message us. No payment.
const loyalty = require('./loyalty');

function manilaToday(now) {
  return loyalty.manilaToday(now);
}

function configuredSlots(game) {
  const g = game || {};
  // presentUpcoming() reduces the live slot fields by holds. slot_capacity is
  // the number the owner configured, which is what "slots are set up" means.
  if (g.slot_capacity != null && g.slot_capacity !== '') return Number(g.slot_capacity) || 0;
  return (Number(g.non_trophy_slots) || 0)
    + (Number(g.trophy_slots) || 0)
    + (Number(g.ps4_primary_slots) || 0);
}

function releaseDay(game) {
  const date = String((game && game.release_date) || '');
  if (!/^\d{4}-\d{2}-\d{2}/.test(date) || date === 'TBA') return '';
  return date.slice(0, 10);
}

// 'soon' | 'available' | 'message'
function publicState(game, today) {
  const day = releaseDay(game);
  const now = String(today || manilaToday()).slice(0, 10);
  if (!day || !now || day > now) return 'soon';
  return configuredSlots(game) > 0 ? 'available' : 'message';
}

function isStillComingSoon(game, today) {
  return publicState(game, today) === 'soon';
}

module.exports = {
  manilaToday, configuredSlots, releaseDay, publicState, isStillComingSoon
};
