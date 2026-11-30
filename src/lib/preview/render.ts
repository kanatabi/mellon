/**
 * Vendored from earendil src/lib/markdown/render.ts (DESIGN §10: shared-theme
 * extraction deferred; snapshot + periodic reconcile). Deviation (journal
 * 2026-11-08): mermaid fences render as SOURCE-REVEAL here (the editor's
 * preview does not need the client-render pipeline; authors see exactly the
 * fenced source that lumen will store — Route B honesty). The TOC extraction
 * stays exported: the editor's outline uses it.
 */
import MarkdownIt, { type MarkdownIt as MarkdownItInstance, type Token } from 'markdown-it';
import anchor from 'markdown-it-anchor';
import container from 'markdown-it-container';
import { taskListsPlugin } from './task-lists.ts';
// THE EXTENDED DIALECT (owner round 2026-11-21 — the markdownguide
// basic+extended coverage): footnotes, custom heading ids, definition
// lists, ==highlight==, sub/sup, emoji shortcodes. Same plugins in
// earendil's pipeline (the parity rule — what the editor previews is
// what the blog publishes).
import footnote from 'markdown-it-footnote';
import attrs from 'markdown-it-attrs';
import deflist from 'markdown-it-deflist';
import mark from 'markdown-it-mark';
import sub from 'markdown-it-sub';
import sup from 'markdown-it-sup';
import { full as emoji } from 'markdown-it-emoji';
// MATH (the KaTeX round): `$...$` inline + `$$...$$` block. The plugin is VS
// Code's maintained markdown-it-katex fork; passing the top-level katex makes
// the CSS version and the renderer version the same pinned dependency.
import markdownItKatexImport from '@vscode/markdown-it-katex';
import katex from 'katex';
import markdownItShiki from '@shikijs/markdown-it';
import type { BuiltinLanguage } from 'shiki';
import DOMPurify from 'isomorphic-dompurify';

export interface TocEntry {
	id: string;
	text: string;
	depth: 2 | 3;
}

const SHIKI_LANGS: BuiltinLanguage[] = [
	'go',
	'rust',
	'clojure',
	'javascript',
	'typescript',
	'python',
	'bash',
	'yaml',
	'json',
	'dockerfile',
	'hcl'
];

// The plugin is CJS: Rollup's SSR CJS interop (Node mode) may hand back the
// exports object instead of the function. Unwrap once, at module load.
const markdownItKatex =
	typeof markdownItKatexImport === 'function'
		? markdownItKatexImport
		: (markdownItKatexImport as unknown as { default: typeof markdownItKatexImport }).default;

const md = new MarkdownIt({ html: false, linkify: true, typographer: true });

const escapeHtml = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
md.use(anchor, { level: [2, 3] });
md.use(taskListsPlugin);
md.use(container, 'grid', {
	render: (tokens, idx) =>
		tokens[idx].nesting === 1 ? '<div class="article-grid columns-2 md:columns-3">\n' : '</div>\n'
});
// THE EXTENDED DIALECT: attrs LAST among the id-touching plugins (anchor
// slugs first; {#custom-id} overrides) — the rest are order-insensitive.
md.use(footnote);
md.use(deflist);
md.use(mark);
md.use(sub);
md.use(sup);
md.use(emoji);
// MATH before attrs (attrs stays LAST among the id-touching plugins; math
// produces opaque tokens attrs never sees). throwOnError:false renders a
// malformed expression as KaTeX's inline error span — one bad formula must
// never take the whole post's render down.
md.use(markdownItKatex, { katex, throwOnError: false });
md.use(attrs);

// Tables ride a horizontal-scroll wrapper (`.preview .prose .table-wrap` in
// layout.css) — parity with earendil's render.ts: a wide table's min-content
// beats the preview column and no wrap rule can shrink intrinsic sizing.
// The attrs render through (the source-line anchor below lands on <table>).
md.renderer.rules.table_open = (tokens, idx) => {
	const token = tokens[idx];
	const attrs = (token.attrs ?? []).map(([k, v]) => ` ${k}="${v}"`).join('');
	return `<div class="table-wrap">\n<table${attrs}>\n`;
};
md.renderer.rules.table_close = () => '</table>\n</div>\n';

// SOURCE-LINE ANCHORS (synced scroll, 2026-11-21): block tokens carry
// token.map = the [startLine, endLine] they came from — the editor's
// preview-sync maps the editor viewport onto the rendered blocks (and back)
// through these. Top-level blocks only (nested tokens re-anchor their
// parents' ranges — noise); 1-based lines (the editor's Ln counter).
// Inert without the editor (earendil serves it; nothing reads it there).
md.core.ruler.push('source_line_anchors', (state) => {
	for (const token of state.tokens) {
		// nesting -1 = the closing tag (already covered by its opener);
		// 0 = singletons (fence, hr, code_block) — they anchor themselves
		if (token.map && token.level === 0 && token.nesting >= 0) {
			token.attrSet('data-source-lines', `${token.map[0] + 1}-${token.map[1]}`);
		}
	}
	return true;
});

let engine: Promise<MarkdownItInstance> | null = null;
function markdownEngine(): Promise<MarkdownItInstance> {
	if (!engine) {
		engine = markdownItShiki({
			themes: { light: 'github-light', dark: 'github-dark' },
			defaultColor: false,
			langs: SHIKI_LANGS,
			fallbackLanguage: 'text' as BuiltinLanguage
		}).then((shiki) => {
			md.use(shiki);
			// mermaid fences skip Shiki: show the source (see header deviation).
			// `mermaid` fences skip Shiki entirely: emit a placeholder the client
			// action hydrates. The escaped source doubles as the no-JS fallback.
			// Attrs render through (the source-line anchor; the box donates its
			// offset once hydrated — preview-sync's sibling rule).
			const shikiFence = md.renderer.rules.fence!;
			// THE FENCE CACHE (the long-doc preview's perf round, 2026-11-22):
			// Shiki's highlight = a PURE function of (lang, content) — the
			// dual-theme output bakes CSS vars, so it's theme-independent.
			// Live typing edits ONE fence; every other fence hits the cache
			// and skips the tokenization — the render cost decouples from
			// the document's total code volume. (The mermaid SVG cache's
			// twin, bc3e014.)
			const fenceCache = new Map<string, string>();
			const FENCE_CACHE_CAP = 500;
			md.renderer.rules.fence = (tokens, idx, opts, env, self) => {
				if (tokens[idx].info.trim().split(/\s+/)[0] === 'mermaid') {
					const token = tokens[idx];
					const attrs = (token.attrs ?? []).map(([k, v]) => ` ${k}="${v}"`).join('');
					return `<pre class="mermaid-src"${attrs}><code>${escapeHtml(token.content)}</code></pre>\n`;
				}
				const token = tokens[idx];
				const lang = token.info.trim().split(/\s+/)[0] || 'text';
				const key = `${lang}\u0000${token.content}`;
				let raw = fenceCache.get(key);
				if (raw === undefined) {
					raw = shikiFence(tokens, idx, opts, env, self);
					if (fenceCache.size >= FENCE_CACHE_CAP) {
						// the insertion-ordered eviction: drop the oldest entry
						const oldest = fenceCache.keys().next();
						if (oldest.done !== true) fenceCache.delete(oldest.value);
					}
					fenceCache.set(key, raw);
				}
				// the Shiki renderer builds its own <pre> and DROPS token attrs —
				// re-inject the source-line anchor (synced scroll needs fences);
				// PER RENDER even on a cache hit (the position shifts as you type)
				if (token.map && token.level === 0) {
					return raw.replace(
						'<pre',
						`<pre data-source-lines="${token.map[0] + 1}-${token.map[1]}"`
					);
				}
				return raw;
			};
			return md;
		});
	}
	return engine;
}

/** The boot warm-up: the Shiki grammar build = the seconds of SYNCHRONOUS,
 * event-loop-freezing CPU — paid at the pod's STARTUP (the k8s lifecycle
 * expects it: the old pod serves, the readiness probe retries), never on
 * the owner's first typing burst after a deploy (the cold-engine walk,
 * 2026-11-22 — earendil's twin). The module is DYNAMICALLY imported by the
 * relay route, so hooks.server.ts is the eager touchpoint that fires this. */
export function warmup(): Promise<MarkdownItInstance> {
	return markdownEngine();
}

export async function renderMarkdown(markdown: string): Promise<{ html: string; toc: TocEntry[] }> {
	const instance = await markdownEngine();
	const env = {};
	const tokens = instance.parse(markdown, env);
	const toc = extractToc(tokens);
	const html = instance.renderer.render(tokens, instance.options, env);
	return { html: DOMPurify.sanitize(html), toc };
}

function extractToc(tokens: Token[]): TocEntry[] {
	const toc: TocEntry[] = [];
	for (const [index, token] of tokens.entries()) {
		if (token.type !== 'heading_open') continue;
		const depth = token.tag === 'h2' ? 2 : token.tag === 'h3' ? 3 : null;
		const id = token.attrGet('id');
		if (!depth || typeof id !== 'string' || id === '') continue;
		const inline = tokens[index + 1];
		const text =
			inline?.type === 'inline'
				? (inline.children ?? [])
						.filter((child) => child.type === 'text' || child.type === 'code_inline')
						.map((child) => child.content)
						.join('')
				: '';
		toc.push({ id, text, depth });
	}
	return toc;
}
