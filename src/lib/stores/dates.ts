import type { Task } from '$lib/models/Task';
import { formatLocalDateYMD } from '$lib/utils/DateHelper';

const asDate = (ymd: string) => new Date(`${ymd}T00:00:00`);

export function addDays(ymd: string, days: number): string {
	const date = asDate(ymd);
	date.setDate(date.getDate() + days);
	return formatLocalDateYMD(date);
}

function daysBetween(from: string, to: string): number {
	return Math.round((asDate(to).getTime() - asDate(from).getTime()) / 86_400_000);
}

export function tomorrowYMD(today: string = formatLocalDateYMD(new Date())): string {
	return addDays(today, 1);
}

export function nextWeekMondayYMD(today: string = formatLocalDateYMD(new Date())): string {
	const days = (8 - asDate(today).getDay()) % 7 || 7;
	return addDays(today, days === 1 ? 8 : days);
}

export function weekday(ymd: string): string {
	return asDate(ymd).toLocaleDateString('en-GB', { weekday: 'short' });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dayMonth(ymd: string, today: string): string {
	const [year, month, day] = ymd.split('-').map(Number);
	const sameYear = ymd.slice(0, 4) === today.slice(0, 4);
	return `${day} ${MONTHS[month - 1]}${sameYear ? '' : ` ${year}`}`;
}

export function relativeDay(ymd: string, today: string): string {
	const days = daysBetween(today, ymd);
	if (days === 0) return 'Today';
	if (days === -1) return 'Yesterday';
	if (days > 0 && days < 7) return weekday(ymd);
	return dayMonth(ymd, today);
}

export function midSentence(day: string): string {
	return day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day;
}

export function relativeDueLabel(ymd: string, today: string): string {
	return `Due ${midSentence(relativeDay(ymd, today))}`;
}

export function taskDateLabel(task: Task, today: string): { text: string; late: boolean } | null {
	if (task.status === 'Done') {
		return task.done
			? { text: `Done ${midSentence(relativeDay(task.done, today))}`, late: false }
			: null;
	}
	if (task.due) return { text: relativeDueLabel(task.due, today), late: task.due < today };
	if (task.doDate) return { text: relativeDay(task.doDate, today), late: false };
	return null;
}

export const shortDate = relativeDay;

export function longDate(date: Date): string {
	const day = date.toLocaleDateString('en-GB', { weekday: 'long' });
	const rest = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
	return `${day}, ${rest}`;
}

export function longDateYMD(ymd: string): string {
	return longDate(asDate(ymd));
}

export interface DatePreset {
	id: 'today' | 'tomorrow' | 'next-week';
	label: string;
	hint: string;
	ymd: string;
}

export function datePresets(today: string): DatePreset[] {
	const tomorrow = tomorrowYMD(today);
	const monday = nextWeekMondayYMD(today);
	return [
		{ id: 'today', label: 'Today', hint: weekday(today), ymd: today },
		{ id: 'tomorrow', label: 'Tomorrow', hint: weekday(tomorrow), ymd: tomorrow },
		{
			id: 'next-week',
			label: 'Next week',
			hint: `${weekday(monday)} ${dayMonth(monday, today)}`,
			ymd: monday
		}
	];
}
