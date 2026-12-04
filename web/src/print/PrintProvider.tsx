/* usePrint().open(title, html) → in-app A4 preview with Print and Download PDF. */
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import { Button, Modal, useToast } from '../ui/kit';
import { docPage, downloadPdf } from './doc';

interface Doc { title: string; body: string; dir: 'ltr' | 'rtl' }
const Ctx = createContext<{ open: (title: string, body: string, dir?: 'ltr' | 'rtl') => void }>({ open: () => {} });

export function PrintProvider({ children }: { children: ReactNode }) {
  const { t, dir: uiDir } = useI18n();
  const toast = useToast();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [busy, setBusy] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const open = useCallback((title: string, body: string, dir?: 'ltr' | 'rtl') => setDoc({ title, body, dir: dir ?? uiDir }), [uiDir]);

  const pdf = async () => {
    if (!doc) return;
    setBusy(true);
    try { await downloadPdf(doc.title, doc.body, doc.dir); }
    catch { toast(t('v2_pdf_err'), 'err'); }
    finally { setBusy(false); }
  };

  return (
    <Ctx.Provider value={{ open }}>
      {children}
      <Modal open={!!doc} onClose={() => setDoc(null)} title={doc?.title ?? ''} wide
        footer={<>
          <Button kind="quiet" onClick={() => setDoc(null)}>{t('v2_close')}</Button>
          <Button kind="ghost" icon="download" loading={busy} onClick={pdf}>{t('v2_pdf')}</Button>
          <Button icon="print" onClick={() => frame.current?.contentWindow?.print()}>{t('v2_print')}</Button>
        </>}>
        {doc && (
          <iframe ref={frame} title={doc.title} srcDoc={docPage(doc.title, doc.body, doc.dir)}
            className="h-[62vh] w-full rounded-xl border border-line bg-white" />
        )}
      </Modal>
    </Ctx.Provider>
  );
}

export const usePrint = () => useContext(Ctx);
