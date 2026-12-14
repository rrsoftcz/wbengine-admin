<script lang="ts">
    import type { AnalyticsSeriesPoint } from '#lib/server/analytics.ts';
    import { t, intl } from '#lib/i18n/client.ts';
    import { chartTicks } from '#lib/chart-axis.ts';
    type Metric = 'page_views' | 'article_views' | 'box_appearances' | 'visitors';
    /** previous: the period before, point by point (the first day against the first day), drawn dashed behind. */
    let { series, metric = 'page_views', label = '', previous = null, previousLabel = '' }: { series: AnalyticsSeriesPoint[]; metric?: Metric; label?: string; previous?: AnalyticsSeriesPoint[] | null; previousLabel?: string } = $props();

    const width = 640, height = 240, left = 48, right = 16, top = 16, bottom = 32;
    const nf = $derived(new Intl.NumberFormat(intl()));
    const heading = $derived(label || t('analytics.metric.pageViews'));
    const values = $derived(series.map(point => point[metric] ?? 0));
    const before = $derived(previous ? previous.slice(0, series.length).map(point => point[metric] ?? 0) : []);
    // Whole, round steps: the top tick is the axis limit, high enough for both lines.
    const ticks = $derived(chartTicks([...values, ...before]));
    const maximum = $derived(ticks[ticks.length - 1]);
    const x = (index: number) => series.length < 2 ? (left + width - right) / 2 : left + index * (width - left - right) / (series.length - 1);
    const y = (value: number) => top + (height - top - bottom) * (1 - value / maximum);
    const line = $derived(values.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' '));
    const previousLine = $derived(before.length > 1 ? before.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ') : '');
    const previousTotal = $derived(before.reduce((sum, value) => sum + value, 0));
    const area = $derived(series.length < 2 ? '' : `${x(0).toFixed(1)},${y(0)} ${line} ${x(series.length - 1).toFixed(1)},${y(0)}`);
    const labelIndexes = $derived.by(() => {
        const count = Math.min(6, series.length);
        if (count < 2) return series.length ? [0] : [];
        return [...new Set(Array.from({ length: count }, (_, i) => Math.round(i * (series.length - 1) / (count - 1))))];
    });
    const total = $derived(values.reduce((sum, value) => sum + value, 0));
    const peakIndex = $derived(values.indexOf(Math.max(...values, 0)));
    const summary = $derived(series.length
        ? t('analytics.chart.summary', { label: heading, periods: series.length, from: series[0].period_start, to: series[series.length - 1].period_start, total: nf.format(total), peak: nf.format(values[peakIndex] ?? 0), peakStart: series[peakIndex]?.period_start ?? '' })
        : t('analytics.chart.noData'));
    const previousSummary = $derived(before.length ? t('analytics.chart.previousSummary', { label: previousLabel, total: nf.format(previousTotal) }) : '');
    const uid = $props.id();
</script>

<figure class="m-0">
    <svg viewBox="0 0 {width} {height}" class="block h-auto w-full overflow-visible" role="img" aria-labelledby="{uid}-t {uid}-d" focusable="false">
        <title id="{uid}-t">{heading}</title>
        <desc id="{uid}-d">{summary}{previousSummary ? ' ' + previousSummary : ''}</desc>
        {#each ticks as tick}
            <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} class="stroke-line" stroke-width="1" stroke-dasharray={tick === 0 ? undefined : '3 4'} />
            <text x={left - 8} y={y(tick) + 4} text-anchor="end" class="fill-muted text-[11px]">{nf.format(Math.round(tick))}</text>
        {/each}
        {#each labelIndexes as index}
            <text x={x(index)} y={height - 10} text-anchor={index === 0 && series.length > 1 ? 'start' : index === series.length - 1 && series.length > 1 ? 'end' : 'middle'} class="fill-muted text-[11px]">{series[index].period_start}</text>
        {/each}
        {#if previousLine}<polyline points={previousLine} fill="none" class="stroke-muted" stroke-width="2" stroke-dasharray="5 5" stroke-linecap="round" stroke-linejoin="round" />{/if}
        {#if area}<polygon points={area} class="fill-brand" fill-opacity=".12" />{/if}
        <polyline points={line} fill="none" class="stroke-brand" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
        {#each series as point, index (point.period_start)}
            <circle cx={x(index)} cy={y(point[metric] ?? 0)} r={series.length > 45 ? 2 : 3.5} class="fill-surface stroke-brand" stroke-width="2"><title>{point.period_start}: {nf.format(point[metric] ?? 0)}{index < before.length ? ` (${previous?.[index]?.period_start}: ${nf.format(before[index])})` : ''}</title></circle>
        {/each}
    </svg>
    {#if previousLine}
        <ul class="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted" aria-hidden="true">
            <li class="flex items-center gap-2"><svg viewBox="0 0 24 4" class="h-1 w-6"><line x1="0" y1="2" x2="24" y2="2" class="stroke-brand" stroke-width="3" stroke-linecap="round" /></svg>{t('analytics.chart.legend.current')}</li>
            <li class="flex items-center gap-2"><svg viewBox="0 0 24 4" class="h-1 w-6"><line x1="0" y1="2" x2="24" y2="2" class="stroke-muted" stroke-width="2" stroke-dasharray="5 4" /></svg>{previousLabel}</li>
        </ul>
    {/if}
    <figcaption class="mt-2 text-sm text-muted">{t('analytics.chart.caption', { label: heading })}</figcaption>
</figure>
