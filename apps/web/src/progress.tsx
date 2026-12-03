import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { bodyCheckInSchema, createId, toKg, toDisplayWeight, type BodyCheckIn } from '@gym/shared';
import {
  exerciseKey,
  exerciseSeries,
  compareStrength,
  loggedSets,
  weekKey,
  weeklyWeights,
} from '../../../packages/shared/src/progress';
import { useApp } from './context';
import { api, localDay, displayDate } from './lib';
import { PageHeading, Field, Confirm } from './components/common';
import { Button } from './components/ui/button';

const appearanceLabels = {
  'more-muscular': 'More muscular',
  'more-defined': 'More defined',
  'no-change': 'No clear change',
  'less-defined': 'Less defined',
  'not-sure': 'Not sure',
};
export function Progress() {
  const { rows, data, online, refresh, run, notice } = useApp();
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(params.get('exercise') ?? '');
  const today = localDay(new Date().toISOString(), data.settings.timezone);
  const [date, setDate] = useState(today);
  const [weight, setWeight] = useState(() => {
    const entry = data.bodyCheckIns?.find((value) => value.date === today);
    return entry ? String(toDisplayWeight(entry.weightKg, data.settings.unit)) : '';
  });
  const [appearance, setAppearance] = useState<BodyCheckIn['appearance']>(
    () => data.bodyCheckIns?.find((value) => value.date === today)?.appearance ?? null,
  );
  const [busy, setBusy] = useState(false);
  const unit = data.settings.unit;
  const previousUnit = useRef(unit);
  useEffect(() => {
    if (previousUnit.current !== unit) {
      const oldUnit = previousUnit.current;
      setWeight((current) =>
        current ? String(toDisplayWeight(toKg(Number(current), oldUnit), unit)) : '',
      );
      previousUnit.current = unit;
    }
  }, [unit]);
  const history = rows.map((row) => row.data).filter((session) => session.status === 'completed');
  const tracked = [
    ...new Map(
      history.flatMap((session) =>
        session.exercises
          .filter((entry) => loggedSets(entry).length)
          .map((entry) => [exerciseKey(entry), entry] as const),
      ),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const exercise =
    tracked.find((entry) => exerciseKey(entry) === selected || entry.exerciseId === selected) ??
    tracked[0];
  const points = exercise ? exerciseSeries(history, exerciseKey(exercise)) : [];
  const comparison = exercise ? compareStrength(points, exercise.loadMode) : null;
  const latest = points.at(-1),
    previous = points.at(-2);
  const summaries = tracked.map((entry) =>
    compareStrength(exerciseSeries(history, exerciseKey(entry)), entry.loadMode),
  );
  const checkIns = [...(data.bodyCheckIns ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const weekly = weeklyWeights(checkIns);
  const lastWeek = weekly.at(-1),
    priorWeek = weekly.at(-2);
  const weightDelta =
    lastWeek && priorWeek ? toDisplayWeight(lastWeek.weightKg - priorWeek.weightKg, unit) : null;
  const currentWeek = weekKey(today);
  const loggedWorkouts = history.filter(
    (session) =>
      session.exercises.some((entry) => loggedSets(entry).length) ||
      session.cardio.some((entry) => entry.completed),
  );
  const completedThisWeek = loggedWorkouts.filter(
    (session) =>
      weekKey(localDay(session.finishedAt ?? session.startedAt, data.settings.timezone)) ===
      currentWeek,
  ).length;
  const weekEnd = Date.parse(`${currentWeek}T00:00:00Z`);
  const weekStart = Math.max(
    weekEnd - 11 * 7 * 86400000,
    Date.parse(`${weekly[0]?.date ?? currentWeek}T00:00:00Z`),
  );
  const weeklyPlot = weekly.length
    ? Array.from(
        { length: Math.max(0, Math.round((weekEnd - weekStart) / (7 * 86400000)) + 1) },
        (_, index) => {
          const date = new Date(weekStart + index * 7 * 86400000).toISOString().slice(0, 10);
          return { date, weightKg: weekly.find((entry) => entry.date === date)?.weightKg ?? null };
        },
      )
    : [];
  const checkedThisWeek = checkIns.some((entry) => weekKey(entry.date) === currentWeek);
  const existing = checkIns.find((entry) => entry.date === date);
  const dateLabel = (value: string) =>
    displayDate(
      value.includes('T') ? value : `${value}T12:00:00Z`,
      value.includes('T') ? data.settings.timezone : 'UTC',
      { month: 'short', day: 'numeric', year: 'numeric' },
    );
  const setLabel = (point: NonNullable<typeof latest>) =>
    exercise?.loadMode === 'bodyweight'
      ? `${point.reps} reps`
      : `${toDisplayWeight(point.load, unit)} ${unit} × ${point.reps}`;
  return (
    <>
      <PageHeading title="Progress" />
      <div className="progress-summary-grid">
        <section className="card">
          <span className="muted">Completed workouts</span>
          <strong>{loggedWorkouts.length}</strong>
          <small>{completedThisWeek} this week</small>
        </section>
        <section className="card">
          <span className="muted">Movement trends</span>
          <strong>
            {summaries.filter((entry) => entry.direction === 'up').length} up ·{' '}
            {summaries.filter((entry) => entry.direction === 'down').length} down
          </strong>
          <small>Latest two completed workouts per movement</small>
        </section>
      </div>
      <section className="card strength-progress">
        <h2>Strength</h2>
        {exercise ? (
          <>
            <label>
              Exercise
              <select
                aria-label="Choose progress exercise"
                value={exerciseKey(exercise)}
                onChange={(event) => setSelected(event.target.value)}
              >
                {tracked.map((entry) => (
                  <option key={exerciseKey(entry)} value={exerciseKey(entry)}>
                    {entry.name} · {entry.equipment} · {entry.loadMode.replaceAll('-', ' ')}
                  </option>
                ))}
              </select>
            </label>
            <div className={`strength-result trend-${comparison?.direction}`}>
              <h3>{comparison?.title}</h3>
              <p>{comparison?.detail}</p>
            </div>
            <div className="strength-sets">
              <div>
                <span>Previous best set</span>
                <strong>{previous ? setLabel(previous) : '—'}</strong>
                {previous && <small>{dateLabel(previous.timestamp)}</small>}
              </div>
              <div>
                <span>Latest best set</span>
                <strong>{latest ? setLabel(latest) : '—'}</strong>
                {latest && <small>{dateLabel(latest.timestamp)}</small>}
              </div>
            </div>
            <ProgressChart
              points={points.slice(-12).map((point) => ({
                date: dateLabel(point.timestamp),
                value:
                  exercise.loadMode === 'bodyweight'
                    ? point.reps
                    : exercise.loadMode === 'external'
                      ? point.estimated1RM === null
                        ? null
                        : toDisplayWeight(point.estimated1RM, unit)
                      : toDisplayWeight(point.load, unit),
              }))}
              label={
                exercise.loadMode === 'bodyweight'
                  ? 'Best reps'
                  : exercise.loadMode === 'external'
                    ? `Estimated 1RM (${unit})`
                    : exercise.loadMode === 'assistance'
                      ? `Assistance (${unit}) · lower is stronger at matched reps`
                      : `Added load (${unit})`
              }
            />
            <p className="small muted">
              Last 12 logged workouts. Same movement and setup; completed working sets only.
              Estimated 1RM is not a tested maximum.
            </p>
          </>
        ) : (
          <p>Complete working sets in a workout to start tracking strength.</p>
        )}
      </section>
      <section className="card body-progress">
        <div className="section-heading">
          <h2>Body weight</h2>
          <span>{checkedThisWeek ? 'Checked in this week' : 'Weekly check-in due'}</span>
        </div>
        <div className="body-weight-result">
          <strong>
            {checkIns.at(-1)
              ? `${toDisplayWeight(checkIns.at(-1)!.weightKg, unit)} ${unit}`
              : 'No weigh-ins yet'}
          </strong>
          {checkIns.at(-1) && (
            <small className="muted">Last weigh-in: {dateLabel(checkIns.at(-1)!.date)}</small>
          )}
          <p>
            {weightDelta === null
              ? 'Add weigh-ins in two different weeks to compare weekly averages.'
              : `Weekly average ${weightDelta > 0 ? 'up' : weightDelta < 0 ? 'down' : 'unchanged'}: ${weightDelta > 0 ? '+' : ''}${weightDelta} ${unit} versus the previous logged week.`}
          </p>
        </div>
        <ProgressChart
          points={weeklyPlot.map((entry) => ({
            date: dateLabel(entry.date),
            value: entry.weightKg === null ? null : toDisplayWeight(entry.weightKg, unit),
          }))}
          label={`Weekly average (${unit}) · last 12 weeks`}
        />
        <form
          className="body-check-in"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            void run(async () => {
              const input = bodyCheckInSchema.parse({
                id: existing?.id ?? createId(),
                date,
                weightKg: toKg(Number(weight), unit),
                appearance,
              });
              const saved = await api<BodyCheckIn>('/body-check-ins', {
                method: 'PUT',
                body: JSON.stringify(input),
              });
              await refresh();
              setWeight(String(toDisplayWeight(saved.weightKg, unit)));
              setAppearance(saved.appearance);
              notice('Weekly check-in saved');
            }).finally(() => setBusy(false));
          }}
        >
          <div className="form-grid">
            <Field label="Date">
              <input
                aria-label="Check-in date"
                type="date"
                value={date}
                max={today}
                required
                disabled={!online || busy}
                onChange={(event) => {
                  setDate(event.target.value);
                  const entry = checkIns.find((value) => value.date === event.target.value);
                  setWeight(entry ? String(toDisplayWeight(entry.weightKg, unit)) : '');
                  setAppearance(entry?.appearance ?? null);
                }}
              />
            </Field>
            <Field label={`Body weight (${unit})`}>
              <input
                aria-label={`Body weight (${unit})`}
                type="number"
                inputMode="decimal"
                min="0.1"
                step="any"
                required
                value={weight}
                disabled={!online || busy}
                onChange={(event) => setWeight(event.target.value)}
              />
            </Field>
          </div>
          <Field label="How does your physique look to you this week? (optional)">
            <select
              value={appearance ?? ''}
              disabled={!online || busy}
              onChange={(event) =>
                setAppearance((event.target.value as BodyCheckIn['appearance']) || null)
              }
            >
              <option value="">Skip this question</option>
              {Object.entries(appearanceLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Button type="submit" disabled={!online || busy || !weight}>
            {busy ? 'Saving…' : existing ? 'Update check-in' : 'Save check-in'}
          </Button>
          <p className="small muted">
            Body check-ins are your observations. Weight changes can include muscle, fat or water.{' '}
            {!online && 'Connect to save a check-in.'}
          </p>
        </form>
        {checkIns.length > 0 && (
          <div className="check-in-history">
            {checkIns
              .slice(-8)
              .reverse()
              .map((entry) => (
                <div className="check-in-row" key={entry.id}>
                  <div>
                    <strong>
                      {toDisplayWeight(entry.weightKg, unit)} {unit}
                    </strong>
                    <span>
                      {dateLabel(entry.date)}
                      {entry.appearance ? ` · ${appearanceLabels[entry.appearance]}` : ''}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!online}
                    onClick={() => {
                      setDate(entry.date);
                      setWeight(String(toDisplayWeight(entry.weightKg, unit)));
                      setAppearance(entry.appearance);
                    }}
                  >
                    Edit
                  </Button>
                  <Confirm
                    variant="ghost"
                    disabled={!online}
                    title="Delete this check-in?"
                    description="This removes the weigh-in and its body check-in from your progress."
                    onConfirm={async () => {
                      await api(`/body-check-ins/${entry.id}`, { method: 'DELETE' });
                      await refresh();
                    }}
                  >
                    Delete
                  </Confirm>
                </div>
              ))}
          </div>
        )}
      </section>
    </>
  );
}
function ProgressChart({
  points,
  label,
}: {
  points: Array<{ date: string; value: number | null }>;
  label: string;
}) {
  if (!points.length || points.every((entry) => entry.value === null))
    return <p className="chart-empty">No comparable data yet.</p>;
  return (
    <div className="progress-chart">
      <p>{label}</p>
      <div
        className="chart-container"
        role="img"
        aria-label={`${label}: ${points.map((entry) => `${entry.date}: ${entry.value ?? 'no data'}`).join(', ')}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ left: 0, right: 20, top: 12, bottom: 4 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 5" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} />
            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Line
              dataKey="value"
              name={label}
              type="linear"
              stroke="#f16244"
              strokeWidth={3}
              dot={{ r: 4 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
