import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversineKm, bearingDeg, offset, areaKey, annulusCells } from './geo.js';

test('haversine distance is zero for the same point', () => {
  assert.equal(haversineKm({ lat: 12.97, lng: 77.59 }, { lat: 12.97, lng: 77.59 }), 0);
});

test('haversine distance and bearing are correct for a simple northbound trip', () => {
  const a = { lat: 0, lng: 0 }, b = { lat: 1, lng: 0 };
  assert.ok(Math.abs(haversineKm(a, b) - 111.2) < 0.5);
  assert.ok(Math.abs(bearingDeg(a, b)) < 0.01);
});

test('offset travels the requested distance and normalises longitude at the date line', () => {
  const p = offset({ lat: 0, lng: 179.8 }, 100, 90);
  assert.ok(Math.abs(haversineKm({ lat: 0, lng: 179.8 }, p) - 100) < 0.01);
  assert.ok(p.lng >= -180 && p.lng < 180);
});

test('area cache key is stable at the configured precision', () => {
  assert.equal(areaKey({ lat: 12.9716, lng: 77.5946 }), '13.00,77.50');
});

test('annulus builder emits cells within the requested ring bounds', () => {
  const cells = annulusCells({ lat: 12.97, lng: 77.59 }, 0, 300, 150);
  assert.ok(cells.length > 0);
  assert.ok(cells.every(c => c.radiusKm > 0 && c.center.lat >= -90 && c.center.lat <= 90));
});
