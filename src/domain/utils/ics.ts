export interface IcsEventInput {
  id: string;
  title: string;
  description: string;
  startLocal: string; // YYYY-MM-DD or YYYY-MM-DDTHH:mm
  durationMinutes?: number;
  filename?: string;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatUtcStamp(date: Date): string {
  const y = date.getUTCFullYear();
  const mo = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const h = String(date.getUTCHours()).padStart(2, '0');
  const mi = String(date.getUTCMinutes()).padStart(2, '0');
  const s = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${mo}${d}T${h}${mi}${s}Z`;
}

function formatLocalDateTime(localStr: string, addMinutes: number): string {
  const [datePart, timePart] = localStr.split('T');
  const [yStr, mStr, dStr] = (datePart ?? '').split('-');
  const [hStr, minStr] = (timePart ?? '09:00').split(':');

  const dt = new Date(
    Date.UTC(
      Number.parseInt(yStr ?? '2026', 10),
      Number.parseInt(mStr ?? '1', 10) - 1,
      Number.parseInt(dStr ?? '1', 10),
      Number.parseInt(hStr ?? '9', 10),
      Number.parseInt(minStr ?? '0', 10) + addMinutes,
      0
    )
  );

  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const h = String(dt.getUTCHours()).padStart(2, '0');
  const mi = String(dt.getUTCMinutes()).padStart(2, '0');
  return `${y}${mo}${d}T${h}${mi}00`;
}

/**
 * Generates an RFC-5545 compliant .ics calendar string completely offline.
 */
export function buildIcsContent(
  event: IcsEventInput,
  now: Date = new Date()
): string {
  const isAllDay = !event.startLocal.includes('T');
  const uid = `${event.id.replace(/[^a-zA-Z0-9._-]/g, '-')}@car360.local`;
  const dtStamp = formatUtcStamp(now);

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Car360//Offline Vehicle Companion//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
  ];

  if (isAllDay) {
    const compact = event.startLocal.replace(/-/g, '');
    lines.push(`DTSTART;VALUE=DATE:${compact}`);
  } else {
    const duration = event.durationMinutes ?? 60;
    lines.push(`DTSTART:${formatLocalDateTime(event.startLocal, 0)}`);
    lines.push(`DTEND:${formatLocalDateTime(event.startLocal, duration)}`);
  }

  lines.push(`SUMMARY:${escapeIcsText(event.title)}`);
  lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  lines.push('END:VEVENT');
  lines.push('END:VCALENDAR');

  return `${lines.join('\r\n')}\r\n`;
}
