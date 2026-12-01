const IST_TIME_ZONE = 'Asia/Kolkata';

function dateParts(date, options) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIME_ZONE,
    ...options,
  }).formatToParts(date);

  return parts.reduce((acc, part) => {
    if (part.type !== 'literal') acc[part.type] = part.value;
    return acc;
  }, {});
}

/** Stable per-day key used for download quotas (IST calendar day). */
export function istDateKey(date = new Date()) {
  const { year, month, day } = dateParts(date, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return `${year}-${month}-${day}`;
}

/** 10:00 AM–11:59 AM IST gets light theme; noon and every other time get dark. */
export function themeForIstLogin(date = new Date()) {
  const { hour } = dateParts(date, {
    hour: '2-digit',
    hourCycle: 'h23',
  });

  const hourNumber = Number(hour);
  return hourNumber >= 10 && hourNumber < 12 ? 'light' : 'dark';
}

export function formatIstDateTime(date = new Date()) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
