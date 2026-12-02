// The page header primitive (DESIGN-PORTAL §4.3): title block left, actions
// right, and the 390 stack — below `sm` the actions drop under the copy.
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
	it('renders the h1, subtitle and eyebrow as the page title block', () => {
		const { getByRole, getByText } = render(PageHeader, {
			props: {
				title: 'Posts',
				subtitle: 'Write, publish, and tend the blog.',
				eyebrow: 'Content'
			}
		});
		const heading = getByRole('heading', { level: 1 });
		expect(heading.textContent?.trim()).toBe('Posts');
		expect(heading.className).toContain('font-brand');
		expect(getByText('Write, publish, and tend the blog.')).toBeTruthy();
		expect(getByText('Content')).toBeTruthy();
	});

	it('stacks by default (390) and becomes a row from sm up', () => {
		const { container } = render(PageHeader, {
			props: { title: 'Posts', subtitle: 'x' }
		});
		const header = container.querySelector('header');
		expect(header, 'the header element').toBeTruthy();
		expect(header!.className).toContain('flex-col');
		expect(header!.className).toContain('sm:flex-row');
		expect(header!.className).toContain('sm:items-end');
	});

	it('renders the crumb above the title and the actions after the title block', () => {
		const { container, getByRole, getByText } = render(PageHeader, {
			props: { title: 'Profile', crumb, actions }
		});
		const header = container.querySelector('header')!;
		const copy = header.children[0];
		const actionZone = header.children[1];
		expect(copy.querySelector('nav')?.getAttribute('aria-label')).toBe('Breadcrumb');
		expect(copy.querySelector('nav')?.textContent).toContain('Posts');
		expect(getByRole('heading', { level: 1 }).textContent?.trim()).toBe('Profile');
		expect(actionZone.contains(getByText('New post'))).toBe(true);
		expect(copy.contains(getByText('New post'))).toBe(false);
	});

	it('renders no action zone when the snippet is absent', () => {
		const { container } = render(PageHeader, { props: { title: 'Tags' } });
		expect(container.querySelector('header')!.children).toHaveLength(1);
	});
});
