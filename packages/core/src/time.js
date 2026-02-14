import { JST_TIMEZONE } from './constants.js';
export function nowUtcIso(date = new Date()) {
    return date.toISOString();
}
export function toJstDateParts(date = new Date()) {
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
export function calculateAgeInJst(birthDate, now = new Date()) {
    const [birthYear, birthMonth, birthDay] = birthDate.split('-').map(Number);
    const { year, month, day } = toJstDateParts(now);
    let age = year - birthYear;
    if (month < birthMonth || (month === birthMonth && day < birthDay)) {
        age -= 1;
    }
    return age;
}
export function nowUnixSeconds(date = new Date()) {
    return Math.floor(date.getTime() / 1000);
}
export function addMinutes(date, minutes) {
    return new Date(date.getTime() + minutes * 60_000);
}
export function addDays(date, days) {
    return new Date(date.getTime() + days * 24 * 60 * 60_000);
}
export function toJstDayStart(date) {
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: JST_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    });
    const dayString = formatter.format(date);
    return new Date(`${dayString}T00:00:00+09:00`);
}