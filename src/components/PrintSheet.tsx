import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { sanitizeHtml } from '../lib/docgen';

export interface PrintPage { title: string; html: string }

/** Full-screen A4 preview. Printing hides the app (#root) and prints only these pages. */
export default function PrintSheet({ pages, onClose, onBeforePrint }: {
  pages: PrintPage[]; onClose: () => void;
  /** Called when the person taps Print (not when the preview opens). May return updated pages, e.g. with the final reference number. */
  onBeforePrint?: () => Promise<PrintPage[] | void>;
}) {
  const [shown, setShown] = useState(pages);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setShown(pages), [pages]);
  const doPrint = async () => {
    setError('');
    try {
      if (onBeforePrint) {
        setPrinting(true);
        const updated = await onBeforePrint();
        if (updated) { setShown(updated); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
      }
      window.print();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not print. Nothing was lost; try again.'); } finally { setPrinting(false); }
  };
  useEffect(() => {
    const prev = document.title;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.title = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  return createPortal(
    <div className="print-overlay">
      <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-2 bg-ink-900 px-3 py-2 text-white">
        <button className="btn !min-h-[40px] bg-white/10 text-white hover:bg-white/20" onClick={onClose}><ArrowLeft size={16} />Back</button>
        <span className="hidden text-sm sm:block">{shown.length} document{shown.length === 1 ? '' : 's'} · A4 · choose “Save as PDF” in the print dialog</span>
        <button className="btn-primary !min-h-[40px]" disabled={printing} onClick={doPrint}><Printer size={16} />Print / Save as PDF</button>
      </div>
      {error && <p role="alert" className="no-print bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {shown.map((p, i) => (
        <section key={i} className="a4-page" aria-label={p.title}
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(p.html) }} />
      ))}
    </div>,
    document.body,
  );
}
