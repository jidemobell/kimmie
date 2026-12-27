import type { Milestone } from '../../shared/types';
import { daysBetweenDateKeys, formatDateKeyShort } from './time';

export type PlanTimingTone =
  | 'countdown'
  | 'upcoming'
  | 'progress'
  | 'overdue'
  | 'done'
  | 'unset';

export interface PlanTiming {
  /** Large number/word shown on the Our day card. */
  big: string;
  unit: string;
  tail: string;
  headline: string;
  detail: string;
  /** Compact text for the Hug List card. */
  summary: string;
  progressPct: number | null;
  tone: PlanTimingTone;
}

const dayWord = (days: number): string => (Math.abs(days) === 1 ? 'day' : 'days');

/**
 * Resolves a plan's stored link to an href. Same-origin paths (like /api/plan)
 * get the current member token so private Kimmie pages open in the browser.
 */
export function planLinkHref(link: string, token: string): string {
  if (!link.startsWith('/')) {
    return link;
  }
  const separator = link.includes('?') ? '&' : '?';
  return `${link}${separator}token=${encodeURIComponent(token)}`;
}

/**
 * Planner counter for a milestone: countdown to target, "Day X of Y" while in
 * progress, or a gentle note when dates aren't set yet.
 */
export function getPlanTiming(plan: Milestone, todayKey: string): PlanTiming {
  const { startDate, targetDate, done, date } = plan;

  if (done) {
    const when = date ? formatDateKeyShort(date) : '';
    return {
      big: 'Done',
      unit: '',
      tail: when ? `on ${when}` : 'ticked off',
      headline: when ? `Done on ${when}` : 'Ticked off',
      detail: 'Ticked off — nice one.',
      summary: when ? `Ticked off ${when}` : 'Ticked off',
      progressPct: 100,
      tone: 'done',
    };
  }

  if (!startDate && !targetDate) {
    return {
      big: 'No dates',
      unit: '',
      tail: 'yet — add one to start counting',
      headline: 'No dates yet',
      detail: 'Add a start or target date in Edit to start the counter.',
      summary: 'No start or target date yet',
      progressPct: null,
      tone: 'unset',
    };
  }

  if (startDate && todayKey < startDate) {
    const daysToStart = daysBetweenDateKeys(todayKey, startDate);
    const detailParts = [`Starts ${formatDateKeyShort(startDate)}`];
    if (targetDate) {
      detailParts.push(`target ${formatDateKeyShort(targetDate)}`);
    }
    return {
      big: String(daysToStart),
      unit: dayWord(daysToStart),
      tail: 'until this plan starts',
      headline: `${daysToStart} ${dayWord(daysToStart)} until it starts`,
      detail: detailParts.join(' · '),
      summary: `${daysToStart} ${dayWord(daysToStart)} until start${
        targetDate ? ` · target ${formatDateKeyShort(targetDate)}` : ''
      }`,
      progressPct: 0,
      tone: 'upcoming',
    };
  }

  const dayNumber = startDate ? daysBetweenDateKeys(startDate, todayKey) + 1 : null;
  const totalDays =
    startDate && targetDate ? daysBetweenDateKeys(startDate, targetDate) + 1 : null;

  if (targetDate) {
    const toTarget = daysBetweenDateKeys(todayKey, targetDate);

    if (toTarget >= 0) {
      const detailParts: string[] = [];
      if (dayNumber !== null && totalDays !== null) {
        detailParts.push(`Day ${dayNumber} of ${totalDays}`);
      } else if (dayNumber !== null) {
        detailParts.push(`Day ${dayNumber}`);
      }
      if (startDate) {
        detailParts.push(`${formatDateKeyShort(startDate)} → ${formatDateKeyShort(targetDate)}`);
      } else {
        detailParts.push(`Target ${formatDateKeyShort(targetDate)}`);
      }

      const big = toTarget === 0 ? 'Today' : String(toTarget);
      const unit = toTarget > 0 ? dayWord(toTarget) : '';
      const tail = toTarget === 0 ? 'is the target' : 'to go';
      let progressPct: number | null = null;
      if (startDate) {
        const span = daysBetweenDateKeys(startDate, targetDate);
        const elapsed = daysBetweenDateKeys(startDate, todayKey);
        progressPct = span <= 0 ? 100 : Math.max(0, Math.min(100, Math.round((elapsed / span) * 100)));
      }

      const countdownText =
        toTarget === 0 ? 'Target is today' : `${toTarget} ${dayWord(toTarget)} to go`;
      const summary = `${countdownText}${
        dayNumber !== null && totalDays !== null ? ` · Day ${dayNumber} of ${totalDays}` : ''
      }`;

      return {
        big,
        unit,
        tail,
        headline: `${big}${unit ? ` ${unit}` : ''} ${tail}`,
        detail: detailParts.join(' · '),
        summary,
        progressPct,
        tone: 'countdown',
      };
    }

    const overdueDays = Math.abs(toTarget);
    if (dayNumber !== null && startDate) {
      const detailParts = [
        `Started ${formatDateKeyShort(startDate)}`,
        `target was ${formatDateKeyShort(targetDate)}`,
      ];
      if (totalDays !== null) {
        detailParts.push(`${totalDays}-day plan`);
      }
      return {
        big: `Day ${dayNumber}`,
        unit: '',
        tail: 'and counting',
        headline: `Day ${dayNumber} and counting`,
        detail: `${detailParts.join(' · ')} · ${overdueDays} ${dayWord(overdueDays)} past target`,
        summary: `Day ${dayNumber} · ${overdueDays} ${dayWord(overdueDays)} past target`,
        progressPct: 100,
        tone: 'overdue',
      };
    }
    return {
      big: String(overdueDays),
      unit: dayWord(overdueDays),
      tail: 'past the target',
      headline: `${overdueDays} ${dayWord(overdueDays)} past the target`,
      detail: `Target was ${formatDateKeyShort(targetDate)}`,
      summary: `${overdueDays} ${dayWord(overdueDays)} past target`,
      progressPct: 100,
      tone: 'overdue',
    };
  }

  const day = dayNumber ?? 1;
  return {
    big: `Day ${day}`,
    unit: '',
    tail: 'and counting',
    headline: `Day ${day} and counting`,
    detail: `Started ${formatDateKeyShort(startDate as string)} · no target date yet`,
    summary: `Day ${day} · started ${formatDateKeyShort(startDate as string)}`,
    progressPct: null,
    tone: 'progress',
  };
}
