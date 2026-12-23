/* store.js date helpers. Weeks are keyed by the local date of their Monday, so the
   tests run the same checks in several time zones, including ones that change their
   clocks at midnight. */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { dayId, parseDay, shiftDay, weekIdOf } from '../../public/store.js';
import { inTimeZone } from './helpers.js';

const ZONES = [
  'UTC',
  'America/New_York',     /* clocks change at 02:00 */
  'Europe/London',
  'America/Santiago',     /* clocks change at midnight, so some days have no 00:00 */
  'Australia/Lord_Howe',  /* half-hour daylight saving */
  'Asia/Kolkata',         /* no daylight saving, half-hour offset */
  'Pacific/Kiritimati',   /* UTC+14 */
  'Pacific/Pago_Pago',    /* UTC-11 */
];

/* An independent oracle that never touches local time: calendar arithmetic in UTC. */
const utcDays = (id) => Date.UTC(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, Number(id.slice(8, 10))) / 86400000;
const fromUtcDays = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const expectedShift = (id, days) => fromUtcDays(utcDays(id) + days);
/* 1970-01-01 was a Thursday, so day 4 (1970-01-05) was a Monday. */
const expectedMonday = (id) => fromUtcDays(utcDays(id) - ((((utcDays(id) - 4) % 7) + 7) % 7));

test('the time zone switch used by these tests really takes effect', () => {
  const offsets = ['UTC', 'Asia/Kolkata', 'Pacific/Kiritimati'].map((zone) => inTimeZone(zone, () => new Date(2026, 0, 15, 12).getTimezoneOffset()));
  assert.deepEqual(offsets, [0, -330, -840]);
  const ny = inTimeZone('America/New_York', () => [new Date(2026, 0, 15, 12).getTimezoneOffset(), new Date(2026, 6, 15, 12).getTimezoneOffset()]);
  assert.deepEqual(ny, [300, 240], 'New York observes daylight saving');
});

describe('dayId', () => {
  test('formats the local date as YYYY-MM-DD with zero padding', () => {
    assert.equal(dayId(new Date(2026, 0, 5)), '2026-01-05');
    assert.equal(dayId(new Date(2026, 11, 31)), '2026-12-31');
  });

  test('ignores the time of day', () => {
    assert.equal(dayId(new Date(2026, 4, 13, 0, 0, 0)), '2026-05-13');
    assert.equal(dayId(new Date(2026, 4, 13, 23, 59, 59, 999)), '2026-05-13');
  });

  test('uses the local calendar date, not the UTC one', () => {
    inTimeZone('Pacific/Kiritimati', () => {
      /* 2026-05-13 01:00 in Kiritimati is still 2026-05-12 in UTC */
      const d = new Date(2026, 4, 13, 1);
      assert.equal(d.toISOString().slice(0, 10), '2026-05-12');
      assert.equal(dayId(d), '2026-05-13');
    });
  });
});

describe('parseDay', () => {
  test('reads an id back into the same local day', () => {
    const d = parseDay('2026-05-13');
    assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2026, 4, 13]);
    assert.equal(dayId(d), '2026-05-13');
  });

  test('accepts a leap day in a leap year only', () => {
    assert.equal(dayId(parseDay('2028-02-29')), '2028-02-29');
    assert.equal(dayId(parseDay('2000-02-29')), '2000-02-29');
    assert.equal(parseDay('2027-02-29'), null);
    assert.equal(parseDay('2100-02-29'), null);
  });

  const invalid = [
    ['an empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['a number', 20260513],
    ['words', 'next-week'],
    ['a date without padding', '2026-5-13'],
    ['a date with a time', '2026-05-13T00:00'],
    ['a date with a leading space', ' 2026-05-13'],
    ['a date with a trailing newline', '2026-05-13\n'],
    ['slashes', '2026/05/13'],
    ['day before month', '13-05-2026'],
    ['month 13', '2026-13-01'],
    ['month 0', '2026-00-10'],
    ['day 0', '2026-01-00'],
    ['day 32', '2026-01-32'],
    ['30 February', '2026-02-30'],
    ['31 April', '2026-04-31'],
    ['a two-digit year in disguise', '0026-05-13'],
    ['an injection attempt', '2026-05-13<script>'],
  ];
  for (const [name, id] of invalid) {
    test(`rejects ${name}`, () => assert.equal(parseDay(id), null));
  }
});

describe('shiftDay', () => {
  test('moves forward and back by whole days', () => {
    assert.equal(shiftDay('2026-05-13', 1), '2026-05-14');
    assert.equal(shiftDay('2026-05-13', -1), '2026-05-12');
    assert.equal(shiftDay('2026-05-13', 0), '2026-05-13');
    assert.equal(shiftDay('2026-05-11', 7), '2026-05-18');
    assert.equal(shiftDay('2026-05-11', -7), '2026-05-04');
  });

  test('crosses month and year boundaries', () => {
    assert.equal(shiftDay('2026-01-31', 1), '2026-02-01');
    assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
    assert.equal(shiftDay('2025-12-29', 7), '2026-01-05');
    assert.equal(shiftDay('2026-01-05', -7), '2025-12-29');
    assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
  });

  test('knows about leap days', () => {
    assert.equal(shiftDay('2028-02-28', 1), '2028-02-29');
    assert.equal(shiftDay('2028-02-29', 1), '2028-03-01');
    assert.equal(shiftDay('2027-02-28', 1), '2027-03-01');
    assert.equal(shiftDay('2028-02-26', 7), '2028-03-04');
    assert.equal(shiftDay('2028-03-06', -7), '2028-02-28');
  });

  test('handles the long jump used to look for earlier weeks', () => {
    assert.equal(shiftDay('2026-05-11', -371), expectedShift('2026-05-11', -371));
    assert.equal(shiftDay('2026-05-11', -371), '2025-05-05');
  });

  test('refuses an invalid id instead of inventing a date', () => {
    assert.throws(() => shiftDay('not-a-day', 1), TypeError);
    assert.throws(() => shiftDay('2026-02-30', 1), TypeError);
  });
});

describe('weekIdOf', () => {
  test('a Monday is the key of its own week', () => {
    assert.equal(weekIdOf(new Date(2026, 4, 11)), '2026-05-11');
  });

  test('every day from Monday to Sunday has the same key', () => {
    for (let day = 11; day <= 17; day += 1) assert.equal(weekIdOf(new Date(2026, 4, day, 12)), '2026-05-11', `May ${day}`);
    assert.equal(weekIdOf(new Date(2026, 4, 10, 12)), '2026-05-04', 'the Sunday before belongs to the week before');
    assert.equal(weekIdOf(new Date(2026, 4, 18, 12)), '2026-05-18', 'the next Monday starts a new week');
  });

  test('the week turns over at local midnight between Sunday and Monday', () => {
    assert.equal(weekIdOf(new Date(2026, 4, 17, 23, 59, 59, 999)), '2026-05-11');
    assert.equal(weekIdOf(new Date(2026, 4, 18, 0, 0, 0, 0)), '2026-05-18');
  });

  test('a week that spans two months is keyed in the earlier month', () => {
    assert.equal(weekIdOf(new Date(2026, 2, 1)), '2026-02-23', 'Sunday 1 March 2026');
    assert.equal(weekIdOf(new Date(2026, 6, 2)), '2026-06-29', 'Thursday 2 July 2026');
  });

  test('a week that spans two years is keyed in the earlier year', () => {
    assert.equal(weekIdOf(new Date(2026, 0, 1)), '2025-12-29', 'Thursday 1 January 2026');
    assert.equal(weekIdOf(new Date(2023, 0, 1)), '2022-12-26', 'Sunday 1 January 2023');
    assert.equal(weekIdOf(new Date(2024, 11, 31)), '2024-12-30', 'Tuesday 31 December 2024');
    assert.equal(weekIdOf(new Date(2024, 0, 1)), '2024-01-01', 'Monday 1 January 2024');
  });

  test('leap day', () => {
    assert.equal(weekIdOf(new Date(2028, 1, 29)), '2028-02-28', 'Tuesday 29 February 2028');
    assert.equal(weekIdOf(new Date(2024, 2, 3)), '2024-02-26', 'the Sunday after a leap day');
    assert.equal(weekIdOf(new Date(2024, 1, 29)), '2024-02-26', 'Thursday 29 February 2024');
  });

  test('does not change the date it is given', () => {
    const d = new Date(2026, 4, 14, 15, 30);
    const before = d.getTime();
    weekIdOf(d);
    assert.equal(d.getTime(), before);
  });

  test('defaults to the current week', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 4, 14, 9).getTime() });
    assert.equal(weekIdOf(), '2026-05-11');
  });
});

describe('weeks in which the clocks change (New York)', () => {
  const times = [[0, 0], [0, 30], [1, 30], [2, 30], [3, 30], [12, 0], [23, 30]];

  test('spring forward: every moment from 2 to 8 March 2026 belongs to the week of 2 March', () => {
    inTimeZone('America/New_York', () => {
      for (let day = 2; day <= 8; day += 1) {
        for (const [h, m] of times) assert.equal(weekIdOf(new Date(2026, 2, day, h, m)), '2026-03-02', `March ${day} ${h}:${m}`);
      }
      assert.equal(weekIdOf(new Date(2026, 2, 9, 0, 0)), '2026-03-09');
    });
  });

  test('fall back: every moment from 26 October to 1 November 2026 belongs to the week of 26 October', () => {
    inTimeZone('America/New_York', () => {
      for (let i = 0; i < 7; i += 1) {
        for (const [h, m] of times) assert.equal(weekIdOf(new Date(2026, 9, 26 + i, h, m)), '2026-10-26', `day ${i} ${h}:${m}`);
      }
      assert.equal(weekIdOf(new Date(2026, 10, 2, 0, 0)), '2026-11-02');
    });
  });

  test('moving a week at a time lands on Mondays across both changes', () => {
    inTimeZone('America/New_York', () => {
      assert.equal(shiftDay('2026-03-02', 7), '2026-03-09');
      assert.equal(shiftDay('2026-03-09', -7), '2026-03-02');
      assert.equal(shiftDay('2026-10-26', 7), '2026-11-02');
      assert.equal(shiftDay('2026-11-02', -7), '2026-10-26');
      assert.equal(shiftDay('2026-03-07', 1), '2026-03-08');
      assert.equal(shiftDay('2026-03-08', 1), '2026-03-09');
      assert.equal(shiftDay('2026-10-31', 1), '2026-11-01');
      assert.equal(shiftDay('2026-11-01', 1), '2026-11-02');
    });
  });
});

describe('three years of days, checked against UTC calendar arithmetic', () => {
  for (const zone of ZONES) {
    test(zone, () => {
      inTimeZone(zone, () => {
        let id = '2025-12-25';
        const end = '2029-01-10';
        let weeks = 0;
        let previousWeek = null;
        while (id < end) {
          const date = parseDay(id);
          assert.ok(date, `${id} parses`);
          assert.equal(dayId(date), id, `${id} round-trips`);
          const week = weekIdOf(date);
          assert.equal(week, expectedMonday(id), `week of ${id}`);
          assert.equal(parseDay(week).getDay(), 1, `${week} is a Monday`);
          assert.equal(weekIdOf(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59)), week, `late evening of ${id}`);
          if (week !== previousWeek) { weeks += 1; previousWeek = week; }
          assert.equal(shiftDay(id, 7), expectedShift(id, 7), `${id} plus a week`);
          assert.equal(shiftDay(id, -7), expectedShift(id, -7), `${id} minus a week`);
          const next = shiftDay(id, 1);
          assert.equal(next, expectedShift(id, 1), `the day after ${id}`);
          id = next;
        }
        assert.equal(weeks, 160, 'one key per calendar week');
      });
    });
  }
});
