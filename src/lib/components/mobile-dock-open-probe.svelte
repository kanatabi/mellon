<!-- Test probe: exposes the real sidebar context's mobile-sheet state to the
	mobile-dock tests, so a More click is asserted through the same object the
	More sheet reads — not through a copied boolean. -->
<script lang="ts">
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';

	const sidebar = Sidebar.useSidebar();
</script>

<span data-testid="sheet-open">{sidebar.openMobile}</span>
