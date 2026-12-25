import { useEffect, useRef } from 'react';
import { ChevronDown, Download, FileText, Printer } from 'lucide-react';
import styles from './Standings.module.css';

export function ExportMenu({
  empty,
  preparingPdf,
  onCsv,
  onPdf,
  onPrint,
}: {
  empty: boolean;
  preparingPdf: boolean;
  onCsv: () => void;
  onPdf: () => void;
  onPrint: () => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function closeOutside(event: Event) {
      const target = menu.current;
      if (target?.open && event.target instanceof Node && !target.contains(event.target)) {
        target.open = false;
      }
    }

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, []);

  function close() {
    if (!menu.current) return;
    menu.current.open = false;
    menu.current.querySelector('summary')?.focus();
  }

  return (
    <details
      className={styles.export}
      ref={menu}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <summary className={styles.action}>
        <Download size={17} aria-hidden="true" />
        Export
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className={styles.options}>
        <button type="button" disabled={empty} onClick={() => { close(); onCsv(); }}>
          <Download size={16} aria-hidden="true" /> Export CSV
        </button>
        <button type="button" disabled={preparingPdf || empty} onClick={() => { close(); onPdf(); }}>
          <FileText size={16} aria-hidden="true" /> Export PDF
        </button>
        <button type="button" onClick={() => { close(); onPrint(); }}>
          <Printer size={16} aria-hidden="true" /> Print
        </button>
      </div>
    </details>
  );
}
