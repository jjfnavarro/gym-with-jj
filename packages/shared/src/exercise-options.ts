import type { Exercise, Session, SessionExercise } from './index';

const alternatives: Record<string, string> = {
  'Incline Dumbbell Press': 'Incline Smith Press',
  'Incline Smith Press': 'Incline Dumbbell Press',
  'Pull-ups': 'Assisted Pull-ups',
  'Assisted Pull-ups': 'Lat Pulldown',
  'Weighted Pull-ups': 'Lat Pulldown',
  'Machine Chest Press': 'Flat Dumbbell Press',
  'Flat Dumbbell Press': 'Machine Chest Press',
  'Barbell Bench Press': 'Flat Dumbbell Press',
  'Incline Machine Chest Press': 'Incline Dumbbell Press',
  'Seated Cable Row': 'Machine Row',
  'Machine Row': 'Seated Cable Row',
  'Chest-Supported Row': 'Seated Cable Row',
  'Barbell Bent-Over Row': 'Chest-Supported Row',
  'Lat Pulldown': 'Assisted Pull-ups',
  'Chest Dips': 'High-to-Low Cable Fly',
  'High-to-Low Cable Fly': 'Machine Chest Press',
  'Rope Triceps Pushdown': 'Straight-Bar Triceps Pushdown',
  'Straight-Bar Triceps Pushdown': 'Rope Triceps Pushdown',
  'Overhead Cable Triceps Extension': 'Single-Arm Overhead Cable Extension',
  'Single-Arm Overhead Cable Extension': 'Overhead Cable Triceps Extension',
  'Incline Dumbbell Curl': 'Cable Bicep Curl',
  'Hammer Curl': 'Cable Bicep Curl',
  'Preacher Curl': 'Cable Bicep Curl',
  'Cable Bicep Curl': 'Incline Dumbbell Curl',
  'Hack Squat': 'Leg Press',
  'Leg Press': 'Hack Squat',
  'Bulgarian Split Squat': 'Leg Press',
  'Romanian Deadlift': 'Dumbbell Romanian Deadlift',
  'Dumbbell Romanian Deadlift': 'Romanian Deadlift',
  'Seated Leg Curl': 'Lying Leg Curl',
  'Lying Leg Curl': 'Seated Leg Curl',
  'Cable Lateral Raise': 'Dumbbell Lateral Raise',
  'Dumbbell Lateral Raise': 'Cable Lateral Raise',
  'Reverse Pec Deck': 'Cable Reverse Fly',
  'Cable Reverse Fly': 'Reverse Pec Deck',
  'Standing Calf Raise': 'Seated Calf Raise',
  'Seated Calf Raise': 'Standing Calf Raise',
  'Cable Crunch': 'Hanging Knee Raise',
  'Hanging Knee Raise': 'Cable Crunch',
};
export function suggestedAlternative(
  exercise: Pick<SessionExercise, 'name' | 'primaryMuscle'>,
  library: Exercise[],
) {
  return (
    alternatives[exercise.name] ??
    library.find(
      (entry) =>
        !entry.archived &&
        entry.name !== exercise.name &&
        entry.primaryMuscle === exercise.primaryMuscle,
    )?.name ??
    ''
  );
}
export function moveExercise(session: Session, activeId: string, overId: string): Session {
  const from = session.exercises.findIndex((entry) => entry.id === activeId);
  const to = session.exercises.findIndex((entry) => entry.id === overId);
  if (from < 0 || to < 0 || from === to) return session;
  const exercises = [...session.exercises];
  const [moved] = exercises.splice(from, 1);
  exercises.splice(to, 0, moved!);
  return { ...session, exercises };
}
export function promoteStartedExercise(session: Session, exerciseId: string): Session {
  const index = session.exercises.findIndex((entry) => entry.id === exerciseId);
  const firstUntouched = session.exercises.findIndex(
    (entry, position) =>
      position < index && !entry.skipped && !entry.sets.some((set) => set.completed && !set.warmup),
  );
  return firstUntouched < 0
    ? session
    : moveExercise(session, exerciseId, session.exercises[firstUntouched]!.id);
}
