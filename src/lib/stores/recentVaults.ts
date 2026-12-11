const KEY = 'lull-projects.vault.recent';
const LIMIT = 6;

export function recentVaults(): string[] {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === 'string') : [];
	} catch {
		return [];
	}
}

export function rememberVault(path: string): void {
	const next = [path, ...recentVaults().filter((p) => p !== path)].slice(0, LIMIT);
	localStorage.setItem(KEY, JSON.stringify(next));
}

export function vaultLabel(path: string): string {
	return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}
