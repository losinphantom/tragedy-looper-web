import { projectOpenIncident, type ScheduledIncident } from '@tragedy/domain';
import type { TragedyGameState } from '../game';

export function buildIncidentInstanceKey(
  day: number,
  incidentId: string,
  occurrenceIndex: number,
): string {
  return occurrenceIndex > 0
    ? `${day}_${incidentId}_${occurrenceIndex}`
    : `${day}_${incidentId}`;
}

export function buildIncidentOccurrenceViews(schedule: ScheduledIncident[] = []) {
  const counts = new Map<string, number>();
  const publicCounts = new Map<string, number>();
  const nextKey = (day: number, incidentId: string, seen: Map<string, number>) => {
    const key = `${day}:${incidentId}`;
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    return buildIncidentInstanceKey(day, incidentId, index);
  };

  return new Map(schedule.map(incident => {
    const open = projectOpenIncident(incident);
    return [
      nextKey(incident.day, incident.incidentId, counts),
      { id: nextKey(open.day, open.incidentId, publicCounts), incidentId: open.incidentId },
    ] as const;
  }));
}

/** A culprit-reveal ability refers to the occurrence on the open sheet, not its secret name. */
export function getPublicIncidentHistory(G: TragedyGameState) {
  const views = buildIncidentOccurrenceViews(G.v1.scheduledIncidents);
  return (G.v1.loopState.incidentHistory || []).map(entry => {
    const open = entry.occurrenceId ? views.get(entry.occurrenceId) : undefined;
    const incidentId = open?.incidentId ?? entry.incidentId;
    return { ...entry, incidentId, occurrenceId: open?.id ?? entry.occurrenceId };
  });
}
