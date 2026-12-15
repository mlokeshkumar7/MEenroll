import { ArrowDown, ArrowUp } from 'lucide-react';
import { getBlocks, moveBlock, setBlock } from '../lib/blocks';
import { sanitizeHtml } from '../lib/docgen';

export default function BlockEditor({ html, onChange }: { html: string; onChange: (h: string) => void }) {
  const blocks = getBlocks(html);
  if (!blocks.length) return <p className="p-3 text-sm text-ink-500">This form is empty. Switch to code to add text.</p>;
  const btn = 'btn-secondary !min-h-[44px] !min-w-[44px]';
  return (
    <ol className="space-y-2 p-3">
      {blocks.map((b, i) => (
        <li key={`${i}-${b}`} className="flex gap-2 rounded-lg border border-ink-300 p-2">
          <div className="min-w-0 flex-1 break-words text-sm" contentEditable suppressContentEditableWarning
            onFocus={(e) => { e.currentTarget.dataset.before = e.currentTarget.innerHTML; }}
            onBlur={(e) => {
              const el = e.currentTarget;
              if (el.innerHTML !== el.dataset.before && el.firstElementChild) onChange(setBlock(html, i, el.firstElementChild.outerHTML));
            }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(b) }} />
          <div className="flex flex-col gap-1">
            <button type="button" className={btn} aria-label="Move block up" disabled={i === 0} onClick={() => onChange(moveBlock(html, i, -1))}><ArrowUp size={16} /></button>
            <button type="button" className={btn} aria-label="Move block down" disabled={i === blocks.length - 1} onClick={() => onChange(moveBlock(html, i, 1))}><ArrowDown size={16} /></button>
          </div>
        </li>
      ))}
    </ol>
  );
}
