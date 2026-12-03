// The users page has TWO gates: the local cookie check (no dead session ever
// dials lumen) and the users:manage courtesy gate (a scope-less principal is
// redirected before the list is rendered). Lumen still answers 403 underneath;
// this pins the portal's half of that contract.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminApi, Principal } from '#lib/api/types.ts';

vi.mock('#lib/api/index.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/api/index.ts')>();
	return { ...actual, createApi: vi.fn() };
});

import { createApi } from '#lib/api/index.ts';
import { load } from './+page.server';

const principal = (scopes: string[]): Principal => ({
	id: 'u-gofar',
	username: 'gofar',
	name: 'Gofar',
	email: 'gofar@gofar.id',
	scopes,
	mustChange: false,
	disabled: false
});

function event(cookie: string | undefined = 'session-token') {
	return {
		cookies: { get: () => cookie },
		url: new URL('http://localhost/admin/users')
	} as unknown as Parameters<typeof load>[0];
}

const apiWith = (who: Principal) => ({
	whoami: vi.fn().mockResolvedValue(who),
	listUsers: vi.fn().mockResolvedValue([]),
	listScopes: vi.fn().mockResolvedValue([])
});

describe('the users page server gate', () => {
	beforeEach(() => {
		vi.mocked(createApi).mockReset();
	});

	it('sends a dead session to login without dialing lumen', async () => {
		await expect(load(event(''))).rejects.toMatchObject({
			status: 303,
			location: '/login?next=%2Fadmin%2Fusers'
		});
		expect(createApi).not.toHaveBeenCalled();
	});

	it('redirects a principal without users:manage to settings', async () => {
		vi.mocked(createApi).mockReturnValue(
			apiWith(principal(['content:manage'])) as unknown as AdminApi
		);
		await expect(load(event())).rejects.toMatchObject({
			status: 307,
			location: '/settings'
		});
	});

	it('loads the roster and the catalog for users:manage', async () => {
		const api = apiWith(principal(['users:manage']));
		vi.mocked(createApi).mockReturnValue(api as unknown as AdminApi);

		await expect(load(event())).resolves.toMatchObject({
			users: [],
			catalog: [],
			self: { username: 'gofar' }
		});
		expect(api.listUsers).toHaveBeenCalledOnce();
		expect(api.listScopes).toHaveBeenCalledOnce();
	});
});
