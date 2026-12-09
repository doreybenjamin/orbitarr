<script lang="ts">
import { avatarFallbackBackground, avatarInitials } from '../lib/avatar';
import { tmdbImageUrl } from '../lib/tmdb/images';
import type { SerializedPersonCard } from '../lib/catalog/serialize';

interface Props {
	item: SerializedPersonCard;
	eager?: boolean;
}

let { item, eager = false }: Props = $props();

const image = $derived(tmdbImageUrl(item.profilePath, 'w185'));
const imageLarge = $derived(tmdbImageUrl(item.profilePath, 'w342'));
const background = $derived(avatarFallbackBackground(item.name));
const initials = $derived(avatarInitials(item.name));
</script>

<a class="person-card" href={item.href}>
	<span class="poster-art">
		{#if image}
			<img
				src={image}
				srcset={imageLarge ? `${image} 185w, ${imageLarge} 342w` : undefined}
				sizes="5rem"
				alt={item.name}
				width="185"
				height="185"
				loading={eager ? 'eager' : 'lazy'}
				fetchpriority={eager ? 'high' : undefined}
				decoding="async"
			/>
		{:else}
			<span class="poster-fallback is-avatar" style={`background: ${background}`} aria-hidden="true">
				<span class="person-avatar-initials">{initials}</span>
			</span>
		{/if}
	</span>
	<span class="poster-caption">
		<span class="poster-title">{item.name}</span>
		{#if item.meta}
			<span class="poster-sub">{item.meta}</span>
		{/if}
	</span>
</a>
