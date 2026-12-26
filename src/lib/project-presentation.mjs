/** Remove obsolete publishing notes while retaining recorded construction facts. */
export function publicProjectStory(story) {
  if (!story) return story;
  return story
    .replace(/ This bathroom was previously shown[^.]*\./g, '')
    .replace(/ It is now presented under its real project identity\./g, '')
    .replace(/ The detailed scope, investment, testing record and handover notes will be added from the original project file\./g, '')
    .replace(/ The two finished bathrooms were previously shown[^.]*\./g, '')
    .replace(/ Both bathrooms now belong to this single real project story\./g, '');
}

export const TEST_NAMES = {
  plumbing_pressure: 'Plumbing pressure test', waterproofing_inspection: 'Waterproofing inspection', waterproofing_flood: 'Waterproofing flood test',
  drainage_slope: 'Drainage and slope check', electrical: 'Electrical inspection', tile_workmanship: 'Tile alignment and workmanship',
  fixture_installation: 'Fixture installation check', final_operational: 'Final operational test', handover: 'Handover inspection',
};
export const TEST_STATUS = { pending: 'Pending', in_progress: 'In progress', passed: 'Passed', failed: 'Failed', corrective_action_required: 'Correction needed', not_applicable: 'Not applicable' };

/** "2026-12-24" becomes "24 December 2026". */
export const plainDate = (value) => value ? new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : null;

/** Long timelines stay readable: ongoing work folds the older entries away,
    a finished project folds the later ones. Nothing is dropped. */
export function splitTimeline(entries, ongoing, keep = 8) {
  if (entries.length <= keep + 2) return { early: [], shown: entries, late: [] };
  return ongoing
    ? { early: entries.slice(0, -keep), shown: entries.slice(-keep), late: [] }
    : { early: [], shown: entries.slice(0, keep), late: entries.slice(keep) };
}

/** Geometry for the plan drawing, or null when no dimensions are recorded.
    Only zones with a complete recorded position are drawn. */
export function layoutPlan(layout) {
  const length = Number(layout?.length), width = Number(layout?.width);
  if (!(length > 0 && width > 0)) return null;
  const unit = Math.max(length, width) / 22, name = layout.unit ?? 'ft';
  const has = (n) => typeof n === 'number' && n >= 0 && n <= 100;
  // Recorded positions are percentages of the room; draw them in room units.
  const zones = (layout.zones ?? []).map((z, index) => ({ ...z, index })).filter((z) => [z.x, z.y, z.w, z.h].every(has) && z.w > 0 && z.h > 0)
    .map((z) => ({ index: z.index, name: z.name, x: z.x * length / 100, y: z.y * width / 100, length: z.w * length / 100, width: z.h * width / 100 }));
  return { length, width, unit, zones, viewBox: [-unit, -2 * unit, length + 5.5 * unit, width + 3 * unit].join(' '), lengthLabel: `${length} ${name}`, widthLabel: `${width} ${name}` };
}
