import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, LayoutGrid, Maximize, Minimize, NotebookText, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { slides } from '../slides';
import { ease } from '../components/ui';

const W = 1920;
const H = 1080;

function readHash(): number {
  const m = /^#\/?(\d+)/.exec(window.location.hash);
  const n = m ? parseInt(m[1], 10) - 1 : 0;
  return Math.min(Math.max(n, 0), slides.length - 1);
}

function useScale(ref: React.RefObject<HTMLDivElement | null>) {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setScale(Math.min(r.width / W, r.height / H));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return scale;
}

export function Deck() {
  const [index, setIndex] = useState(readHash);
  const [dir, setDir] = useState(1);
  const [overview, setOverview] = useState(false);
  const [notes, setNotes] = useState(false);
  const [fs, setFs] = useState(false);
  const [idle, setIdle] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const scale = useScale(wrap);

  const go = useCallback((n: number) => {
    setIndex((cur) => {
      const next = Math.min(Math.max(n, 0), slides.length - 1);
      setDir(next >= cur ? 1 : -1);
      return next;
    });
  }, []);

  useEffect(() => {
    const target = `#/${index + 1}`;
    if (window.location.hash !== target) history.replaceState(null, '', target);
    document.title = `${index + 1}/${slides.length} · ${slides[index].title} — Software Release Integrity Registry`;
  }, [index]);

  useEffect(() => {
    const onHash = () => go(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [go]);

  const toggleFs = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && ((t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (typing) { if (e.key === 'Escape') t.blur(); return; }
      // a focused slider must not swallow slide navigation
      if (t && t.tagName === 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) t.blur();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && t.tagName !== 'BUTTON')) { e.preventDefault(); go(index + 1); }
      else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); go(index - 1); }
      else if (k === 'Home') go(0);
      else if (k === 'End') go(slides.length - 1);
      else if (k === 'f' || k === 'F') toggleFs();
      else if (k === 'g' || k === 'G' || k === 'o' || k === 'O') setOverview((v) => !v);
      else if (k === 'n' || k === 'N') setNotes((v) => !v);
      else if (k === 'Escape') { setOverview(false); setNotes(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, index, toggleFs]);

  // hide the chrome when the pointer rests, so projected slides stay clean
  useEffect(() => {
    let t: number | undefined;
    const wake = () => {
      setIdle(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), 2600);
    };
    wake();
    window.addEventListener('mousemove', wake);
    return () => { window.removeEventListener('mousemove', wake); window.clearTimeout(t); };
  }, []);

  const S = slides[index];
  const Current = S.Component;

  return (
    <div ref={wrap} className="relative w-full h-full flex items-center justify-center bg-[#0b0c0e]">
      <div
        className="relative bg-ink overflow-hidden shrink-0"
        style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: 'center center' }}
      >
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div
            key={index}
            className="absolute inset-0"
            custom={dir}
            initial={{ opacity: 0, x: dir * 36 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -24 }}
            transition={{ duration: 0.42, ease }}
          >
            <Current />
          </motion.div>
        </AnimatePresence>

        {/* footer chrome */}
        <div className="absolute left-[120px] right-[120px] bottom-[34px] flex items-center gap-6 z-30">
          <div className="font-mono text-[17px] text-mute tnum w-[86px]">
            <span className="text-paper">{String(index + 1).padStart(2, '0')}</span>
            <span className="text-dim"> / {String(slides.length).padStart(2, '0')}</span>
          </div>
          <div className="flex-1 flex gap-1.5">
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Go to slide ${i + 1}: ${s.title}`}
                title={`${i + 1}. ${s.title}`}
                onClick={() => go(i)}
                className="group flex-1 h-5 flex items-center"
              >
                <span
                  className={`block w-full h-[3px] rounded-full transition-colors duration-300 ${
                    i === index ? 'bg-lime' : i < index ? 'bg-paper/35 group-hover:bg-paper/60' : 'bg-paper/10 group-hover:bg-paper/30'
                  }`}
                />
              </button>
            ))}
          </div>
          <div className={`flex items-center gap-1 transition-opacity duration-500 ${idle && !overview && !notes ? 'opacity-0' : 'opacity-100'}`}>
            <ChromeBtn label="Previous (←)" onClick={() => go(index - 1)} disabled={index === 0}><ChevronLeft size={22} /></ChromeBtn>
            <ChromeBtn label="Next (→)" onClick={() => go(index + 1)} disabled={index === slides.length - 1}><ChevronRight size={22} /></ChromeBtn>
            <span className="w-px h-6 bg-line-2 mx-2" />
            <ChromeBtn label="All slides (G)" onClick={() => setOverview((v) => !v)} active={overview}><LayoutGrid size={19} /></ChromeBtn>
            <ChromeBtn label="Speaker notes (N)" onClick={() => setNotes((v) => !v)} active={notes}><NotebookText size={19} /></ChromeBtn>
            <ChromeBtn label="Fullscreen (F)" onClick={toggleFs}>{fs ? <Minimize size={19} /> : <Maximize size={19} />}</ChromeBtn>
          </div>
        </div>

        {/* speaker notes drawer */}
        <AnimatePresence>
          {notes && (
            <motion.aside
              className="absolute right-0 top-0 bottom-0 w-[560px] bg-ink-2/97 border-l border-line-2 z-40 px-10 pt-12 pb-28 overflow-y-auto backdrop-blur"
              initial={{ x: 580 }}
              animate={{ x: 0 }}
              exit={{ x: 580 }}
              transition={{ duration: 0.35, ease }}
            >
              <div className="flex items-center justify-between">
                <div className="font-mono text-[16px] tracking-[0.16em] uppercase text-lime">Speaker notes · {index + 1}</div>
                <button type="button" aria-label="Close notes" onClick={() => setNotes(false)} className="text-mute hover:text-paper"><X size={22} /></button>
              </div>
              <h3 className="text-[30px] font-[560] tracking-tight mt-4">{S.title}</h3>
              <ul className="mt-6 space-y-4">
                {S.notes.map((n, i) => (
                  <li key={i} className="text-[20px] leading-snug text-paper/85 flex gap-3">
                    <span className="text-lime font-mono">—</span>
                    <span>{n}</span>
                  </li>
                ))}
              </ul>
              {S.source && (
                <div className="mt-8 pt-5 border-t border-line text-[16px] text-mute font-mono leading-relaxed">Source · {S.source}</div>
              )}
            </motion.aside>
          )}
        </AnimatePresence>

        {/* overview */}
        <AnimatePresence>
          {overview && (
            <motion.div
              className="absolute inset-0 z-50 bg-ink/97 backdrop-blur px-[120px] pt-[90px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              <div className="flex items-baseline justify-between">
                <div className="font-mono text-[18px] tracking-[0.18em] uppercase text-mute">Jump to slide</div>
                <div className="font-mono text-[16px] text-dim">← → navigate · F fullscreen · N notes · G overview · Esc close</div>
              </div>
              <div className="grid grid-cols-4 gap-5 mt-10">
                {slides.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => { go(i); setOverview(false); }}
                    className={`text-left rounded-xl border p-6 h-[170px] flex flex-col justify-between transition-colors ${
                      i === index ? 'border-lime/70 bg-lime/5' : 'border-line-2 hover:border-paper/40 bg-ink-2'
                    }`}
                  >
                    <span className={`font-mono text-[18px] ${i === index ? 'text-lime' : 'text-mute'}`}>{String(i + 1).padStart(2, '0')}</span>
                    <span className="text-[26px] leading-tight font-[520] tracking-tight">{s.title}</span>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function ChromeBtn({ children, onClick, label, disabled, active }: { children: React.ReactNode; onClick: () => void; label: string; disabled?: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors disabled:opacity-25 disabled:cursor-default ${
        active ? 'text-lime bg-lime/10' : 'text-mute hover:text-paper hover:bg-paper/6'
      }`}
    >
      {children}
    </button>
  );
}
