import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  History,
  Search,
  ArrowLeft,
  Timer,
  Dumbbell,
  TrendingUp,
  Trophy,
  CalendarDays,
  Check,
  Footprints,
  Trash2,
} from 'lucide-react';
import {
  elapsedMs,
  volume,
  workoutProgress,
  toDisplayWeight,
  personalRecord,
  type Session,
} from '@gym/shared';
import { useApp } from './context';
import { api, displayDate, localDay, db, syncAll } from './lib';
import { Button } from './components/ui/button';
import { PageHeading, Empty, Confirm, Field } from './components/common';
import { restMinutes } from './rest';
async function deleteSavedWorkout(
  sessionId: string,
  version: number,
  refresh: () => Promise<unknown>,
) {
  await syncAll();
  const current = await db.sessions.get(sessionId);
  if (current?.conflict)
    throw new Error('Resolve this workout’s sync conflict in Settings before deleting it.');
  if (current?.dirty)
    throw new Error('This workout is still syncing. Check your connection and try again.');
  await api(`/sessions/${sessionId}`, {
    method: 'DELETE',
    body: JSON.stringify({ version: current?.serverVersion ?? version }),
  });
  await db.sessions.delete(sessionId);
  await refresh();
}
function HistoryDelete({
  sessionId,
  version,
  onDeleted,
  compact = false,
}: {
  sessionId: string;
  version: number;
  onDeleted?: () => void;
  compact?: boolean;
}) {
  const { online, refresh } = useApp();
  return (
    <Confirm
      className={compact ? 'history-delete-action' : undefined}
      disabled={!online}
      title="Delete this workout?"
      description="This removes the workout from history and progress. Pending changes are synchronized first."
      onConfirm={async () => {
        await deleteSavedWorkout(sessionId, version, refresh);
        onDeleted?.();
      }}
    >
      <Trash2 size={18} />
      <span className={compact ? 'sr-only' : undefined}>Delete workout</span>
    </Confirm>
  );
}
export function WorkoutHistory() {
  const { rows, data } = useApp();
  const [search, setSearch] = useState('');
  const [split, setSplit] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const all = rows
    .filter((r) => r.data.status === 'completed')
    .sort((a, b) => b.data.startedAt.localeCompare(a.data.startedAt));
  const filtered = all.filter(({ data: s }) => {
    const day = localDay(s.startedAt, data.settings.timezone);
    return (
      `${s.dayName} ${s.splitName} ${s.notes}`.toLowerCase().includes(search.toLowerCase()) &&
      (!split || s.splitName === split) &&
      (!from || day >= from) &&
      (!to || day <= to)
    );
  });
  return (
    <>
      <PageHeading title="History" />
      <div className="filter-bar history-filters">
        <label className="search-input">
          <Search size={18} />
          <input
            aria-label="Search workout history"
            placeholder="Search workouts or notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter history by split"
          value={split}
          onChange={(e) => setSplit(e.target.value)}
        >
          <option value="">All splits</option>
          {[...new Set(all.map((r) => r.data.splitName))].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <Field label="From">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>
      <div className="history-count">
        {filtered.length} completed workout{filtered.length === 1 ? '' : 's'}
      </div>
      {filtered.length ? (
        <div className="history-list">
          {filtered.map(({ data: s, dirty, serverVersion }) => (
            <div className="history-entry" key={s.id}>
              <Link className="card history-card" key={s.id} to={`/history/${s.id}`}>
                <div className="history-date">
                  <strong>
                    {displayDate(s.startedAt, data.settings.timezone, { day: '2-digit' })}
                  </strong>
                  <span>
                    {displayDate(s.startedAt, data.settings.timezone, { month: 'short' })}
                  </span>
                </div>
                <div className="history-card-content">
                  <span className="eyebrow">{s.splitName}</span>
                  <h2>{s.dayName}</h2>
                  <div className="history-metrics">
                    <span>
                      <Timer size={15} />
                      {Math.round(elapsedMs(s) / 60000)} min
                    </span>
                    <span>
                      <Dumbbell size={15} />
                      {
                        s.exercises.filter(
                          (e) => !e.skipped && e.sets.some((s) => s.completed && !s.warmup),
                        ).length
                      }{' '}
                      exercises
                    </span>
                    <span>{workoutProgress(s).completed} sets</span>
                    <span>
                      {toDisplayWeight(volume(s), data.settings.unit).toLocaleString()}{' '}
                      {data.settings.unit} volume
                    </span>
                  </div>
                  {dirty && <small className="coral">Saved locally · waiting to sync</small>}
                </div>
                <span className="history-arrow"></span>
              </Link>
              <HistoryDelete sessionId={s.id} version={serverVersion} compact />
            </div>
          ))}
        </div>
      ) : (
        <Empty
          icon={<History size={30} />}
          title={all.length ? 'No matching workouts' : 'No completed workouts'}
          action={
            <Button asChild>
              <Link to="/workouts">Explore your workouts</Link>
            </Button>
          }
        >
          {all.length ? 'Try another filter or date range.' : 'Complete a workout to add it here.'}
        </Empty>
      )}
    </>
  );
}
export function SessionDetail() {
  const { id } = useParams();
  const { rows } = useApp();
  const row = rows.find((r) => r.id === id && r.data.status === 'completed');
  return row ? (
    <Detail key={row.id} session={row.data} dirty={row.dirty} version={row.serverVersion} />
  ) : (
    <Empty
      icon={<History />}
      title="Workout not found"
      action={
        <Button asChild>
          <Link to="/history">Back to history</Link>
        </Button>
      }
    >
      This session may have been deleted or may still be active.
    </Empty>
  );
}
function Detail({
  session: s,
  dirty,
  version,
}: {
  session: Session;
  dirty: boolean;
  version: number;
}) {
  const { data, rows, online, run, refresh, notice } = useApp();
  const [params] = useSearchParams();
  const [notes, setNotes] = useState(s.notes);
  const previousNotes = useRef(s.notes);
  useEffect(() => {
    setNotes((current) => (current === previousNotes.current ? s.notes : current));
    previousNotes.current = s.notes;
  }, [s.notes]);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const previous = rows
    .map((r) => r.data)
    .filter((w) => w.status === 'completed' && w.startedAt < s.startedAt)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return (
    <>
      <Link className="back-link" to="/history">
        <ArrowLeft size={16} />
        All workout history
      </Link>
      {params.has('finished') && (
        <div className="completion-notice" role="status">
          <h2>Workout completed</h2>
        </div>
      )}
      <PageHeading title={s.dayName} />
      <div className="stats-grid">
        <Stat
          icon={<Timer />}
          value={`${Math.round(elapsedMs(s) / 60000)}`}
          label="minutes trained"
        />
        <Stat icon={<Check />} value={String(workoutProgress(s).completed)} label="working sets" />
        <Stat
          icon={<Dumbbell />}
          value={String(
            s.exercises.filter((e) => !e.skipped && e.sets.some((s) => s.completed)).length,
          )}
          label="exercises logged"
        />
        <Stat
          icon={<TrendingUp />}
          value={toDisplayWeight(volume(s), s.unit).toLocaleString()}
          label={`${s.unit} external volume`}
        />
      </div>
      <p className="muted small">
        {displayDate(s.startedAt, data.settings.timezone)} · {s.splitName}
        <br />
        Started{' '}
        {displayDate(s.startedAt, data.settings.timezone, { hour: '2-digit', minute: '2-digit' })} ·
        Finished{' '}
        {displayDate(s.finishedAt!, data.settings.timezone, { hour: '2-digit', minute: '2-digit' })}{' '}
        · {s.unit} · {data.settings.timezone}
        {dirty ? ' · Saved locally, pending sync' : ''}
      </p>
      <div className="detail-exercises">
        {s.exercises.map((e, i) => {
          const prev = previous
            .flatMap((w) => w.exercises)
            .find((p) => p.exerciseId === e.exerciseId && p.loadMode === e.loadMode && !p.skipped);
          return (
            <section className="card detail-exercise" key={e.id}>
              <div className="exercise-heading">
                <span className="exercise-number">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <span className="eyebrow">
                    {e.primaryMuscle} · {e.equipment}
                  </span>
                  <h2>{e.name}</h2>
                  {e.plannedName && e.plannedName !== e.name && (
                    <small>Planned: {e.plannedName}</small>
                  )}
                  <p>
                    {e.repMin}–{e.repMax} target reps · {restMinutes(e.restSeconds)} min set rest ·{' '}
                    {restMinutes(e.exerciseRestSeconds)} min exercise rest{' '}
                    {e.skipped ? '· Skipped' : ''}
                  </p>
                </div>
              </div>
              <div className="detail-sets">
                <div className="detail-set-heading">
                  <span>SET</span>
                  <span>ACTUAL</span>
                  <span>PREVIOUS</span>
                  <span>STATUS</span>
                </div>
                {e.sets.map((set, index) => {
                  const prevSet = prev?.sets.filter((x) => x.warmup === set.warmup && x.completed)[
                    e.sets.slice(0, index).filter((x) => x.warmup === set.warmup).length
                  ];
                  return (
                    <div key={set.id}>
                      <span>
                        {set.warmup
                          ? 'Warm-up'
                          : e.sets.slice(0, index + 1).filter((x) => !x.warmup).length}
                      </span>
                      <strong>
                        {toDisplayWeight(set.weightKg, s.unit)} {s.unit} × {set.reps}
                      </strong>
                      <span>
                        {prevSet
                          ? `${toDisplayWeight(prevSet.weightKg, s.unit)} × ${prevSet.reps}`
                          : '—'}
                      </span>
                      <span className={set.completed ? 'completed-label' : 'muted'}>
                        {set.completed ? (
                          <>
                            <Check size={14} />
                            Done
                          </>
                        ) : (
                          'Not logged'
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
              {e.notes && <p className="exercise-note">{e.notes}</p>}
            </section>
          );
        })}
      </div>
      {s.cardio.map((c) => (
        <section className="card detail-cardio" key={c.id}>
          <Footprints size={24} />
          <div>
            <h3>Treadmill finisher</h3>
            <p>
              {c.durationMinutes} min · {c.speedKph} km/h · {c.incline}% incline
            </p>
          </div>
          <span className="pill neutral-pill">{c.completed ? 'Completed' : 'Not completed'}</span>
        </section>
      ))}
      <section className="card workout-notes">
        <Field label="Workout notes">
          <textarea
            maxLength={4000}
            value={notes}
            disabled={!online || dirty}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        <Button
          variant="secondary"
          disabled={!online || dirty || busy || notes === s.notes}
          onClick={async () => {
            setBusy(true);
            await run(async () => {
              await api(`/sessions/${s.id}/notes`, {
                method: 'PATCH',
                body: JSON.stringify({ notes, version }),
              });
              await refresh();
              notice('Notes saved');
            });
            setBusy(false);
          }}
        >
          {busy ? 'Saving…' : 'Save notes'}
        </Button>
        {dirty && <p className="small muted">Notes can be edited after this workout syncs.</p>}
      </section>
      <div className="finish-actions">
        <HistoryDelete sessionId={s.id} version={version} onDeleted={() => navigate('/history')} />
        <Button asChild variant="secondary">
          <Link to="/progress">See your progress</Link>
        </Button>
      </div>
    </>
  );
}
function Stat({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="card stat-card">
      <span className="icon-soft">{icon}</span>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}
