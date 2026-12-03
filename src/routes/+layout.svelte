<script lang="ts">
	// Deliberately bare. The public site's layout is in (site)/, the admin's in
	// admin/, and each loads its own stylesheet so neither weighs on the other.
	let { children } = $props();
</script>

{@render children()}
