import { resolveThemePair } from '#lib/theme.ts';
import { availableMode } from '#lib/theme-registry.ts';
import { parseAutosaveSeconds } from '#lib/pending-edit.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ cookies }) => {
	const pair = resolveThemePair(cookies.get('theme'));
	return {
		// `system` is resolved client-side (the OS is not visible here), but
		// an UNAVAILABLE preference is clamped NOW so first paint never
		// receives e.g. portal-system against a dark-only theme's palette
		// (the client would otherwise correct it after hydration).
		theme: { theme: pair.theme, mode: availableMode(pair.theme, pair.mode) },
		// Editor autosave staleness bound (seconds): vault-fed (kv/mellon/shared
		// via the app-config feed), code-default 60 when unset/invalid — dev and
		// bare-k3d never seed it and never should have to.
		autosaveSeconds: parseAutosaveSeconds(process.env['EDITOR_AUTOSAVE_SECONDS'])
	};
};
