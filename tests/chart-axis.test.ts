import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chartTicks } from '../src/lib/chart-axis.ts';

test('the value axis never repeats a label: small and empty series get whole steps', () => {
    assert.deepEqual(chartTicks([0, 0, 0]), [0, 1, 2, 3, 4]);
    assert.deepEqual(chartTicks([]), [0, 1, 2, 3, 4]);
    assert.deepEqual(chartTicks([1]), [0, 1, 2, 3, 4]);
    assert.deepEqual(chartTicks([3, 2]), [0, 1, 2, 3, 4]);
    assert.deepEqual(chartTicks([5]), [0, 2, 4, 6, 8]);
});

test('the value axis uses round steps that reach the peak', () => {
    assert.deepEqual(chartTicks([2979, 2000]), [0, 1000, 2000, 3000, 4000]);
    assert.deepEqual(chartTicks([88734]), [0, 50000, 100000, 150000, 200000]);
    assert.deepEqual(chartTicks([40]), [0, 10, 20, 30, 40]);
    for (const peak of [1, 7, 13, 99, 101, 2500, 123456]) {
        const ticks = chartTicks([peak]);
        assert.equal(ticks.length, 5);
        assert.ok(ticks[4] >= peak, `top tick reaches ${peak}`);
        assert.ok(ticks.every(Number.isInteger), `whole ticks for ${peak}`);
        assert.equal(new Set(ticks).size, 5, `distinct ticks for ${peak}`);
    }
});
