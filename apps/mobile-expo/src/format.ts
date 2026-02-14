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
