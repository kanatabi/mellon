/**
 * image-widget.ts — inline markdown images rendered as images.
 *
 * `![alt](src "title")` becomes an <img> while the selection is elsewhere;
 * a caret anywhere inside the image syntax restores the raw markdown. Alt and
 * title survive into the DOM attributes, loading and failure both have a
 * visible fallback, and unsafe URL schemes never reach the <img> element.
 */
import type { Extension, Range } from '@codemirror/state';
import { RangeSet } from '@codemirror/state';
import {
	Decoration,
	EditorView,
	ViewPlugin,
	WidgetType,
	type DecorationSet,
	type ViewUpdate
} from '@codemirror/view';
import {
	isEscaped,
	isInsideCode,
	isInsideTable,
	isSafeImageSrc,
	selectionIntersects,
	unescapeMarkdownText
} from './widget-utils.ts';

export interface ParsedImage {
	/** Offsets into the scanned text. */
	from: number;
	to: number;
	alt: string;
	src: string;
	title: string | null;
}

function parseAlt(text: string, start: number): { value: string; end: number } | null {
	let depth = 0;
	for (let i = start; i < text.length; i++) {
		const char = text[i];
		if (char === '\\' && i + 1 < text.length) {
			i++;
			continue;
		}
		if (char === '\n') return null;
		if (char === '[') {
			depth++;
			continue;
		}
		if (char === ']') {
			if (depth === 0) return { value: text.slice(start, i), end: i };
			depth--;
		}
	}
	return null;
}

function parseDestination(text: string, start: number): { value: string; end: number } | null {
	let i = start;
	while (text[i] === ' ' || text[i] === '\t') i++;
	if (i >= text.length) return null;
	if (text[i] === '<') {
		const from = ++i;
		while (i < text.length && text[i] !== '>') {
			if (text[i] === '\n' || text[i] === '<') return null;
			i++;
		}
		if (text[i] !== '>') return null;
		return { value: text.slice(from, i), end: i + 1 };
	}
	const from = i;
	let depth = 0;
	while (i < text.length) {
		const char = text[i];
		if (char === '\\' && i + 1 < text.length) {
			i += 2;
			continue;
		}
		if (char === '\n') return null;
		if (char === '(') {
			depth++;
			i++;
			continue;
		}
		if (char === ')') {
			if (depth === 0) break;
			depth--;
			i++;
			continue;
		}
		if ((char === ' ' || char === '\t') && depth === 0) break;
		i++;
	}
	if (i === from) return null;
	return { value: text.slice(from, i), end: i };
}

/** Parse one inline image starting exactly at `start` (which must be `![`). */
export function parseImageAt(text: string, start: number): ParsedImage | null {
	if (!text.startsWith('![', start)) return null;
	const alt = parseAlt(text, start + 2);
	if (!alt) return null;
	let i = alt.end + 1;
	if (text[i] !== '(') return null;
	i++;
	const destination = parseDestination(text, i);
	if (!destination) return null;
	i = destination.end;

	const skipSpace = () => {
		while (text[i] === ' ' || text[i] === '\t' || text[i] === '\n') i++;
	};
	skipSpace();

	let title: string | null = null;
	if (text[i] !== ')') {
		const quote = text[i];
		if (quote !== '"' && quote !== "'" && quote !== '(') return null;
		const close = quote === '(' ? ')' : quote;
		const titleStart = ++i;
		while (i < text.length) {
			if (text[i] === '\\' && i + 1 < text.length) {
				i += 2;
				continue;
			}
			if (text[i] === '\n') return null;
			if (text[i] === close) break;
			i++;
		}
		if (text[i] !== close) return null;
		title = unescapeMarkdownText(text.slice(titleStart, i));
		i++;
		skipSpace();
	}
	if (text[i] !== ')') return null;

	const src = unescapeMarkdownText(destination.value);
	if (!src) return null;
	return {
		from: start,
		to: i + 1,
		alt: unescapeMarkdownText(alt.value),
		src,
		title
	};
}

/** Every inline image in one line of text, in source order. */
export function parseInlineImages(text: string): ParsedImage[] {
	const images: ParsedImage[] = [];
	let cursor = 0;
	while (cursor < text.length) {
		const start = text.indexOf('![', cursor);
		if (start < 0) break;
		if (isEscaped(text, start)) {
			cursor = start + 2;
			continue;
		}
		const image = parseImageAt(text, start);
		if (!image) {
			cursor = start + 2;
			continue;
		}
		images.push(image);
		cursor = image.to;
	}
	return images;
}

class ImageWidget extends WidgetType {
	constructor(
		private readonly image: ParsedImage,
		private readonly from: number,
		private readonly safe: boolean
	) {
		super();
	}

	eq(other: ImageWidget): boolean {
		return (
			this.from === other.from &&
			this.safe === other.safe &&
			this.image.src === other.image.src &&
			this.image.alt === other.image.alt &&
			this.image.title === other.image.title
		);
	}

	toDOM(): HTMLElement {
		const wrapper = document.createElement('span');
		wrapper.className = 'cm-image-widget';
		wrapper.dataset.state = this.safe ? 'loading' : 'error';

		const loading = document.createElement('span');
		loading.className = 'cm-image-widget-loading';
		loading.textContent = this.image.alt ? `Loading ${this.image.alt}…` : 'Loading image…';

		const img = document.createElement('img');
		img.className = 'cm-image-widget-img';
		img.alt = this.image.alt;
		img.loading = 'eager';
		img.decoding = 'async';
		if (this.image.title !== null) img.title = this.image.title;
		img.addEventListener('load', () => {
			wrapper.dataset.state = 'loaded';
		});
		img.addEventListener('error', () => {
			wrapper.dataset.state = 'error';
		});

		const fallback = document.createElement('span');
		fallback.className = 'cm-image-widget-fallback';
		if (!this.safe) {
			fallback.textContent = this.image.alt ? `Image blocked: ${this.image.alt}` : 'Image blocked';
			fallback.title = this.image.src;
		} else {
			fallback.textContent = this.image.alt
				? `Image failed to load: ${this.image.alt}`
				: 'Image failed to load';
			fallback.title = this.image.src;
		}

		wrapper.append(loading, img, fallback);
		if (this.safe) img.src = this.image.src;
		return wrapper;
	}
}

const imageTheme = EditorView.baseTheme({
	'.cm-image-widget': {
		display: 'inline-flex',
		flexDirection: 'column',
		alignItems: 'flex-start',
		maxWidth: '100%',
		verticalAlign: 'top',
		padding: '0.15em 0'
	},
	'.cm-image-widget-img': {
		display: 'block',
		maxWidth: '100%',
		height: 'auto',
		borderRadius: '0.375rem'
	},
	'.cm-image-widget-loading, .cm-image-widget-fallback': {
		color: 'var(--muted-foreground, #71717a)',
		fontSize: '0.85em',
		border: '1px dashed var(--border, #d4d4d8)',
		borderRadius: '0.375rem',
		padding: '0.35em 0.6em'
	},
	'.cm-image-widget[data-state="loading"] .cm-image-widget-img': {
		display: 'block',
		opacity: '0.25'
	},
	'.cm-image-widget[data-state="error"] .cm-image-widget-img': {
		display: 'none'
	},
	'.cm-image-widget[data-state="loaded"] .cm-image-widget-loading': {
		display: 'none'
	},
	'.cm-image-widget[data-state="loaded"] .cm-image-widget-fallback': {
		display: 'none'
	},
	'.cm-image-widget[data-state="error"] .cm-image-widget-loading': {
		display: 'none'
	},
	'.cm-image-widget[data-state="loading"] .cm-image-widget-fallback': {
		display: 'none'
	}
});

function buildImageDecorations(view: EditorView): DecorationSet {
	const { state } = view;
	const ranges: Array<Range<Decoration>> = [];
	for (const visible of view.visibleRanges) {
		const firstLine = state.doc.lineAt(visible.from).number;
		const lastLine = state.doc.lineAt(visible.to).number;
		for (let number = firstLine; number <= lastLine; number++) {
			const line = state.doc.line(number);
			for (const image of parseInlineImages(line.text)) {
				const from = line.from + image.from;
				const to = line.from + image.to;
				if (selectionIntersects(state, from, to)) continue;
				if (isInsideCode(state, from) || isInsideTable(state, from)) continue;
				const widget = new ImageWidget(image, from, isSafeImageSrc(image.src));
				ranges.push(Decoration.replace({ widget }).range(from, to));
			}
		}
	}
	return RangeSet.of(ranges, true);
}

/** The inline image live-preview extension. Decorations only. */
export function imageWidget(): Extension {
	return [
		imageTheme,
		ViewPlugin.fromClass(
			class {
				decorations: DecorationSet;
				constructor(view: EditorView) {
					this.decorations = buildImageDecorations(view);
				}
				update(update: ViewUpdate): void {
					if (update.docChanged || update.selectionSet || update.viewportChanged) {
						this.decorations = buildImageDecorations(update.view);
					}
				}
			},
			{ decorations: (value) => value.decorations }
		)
	];
}
