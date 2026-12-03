import { describe, expect, it } from 'vitest';
import {
  newSession,
  promoteStartedExercise,
  moveExercise,
  restAfterSet,
  bodyCheckInSchema,
  createId,
  sessionSchema,
} from '@gym/shared';
import {
  compareStrength,
  exerciseKey,
  exerciseSeries,
  weeklyWeights,
} from '../packages/shared/src/progress';
import { seedData } from '../apps/api/src/seed';
const fixture = () => {
  const { split, exercises } = seedData();
  return newSession(split, split.days[0]!, exercises, [], 'kg');
};
describe('practical gym workflow', () => {
  it('promotes the newly started exercise above untouched cards without losing sets', () => {
    const session = fixture();
    const second = session.exercises[1]!;
    second.sets[0]!.completed = true;
    const ordered = promoteStartedExercise(session, second.id);
    expect(ordered.exercises[0]!.id).toBe(second.id);
    expect(ordered.exercises[1]!.id).toBe(session.exercises[0]!.id);
    expect(ordered.exercises[0]!.sets[0]!.completed).toBe(true);
    const restored = moveExercise(ordered, second.id, ordered.exercises[1]!.id);
    expect(restored.exercises.map((entry) => entry.id)).toEqual(
      session.exercises.map((entry) => entry.id),
    );
  });
  it('does not start a pointless rest after the final working set', () => {
    const session = fixture();
    for (const entry of session.exercises) for (const set of entry.sets) set.completed = true;
    const last = session.exercises.at(-1)!;
    expect(restAfterSet(session, last.id, last.sets.at(-1)!.id)).toBeNull();
  });
  it('provides editable defaults and accepts old snapshots without a planned name', () => {
    const session = fixture();
    expect(session.exercises.every((entry) => entry.alternative.length > 0)).toBe(true);
    const snapshot = structuredClone(session) as unknown as {
      exercises: Array<{ plannedName?: string }>;
    };
    for (const entry of snapshot.exercises) delete entry.plannedName;
    expect(sessionSchema.parse(snapshot).exercises[0]!.plannedName).toBe('');
  });
});
describe('honest progress comparisons', () => {
  const completed = (weight: number, reps: number, date: string) => {
    const session = fixture();
    session.status = 'completed';
    session.startedAt = `${date}T08:00:00Z`;
    session.finishedAt = `${date}T09:00:00Z`;
    session.exercises[0]!.sets[0] = {
      ...session.exercises[0]!.sets[0]!,
      weightKg: weight,
      reps,
      completed: true,
    };
    return session;
  };
  it('only compares completed working sets and keeps changed movements separate', () => {
    const earlier = completed(20, 10, '2026-11-01'),
      later = completed(25, 10, '2026-11-08');
    const key = exerciseKey(earlier.exercises[0]!);
    later.exercises[0]!.sets.push({
      ...later.exercises[0]!.sets[0]!,
      id: createId(),
      weightKg: 200,
      warmup: true,
    });
    const active = fixture();
    active.exercises[0]!.sets[0]!.weightKg = 999;
    const points = exerciseSeries([later, active, earlier], key);
    expect(points).toHaveLength(2);
    expect(points[1]!.load).toBe(25);
    expect(compareStrength(points, 'external').direction).toBe('up');
    later.exercises[0]!.name = 'Different machine';
    expect(exerciseSeries([earlier, later], key)).toHaveLength(1);
  });
  it('does not inflate a single-rep maximum and avoids fake high-rep estimates', () => {
    const one = completed(40, 1, '2026-11-01');
    expect(exerciseSeries([one], exerciseKey(one.exercises[0]!))[0]!.estimated1RM).toBe(40);
    one.exercises[0]!.sets[0]!.reps = 20;
    expect(exerciseSeries([one], exerciseKey(one.exercises[0]!))[0]!.estimated1RM).toBeNull();
  });
  it('recognizes lower assistance, higher bodyweight reps and mixed load/rep changes', () => {
    const base = { timestamp: '', load: 30, reps: 10, volume: null, estimated1RM: null };
    expect(compareStrength([base, { ...base, load: 20 }], 'assistance').direction).toBe('up');
    expect(compareStrength([base, { ...base, reps: 12 }], 'bodyweight').direction).toBe('up');
    expect(
      compareStrength([base, { ...base, load: 35, reps: 6 }], 'weighted-bodyweight').direction,
    ).toBe('mixed');
  });
  it('averages all weigh-ins by Monday-based week and rejects impossible dates', () => {
    const checkIn = (date: string, weightKg: number) =>
      bodyCheckInSchema.parse({ id: createId(), date, weightKg });
    const weekly = weeklyWeights([
      checkIn('2026-11-30', 80),
      checkIn('2026-12-02', 82),
      checkIn('2026-12-07', 79),
    ]);
    expect(weekly.map((entry) => entry.weightKg)).toEqual([81, 79]);
    expect(
      bodyCheckInSchema.safeParse({ id: createId(), date: '2026-02-31', weightKg: 80 }).success,
    ).toBe(false);
  });
});
