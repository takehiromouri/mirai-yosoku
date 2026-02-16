export function formatJst(iso: string) {
  try {
    return new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatRelativeJa(iso: string): string {
  try {
    const now = Date.now();
    const then = new Date(iso).getTime();
    const diffMs = now - then;
    if (diffMs < 0) return formatJst(iso);

    const seconds = Math.floor(diffMs / 1000);
    if (seconds < 60) return 'たった今';

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}分前`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}時間前`;

    const days = Math.floor(hours / 24);
    if (days === 1) return '昨日';
    if (days < 7) return `${days}日前`;

    const weeks = Math.floor(days / 7);
    if (weeks < 4) return `${weeks}週間前`;

    return formatJst(iso);
  } catch {
    return iso;
  }
}

export function ageFromBirthDate(birthDate: string) {
  const [year, month, day] = birthDate.split('-').map(Number);
  if (!year || !month || !day) {
    return null;
  }

  const nowJst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
  let age = nowJst.getFullYear() - year;
  const hasBirthdayPassed =
    nowJst.getMonth() + 1 > month || (nowJst.getMonth() + 1 === month && nowJst.getDate() >= day);

  if (!hasBirthdayPassed) {
    age -= 1;
  }

  return age;
}
