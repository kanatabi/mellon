/**
 * The M1 selection/typeahead ordering guards (source-level because the page
 * owns the async timing): the re-sync effect must never observe a new id
 * before `invalidateAll` lands, and the typeahead must clear stale rows and
 * bump its generation on every close path.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');

function block(functionName: string, until: string): string {
	const start = source.indexOf(`async function ${functionName}`);
	const end = source.indexOf(`async function ${until}`, start + 1);
	expect(start).toBeGreaterThanOrEqual(0);
	expect(end).toBeGreaterThan(start);
	return source.slice(start, end);
}

describe('finance page selection ordering', () => {
	it('creates a workspace, invalidates, then selects it', () => {
		const body = block('createWorkspace', 'invite');
		expect(body.indexOf('await invalidateAll()')).toBeLessThan(
			body.indexOf('selectedId = workspace.id')
		);
	});

	it('accepts an invite, invalidates, then selects its workspace', () => {
		const body = block('acceptInvite', 'declineInvite');
		expect(body.indexOf('await invalidateAll()')).toBeLessThan(
			body.indexOf('selectedId = invite.workspaceId')
		);
	});
});

describe('finance typeahead staleness', () => {
	it('clears previous rows before the debounce timer', () => {
		const start = source.indexOf('function onInviteInput');
		const end = source.indexOf('async function searchPeople', start);
		expect(start).toBeGreaterThanOrEqual(0);
		expect(end).toBeGreaterThan(start);
		const body = source.slice(start, end);
		expect(body.indexOf('people = []')).toBeGreaterThanOrEqual(0);
		expect(body.indexOf('people = []')).toBeLessThan(body.indexOf('setTimeout'));
	});

	it('Escape cancels before the rows guard (pending debounce included)', () => {
		const start = source.indexOf('function onInviteKeydown');
		const end = source.indexOf('async function setRole', start);
		const body = source.slice(start, end);
		expect(body.indexOf("e.key === 'Escape'")).toBeLessThan(body.indexOf('people.length === 0'));
	});

	it('closes through the one generation-bumping helper', () => {
		expect(source).toContain('function closePeople()');
		const close = source.slice(source.indexOf('function closePeople()'));
		expect(close).toContain('peopleGen++');
		expect(close).toContain('clearTimeout(peopleTimer)');
		expect(close).toContain('peopleLoading = false');
		expect(close).toContain('peopleError = null');
		const pickStart = source.indexOf('function pickPerson');
		const pickEnd = source.indexOf('function onInviteKeydown', pickStart);
		expect(pickStart).toBeGreaterThanOrEqual(0);
		expect(pickEnd).toBeGreaterThan(pickStart);
		expect(source.slice(pickStart, pickEnd)).toContain('closePeople()');
	});
});
