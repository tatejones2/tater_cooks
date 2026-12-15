import { ClipboardPaste, Link2, PencilLine } from 'lucide-react';
import { Link } from 'react-router';
import { Dialog } from '../../components/Dialog';
import styles from './AddRecipeDialog.module.css';

const OPTIONS = [
  { to: '/import', icon: Link2, title: 'Import from a link', text: 'Paste a recipe website address.' },
  { to: '/import?mode=text', icon: ClipboardPaste, title: 'Paste a recipe', text: 'From ChatGPT, Claude, a note or an email.' },
  { to: '/recipes/new', icon: PencilLine, title: 'Create manually', text: 'Write it from scratch.' },
];

export function AddRecipeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Add a recipe" description="Every option opens an editable draft. Nothing is saved until you review it.">
      <ul className={styles.options} role="list">
        {OPTIONS.map(({ to, icon: Icon, title, text }, i) => (
          <li key={to}>
            <Link to={to} className={styles.option} onClick={onClose} autoFocus={i === 0}>
              <span className={styles.icon} aria-hidden>
                <Icon size={22} />
              </span>
              <span className={styles.text}>
                <strong>{title}</strong>
                <span>{text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
