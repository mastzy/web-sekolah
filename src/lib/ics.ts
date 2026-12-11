import type { AcademicEvent } from '../types/educore';

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function toIcsDateValue(isoDate: string): string {
  return isoDate.slice(0, 10).replace(/-/g, '');
}

function addDaysYmd(isoDate: string, days: number): string {
  const base = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10).replace(/-/g, '');
}

export function generateAcademicCalendarIcs(
  events: AcademicEvent[],
  calendarName = 'Kalender Akademik NexusCampus SIM'
): string {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NexusCampus SIM//Academic Calendar//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const ev of events) {
    const dtStart = toIcsDateValue(ev.start_date);
    // RFC 5545 all-day DTEND is exclusive (+1 day)
    const dtEnd = addDaysYmd(ev.end_date || ev.start_date, 1);
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@educore.local`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    if (ev.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    }
    lines.push(`CATEGORIES:${escapeIcsText(ev.event_type.toUpperCase())}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
