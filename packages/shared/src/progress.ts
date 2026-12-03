import type { Session, SessionExercise, BodyCheckIn } from './index';

export const exerciseKey = (
  exercise: Pick<SessionExercise, 'exerciseId' | 'name' | 'equipment' | 'loadMode'>,
) =>
  `${exercise.exerciseId}:${exercise.name.trim().toLowerCase()}:${exercise.equipment}:${exercise.loadMode}`;
export const loggedSets = (exercise: SessionExercise) =>
  exercise.skipped
    ? []
    : exercise.sets.filter((set) => set.completed && !set.warmup && set.reps > 0);
export function exerciseSeries(sessions: Session[], key: string) {
  return sessions
    .filter((session) => session.status === 'completed')
    .sort((a, b) => (a.finishedAt ?? a.startedAt).localeCompare(b.finishedAt ?? b.startedAt))
    .flatMap((session) => {
      const entries = session.exercises.filter((exercise) => exerciseKey(exercise) === key);
      const mode = entries[0]?.loadMode;
      const sets = entries.flatMap(loggedSets);
      if (!sets.length || !mode) return [];
      const best = [...sets].sort((a, b) =>
        mode === 'bodyweight'
          ? b.reps - a.reps
          : mode === 'assistance'
            ? a.weightKg - b.weightKg || b.reps - a.reps
            : b.weightKg - a.weightKg || b.reps - a.reps,
      )[0]!;
      const estimates =
        mode === 'external'
          ? sets
              .filter((set) => set.weightKg > 0 && set.reps <= 12)
              .map((set) => (set.reps === 1 ? set.weightKg : set.weightKg * (1 + set.reps / 30)))
          : [];
      return [
        {
          timestamp: session.finishedAt ?? session.startedAt,
          load: best.weightKg,
          reps: best.reps,
          estimated1RM: estimates.length ? Math.max(...estimates) : null,
          volume:
            mode === 'external' || mode === 'weighted-bodyweight'
              ? sets.reduce((sum, set) => sum + set.weightKg * set.reps, 0)
              : null,
        },
      ];
    });
}
export type ExercisePoint = ReturnType<typeof exerciseSeries>[number];
export function compareStrength(points: ExercisePoint[], mode: SessionExercise['loadMode']) {
  const latest = points.at(-1),
    previous = points.at(-2);
  if (!latest || !previous)
    return {
      direction: 'baseline',
      title: 'Building your baseline',
      detail: 'Log this movement in two completed workouts to compare.',
    };
  if (mode === 'external' && latest.estimated1RM !== null && previous.estimated1RM !== null) {
    const percent =
      previous.estimated1RM > 0 ? (latest.estimated1RM / previous.estimated1RM - 1) * 100 : 0;
    const direction = Math.abs(percent) < 0.5 ? 'steady' : percent > 0 ? 'up' : 'down';
    return {
      direction,
      title:
        direction === 'up'
          ? 'Estimated strength up'
          : direction === 'down'
            ? 'Estimated strength down'
            : 'Estimated strength steady',
      detail: `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}% versus your previous workout. Based on completed sets of 1–12 reps.`,
    };
  }
  const loadChange =
    mode === 'assistance' ? previous.load - latest.load : latest.load - previous.load;
  const repsChange = latest.reps - previous.reps;
  const up =
    mode === 'bodyweight'
      ? repsChange > 0
      : loadChange >= 0 && repsChange >= 0 && (loadChange > 0 || repsChange > 0);
  const down =
    mode === 'bodyweight'
      ? repsChange < 0
      : loadChange <= 0 && repsChange <= 0 && (loadChange < 0 || repsChange < 0);
  const steady = (mode === 'bodyweight' || loadChange === 0) && repsChange === 0;
  return {
    direction: up ? 'up' : down ? 'down' : steady ? 'steady' : 'mixed',
    title: up
      ? 'Performance improved'
      : down
        ? 'Performance lower'
        : steady
          ? 'Performance steady'
          : 'Mixed result',
    detail:
      mode === 'bodyweight'
        ? `${previous.reps} → ${latest.reps} best completed reps.`
        : 'Compare the best completed sets below. Changes in reps and load can offset each other.',
  };
}
export function weekKey(date: string) {
  const time = new Date(`${date}T00:00:00Z`);
  time.setUTCDate(time.getUTCDate() - ((time.getUTCDay() + 6) % 7));
  return time.toISOString().slice(0, 10);
}
export function weeklyWeights(entries: BodyCheckIn[]) {
  const weeks = new Map<string, { total: number; count: number }>();
  for (const entry of entries) {
    const key = weekKey(entry.date),
      current = weeks.get(key) ?? { total: 0, count: 0 };
    current.total += entry.weightKg;
    current.count++;
    weeks.set(key, current);
  }
  return [...weeks]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, weightKg: value.total / value.count, count: value.count }));
}
