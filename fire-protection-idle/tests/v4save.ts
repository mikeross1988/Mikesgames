// Mike's Day-28 save in the OLD (v4) format, so it goes through the migration: $103M, 18.72M rep, every client open.
export const now = Date.now();
export const V4 = JSON.stringify({ v: 4, cash: 1.03e8, rep: 1.872e7, totalEarned: 9e9, lastSeen: now - 1800e3, rng: 77, gameClock: 28 * 480, tutorial: -1, speed: 1,
  jobs: { extinguisher: { unlocked: true, techs: 480, out: 470 }, alarm: { unlocked: true, techs: 310, out: 300 }, annual: { unlocked: true, techs: 220, out: 220 }, sprinkler: { unlocked: true, techs: 95, out: 90 }, nfpa25q: { unlocked: true, techs: 40, out: 40 }, nfpa25a: { unlocked: true, techs: 20, out: 20 }, pump: { unlocked: true, techs: 5, out: 5 } },
  upgrades: { manager: 3, truck: 20, tools: 18, hands: 12, pickup: 1, cargo: 1, kit: 1, gauges: 1, admin: 4, coordinator: 5 },
  clients: { corner: true, plaza: true, school: true, office: true, factory: true, hospital: true }, estClock: 12, rushIn: 30 });

