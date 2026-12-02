'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { UiohookKey } = require('uiohook-napi');
const { createMeter, createHourlyAverages, isCharacterKey } = require('../server');

const event = (keycode, modifiers = {}) => ({ keycode, ...modifiers });

test('telt karaktertoetsen en spatie, maar geen navigatie, modifiers of sneltoetsen', () => {
  for (const key of [UiohookKey.A, UiohookKey.Space, UiohookKey.Semicolon, UiohookKey.Numpad1, 0x56]) {
    assert.equal(isCharacterKey(event(key)), true);
  }
  for (const key of [UiohookKey.Shift, UiohookKey.Tab, UiohookKey.ArrowLeft, UiohookKey.F1, UiohookKey.Backspace]) {
    assert.equal(isCharacterKey(event(key)), false);
  }
  assert.equal(isCharacterKey(event(UiohookKey.A, { ctrlKey: true })), false);
  assert.equal(isCharacterKey(event(UiohookKey.A, { altKey: true })), false);
  assert.equal(isCharacterKey(event(UiohookKey.A, { metaKey: true })), false);
  assert.equal(isCharacterKey(event(UiohookKey.A, { ctrlKey: true, altKey: true })), true);
});

test('berekent het tiensecondenvenster en laat de waarde na drie seconden afnemen', () => {
  const meter = createMeter();
  for (let i = 0; i < 10; i++) meter.record(event(UiohookKey.A), 1000);
  assert.deepEqual(meter.snapshot(1000), { wpm: 12, active: true, keystrokesInWindow: 10 });
  assert.deepEqual(meter.snapshot(4000), { wpm: 12, active: false, keystrokesInWindow: 10 });
  assert.deepEqual(meter.snapshot(7500), { wpm: 6, active: false, keystrokesInWindow: 10 });
  assert.deepEqual(meter.snapshot(11000), { wpm: 0, active: false, keystrokesInWindow: 0 });
});

test('verwijdert oudere aanslagen en blijft meten na een pauze of reset', () => {
  const meter = createMeter();
  meter.record(event(UiohookKey.A), 1000);
  meter.record(event(UiohookKey.Space), 10_000);
  assert.deepEqual(meter.snapshot(11_000), { wpm: 1, active: true, keystrokesInWindow: 1 });
  meter.setPaused(true);
  meter.record(event(UiohookKey.A), 11_001);
  assert.deepEqual(meter.snapshot(11_001), { wpm: 0, active: false, keystrokesInWindow: 0 });
  meter.setPaused(false);
  meter.record(event(UiohookKey.A), 11_002);
  assert.equal(meter.snapshot(11_002).keystrokesInWindow, 1);
  meter.reset();
  assert.deepEqual(meter.snapshot(11_002), { wpm: 0, active: false, keystrokesInWindow: 0 });
});

test('berekent gemiddelden per uur zonder inactieve metingen en begrenst de geschiedenis', () => {
  const hour = 60 * 60 * 1000;
  const averages = createHourlyAverages(1000);
  averages.record(1100, { active: true, wpm: 40 });
  averages.record(1200, { active: true, wpm: 80 });
  averages.record(1300, { active: false, wpm: 0 });
  assert.deepEqual(averages.periods(), [
    { start: 1000, end: 1000 + hour, average: 60, current: true },
  ]);
  assert.equal(averages.record(1000 + hour, { active: true, wpm: 90 }), true);
  assert.deepEqual(averages.periods(), [
    { start: 1000 + hour, end: 1000 + 2 * hour, average: 90, current: true },
    { start: 1000, end: 1000 + hour, average: 60, current: false },
  ]);
  averages.record(1000 + 3 * hour, { active: false, wpm: 0 });
  assert.deepEqual(averages.periods().slice(0, 3).map((period) => period.average), [null, null, 90]);
  averages.record(1000 + 30 * hour, { active: false, wpm: 0 });
  assert.equal(averages.periods().length, 25);
  assert.equal(averages.periods()[24].start, 1000 + 6 * hour);
});
