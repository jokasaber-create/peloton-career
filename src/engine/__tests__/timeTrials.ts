import { buildStageFromCalendarEvent, CalendarEvent } from '../../data/seasonCalendar';

/** Time trials are ridden in Quick Race only. These two keep a named field of specialists for the tests. */
const event = (over: Pick<CalendarEvent, 'id' | 'tier' | 'featuredRivals'> & Partial<CalendarEvent>): CalendarEvent => ({
  dateLabel: 'Jun 14',
  categoryLabel: 'Test',
  name: 'Chrono de la Côte (TT)',
  region: 'Brittany, France',
  baseStageId: 'coastal-chrono-tt',
  format: 'tt',
  dailyObjectiveTheme: 'sprint_chase',
  description: 'Against the clock.',
  ...over,
});

export const PRO_TT = buildStageFromCalendarEvent(event({ id: 'pro-3-chrono', tier: 'proteam', distanceKmOverride: 10.5, featuredRivals: ['urr-1', 'q36-1', 'tud-2', 'cof-5', 'ten-2'] }));
export const TOUR_TT = buildStageFromCalendarEvent(event({ id: 'wt-3-tdf-1', tier: 'worldtour', featuredRivals: ['ltk-4', 'rbh-1', 'igd-4', 'uae-1', 'vis-1'], isTourStage: true, tourStageNumber: 1 }));
