import { describe, expect, it } from 'vitest';
import { BLOCK2_PROGRAM } from '../../src/data/block2';
import { findNextProgram, findProgram, programLabel, PROGRAMS } from '../../src/data/catalog';
import { parseRepRange } from '../../src/domain/training';
import type { ProgramDay } from '../../src/domain/types';

const LEG_DAYS = [4, 6];
const day = (week: number, n: number): ProgramDay => BLOCK2_PROGRAM.weeks[week - 1].days[n - 1];
const heavyLegLifts = (week: number) =>
  LEG_DAYS.flatMap(n => day(week, n).exercises.filter(e => e.targetMuscles.includes('leg')));

describe('block 2 structure', () => {
  it('has 4 weeks x 6 days with stable ids and a picker label', () => {
    expect(BLOCK2_PROGRAM.id).toBe('block2');
    expect(BLOCK2_PROGRAM.weeks).toHaveLength(4);
    for (const week of BLOCK2_PROGRAM.weeks) {
      expect(week.days.map(d => d.dayNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    }
    expect(programLabel(BLOCK2_PROGRAM)).toBe('第二期');
  });

  it('keeps the upper-body days of block 1 (back, chest, chest+back) apart from the shoulder additions', () => {
    const block1 = findProgram('online6');
    for (const n of [1, 2, 5]) {
      const original = block1.weeks[0].days[n - 1].exercises.map(e => e.name);
      const next = day(1, n).exercises.map(e => e.name);
      expect(next.filter(name => original.includes(name))).toEqual(original);
      expect(next.length).toBe(original.length + 1);
    }
  });
});

describe('shoulder emphasis', () => {
  it('hits the delts on 4 days a week, every week', () => {
    for (const week of BLOCK2_PROGRAM.weeks) {
      const days = week.days.filter(d => d.exercises.some(e => e.targetMuscles.includes('shoulder')));
      expect(days.map(d => d.dayNumber)).toEqual(expect.arrayContaining([1, 2, 3, 5]));
    }
  });

  it('makes Day3 a shoulder day with more delt sets than block 1', () => {
    const delt = (d: ProgramDay) => d.exercises
      .filter(e => e.targetMuscles.includes('shoulder')).reduce((sum, e) => sum + e.targetSets, 0);
    const block1Day3 = findProgram('online6').weeks[0].days[2];
    expect(delt(day(1, 3))).toBeGreaterThan(delt(block1Day3));
    expect(day(1, 3).exercises[1].name).toBe('站姿側平舉');
  });
});

describe('heavy, low-metabolic-stress legs', () => {
  it('uses no supersets and no drop/compound techniques on the main leg lifts', () => {
    for (const week of BLOCK2_PROGRAM.weeks) {
      for (const lift of heavyLegLifts(week.weekNumber)) {
        expect(lift.supersetGroup, `${lift.name} W${week.weekNumber}`).toBeUndefined();
        expect(lift.prescription ?? '', lift.name).not.toMatch(/遞減|力竭|→/);
        if (lift.name !== '坐姿提踵') expect(lift.notes, lift.name).toContain('不做遞減組');
      }
    }
  });

  it('keeps reps low (<= 10) and RPE below failure on every leg movement', () => {
    for (const week of BLOCK2_PROGRAM.weeks) {
      for (const lift of heavyLegLifts(week.weekNumber)) {
        const range = parseRepRange(lift.targetReps);
        expect(range, lift.name).not.toBeNull();
        expect(range![1], lift.name).toBeLessThanOrEqual(10);
        expect(lift.targetRPE, lift.name).toBeLessThanOrEqual(9);
      }
    }
  });

  it('progresses intensity week over week: squat reps fall and RPE rises', () => {
    const squat = (week: number) => day(week, 4).exercises.find(e => e.name === '背槓深蹲')!;
    const rpes = [1, 2, 3, 4].map(w => squat(w).targetRPE);
    expect(rpes).toEqual([...rpes].sort((a, b) => a - b));
    expect(rpes[3]).toBeGreaterThan(rpes[0]);
    expect(parseRepRange(squat(4).targetReps)![1]).toBeLessThan(parseRepRange(squat(1).targetReps)![1]);
  });

  it('tells the lifter to rest 3-5 minutes on heavy lifts', () => {
    expect(day(2, 4).exercises[0].notes).toContain('3–5 分鐘');
  });
});

describe('catalog', () => {
  it('offers block 2 after block 1 and nothing after the last program', () => {
    expect(findNextProgram('online6')?.id).toBe('block2');
    expect(findNextProgram('block2')).toBeUndefined();
    expect(findNextProgram(undefined)).toBeUndefined();
  });

  it('keeps ids unique and falls back to the first program for unknown ids', () => {
    expect(new Set(PROGRAMS.map(p => p.id)).size).toBe(PROGRAMS.length);
    expect(findProgram('nope').id).toBe(PROGRAMS[0].id);
  });
});
