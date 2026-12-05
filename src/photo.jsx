/** @jsx h */
/** @jsxFrag Fragment */
// Profile photo: pick an image, frame it in a circle (drag to move, pinch / slider / wheel to zoom), and keep a
// small 360px JPEG in the profile itself, so it syncs with everything else and works without any upload service.
const { createElement: h, Fragment, useState, useEffect, useRef } = React;
import { Icon } from './icons.jsx';
import { useApp } from './appctx.js';
import { Sheet, Btn, Slider, toast } from './ui.jsx';
import { patchProfile } from './store.js';

const VIEW = 264;
const OUT = 360;

/** A hidden file input and a function that opens it; the chosen image opens the framing sheet. */
export function usePhotoPicker() {
  const app = useApp();
  const ref = useRef(null);
  const onChange = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type || 'image/')) { toast('اختار صورة', { icon: 'alert', tone: 'warn' }); return; }
    app.openSheet({ kind: 'photo', src: URL.createObjectURL(f) });
  };
  const input = <input ref={ref} type="file" accept="image/*" className="sr" tabIndex={-1} aria-hidden="true" onChange={onChange} />;
  return { input, open: () => ref.current && ref.current.click() };
}

export function PhotoSheet() {
  const app = useApp();
  const cfg = app.sheet && app.sheet.kind === 'photo' ? app.sheet : null;
  const [img, setImg] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const drag = useRef(null);
  const pts = useRef(new Map());

  useEffect(() => {
    if (!cfg) return undefined;
    const im = new Image();
    im.onload = () => { setImg(im); setZoom(1); setPos({ x: 0, y: 0 }); };
    im.onerror = () => { toast('ما گدرنا نفتح هالصورة', { icon: 'alert', tone: 'warn' }); app.closeSheet(); };
    im.src = cfg.src;
    return () => { try { URL.revokeObjectURL(cfg.src); } catch (e) { /* ignore */ } setImg(null); };
  }, [cfg && cfg.src]);

  const base = img ? Math.max(VIEW / img.naturalWidth, VIEW / img.naturalHeight) : 1;
  const s = base * zoom;
  const w = img ? img.naturalWidth * s : VIEW;
  const hh = img ? img.naturalHeight * s : VIEW;
  const clampPos = (p, z) => {
    const ss = base * z;
    const mx = img ? Math.max(0, (img.naturalWidth * ss - VIEW) / 2) : 0;
    const my = img ? Math.max(0, (img.naturalHeight * ss - VIEW) / 2) : 0;
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
  };
  const setZ = (z) => { const nz = Math.max(1, Math.min(4, z)); setZoom(nz); setPos((p) => clampPos(p, nz)); };

  const down = (e) => {
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      drag.current = { pinch: Math.hypot(a.x - b.x, a.y - b.y), z: zoom };
    } else drag.current = { x: e.clientX, y: e.clientY, p: pos };
  };
  const move = (e) => {
    if (!drag.current || !pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (drag.current.pinch && pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      setZ(drag.current.z * (Math.hypot(a.x - b.x, a.y - b.y) / drag.current.pinch));
    } else if (!drag.current.pinch) {
      setPos(clampPos({ x: drag.current.p.x + (e.clientX - drag.current.x), y: drag.current.p.y + (e.clientY - drag.current.y) }, zoom));
    }
  };
  const up = (e) => { pts.current.delete(e.pointerId); if (!pts.current.size) drag.current = null; else if (pts.current.size === 1) { const [a] = [...pts.current.values()]; drag.current = { x: a.x, y: a.y, p: pos }; } };
  const wheel = (e) => { e.preventDefault(); setZ(zoom * (e.deltaY < 0 ? 1.08 : 0.93)); };

  const save = () => {
    if (!img || busy) return;
    setBusy(true);
    try {
      const c = document.createElement('canvas');
      c.width = OUT; c.height = OUT;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      const src = VIEW / s;
      const sx = img.naturalWidth / 2 - (VIEW / 2 + pos.x) / s;
      const sy = img.naturalHeight / 2 - (VIEW / 2 + pos.y) / s;
      g.fillStyle = '#111';
      g.fillRect(0, 0, OUT, OUT);
      g.drawImage(img, sx, sy, src, src, 0, 0, OUT, OUT);
      let q = 0.86;
      let url = c.toDataURL('image/jpeg', q);
      while (url.length > 90000 && q > 0.5) { q -= 0.08; url = c.toDataURL('image/jpeg', q); }
      patchProfile({ photo: url });
      toast('انحفظت صورتك', { icon: 'check' });
      app.closeSheet();
    } catch (e) {
      toast('ما گدرنا نحفظ الصورة', { icon: 'alert', tone: 'warn' });
    } finally { setBusy(false); }
  };

  return (
    <Sheet open={!!cfg} onClose={app.closeSheet} title="صورتك" className="photo-sheet"
      footer={<div className="add-foot"><Btn kind="primary" size="lg" block icon="check" onClick={save} disabled={!img || busy}>احفظ الصورة</Btn></div>}>
      <div className="photo-body">
        <div className="photo-view" style={{ width: VIEW, height: VIEW }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}
          role="img" aria-label="حرّك الصورة حتى تضبط وجهك بالدائرة">
          {img ? <img src={img.src} alt="" draggable="false" style={{ width: w, height: hh, transform: 'translate(-50%, -50%) translate(' + pos.x + 'px, ' + pos.y + 'px)' }} /> : <span className="photo-wait" />}
          <span className="photo-ring" />
        </div>
        <p className="hint center">اسحب الصورة حتى تضبطها، وكبّرها بإصبعين أو بالشريط.</p>
        <div className="photo-zoom">
          <Icon name="minus" size={18} />
          <Slider id="photo-z" value={Math.round((zoom - 1) * 100 / 3)} min={0} max={100} onChange={(v) => setZ(1 + (v * 3) / 100)} label="التكبير" valueText={Math.round(zoom * 100) + '%'} />
          <Icon name="plus" size={18} />
        </div>
      </div>
    </Sheet>
  );
}

/** The editable avatar on the profile card: tap to pick a new photo. */
export function PhotoButton({ photo, name, size = 84 }) {
  const picker = usePhotoPicker();
  const ch = String(name || '').trim().charAt(0);
  return (
    <span className="me-photo-wrap">
      <button type="button" className="me-photo" onClick={picker.open} aria-label={photo ? 'غيّر صورتك' : 'أضف صورتك'} style={{ width: size, height: size }}>
        <span className="avatar avatar-ring" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>
          {photo ? <img src={photo} alt="" /> : ch || <Icon name="user" size={Math.round(size * 0.5)} />}
        </span>
        <span className="me-photo-badge" aria-hidden="true"><Icon name="camera" size={15} /></span>
      </button>
      {picker.input}
    </span>
  );
}

export function removePhoto() {
  patchProfile({ photo: '' });
  toast('انشالت الصورة', { icon: 'trash' });
}
