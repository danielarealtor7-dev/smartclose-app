import { addDays, isWeekend, format, parseISO, differenceInCalendarDays } from 'date-fns'

/**
 * Returns the current date (YYYY-MM-DD) in America/New_York timezone.
 */
export function getCurrentDateInNY(): string {
  const options: Intl.DateTimeFormatOptions = {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }
  const formatter = new Intl.DateTimeFormat('en-CA', options)
  return formatter.format(new Date())
}

/**
 * Checks if a given date string (YYYY-MM-DD) is in the past compared to today in NY.
 */
export function isOverdue(dateString: string): boolean {
  const todayStr = getCurrentDateInNY()
  return dateString < todayStr
}

/**
 * Adds a specific number of Calendar Days to a date string (YYYY-MM-DD).
 */
export function addCalendarDays(dateString: string, daysToAdd: number): string {
  const date = parseISO(dateString)
  const newDate = addDays(date, daysToAdd)
  return format(newDate, 'yyyy-MM-dd')
}

/**
 * Adds a specific number of Business Days to a date string (YYYY-MM-DD).
 * Skips Saturdays and Sundays.
 */
export function addBusinessDays(dateString: string, daysToAdd: number): string {
  let date = parseISO(dateString)
  let added = 0

  if (daysToAdd === 0) return dateString

  const step = daysToAdd > 0 ? 1 : -1
  const target = Math.abs(daysToAdd)

  while (added < target) {
    date = addDays(date, step)
    if (!isWeekend(date)) {
      added++
    }
  }

  return format(date, 'yyyy-MM-dd')
}

function nthWeekdayOfMonth(year: number, monthIndex0: number, weekday0Sun: number, nth: number): string {
  const first = new Date(Date.UTC(year, monthIndex0, 1))
  const offset = (weekday0Sun - first.getUTCDay() + 7) % 7
  const day = 1 + offset + (nth - 1) * 7
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function lastWeekdayOfMonth(year: number, monthIndex0: number, weekday0Sun: number): string {
  const last = new Date(Date.UTC(year, monthIndex0 + 1, 0))
  const offset = (last.getUTCDay() - weekday0Sun + 7) % 7
  const day = last.getUTCDate() - offset
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function observedFixedHoliday(year: number, month1to12: number, day: number): string {
  const dt = new Date(Date.UTC(year, month1to12 - 1, day))
  const dow = dt.getUTCDay()
  if (dow === 6) {
    // Saturday -> observed Friday
    dt.setUTCDate(dt.getUTCDate() - 1)
  } else if (dow === 0) {
    // Sunday -> observed Monday
    dt.setUTCDate(dt.getUTCDate() + 1)
  }
  return dt.toISOString().slice(0, 10)
}

/**
 * Returns a map of YYYY-MM-DD -> Holiday Name for US Federal Legal Holidays
 * applicable under Florida FR/BAR Standard F (Time).
 */
export function getUSFederalHolidays(year: number): Record<string, string> {
  const holidays: Record<string, string> = {}

  holidays[observedFixedHoliday(year, 1, 1)] = "New Year's Day"
  holidays[nthWeekdayOfMonth(year, 0, 1, 3)] = 'Martin Luther King Jr. Day'
  holidays[nthWeekdayOfMonth(year, 1, 1, 3)] = "Presidents' Day"
  holidays[lastWeekdayOfMonth(year, 4, 1)] = 'Memorial Day'
  holidays[observedFixedHoliday(year, 6, 19)] = 'Juneteenth'
  holidays[observedFixedHoliday(year, 7, 4)] = 'Independence Day'
  holidays[nthWeekdayOfMonth(year, 8, 1, 1)] = 'Labor Day'
  holidays[nthWeekdayOfMonth(year, 9, 1, 2)] = 'Columbus Day'
  holidays[observedFixedHoliday(year, 11, 11)] = 'Veterans Day'
  holidays[nthWeekdayOfMonth(year, 10, 4, 4)] = 'Thanksgiving Day'
  holidays[observedFixedHoliday(year, 12, 25)] = 'Christmas Day'

  return holidays
}

export function getHolidayName(dateString: string): string | null {
  const year = Number(dateString.slice(0, 4))
  if (Number.isNaN(year)) return null
  const map = getUSFederalHolidays(year)
  if (map[dateString]) return map[dateString]
  // Handle New Year's Day observed on Dec 31 of previous year
  const nextYearMap = getUSFederalHolidays(year + 1)
  return nextYearMap[dateString] || null
}

/**
 * Calculates a deadline using Florida FR/BAR Standard F (Time):
 * - Calendar days are used.
 * - Any time period ending on a Saturday, Sunday, or national legal holiday
 *   extends to 5:00 p.m. on the next business day.
 */
export function calculateFRBARDeadline(
  effectiveDate: string,
  calendarDays: number
): { date: string; adjusted: boolean; adjustmentReason?: string } {
  const rawDate = addCalendarDays(effectiveDate, calendarDays)
  let current = rawDate
  const reasons: string[] = []

  // Advance while Saturday, Sunday, or US Federal Legal Holiday
  for (let guard = 0; guard < 10; guard++) {
    const dt = parseISO(current)
    const holiday = getHolidayName(current)
    if (isWeekend(dt)) {
      const dow = dt.getDay()
      reasons.push(dow === 6 ? 'Sábado' : 'Domingo')
      current = addCalendarDays(current, 1)
    } else if (holiday) {
      reasons.push(`Feriado (${holiday})`)
      current = addCalendarDays(current, 1)
    } else {
      break
    }
  }

  return {
    date: current,
    adjusted: current !== rawDate,
    adjustmentReason:
      reasons.length > 0
        ? `Movido del ${rawDate} al siguiente día hábil por caer en ${Array.from(new Set(reasons)).join(' / ')} (Regla FR/BAR Std. F)`
        : undefined,
  }
}

export type UrgencyCategory = 'OVERDUE' | 'DUE_TODAY' | 'NEXT_3_DAYS' | 'NEXT_7_DAYS' | 'FUTURE'

/**
 * Categorizes a date string based on its proximity to today in NY timezone.
 */
export function categorizeUrgency(dateString: string): UrgencyCategory {
  const todayStr = getCurrentDateInNY()

  if (dateString < todayStr) return 'OVERDUE'
  if (dateString === todayStr) return 'DUE_TODAY'

  const targetDate = parseISO(dateString)
  const todayDate = parseISO(todayStr)

  const diff = differenceInCalendarDays(targetDate, todayDate)

  if (diff <= 3) return 'NEXT_3_DAYS'
  if (diff <= 7) return 'NEXT_7_DAYS'

  return 'FUTURE'
}
