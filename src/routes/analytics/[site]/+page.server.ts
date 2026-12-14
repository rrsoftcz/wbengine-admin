import { error } from '@sveltejs/kit';
import { connectContent, siteId } from '#lib/server/content.ts';
import { contentLoad } from '#lib/server/content-web.ts';
import { DEFAULT_RETENTION_DAYS, MAX_RETENTION_DAYS, parseAnalyticsRange } from '#lib/server/analytics.ts';
import { signedIn } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (e) => {
    e.setHeaders({ 'Cache-Control': 'no-store, private' });
    return contentLoad(async () => {
        const session = signedIn(e);
        const id = siteId(e.params.site);
        let range;
        // The site's own limit is known only after connecting: first the longest WBengine allows.
        try { range = parseAnalyticsRange(e.url.searchParams, undefined, MAX_RETENTION_DAYS); }
        catch { error(400, e.locals.t('analytics.period.invalid', { days: MAX_RETENTION_DAYS })); }
        const connection = await connectContent(session, id);
        const blockers = connection.analytics?.blockers() ?? ['disabled'];
        const retentionDays = connection.analytics?.retentionDays() ?? DEFAULT_RETENTION_DAYS;
        if (!connection.analytics || blockers.length) return { site: connection.site, available: false, blockers, range, retentionDays };
        if (!connection.analytics.allows(range)) error(400, e.locals.t('analytics.period.invalid', { days: retentionDays }));
        // The period before, for the comparison line: the page works without it.
        const [overview, previous] = await Promise.all([connection.analytics.overview(range), connection.analytics.previousOverview(range)]);
        return { site: connection.site, available: true, blockers: [] as string[], range, retentionDays, overview, previous };
    });
};
