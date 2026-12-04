<script lang="ts">
	import * as Select from '#lib/components/ui/select/index.js';

	interface Props {
		label?: string;
		size?: 'sm' | 'default';
	}
	let { label = 'Testing Project · completed', size = 'default' }: Props = $props();
</script>

<Select.Root type="single" value="p1" items={[{ value: 'p1', label }]}>
	<Select.Trigger aria-label="Project" {size}>
		<Select.Value />
	</Select.Trigger>
</Select.Root>
