// The page header primitive (DESIGN-PORTAL §4.3): the crumb sits above the
// title row, the title row stays a row at 390, and the h1 is Inter.
import { render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import PageHeader from './page-header.svelte';

const actions = createRawSnippet(() => ({
	render: () => '<button type="button">New post</button>'
}));

const crumb = createRawSnippet(() => ({
	render: () => '<nav aria-label="Breadcrumb"><a href="/posts">Posts</a></nav>'
}));

describe('the page header', () => {
	it('renders the page title as an Inter h1, not the brand face', () => {
		const { getByRole, getByText } = render(PageHeader, {
			props: {
				title: 'Posts',
				subtitle: 'Write, publish, and tend the blog.',
				eyebrow: 'Content'
			}
		});
		const heading = getByRole('heading', { level: 1 });
		expect(heading.textContent?.trim()).toBe('Posts');
		expect(heading.className).toContain('text-2xl');
		expect(heading.className).not.toContain('font-brand');
		expect(getByText('Write, publish, and tend the blog.')).toBeTruthy();
		expect(getByText('Content')).toBeTruthy();
	});

	it('keeps the 390 title row: actions beside the title, top-aligned', () => {
		const { container } = render(PageHeader, {
			props: { title: 'Dashboard', subtitle: 'x', actions }
		});
		const row = container.querySelector('[data-slot="page-header-row"]')!;
		const copy = row.children[0];
		const actionZone = row.querySelector('[data-slot="page-header-actions"]')!;
		expect(row.className).toContain('flex-row');
		expect(row.className).toContain('items-start');
		expect(row.className).not.toContain('flex-col');
		expect(row.className).toContain('justify-between');
		expect(copy.className).toContain('min-w-0');
		expect(actionZone.className).toContain('shrink-0');
		expect(row.className).toContain('sm:items-end');
		expect(row.children[1]).toBe(actionZone);
	});

	it('puts the crumb above the title row and keeps title + actions in that row', () => {
		const { container, getByRole, getByText } = render(PageHeader, {
			props: {
				title: 'Values',
				subtitle: 'lumen / production',
				eyebrow: 'Vault',
				crumb,
				actions
			}
		});
		const header = container.querySelector('[data-slot="page-header"]')!;
		const meta = header.querySelector('[data-slot="page-header-meta"]')!;
		const row = header.querySelector('[data-slot="page-header-row"]')!;
		const heading = getByRole('heading', { level: 1 });
		const actionZone = row.querySelector('[data-slot="page-header-actions"]')!;

		// order: crumb/eyebrow block first, title row second
		expect(header.children[0]).toBe(meta);
		expect(header.children[1]).toBe(row);
		expect(meta.querySelector('nav')?.getAttribute('aria-label')).toBe('Breadcrumb');
		expect(meta.textContent).toContain('Vault');
		expect(meta.contains(heading)).toBe(false);
		expect(row.contains(meta)).toBe(false);

		// row membership: title and actions in the row, action beside the copy
		expect(row.contains(heading)).toBe(true);
		expect(row.contains(actionZone)).toBe(true);
		expect(row.contains(meta.querySelector('nav'))).toBe(false);
		const copy = heading.parentElement!;
		expect(copy.contains(actionZone)).toBe(false);
		expect(copy.children[0]).toBe(heading);
		expect(copy.children[1].textContent).toContain('lumen / production');
		expect(actionZone.contains(getByText('New post'))).toBe(true);
	});

	it('renders no action zone when the snippet is absent', () => {
		const { container } = render(PageHeader, { props: { title: 'Tags' } });
		const row = container.querySelector('[data-slot="page-header-row"]')!;
		expect(row.querySelector('[data-slot="page-header-actions"]')).toBeNull();
		expect(row.children).toHaveLength(1);
	});
});
