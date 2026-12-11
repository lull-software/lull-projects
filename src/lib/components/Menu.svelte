<script lang="ts" module>
	export interface MenuOption {
		id: string;
		label: string;
		group?: string;
		checked?: boolean;
		disabled?: boolean;
		hint?: string;
	}
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { cn } from '$lib/utils';

	let {
		anchor,
		options,
		onselect,
		onclose,
		searchable = false,
		multi = false,
		placeholder = 'Search…',
		width = 220,
		leading
	}: {
		anchor: HTMLElement;
		options: MenuOption[];
		onselect: (id: string) => void;
		onclose: () => void;
		searchable?: boolean;
		multi?: boolean;
		placeholder?: string;
		width?: number;
		leading?: Snippet<[MenuOption]>;
	} = $props();

	let menu = $state<HTMLDivElement>();
	let query = $state('');
	let active = $state(
		untrack(() =>
			multi
				? 0
				: Math.max(
						0,
						options.findIndex((o) => o.checked)
					)
		)
	);
	let position = $state({ top: -9999, left: -9999 });

	const visible = $derived(
		options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
	);

	function search(value: string) {
		query = value;
		active = 0;
	}

	$effect(() => {
		if (!menu) return;
		const rect = anchor.getBoundingClientRect();
		const height = menu.offsetHeight;
		const below = rect.bottom + 4;
		const top = below + height > innerHeight - 8 ? Math.max(8, rect.top - height - 4) : below;
		const left = Math.max(8, Math.min(rect.left, innerWidth - width - 8));
		position = { top, left };
	});

	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	function pick(id: string) {
		onselect(id);
		if (!multi) onclose();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			onclose();
		} else if (event.key === 'ArrowDown') {
			event.preventDefault();
			active = Math.min(visible.length - 1, active + 1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			active = Math.max(0, active - 1);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const option = visible[active];
			if (option && !option.disabled) pick(option.id);
		}
	}

	function onpointerdown(event: PointerEvent) {
		const target = event.target as Node;
		if (!menu?.contains(target) && !anchor.contains(target)) onclose();
	}

	$effect(() => {
		window.addEventListener('keydown', onkeydown, true);
		window.addEventListener('pointerdown', onpointerdown, true);
		return () => {
			window.removeEventListener('keydown', onkeydown, true);
			window.removeEventListener('pointerdown', onpointerdown, true);
		};
	});
</script>

<div
	bind:this={menu}
	use:portal
	role="menu"
	class="fixed z-[60] flex flex-col rounded-[2px] bg-[#151618] p-1.5 text-[15px] shadow-[0_18px_48px_rgba(0,0,0,0.55)]"
	style="top: {position.top}px; left: {position.left}px; width: {width}px"
>
	{#if searchable}
		<input
			value={query}
			oninput={(event) => search(event.currentTarget.value)}
			{@attach (node) => node.focus()}
			{placeholder}
			class="h-10 w-full bg-transparent px-3 text-[#E6E7EA] outline-none placeholder:text-[#7E8189]"
		/>
	{/if}
	<div class="max-h-80 overflow-y-auto">
		{#each visible as option, i (option.id)}
			{#if option.group && option.group !== visible[i - 1]?.group}
				<div class="px-3 pt-2 pb-0.5 text-[13px] text-[#7E8189]">{option.group}</div>
			{/if}
			<button
				role={multi ? 'menuitemcheckbox' : 'menuitemradio'}
				aria-checked={option.checked ?? false}
				class={cn(
					'flex h-10 w-full items-center gap-3 rounded-[2px] px-3 text-left',
					option.checked ? 'text-[#E6E7EA]' : 'text-[#9A9DA4]',
					i === active && !option.disabled && 'bg-[#1E1F23] text-[#E6E7EA]',
					option.disabled && 'cursor-default opacity-50'
				)}
				disabled={option.disabled}
				onpointerenter={() => (active = i)}
				onclick={() => pick(option.id)}
			>
				{@render leading?.(option)}
				<span class="min-w-0 flex-1 truncate">{option.label}</span>
				{#if option.hint}
					<span
						class={cn('shrink-0 text-[13px]', i === active ? 'text-[#9A9DA4]' : 'text-[#7E8189]')}
					>
						{option.hint}
					</span>
				{/if}
				{#if multi && option.checked}
					<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
						<path d="M3 7.3l2.6 2.6L11 4.2" stroke="#C2C5CB" stroke-width="1.4" />
					</svg>
				{/if}
			</button>
		{:else}
			<div class="px-3 py-2 text-[13px] text-[#7E8189]">No matches</div>
		{/each}
	</div>
</div>
