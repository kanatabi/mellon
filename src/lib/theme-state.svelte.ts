import type { ThemeId, ThemeMode, ThemePair, ThemePreference } from './theme.ts';
import { availableMode, CORE_TOKENS } from './theme-registry.ts';
import { getCustomTheme } from './custom-themes.svelte.ts';

/** The OS preference the `system` mode follows. Exported so the pre-paint
 *  script and the tests speak the SAME query. */
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * Runtime theme state, shared by the app chrome and the login screen (both
 * render the toggle), the settings page (segment control + theme grid) and
 * the command palette — ONE behavior behind every door. The SSR cookie +
 * pre-paint script own first paint; this store only tracks post-hydration
 * flips (View Transitions cross-fade).
 *
 * `mode` is the PREFERENCE (light|dark|system). `resolvedMode` is what that
 * preference paints right now — the only thing allowed to index a theme's
 * token block or key `data-mode`. On the server both start light; the layout
 * seeds them from the cookie and the client resolves `system`.
 */
export const themeState = $state({
	theme: 'portal' as ThemeId,
	mode: 'light' as ThemePreference,
	resolvedMode: 'light' as ThemeMode
});

/** Resolve a preference against the OS at CALL time. Server (and any
 *  environment without matchMedia) resolves system as light; the client's
 *  pre-paint + listener own the honest value. */
export function resolveMode(mode: ThemePreference): ThemeMode {
	if (mode !== 'system') return mode;
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
	try {
		return window.matchMedia(SYSTEM_DARK_QUERY).matches ? 'dark' : 'light';
	} catch {
		return 'light';
	}
}

export function syncThemeFromServer(pair: ThemePair) {
	themeState.theme = pair.theme;
	themeState.mode = pair.mode;
	themeState.resolvedMode = resolveMode(pair.mode);
}

/** Custom themes ride the SAME seam: their token bodies become INLINE
 *  custom properties on <html> (out-ranking every CSS block in the
 *  cascade); switching back to a built-in REMOVES them, or the last
 *  custom's values would keep overriding every later theme. The
 *  pre-paint script does the same job synchronously for first paint.
 *  Index by the RESOLVED mode — a custom theme has light/dark bodies only,
 *  and `system` must pick the one the OS is wearing. */
function applyCustomVars() {
	const el = document.documentElement;
	const body = themeState.theme.startsWith('custom-')
		? getCustomTheme(themeState.theme)
		: undefined;
	const tokens = body?.tokens[themeState.resolvedMode];
	for (const t of CORE_TOKENS) {
		const v = tokens?.[t];
		if (v) el.style.setProperty(`--${t}`, v);
		else el.style.removeProperty(`--${t}`);
	}
}

/** The single write path: store + both data attributes + cookie + custom
 *  vars, VT-animated. The pair is resolved at CALL time into locals, so
 *  the apply callback reads NOTHING reactive (reads inside a
 *  startViewTransition callback escape tracking, and correctness must not
 *  depend on that escape hatch existing — browsers without VT run apply
 *  synchronously, inside the caller's effect scope). The preference is also
 *  validated against the theme's own modes — a dark-only theme picked
 *  while wearing light lands on its available mode, never an impossible
 *  pair, and `system` survives only where both halves exist. */
export function setTheme(next: ThemeId, mode?: ThemePreference) {
	const preference = availableMode(next, mode ?? themeState.mode);
	const resolved = resolveMode(preference);
	const apply = () => {
		themeState.theme = next;
		themeState.mode = preference;
		themeState.resolvedMode = resolved;
		document.documentElement.dataset.theme = next;
		document.documentElement.dataset.mode = resolved;
		document.cookie = `theme=${next}-${preference}; path=/; max-age=31536000; samesite=strict`;
		applyCustomVars();
	};
	if (document.startViewTransition) document.startViewTransition(apply);
	else apply();
}

/** The mode flip within the current theme — the toggle's whole job. */
export function setMode(mode: ThemePreference) {
	setTheme(themeState.theme, mode);
}

/** The one-click toggle: from `system`, flip to the OPPOSITE of what is
 *  painting now (the next click always changes the visible mode); from an
 *  explicit mode, flip it. */
export function toggleMode() {
	setMode(themeState.resolvedMode === 'dark' ? 'light' : 'dark');
}

/** Follow the OS while the preference is `system`: one listener for the
 *  tab's lifetime, re-resolving the paint (NOT the cookie) whenever
 *  prefers-color-scheme flips. Idempotent; safe to call on every mount. */
let systemListener: MediaQueryList | null = null;

export function watchSystemMode() {
	if (systemListener || typeof window === 'undefined' || typeof window.matchMedia !== 'function')
		return;
	try {
		const media = window.matchMedia(SYSTEM_DARK_QUERY);
		const onChange = () => {
			if (themeState.mode !== 'system') return;
			const resolved = resolveMode('system');
			themeState.resolvedMode = resolved;
			document.documentElement.dataset.mode = resolved;
			applyCustomVars();
		};
		if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange);
		else media.addListener?.(onChange);
		systemListener = media;
	} catch {
		// no media query support: system resolves light, and nothing listens
	}
}

/** The editor's revert path: re-derive the STORED theme's vars (customs
 *  re-apply their body; built-ins get their overrides removed), undoing
 *  any draft values painted over them. */
export function reapplyThemeVars() {
	applyCustomVars();
}
