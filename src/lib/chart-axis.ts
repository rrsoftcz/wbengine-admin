/**
 * The five labels of a chart's value axis: 0 and four equal whole steps from the 1, 2, 5 series,
 * the top one reaching the peak. Counts are whole numbers, so a step is never below 1: a series of
 * zeros or of small counts gets 0 to 4, never the repeated labels "0, 0, 1, 1, 1" of a fractional step.
 */
export function chartTicks(values: number[]): number[] {
    const peak = Math.max(0, ...values.filter(Number.isFinite));
    let step = 1;
    for (let power = 1; step * 4 < peak; power *= 10) {
        step = [1, 2, 5, 10].map(m => m * power).find(candidate => candidate * 4 >= peak) ?? 10 * power;
    }
    return [0, 1, 2, 3, 4].map(i => i * step);
}
