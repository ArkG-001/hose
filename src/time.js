const DATE_FORMATTER = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false
});

export function formatDateKey(date) {
  return DATE_FORMATTER.format(date);
}

export function formatTimestampKey(date) {
  return DATE_TIME_FORMATTER.format(date).replace(" ", "_").replaceAll(":", "-");
}

export function formatDisplayTime(date) {
  return `${formatDateKey(date)} ${DATE_TIME_FORMATTER.format(date).split(" ")[1]}`;
}

export function getPreviousDateKey(date) {
  const previous = new Date(date);
  previous.setDate(previous.getDate() - 1);
  return formatDateKey(previous);
}

function getNextHourlyRunTime(now) {
  const candidate = new Date(now);
  candidate.setMinutes(0, 0, 0);
  candidate.setHours(candidate.getHours() + 1);
  return candidate;
}

function getNextDailyRunTime(now, hour, minute, second = 0) {
  const candidate = new Date(now);
  candidate.setHours(hour, minute, second, 0);

  if (candidate <= now) {
    candidate.setDate(candidate.getDate() + 1);
  }

  return candidate;
}

export function getNextRunTime(now) {
  const candidates = [
    getNextHourlyRunTime(now),
    getNextDailyRunTime(now, 9, 20, 0),
    getNextDailyRunTime(now, 9, 40, 0)
  ];

  return candidates.sort((left, right) => left.getTime() - right.getTime())[0];
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
