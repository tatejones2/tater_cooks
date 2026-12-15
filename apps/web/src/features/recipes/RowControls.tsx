import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import styles from './RowEditor.module.css';

/** Move up / move down / remove buttons, plus a drag handle for pointer users. */
export function RowControls({
  index,
  count,
  label,
  onMove,
  onRemove,
}: {
  index: number;
  count: number;
  label: string;
  onMove: (from: number, to: number) => void;
  onRemove: () => void;
}) {
  return (
    <div className={styles.controls}>
      <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => onMove(index, index - 1)} disabled={index === 0} aria-label={`Move ${label} up`} data-move-up={index}>
        <ArrowUp size={16} aria-hidden />
      </button>
      <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => onMove(index, index + 1)} disabled={index === count - 1} aria-label={`Move ${label} down`} data-move-down={index}>
        <ArrowDown size={16} aria-hidden />
      </button>
      <button type="button" className={`btn btn-ghost btn-sm btn-icon ${styles.remove}`} onClick={onRemove} aria-label={`Remove ${label}`}>
        <Trash2 size={16} aria-hidden />
      </button>
    </div>
  );
}

/** Native HTML drag-and-drop for reordering rows; keyboard users use the move buttons. */
export function useDragReorder(onMove: (from: number, to: number) => void) {
  const from = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  return {
    over,
    handleProps: (index: number) => ({
      draggable: true,
      onDragStart: (e: React.DragEvent) => {
        from.current = index;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(index));
        const row = (e.currentTarget as HTMLElement).closest('[data-row]');
        if (row) e.dataTransfer.setDragImage(row, 20, 20);
      },
      onDragEnd: () => {
        from.current = null;
        setOver(null);
      },
    }),
    rowProps: (index: number) => ({
      onDragOver: (e: React.DragEvent) => {
        if (from.current == null) return;
        e.preventDefault();
        if (over !== index) setOver(index);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        if (from.current != null && from.current !== index) onMove(from.current, index);
        from.current = null;
        setOver(null);
      },
    }),
  };
}

export function DragHandle(props: ReturnType<ReturnType<typeof useDragReorder>['handleProps']>) {
  return (
    <span className={styles.handle} title="Drag to reorder" aria-hidden {...props}>
      <GripVertical size={18} />
    </span>
  );
}
