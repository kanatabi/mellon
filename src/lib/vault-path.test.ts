import { describe, expect, it } from 'vitest';
import { firstEnvFor, groupVaultPaths, vaultPathHref, type VaultPath } from './vault-path.ts';

const paths: VaultPath[] = [
	{ app: 'lumen', env: 'production' },
	{ app: 'lumen', env: 'staging' },
	{ app: 'earendil', env: 'production' },
	{ app: 'lumen', env: 'production' }
];

describe('the Vault path crumb arithmetic', () => {
	it('groups one entry per app, deduping envs and sorting apps', () => {
		expect(groupVaultPaths(paths)).toEqual([
			{ app: 'earendil', envs: ['production'] },
			{ app: 'lumen', envs: ['production', 'staging'] }
		]);
	});

	it('picks the loaded first env on an app switch, else the fallback', () => {
		const apps = groupVaultPaths(paths);
		expect(firstEnvFor(apps, 'lumen')).toBe('production');
		expect(firstEnvFor(apps, 'earendil')).toBe('production');
		expect(firstEnvFor(apps, 'unknown', 'staging')).toBe('staging');
	});

	it('stays on Values and keeps the selected path in the URL', () => {
		expect(vaultPathHref('/configs/vault', 'lumen', 'staging')).toBe(
			'/configs/vault?app=lumen&env=staging'
		);
	});

	it('stays on Compare and drops the previous version pair', () => {
		expect(vaultPathHref('/configs/compare', 'earendil', 'production')).toBe(
			'/configs/compare?app=earendil&env=production'
		);
	});

	it('encodes names and never invents an app or env', () => {
		expect(vaultPathHref('/configs/vault', 'a b', 'x/y')).toBe(
			'/configs/vault?app=a%20b&env=x%2Fy'
		);
		expect(vaultPathHref('/configs/vault', '', '')).toBe('/configs/vault');
		expect(vaultPathHref('/configs/compare', 'lumen', '')).toBe('/configs/compare?app=lumen');
	});

	it('falls back to Values for any other surface', () => {
		expect(vaultPathHref('/configs/unknown', 'lumen', 'production')).toBe(
			'/configs/vault?app=lumen&env=production'
		);
	});
});
