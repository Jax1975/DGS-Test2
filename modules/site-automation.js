// Site automation affects routine reminders only, never safety evidence.
export const isPlantStorage = site => /^plant storage/i.test(String(site?.site_name ?? '').trimStart());
export const isSiteAutomationPaused = site => Boolean(site?.automation_paused) || isPlantStorage(site);
export function puwerRoutinePlant(plant, sites) {
  const site = sites.find(s => s.id === plant.site_id);
  return !site || !isSiteAutomationPaused(site);
}
export function pausedOnDate(periods, date) {
  return (periods || []).some(p => p.started_on <= date && (!p.ended_on || date < p.ended_on));
}
