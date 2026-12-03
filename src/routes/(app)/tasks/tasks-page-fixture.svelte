<!-- Test fixture: the REAL tasks page with the principal the page reads from
	`page.data`. The workspace itself arrives through the mocked client. -->
<script lang="ts">
	import TasksPage from './+page.svelte';
	import { page } from '$app/state';

	(page as unknown as { data: unknown }).data = {
		principal: {
			username: 'probe',
			id: 'u-probe',
			scopes: ['tasks:create', 'tasks:update', 'tasks:manage'],
			mustChange: false,
			disabled: false,
			name: 'Probe',
			email: ''
		}
	};
</script>

<TasksPage />
