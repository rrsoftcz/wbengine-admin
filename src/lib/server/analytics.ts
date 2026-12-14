import { RemoteFailure, type ApiCall, type ApiReply } from './api-contract.ts';
import type { Capabilities, Role } from './content.ts';

export type AnalyticsGranularity = 'day' | 'week' | 'month';
export interface AnalyticsRange { from: string; to: string; granularity: AnalyticsGranularity }
/** visitors: daily visitors, present when the site counts them (WBengine 6.9 with its migration). A week or month adds up its days. */
export interface AnalyticsCounts { page_views: number; article_views: number; box_appearances: number; visitors?: number }
export interface AnalyticsSeriesPoint extends AnalyticsCounts { period_start: string }
/** The period of one language. A null locale is the views counted before the site recorded languages. */
export interface AnalyticsLocaleRow extends AnalyticsCounts { locale: string | null }
export interface AnalyticsOverview {
    timezone: string;
    period: AnalyticsRange & { complete: boolean };
    totals: AnalyticsCounts;
    lifetime_totals: AnalyticsCounts;
    series: AnalyticsSeriesPoint[];
    top_pages: { id: number; title: string; views: number }[];
    top_articles: { id: number; title: string; views: number }[];
    top_boxes: { id: number; name: string; appearances: number }[];
    /** Present when the site is WBengine 6.7 or newer: whether it records views per language, and the split. */
    per_locale?: boolean;
    by_locale?: AnalyticsLocaleRow[];
    /** True when the site counts daily visitors: every count then has visitors. */
    visitors?: boolean;
}
interface AnalyticsOptions {
    role: Role;
    scopes: string[];
    capabilities: Capabilities;
    call: (call: ApiCall) => Promise<ApiReply>;
}

const dayMs = 86400000;
function isoDate(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function dateMs(value: string): number { return Date.parse(`${value}T00:00:00.000Z`); }
function formatDate(value: number): string { return new Date(value).toISOString().slice(0, 10); }
/** What a site keeps when it does not say: WBengine before the retention was reported, and its default. */
export const DEFAULT_RETENTION_DAYS = 62;
/** The longest retention WBengine allows (analytics.retentionDays, 31 to 365). */
export const MAX_RETENTION_DAYS = 365;
/** How many days of history the site keeps, from discovery (capabilities.analytics.retention_days). */
export function analyticsRetentionDays(capabilities: Capabilities): number {
    const value = capabilities.analytics?.retention_days;
    return Number.isSafeInteger(value) && (value as number) >= 31 && (value as number) <= MAX_RETENTION_DAYS ? value as number : DEFAULT_RETENTION_DAYS;
}
function assertRange(value: AnalyticsRange, retention: number = DEFAULT_RETENTION_DAYS): AnalyticsRange {
    if (!value || !isoDate(value.from) || !isoDate(value.to) || !['day', 'week', 'month'].includes(value.granularity) || dateMs(value.to) < dateMs(value.from) || (dateMs(value.to) - dateMs(value.from)) / dayMs >= retention)
        throw Error('Invalid analytics period');
    return value;
}
export function parseAnalyticsRange(params: URLSearchParams, now: Date = new Date(), retention: number = DEFAULT_RETENTION_DAYS): AnalyticsRange {
    if (!(params instanceof URLSearchParams) || !Number.isFinite(now.getTime())) throw Error('Invalid analytics period');
    const keys = [...params.keys()];
    if (keys.some((key, index) => !['from', 'to', 'granularity'].includes(key) || keys.indexOf(key) !== index)) throw Error('Invalid analytics parameters');
    const today = formatDate(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const to = params.get('to') ?? formatDate(dateMs(today) - dayMs);
    const from = params.get('from') ?? formatDate(dateMs(to) - 29 * dayMs);
    const granularity = params.get('granularity') ?? 'day';
    return assertRange({ from, to, granularity: granularity as AnalyticsGranularity }, retention);
}
function isObject(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function count(value: unknown): value is number { return Number.isSafeInteger(value) && (value as number) >= 0; }
function counts(value: unknown): value is AnalyticsCounts {
    return isObject(value) && count(value.page_views) && count(value.article_views) && count(value.box_appearances);
}
/** The split by language is optional detail: anything unexpected in it drops the split, it never fails the overview. */
function localeRows(value: unknown): AnalyticsLocaleRow[] {
    if (!Array.isArray(value) || value.length > 50) return [];
    const rows: AnalyticsLocaleRow[] = [];
    for (const item of value) {
        if (!isObject(item) || !counts(item)) return [];
        if (item.locale !== null && (typeof item.locale !== 'string' || !/^[A-Za-z]{2,3}([_-][A-Za-z0-9]{2,5})?$/.test(item.locale))) return [];
        rows.push({ locale: item.locale as string | null, page_views: item.page_views, article_views: item.article_views, box_appearances: item.box_appearances, ...(count(item.visitors) ? { visitors: item.visitors } : {}) });
    }
    return rows;
}
function validTimezone(value: unknown): value is string {
    if (typeof value !== 'string' || value.length > 100) return false;
    try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}
function expectedPeriods(range: AnalyticsRange): string[] {
    let cursor = dateMs(range.from), end = dateMs(range.to), step = dayMs;
    if (range.granularity === 'week') {
        const weekday = (new Date(cursor).getUTCDay() + 6) % 7;
        cursor -= weekday * dayMs;
        end -= ((new Date(end).getUTCDay() + 6) % 7) * dayMs;
        step = 7 * dayMs;
    } else if (range.granularity === 'month') {
        const a = new Date(cursor), b = new Date(end);
        cursor = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 1);
        end = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), 1);
    }
    const result: string[] = [];
    while (cursor <= end) {
        result.push(formatDate(cursor));
        if (range.granularity === 'month') {
            const date = new Date(cursor);
            cursor = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
        } else cursor += step;
    }
    return result;
}
function validTop(value: unknown, nameKey: 'title' | 'name', countKey: 'views' | 'appearances'): boolean {
    return Array.isArray(value) && value.length <= 10 && value.every(item => isObject(item) && Number.isSafeInteger(item.id) && (item.id as number) > 0 && typeof item[nameKey] === 'string' && Buffer.byteLength(item[nameKey] as string) <= 255 && count(item[countKey]));
}
export function validateAnalyticsOverview(value: unknown, expected: AnalyticsRange, retention: number = DEFAULT_RETENTION_DAYS): AnalyticsOverview {
    const range = assertRange(expected, retention);
    if (!isObject(value) || !validTimezone(value.timezone) || !isObject(value.period) || value.period.from !== range.from || value.period.to !== range.to || value.period.granularity !== range.granularity || typeof value.period.complete !== 'boolean' || !counts(value.totals) || !counts(value.lifetime_totals) || !Array.isArray(value.series) || !validTop(value.top_pages, 'title', 'views') || !validTop(value.top_articles, 'title', 'views') || !validTop(value.top_boxes, 'name', 'appearances'))
        throw Error('Invalid analytics response');
    const periods = expectedPeriods(range);
    if (value.series.length !== periods.length) throw Error('Incomplete analytics time series');
    const safe = value as unknown as AnalyticsOverview;
    const totals: AnalyticsCounts = { page_views: 0, article_views: 0, box_appearances: 0 };
    for (let i = 0; i < periods.length; i++) {
        const point = safe.series[i];
        if (!isObject(point) || point.period_start !== periods[i] || !counts(point)) throw Error('Invalid analytics time series');
        totals.page_views += point.page_views;
        totals.article_views += point.article_views;
        totals.box_appearances += point.box_appearances;
    }
    if (totals.page_views !== safe.totals.page_views || totals.article_views !== safe.totals.article_views || totals.box_appearances !== safe.totals.box_appearances) throw Error('Analytics totals do not match the time series');
    // Visitors are all or nothing: a site that says it counts them must report them everywhere, and they must add up.
    const visitors = value.visitors === true;
    if (visitors) {
        if (!count(safe.totals.visitors) || !count(safe.lifetime_totals.visitors) || !safe.series.every(point => count(point.visitors))) throw Error('Invalid analytics visitors');
        if (safe.series.reduce((sum, point) => sum + (point.visitors as number), 0) !== safe.totals.visitors) throw Error('Analytics visitors do not match the time series');
    }
    const withVisitors = (from: AnalyticsCounts) => visitors ? { visitors: from.visitors as number } : {};
    return {
        timezone: safe.timezone,
        period: { from: range.from, to: range.to, granularity: range.granularity, complete: safe.period.complete },
        totals: { page_views: safe.totals.page_views, article_views: safe.totals.article_views, box_appearances: safe.totals.box_appearances, ...withVisitors(safe.totals) },
        lifetime_totals: { page_views: safe.lifetime_totals.page_views, article_views: safe.lifetime_totals.article_views, box_appearances: safe.lifetime_totals.box_appearances, ...withVisitors(safe.lifetime_totals) },
        series: periods.map((period_start, i) => {
            const point = safe.series[i];
            return { period_start, page_views: point.page_views, article_views: point.article_views, box_appearances: point.box_appearances, ...withVisitors(point) };
        }),
        top_pages: safe.top_pages.map(item => ({ id: item.id, title: item.title, views: item.views })),
        top_articles: safe.top_articles.map(item => ({ id: item.id, title: item.title, views: item.views })),
        top_boxes: safe.top_boxes.map(item => ({ id: item.id, name: item.name, appearances: item.appearances })),
        ...(typeof value.per_locale === 'boolean' ? { per_locale: value.per_locale, by_locale: value.per_locale ? localeRows(value.by_locale) : [] } : {}),
        ...(typeof value.visitors === 'boolean' ? { visitors } : {}),
    } as AnalyticsOverview;
}
/**
 * The period just before a range, as long and with the same summary: for 2026-11-15 to 2026-12-14 that is
 * 2026-10-16 to 2026-11-14. Null when its first day is older than the site keeps (`retention` days up to
 * today; one day of margin, because the site's day can be ahead of UTC).
 */
export function previousRange(range: AnalyticsRange, retention: number = DEFAULT_RETENTION_DAYS, now: Date = new Date()): AnalyticsRange | null {
    const days = Math.round((dateMs(range.to) - dateMs(range.from)) / dayMs) + 1;
    const to = dateMs(range.from) - dayMs;
    const from = to - (days - 1) * dayMs;
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    if (from < today - (retention - 2) * dayMs) return null;
    return { from: formatDate(from), to: formatDate(to), granularity: range.granularity };
}
export function canReadAnalytics(role: Role, scopes: string[], capabilities: Capabilities): boolean {
    return ['editor', 'siteadmin', 'global'].includes(role) && scopes.includes('analytics:read') && capabilities.analytics?.read === true;
}
export type AnalyticsBlocker = 'disabled' | 'scope';
/** Reasons why analytics is not readable, from already loaded discovery and identity data (no further calls). */
export function analyticsBlockers(role: Role, scopes: string[], capabilities: Capabilities): AnalyticsBlocker[] {
    const blockers: AnalyticsBlocker[] = [];
    if (capabilities.analytics?.read !== true) blockers.push('disabled');
    if (!['editor', 'siteadmin', 'global'].includes(role) || !scopes.includes('analytics:read')) blockers.push('scope');
    return blockers;
}
export function createAnalyticsGateway(options: AnalyticsOptions) {
    return {
        supported() { return options.capabilities.analytics?.read === true; },
        blockers() { return analyticsBlockers(options.role, options.scopes, options.capabilities); },
        canRead() { return canReadAnalytics(options.role, options.scopes, options.capabilities); },
        retentionDays() { return analyticsRetentionDays(options.capabilities); },
        /** Whether the site keeps the whole period: a longer one is refused before any call. */
        allows(input: AnalyticsRange) { try { assertRange(input, this.retentionDays()); return true; } catch { return false; } },
        async overview(input: AnalyticsRange): Promise<AnalyticsOverview> {
            if (!this.canRead()) throw new RemoteFailure(403, 'forbidden');
            const retention = this.retentionDays();
            const range = assertRange(input, retention);
            const reply = await options.call({ operation: 'analyticsOverview', ...range });
            return validateAnalyticsOverview(reply.data, range, retention);
        },
        /** The overview of the period before, for comparison. Null when the site no longer keeps it or the call fails: the page works without it. */
        async previousOverview(input: AnalyticsRange, now: Date = new Date()): Promise<AnalyticsOverview | null> {
            const range = previousRange(input, this.retentionDays(), now);
            if (!range) return null;
            try { return await this.overview(range); } catch { return null; }
        },
    };
}
