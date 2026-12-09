<script lang="ts">
import { avatarFallbackBackground, avatarInitials } from '../lib/avatar';
import { tmdbImageUrl } from '../lib/tmdb/images';
import type { SerializedPosterCard } from '../lib/catalog/serialize';

interface Props {
	item: SerializedPosterCard;
	eager?: boolean;
}

let { item, eager = false }: Props = $props();

let imageFailed = $state(false);

const image = $derived(tmdbImageUrl(item.posterPath, 'w342'));
const imageSmall = $derived(tmdbImageUrl(item.posterPath, 'w185'));
const talentImage = $derived(
	item.talent ? tmdbImageUrl(item.talent.profilePath, 'w185') : null,
);
const talentBackground = $derived(
	item.talent ? avatarFallbackBackground(item.talent.name) : '',
);
const talentInitials = $derived(item.talent ? avatarInitials(item.talent.name) : '');
const extraFollowedTalents = $derived(item.extraFollowedTalents ?? 0);
const ratingLabel = $derived(item.ratingLabel);
const talentLabel = $derived(
	extraFollowedTalents > 0
		? `${item.talent?.name ?? 'Talent'} and ${extraFollowedTalents} other followed ${extraFollowedTalents > 1 ? 'people' : 'person'}`
		: (item.talent?.name ?? 'Talent'),
);
</script>

<div class="poster-stack">
	<a class="poster-card" href={item.href}>
		<span class="poster-art">
			{#if image && !imageFailed}
				<img
					src={image}
					srcset={imageSmall && image ? `${imageSmall} 185w, ${image} 342w` : undefined}
					sizes="140px"
					alt={item.title}
					width="342"
					height="513"
					loading={eager ? 'eager' : 'lazy'}
					fetchpriority={eager ? 'high' : undefined}
					decoding="async"
					onerror={() => {
						imageFailed = true;
					}}
				/>
			{:else}
				<span class="poster-fallback" aria-hidden="true"></span>
			{/if}
		</span>
		<span class="poster-caption">
			<span class="poster-title">{item.title}</span>
			{#if item.badgeLabel || ratingLabel}
				<span class="poster-meta-row">
					<span class="poster-meta-chips">
						{#if item.badgeLabel}
							<span class={item.badgeClass ?? 'poster-badge'}>{item.badgeLabel}</span>
						{/if}
						{#if ratingLabel}
							<span class="poster-rating" aria-label={`Rating ${ratingLabel}`}>{ratingLabel}</span>
						{/if}
					</span>
				</span>
			{/if}
			{#if item.meta}
				<span class="poster-sub">{item.meta}</span>
			{/if}
		</span>
	</a>
	{#if item.talent}
		<div class="poster-talent-group">
			<a
				class="poster-talent-badge"
				href={`/talent/${item.talent.tmdbId}`}
				aria-label={talentLabel}
				title={talentLabel}
			>
				{#if talentImage}
					<img src={talentImage} alt="" width="64" height="64" loading="lazy" decoding="async" />
				{:else}
					<span
						class="poster-talent-fallback is-avatar"
						style={`background: ${talentBackground}`}
						aria-hidden="true"
					>
						<span class="person-avatar-initials">{talentInitials}</span>
					</span>
				{/if}
			</a>
			{#if extraFollowedTalents > 0}
				<span class="poster-talent-extra" aria-hidden="true">+{extraFollowedTalents}</span>
			{/if}
		</div>
	{/if}
</div>
