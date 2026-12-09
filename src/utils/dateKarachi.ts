export const PAKISTAN_TIMEZONE = 'Asia/Karachi';

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/**
 * Returns YYYY-MM-DD strictly in Pakistan Standard Time (Asia/Karachi).
 */
export function getKarachiDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PAKISTAN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2025';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns HH:mm in 24-hour format in Asia/Karachi timezone.
 */
export function getKarachiTimeString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: PAKISTAN_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function getKarachiMonthYear(date: Date = new Date()): {
  year: number;
  month: number; // 1-12
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "December 2026"
} {
  const iso = getKarachiDateString(date);
  const [yStr, mStr] = iso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  return {
    year,
    month,
    monthKey: `${yStr}-${mStr}`,
    monthLabel: `${MONTH_NAMES[Math.max(0, month - 1)]} ${year}`,
  };
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  utc.setUTCDate(utc.getUTCDate() + deltaDays);
  const ny = utc.getUTCFullYear();
  const nm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(utc.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function getIsoWeekdayLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][utc.getUTCDay()] ?? 'Mon';
}

export function formatShortDateLabel(isoDate: string): string {
  const [, m, d] = isoDate.split('-').map(Number);
  return `${String(d || 1).padStart(2, '0')} ${SHORT_MONTH_NAMES[(m || 1) - 1] ?? 'Jan'}`;
}

export function formatDisplayDatePK(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${SHORT_MONTH_NAMES[(m || 1) - 1] ?? 'Jan'}, ${y}`;
}

/**
 * Counts Mon-Sat working days in a YYYY-MM month (up to `capIsoDate` if provided and within month).
 */
export function getWorkingDatesInMonth(year: number, month1To12: number, capIsoDate?: string): string[] {
  const daysInMonth = new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
  const dates: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month1To12).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (capIsoDate && iso > capIsoDate) break;
    const utcDay = new Date(Date.UTC(year, month1To12 - 1, d)).getUTCDay();
    if (utcDay !== 0) {
      dates.push(iso);
    }
  }
  return dates;
}
