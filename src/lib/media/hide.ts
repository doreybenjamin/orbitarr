import { and, eq } from 'drizzle-orm';
import { recordActivity } from '../activity';
import { getDb } from '../db/client';
import { hiddenMedia, media } from '../db/schema';

export async function isMediaHidden(mediaId: string): Promise<boolean> {
	const [row] = await getDb()
		.select({ mediaId: hiddenMedia.mediaId })
		.from(hiddenMedia)
		.where(eq(hiddenMedia.mediaId, mediaId))
		.limit(1);
	return Boolean(row);
}

export async function setMediaHidden(args: {
	type: 'movie' | 'series';
	tmdbId: number;
	hidden: boolean;
}): Promise<{ id: string; title: string; hidden: boolean } | null> {
	const db = getDb();
	const [item] = await db
		.select({ id: media.id, title: media.title, type: media.type, tmdbId: media.tmdbId })
		.from(media)
		.where(and(eq(media.type, args.type), eq(media.tmdbId, args.tmdbId)))
		.limit(1);
	if (!item) {
		return null;
	}

	if (args.hidden) {
		await db
			.insert(hiddenMedia)
			.values({ mediaId: item.id })
			.onConflictDoNothing({ target: hiddenMedia.mediaId });
	} else {
		await db.delete(hiddenMedia).where(eq(hiddenMedia.mediaId, item.id));
	}

	await recordActivity({
		action: args.hidden ? 'media_hidden' : 'media_unhidden',
		entityType: 'media',
		entityId: item.id,
		detail: { title: item.title, type: item.type, tmdbId: item.tmdbId },
	});

	return { id: item.id, title: item.title, hidden: args.hidden };
}
