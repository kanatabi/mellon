import type { Snippet } from 'svelte';

export interface DataTableColumn<T> {
	id: string;
	header: string;
	/** Plain cell copy. Rich rows belong in `mobileRow` or a card list. */
	cell: (row: T) => string | number | null | undefined;
	/** Rich desktop cell; wins over `cell` when supplied. */
	cellSnippet?: Snippet<[T]>;
	subtext?: (row: T) => string | null | undefined;
	align?: 'left' | 'right' | 'center';
	/** CSS width for the fixed column grid (e.g. '10rem', '18%', '8ch'). */
	width?: string;
	class?: string;
	headClass?: string;
	sortValue?: (row: T) => string | number | null | undefined;
}

export interface DataTableGroup<T> {
	value: string;
	label: string;
	key: (row: T) => string;
	labelFor?: (key: string) => string;
	summary?: (rows: T[]) => string;
}
