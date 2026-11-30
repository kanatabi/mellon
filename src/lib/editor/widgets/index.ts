/**
 * The live-preview widget suite: GFM tables, inline images, task checkboxes.
 *
 * Wire it into the host editor through CodeMirrorEditor's `extraExtensions`
 * seam:
 *
 *   <CodeMirrorEditor extraExtensions={editorWidgetsExtensions()} … />
 *
 * There is no document mutation anywhere except the task checkbox's explicit
 * toggle transaction. Every other widget is a replace decoration that is
 * removed as soon as the selection enters its source range.
 */
import type { Extension } from '@codemirror/state';
import { imageWidget } from './image-widget.ts';
import { tableWidget } from './table-widget.ts';
import { taskWidget } from './task-widget.ts';
import { codeBlockWidget } from './code-block-widget.ts';

export interface EditorWidgetOptions {
	tables?: boolean;
	images?: boolean;
	tasks?: boolean;
	codeBlocks?: boolean;
}

/** The aggregate extension list for the host editor. */
export function editorWidgetsExtensions(options: EditorWidgetOptions = {}): Extension[] {
	const { tables = true, images = true, tasks = true, codeBlocks = true } = options;
	const extensions: Extension[] = [];
	if (tables) extensions.push(tableWidget());
	if (images) extensions.push(imageWidget());
	if (tasks) extensions.push(taskWidget());
	if (codeBlocks) extensions.push(codeBlockWidget());
	return extensions;
}

export { imageWidget, parseImageAt, parseInlineImages } from './image-widget.ts';
export type { ParsedImage } from './image-widget.ts';
export {
	isBlockStart,
	hasUnescapedPipe,
	parseDelimiterRow,
	parseTableAt,
	parseTables,
	splitTableRow,
	tableWidget
} from './table-widget.ts';
export type { ParsedTable, TableAlignment } from './table-widget.ts';
export { taskMarkerAtLine, taskToggleSpec, taskWidget } from './task-widget.ts';
export { codeBlockWidget } from './code-block-widget.ts';
export { parseFences } from './fence-parse.ts';
export type { ParsedFence } from './fence-parse.ts';
export type { TaskMarker } from './task-widget.ts';
export {
	isEscaped,
	isInsideCode,
	isInsideTable,
	isSafeImageSrc,
	lineSpan,
	selectionIntersects,
	unescapeMarkdownText
} from './widget-utils.ts';
export type { DocSpan } from './widget-utils.ts';
