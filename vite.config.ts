import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
	// DEV-ONLY SSR EXTERNAL (the vite-8 walk, 2026-11-21, PROVEN): vite 8's
	// dev module-runner INLINES CJS-only deps as ESM — markdown-it-task-lists'
	// `module.exports` explodes as "module is not defined" and /api/preview
	// dies in dev (the BUILT app bundles fine — staging unaffected). The live
	// knob = the environments-scoped resolve.external (the top-level
	// `ssr.external` is IGNORED by vite 8), DEV-ONLY: the build keeps
	// bundling for the adapter-node image. The legacy
	// inconsistentCjsInterop flag did NOT cure it (re-tested). The KaTeX
	// plugin is CJS too, so it rides the same dev-only list.
	environments: {
		ssr: {
			resolve: {
				external: command === 'serve' ? ['markdown-it-task-lists', '@vscode/markdown-it-katex'] : []
			}
		}
	},
	// The markdown-it stack (preview render path) must BUNDLE into build/, not
	// externalize to node_modules: the adapter-node runtime stage is a self-
	// contained image with NO node_modules — vite's default SSR externalization
	// made every /api/* request die at runtime with ERR_MODULE_NOT_FOUND while
	// dev (vite) and the harness (vite dev) were blind to it. Live catch 2026-11-11.
	ssr: {
		// The markdown-IT family bundles cleanly (pure JS, no fs). The PREVIEW's
		// heavy chain does NOT: jsdom resolves ./xhr-sync-worker.js relative to
		// its OWN package layout, and shiki reads grammar/wasm assets via fs —
		// bundling them breaks at runtime (proven twice, live walk 2026-11-11,
		// both CJS and ESM output). So they stay EXTERNAL and the runtime image
		// carries production node_modules (Dockerfile amended accordingly —
		// "self-contained, no node_modules" held for earendil, not for this).
		external: [
			'isomorphic-dompurify',
			'jsdom',
			'shiki',
			'@shikijs/markdown-it',
			'@shikijs/core',
			'@shikijs/engine-oniguruma',
			'@shikijs/langs',
			'@shikijs/themes',
			'@shikijs/types'
		],
		noExternal: [
			'markdown-it',
			'markdown-it-anchor',
			'markdown-it-container',
			'markdown-it-task-lists',
			// katex + its markdown-it plugin are pure JS: bundle them so the
			// adapter-node runtime never needs them in node_modules.
			'katex',
			'@vscode/markdown-it-katex'
		]
	},
	server: {
		// Same tunnel habit as earendil: ngrok hands out a fresh hostname per
		// session, so match by suffix. Extra hosts: ALLOWED_HOSTS=h1,h2.
		// (mellon is port-forward-first per the access doctrine — but LAN/tunnel
		// dev is how a private portal still gets checked on a real phone.)
		allowedHosts: [
			'.ngrok-free.app',
			'.ngrok.app',
			...(process.env.ALLOWED_HOSTS?.split(',')
				.map((h) => h.trim())
				.filter(Boolean) ?? [])
		]
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// adapter-node build/ is the self-contained SSR server for the cluster
			// deploy. Amended 2026-11-08: console.gofar.id IS a sanctioned public
			// surface (TLS + GATE #10). Consequence for origin reconstruction: the
			// Deployment sets PROTOCOL_HEADER=x-forwarded-proto + HOST_HEADER=x-forwarded-host
			// (adapter-node's opt-in env knobs; default protocol is 'https', which would
			// break CSRF AND cookie derivation on plain-http local runs).
			adapter: adapter({
				out: 'build'
				// NOTE: importTarget:'esm' was TRIED for the jsdom require breakage
				// and did not fix it (the class is package-layout resolution, not
				// output format) — see the ssr.external block above for the real fix.
			})
		})
	]
}));
