<!-- Fixture: the two row bodies over ONE composition — the same 10-line
     body the page's DOM suite walks (a middle edit plus a trailing token).
     The split mounts the full pairing AND the collapsed regions; the
     unified mounts the collapsed rows (the mobile default). -->
<script lang="ts">
	import DiffRowsSplit from './DiffRowsSplit.svelte';
	import DiffRowsUnified from './DiffRowsUnified.svelte';
	import { collapseRegions, diffRows, pairRows } from '#lib/diff-rows.ts';

	const base = 'l0\nl1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9';
	// the page suite's shape: a middle edit plus a trailing empty line and
	// token — three adds, one del, one region-separating gap
	const after = base.replace('l4', 'EDITED') + '\n\nasdkjasdkj';
	const full = diffRows(base, after);
	const collapsed = collapseRegions(full, 2);
</script>

<h2>split full</h2>
<div data-rows="split-full"><DiffRowsSplit rows={pairRows(full)} /></div>

<h2>split collapsed</h2>
<div data-rows="split-collapsed"><DiffRowsSplit rows={pairRows(collapsed)} /></div>

<h2>unified collapsed</h2>
<div data-rows="unified"><DiffRowsUnified rows={collapsed} /></div>
