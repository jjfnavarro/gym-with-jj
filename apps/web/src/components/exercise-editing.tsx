import { useState, type ReactNode } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { equipment, loadModes, type SessionExercise } from '@gym/shared';
import { Button } from './ui/button';
import { Field } from './common';

export function SortableExerciseCard({
  exercise,
  disabled,
  className,
  editing,
  children,
}: {
  exercise: SessionExercise;
  disabled: boolean;
  className: string;
  editing: boolean;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: exercise.id,
    disabled,
  });
  return (
    <section
      ref={setNodeRef}
      id={`exercise-${exercise.id}`}
      className={className}
      data-editing-sets={editing}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        position: 'relative',
        zIndex: isDragging ? 30 : undefined,
        opacity: isDragging ? 0.85 : 1,
      }}
    >
      {children(
        <button
          type="button"
          className="icon-button exercise-drag-handle"
          {...attributes}
          {...listeners}
          disabled={disabled}
          aria-label={`Reorder ${exercise.name}`}
        >
          <GripVertical size={21} />
        </button>,
      )}
    </section>
  );
}
export function ExerciseDetailsEditor({
  exercise,
  disabled,
  onSave,
}: {
  exercise: SessionExercise;
  disabled: boolean;
  onSave: (
    patch: Pick<SessionExercise, 'name' | 'alternative' | 'equipment' | 'loadMode'>,
  ) => Promise<boolean>;
}) {
  const [name, setName] = useState(exercise.name);
  const [alternative, setAlternative] = useState(exercise.alternative);
  const [gear, setGear] = useState(exercise.equipment);
  const [mode, setMode] = useState(exercise.loadMode);
  const [busy, setBusy] = useState(false);
  const logged = exercise.sets.some((set) => set.completed);
  return (
    <div className="exercise-edit-fields">
      <Field label="Exercise name">
        <input
          maxLength={120}
          value={name}
          disabled={disabled || logged}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field label="Alternative exercise">
        <input
          maxLength={120}
          value={alternative}
          disabled={disabled}
          onChange={(event) => setAlternative(event.target.value)}
        />
      </Field>
      <div className="form-grid">
        <Field label="Equipment">
          <select
            value={gear}
            disabled={disabled || logged}
            onChange={(event) => setGear(event.target.value as typeof gear)}
          >
            {equipment.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field label="Load tracking">
          <select
            value={mode}
            disabled={disabled || logged}
            onChange={(event) => setMode(event.target.value as typeof mode)}
          >
            {loadModes.map((value) => (
              <option key={value} value={value}>
                {value.replaceAll('-', ' ')}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {logged && (
        <p className="small">
          Undo logged sets before changing the movement so its results stay accurate.
        </p>
      )}
      <Button
        size="sm"
        disabled={disabled || busy || !name.trim()}
        onClick={async () => {
          setBusy(true);
          await onSave({
            name: name.trim(),
            alternative: alternative.trim(),
            equipment: gear,
            loadMode: mode,
          });
          setBusy(false);
        }}
      >
        Save exercise
      </Button>
      <p className="small">
        Changes apply to this workout. Review the load when changing movements.
      </p>
    </div>
  );
}
