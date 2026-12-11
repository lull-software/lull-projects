<script lang="ts">
	import { onMount } from 'svelte';
	import { habitsManager, habitsState, kindLabel } from '$lib/plugins/HabitsManager.svelte';
	import type { HistoryDay, HistoryHabit } from '$lib/plugins/types';
	import { cn } from '$lib/utils';

	onMount(() => void habitsManager.loadHistory());

	const history = $derived(habitsState.history);

	const weeks = $derived.by(() => {
		const out: (HistoryDay | null)[][] = [];
		for (const [i, day] of (history?.days ?? []).entries()) {
			if (i % 7 === 0) out.push([]);
			out[out.length - 1].push(day);
		}
		const last = out.at(-1);
		while (last && last.length < 7) last.push(null);
		return out;
	});

	const months = $derived(
		weeks.map((week, i) => {
			const month = week[0]?.date.slice(0, 7);
			const previous = weeks[i - 1]?.[0]?.date.slice(0, 7);
			const next = weeks[i + 2]?.[0]?.date.slice(0, 7);
			if (!month || month === previous || (i === 0 && next !== month)) return '';
			return asDate(`${month}-01`).toLocaleDateString('en-US', { month: 'short' });
		})
	);

	let hover = $state<{ day: HistoryDay; left: number; top: number } | null>(null);

	function asDate(ymd: string) {
		return new Date(`${ymd}T00:00:00`);
	}

	function label(day: HistoryDay): string {
		const date = asDate(day.date).toLocaleDateString('en-US', {
			weekday: 'short',
			month: 'short',
			day: 'numeric'
		});
		return day.state === 'nodata' ? `${date}, no note` : `${date}, ${day.done} of ${day.goal}`;
	}

	const PARTIAL_LOW = '#52555E';
	const PARTIAL_HIGH = '#8C909A';

	function cellColor(day: HistoryDay): string {
		switch (day.state) {
			case 'full':
				return '#E6E7EA';
			case 'partial':
				return day.ratio < 0.5 ? PARTIAL_LOW : PARTIAL_HIGH;
			case 'none':
				return '#26272B';
			case 'nodata':
				return '#1B1C1F';
		}
	}

	function onpointerover(event: PointerEvent) {
		const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-day]');
		const day = cell && history?.days[Number(cell.dataset.day)];
		if (!cell || !day) return;
		hover = {
			day,
			left: cell.offsetLeft + cell.offsetWidth / 2,
			top: cell.offsetTop
		};
	}

	function percent(rate: number | null): string {
		return rate === null ? 'No data' : `${Math.round(rate * 100)}%`;
	}

	function detail(habit: HistoryHabit): string {
		if (habit.kind === 'usual') {
			const misses = habit.misses ?? 0;
			const days = habit.done + misses;
			if (misses === 0) return `No misses in ${days} days`;
			return `${misses} ${misses === 1 ? 'miss' : 'misses'} in ${days} days`;
		}
		const logged = `${habit.done} of ${habit.logged} logged days`;
		if (!habit.weeks) return logged;
		const met = habit.weeks.filter((w) => w.met).length;
		return `${logged}, target met ${met} of ${habit.weeks.length} weeks`;
	}

	const short = (ymd: string) =>
		asDate(ymd).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	const rangeLabel = $derived(history ? `${short(history.from)} to ${short(history.to)}` : '');
	const dayNames = ['Mon', '', 'Wed', '', 'Fri', '', ''];
	const cell = 'block size-[13px] rounded-[2px] sm:size-[16px] md:size-[22px]';
</script>

<div class="flex flex-col gap-10 max-md:gap-7">
	{#if !history}
		<div class="cut h-[280px] animate-pulse bg-[#111113]" aria-label="Loading history"></div>
	{:else}
		<section
			aria-labelledby="graph-title"
			class="cut flex flex-col gap-5 bg-[#111113] px-8 pt-6.5 pb-6 max-md:px-5.5 max-md:pt-5.5"
		>
			<div class="flex flex-col gap-1">
				<div class="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
					<h2 id="graph-title" class="text-[15px] font-medium text-[#E6E7EA]">
						Last {weeks.length} weeks
					</h2>
					<span class="text-[13px] text-[#7E8189]">{rangeLabel}</span>
				</div>
				<p>
					{history.summary.fullDays} full days and {history.summary.loggedDays} logged days out of
					{history.summary.calendarDays}
				</p>
			</div>

			<div class="overflow-x-auto pb-1">
				<div
					class="relative inline-flex gap-[3px]"
					role="presentation"
					{onpointerover}
					onpointerleave={() => (hover = null)}
				>
					<div class="flex flex-col gap-[3px] pt-[18px] pr-2">
						{#each dayNames as name, i (i)}
							<span
								class="flex h-[13px] items-center text-[11px] leading-none text-[#7E8189] sm:h-[16px] md:h-[22px]"
								>{name}</span
							>
						{/each}
					</div>
					{#each weeks as week, w (w)}
						<div class="flex flex-col gap-[3px]">
							<span class="relative h-[15px]">
								<span
									class="absolute top-0 left-0 text-[11px] leading-none whitespace-nowrap text-[#7E8189]"
									>{months[w]}</span
								>
							</span>
							{#each week as day, d (d)}
								{#if day}
									<span
										data-day={w * 7 + d}
										class={cn(
											cell,
											hover?.day === day &&
												'ring-1 ring-[#C2C5CB] ring-offset-1 ring-offset-[#111113]'
										)}
										style:background-color={cellColor(day)}
										aria-label={label(day)}
									></span>
								{:else}
									<span class={cell}></span>
								{/if}
							{/each}
						</div>
					{/each}

					{#if hover}
						<div
							class="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-[2px] bg-[#1E1F23] px-2.5 py-1 text-[12.5px] whitespace-nowrap text-[#E6E7EA]"
							style:left="{hover.left}px"
							style:top="{hover.top - 8}px"
						>
							{label(hover.day)}
						</div>
					{/if}
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-[#7E8189]">
				<span class="flex items-center gap-2">
					<span class="size-[11px] rounded-[2px] bg-[#1B1C1F]"></span>
					No note
				</span>
				<span class="flex items-center gap-2">
					<span class="size-[11px] rounded-[2px] bg-[#26272B]"></span>
					Nothing ticked
				</span>
				<span class="flex items-center gap-1.5">
					Part
					<span class="size-[11px] rounded-[2px]" style:background-color={PARTIAL_LOW}></span>
					<span class="size-[11px] rounded-[2px]" style:background-color={PARTIAL_HIGH}></span>
				</span>
				<span class="flex items-center gap-2">
					<span class="size-[11px] rounded-[2px] bg-[#E6E7EA]"></span>
					Goal met
				</span>
			</div>
		</section>

		<section aria-labelledby="graph-by-habit" class="flex flex-col">
			<h2 id="graph-by-habit" class="mb-1 pl-3.5 text-[13px] text-[#7E8189]">By habit</h2>
			{#if history.habits.length === 0}
				<p class="pl-3.5 text-[#7E8189]">No habits to show yet.</p>
			{:else}
				{#each history.habits as habit (habit.name)}
					<div
						class="flex min-h-[52px] flex-col gap-1.5 rounded-[2px] px-3.5 py-2.5 hover:bg-[#111113] md:flex-row md:items-center md:gap-5"
					>
						<div class="flex min-w-0 items-baseline gap-2.5 md:w-[190px] md:shrink-0">
							<span class="truncate text-[#E6E7EA]">{habit.name}</span>
							<span class="shrink-0 text-[13px] text-[#7E8189]"
								>{kindLabel({ kind: habit.kind, times: habit.weeks?.at(-1)?.target })}</span
							>
						</div>
						<p class="min-w-0 flex-1 text-[13.5px]">{detail(habit)}</p>
						<div class="flex items-center gap-3 md:w-[132px] md:shrink-0">
							<span class="h-1 flex-1 overflow-hidden rounded-[2px] bg-[#26272B]">
								<span
									class="block h-full rounded-[2px] bg-[#C2C5CB]"
									style:width="{Math.round((habit.rate ?? 0) * 100)}%"
								></span>
							</span>
							<span class="w-10 text-right text-[13px] text-[#C2C5CB] tabular-nums"
								>{percent(habit.rate)}</span
							>
						</div>
					</div>
				{/each}
			{/if}
		</section>
	{/if}
</div>
