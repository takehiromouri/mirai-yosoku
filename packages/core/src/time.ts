import { JST_TIMEZONE } from '@core/constants';

export function nowUtcIso(date = new Date()): string {
  return date.toISOString();
}

export function toJstDateParts(date = new Date()): { year: number; month: number; day: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: JST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);

  return { year, month, day };
}

export function calculateAgeInJst(birthDate: string, now = new Date()): number {
  const [birthYear, birthMonth, birthDay] = birthDate.split('-').map(Number);
  const { year, month, day } = toJstDateParts(now);

  let age = year - birthYear;
  if (month < birthMonth || (month === birthMonth && day < birthDay)) {
    age -= 1;
  }

  return age;
}

export function nowUnixSeconds(date = new Date()): number {
  return Math.floor(date.getTime() / 1000);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60_000);
}

export function toJstDayStart(date: Date): Date {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: JST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const dayString = formatter.format(date);
  return new Date(`${dayString}T00:00:00+09:00`);
}
