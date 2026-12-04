/**
 * The Vault path crumb's pure arithmetic (DESIGN-PORTAL §4.4): the shared
 * header renders `app / env` for Values and Compare (the topbar owns `Vault`),
 * and a selection stays on the surface it was made on. The page loads already resolve the
 * URL's default (or the first granted path), so this module never invents an
 * app or env the server did not hand back.
 */
export interface VaultPath {
	app: string;
	env: string;
}

export interface VaultApp {
	app: string;
	envs: string[];
}

/** One entry per app, envs deduped in load order, apps sorted for the menu. */
export function groupVaultPaths(paths: readonly VaultPath[]): VaultApp[] {
	const out: VaultApp[] = [];
	for (const p of paths) {
		const hit = out.find((x) => x.app === p.app);
		if (hit) {
			if (!hit.envs.includes(p.env)) hit.envs.push(p.env);
		} else {
			out.push({ app: p.app, envs: [p.env] });
		}
	}
	return out.sort((a, b) => a.app.localeCompare(b.app));
}

/** The loaded default when an app switch says no env: its first granted one. */
export function firstEnvFor(apps: readonly VaultApp[], app: string, fallback = ''): string {
	return apps.find((a) => a.app === app)?.envs[0] ?? fallback;
}

/**
 * Keep the current surface when the crumb changes the path. Values and
 * Compare keep their route; anything else falls back to Values. Compare
 * deliberately drops the old version pair — a new path clamps its own.
 */
export function vaultPathHref(pathname: string, app: string, env: string): string {
	const base = pathname.startsWith('/configs/compare') ? '/configs/compare' : '/configs/vault';
	const params: string[] = [];
	if (app) params.push(`app=${encodeURIComponent(app)}`);
	if (env) params.push(`env=${encodeURIComponent(env)}`);
	return params.length ? `${base}?${params.join('&')}` : base;
}
