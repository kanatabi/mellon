import { describe, expect, it } from 'vitest';
import {
	blockIndexAt,
	dropTargetFor,
	extractTopLevelBlocks,
	planBlockMove,
	type BlockChange
} from './block-drag.ts';

/** Apply a plan's change specs the way CodeMirror does: all `from`/`to`
 *  offsets refer to the ORIGINAL document, applied left to right. */
function apply(text: string, changes: readonly BlockChange[]): string {
	const sorted = [...changes].sort((a, b) => a.from - b.from);
	let out = '';
	let pos = 0;
	for (const change of sorted) {
		out += text.slice(pos, change.from) + (change.insert ?? '');
		pos = change.to ?? change.from;
	}
	return out + text.slice(pos);
}

describe('extractTopLevelBlocks — depth-0 markdown blocks', () => {
	const doc = `# Title

Para one.
Second line.

- one
  - nested
- two

\`\`\`js
code
\`\`\`

| a | b |
|---|---|
| 1 | 2 |
`;

	it('returns only the Document children, in source order', () => {
		const blocks = extractTopLevelBlocks(doc);
		expect(blocks.map((block) => block.name)).toEqual([
			'ATXHeading1',
			'Paragraph',
			'BulletList',
			'FencedCode',
			'Table'
		]);
		expect(blocks.map((block) => block.text)).toEqual([
			'# Title',
			'Para one.\nSecond line.',
			'- one\n  - nested\n- two',
			'```js\ncode\n```',
			'| a | b |\n|---|---|\n| 1 | 2 |'
		]);
	});

	it('nested list items are NOT separate drag targets', () => {
		const blocks = extractTopLevelBlocks(doc);
		// three list lines but one top-level BulletList node
		expect(blocks).toHaveLength(5);
		expect(blocks.filter((block) => block.name.includes('List'))).toHaveLength(1);
		expect(blocks[2].text).toContain('- nested');
	});

	it('tracks 1-based line spans over whole lines', () => {
		const blocks = extractTopLevelBlocks(doc);
		expect(blocks.map((block) => [block.lineFrom, block.lineTo])).toEqual([
			[1, 1],
			[3, 4],
			[6, 8],
			[10, 12],
			[14, 16]
		]);
		for (const block of blocks) {
			expect(block.text.endsWith('\n')).toBe(false);
		}
	});

	it('a blockquote containing a list stays ONE block (no child drag)', () => {
		const blocks = extractTopLevelBlocks('> - a\n>   - b\n');
		expect(blocks).toHaveLength(1);
		expect(blocks[0].name).toBe('Blockquote');
		expect(blocks[0].text).toBe('> - a\n>   - b');
	});

	it('empty documents have no blocks', () => {
		expect(extractTopLevelBlocks('')).toEqual([]);
		expect(extractTopLevelBlocks('\n\n')).toEqual([]);
	});
});

describe('blockIndexAt', () => {
	const blocks = extractTopLevelBlocks('one\n\ntwo');

	it('finds the block containing a position', () => {
		expect(blockIndexAt(blocks, 0)).toBe(0);
		expect(blockIndexAt(blocks, 3)).toBe(0);
		expect(blockIndexAt(blocks, 5)).toBe(1);
	});

	it('returns -1 in the blank gap between blocks', () => {
		expect(blockIndexAt(blocks, 4)).toBe(-1);
	});
});

describe('planBlockMove — cut and re-insert exact block ranges', () => {
	const doc = 'one\n\ntwo\n\nthree';
	const blocks = extractTopLevelBlocks(doc);

	it('moves the first block to the end', () => {
		const plan = planBlockMove(doc, blocks, 0, 3);
		expect(plan).not.toBeNull();
		expect(plan!.moved).toBe('one\n\n');
		expect(apply(doc, plan!.changes)).toBe('two\n\nthree\n\none\n\n');
		// "two\n\nthree" (10 chars) + the inserted "\n\n" lead
		expect(plan!.movedFrom).toBe(12);
	});

	it('moves the last block to the front (adds the missing trailing gap)', () => {
		const plan = planBlockMove(doc, blocks, 2, 0);
		expect(plan).not.toBeNull();
		expect(plan!.moved).toBe('three');
		expect(plan!.inserted).toBe('three\n\n');
		expect(apply(doc, plan!.changes)).toBe('three\n\none\n\ntwo\n\n');
		expect(plan!.movedFrom).toBe(0);
	});

	it('moves a middle block to the front without touching its content', () => {
		const plan = planBlockMove(doc, blocks, 1, 0);
		expect(plan).not.toBeNull();
		expect(plan!.moved).toBe('two\n\n');
		expect(apply(doc, plan!.changes)).toBe('two\n\none\n\nthree');
	});

	it('treats dropping on/just after the same block as a no-op', () => {
		expect(planBlockMove(doc, blocks, 1, 1)).toBeNull();
		expect(planBlockMove(doc, blocks, 1, 2)).toBeNull();
	});

	it('rejects out-of-range indices and single-block documents', () => {
		expect(planBlockMove(doc, blocks, -1, 0)).toBeNull();
		expect(planBlockMove(doc, blocks, 3, 0)).toBeNull();
		expect(planBlockMove(doc, blocks, 0, -1)).toBeNull();
		expect(planBlockMove(doc, blocks, 0, 4)).toBeNull();
		const one = extractTopLevelBlocks('only block');
		expect(planBlockMove('only block', one, 0, 1)).toBeNull();
	});

	it('preserves leading blank lines and a trailing gap', () => {
		const lead = '\n\none\n\ntwo';
		expect(apply(lead, planBlockMove(lead, extractTopLevelBlocks(lead), 0, 2)!.changes)).toBe(
			'\n\ntwo\n\none\n\n'
		);

		const trail = 'one\n\ntwo\n\n';
		expect(apply(trail, planBlockMove(trail, extractTopLevelBlocks(trail), 0, 2)!.changes)).toBe(
			'two\n\none\n\n'
		);
	});

	it('keeps a multi-line block byte-identical while moving it', () => {
		const nested = '> a\n>\n> b\n\npara';
		const parsed = extractTopLevelBlocks(nested);
		expect(parsed[0].text).toBe('> a\n>\n> b');
		const plan = planBlockMove(nested, parsed, 0, 2)!;
		expect(apply(nested, plan.changes)).toBe('para\n\n> a\n>\n> b\n\n');
	});

	it('maps a caret that rode along with the moved block', () => {
		// caret sits inside "two" (offset 6); block 1 moves to the front
		const plan = planBlockMove(doc, blocks, 1, 0, { anchor: 6, head: 6 })!;
		expect(plan.selection).toEqual({ anchor: 1, head: 1 });
		expect(apply(doc, plan.changes).slice(0, 3)).toBe('two');
	});

	it('maps a selection wholly inside the moved block', () => {
		const plan = planBlockMove(doc, blocks, 1, 0, { anchor: 5, head: 8 })!;
		expect(plan.selection).toEqual({ anchor: 0, head: 3 });
	});

	it('leaves a caret elsewhere unmanaged so CM can map it', () => {
		const plan = planBlockMove(doc, blocks, 1, 0, { anchor: 1, head: 1 })!;
		expect(plan.selection).toBeUndefined();
	});
});

describe('dropTargetFor', () => {
	const blocks = extractTopLevelBlocks('one\n\ntwo\n\nthree');

	it('a before-slot lands on the next block line', () => {
		expect(dropTargetFor(blocks, 0)).toEqual({ pos: 0, kind: 'before' });
		expect(dropTargetFor(blocks, 1)).toEqual({ pos: blocks[1].from, kind: 'before' });
	});

	it('the after-last slot lands on the final block line', () => {
		expect(dropTargetFor(blocks, 3)).toEqual({ pos: blocks[2].to - 1, kind: 'after' });
	});

	it('rejects out-of-range slots', () => {
		expect(dropTargetFor(blocks, -1)).toBeNull();
		expect(dropTargetFor(blocks, 4)).toBeNull();
		expect(dropTargetFor([], 0)).toBeNull();
	});
});
