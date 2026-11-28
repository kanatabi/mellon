import { describe, expect, it } from 'vitest';
import { AdminApiError } from '../api/types.ts';
import {
	PRIVATE_CACHE_CONTROL,
	financeCreateStatus,
	privateError,
	privateJson,
	privateNoContent
} from './private-response.ts';

describe('private finance responses', () => {
	it('JSON responses carry no-store and a JSON content type', async () => {
		const response = privateJson({ workspace: { id: 'w1' } }, { status: 201 });
		expect(response.status).toBe(201);
		expect(response.headers.get('cache-control')).toBe(PRIVATE_CACHE_CONTROL);
		expect(response.headers.get('content-type')).toContain('application/json');
		expect(await response.json()).toEqual({ workspace: { id: 'w1' } });
	});

	it('a caller cannot accidentally drop the header by passing its own', () => {
		const response = privateJson({}, { headers: { 'cache-control': 'public' } });
		expect(response.headers.get('cache-control')).toBe(PRIVATE_CACHE_CONTROL);
	});

	it('bodyless successes carry no-store too', () => {
		const response = privateNoContent();
		expect(response.status).toBe(204);
		expect(response.headers.get('cache-control')).toBe(PRIVATE_CACHE_CONTROL);
	});
});

describe('relay error envelope', () => {
	it('forwards structured fields (currentVersion) and no-store', async () => {
		const response = privateError(
			409,
			new AdminApiError(409, 'version conflict', undefined, { currentVersion: 3 })
		);
		expect(response.status).toBe(409);
		expect(response.headers.get('cache-control')).toBe(PRIVATE_CACHE_CONTROL);
		expect(await response.json()).toEqual({
			error: 'version conflict',
			currentVersion: 3
		});
	});
});

describe('finance create status', () => {
	it('is 201 fresh and 200 on replay', () => {
		expect(financeCreateStatus(false)).toBe(201);
		expect(financeCreateStatus(true)).toBe(200);
	});
});
