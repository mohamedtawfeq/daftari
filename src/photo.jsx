/** @jsx h */
/** @jsxFrag Fragment */
// Profile photo and income-source logos: pick an image, frame it (drag to move, pinch / slider / wheel to zoom), and
// keep a small JPEG in the profile itself (photo: 360px circle; logo: 200px rounded square), so it syncs with
// everything else and works without any upload service.
const { createElement: h, Fragment, useState, useEffect, useRef } = React;
import { Icon } from './icons.jsx';
import { useApp } from './appctx.js';
import { Sheet, Btn, Slider, Seg, toast, cx } from './ui.jsx';
import { patchProfile } from './store.js';

const VIEW = 264;
const OUT = 360;

/** A hidden file input and a function that opens it; the chosen image opens the framing sheet.
 *  target: none for the profile photo, or { kind: 'source', id, name, back } for an income source's logo. */
export function usePhotoPicker(target) {
  const app = useApp();
  const ref = useRef(null);
  const onChange = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type || 'image/')) { toast('اختار صورة', { icon: 'alert', tone: 'warn' }); return; }
    app.openSheet({ kind: 'photo', src: URL.createObjectURL(f), target: target || null });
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
  const [light, setLight] = useState(false); // logo background: light for dark logos with a see-through background
  const drag = useRef(null);
  const pts = useRef(new Map());
  const target = (cfg && cfg.target) || null;
  const isLogo = !!(target && target.kind === 'source');

  useEffect(() => {
    if (!cfg) return undefined;
    const im = new Image();
    im.onload = () => {
      setImg(im); setPos({ x: 0, y: 0 });
      if (isLogo) {
        // a logo starts whole inside the square, and on a light background if it is dark and see-through
        setZoom(Math.min(1, Math.min(VIEW / im.naturalWidth, VIEW / im.naturalHeight) / Math.max(VIEW / im.naturalWidth, VIEW / im.naturalHeight)));
        setLight(darkSeeThrough(im));
      } else setZoom(1);
    };
    im.onerror = () => { toast('ما گدرنا نفتح هالصورة', { icon: 'alert', tone: 'warn' }); app.closeSheet(); };
    im.src = cfg.src;
    return () => { try { URL.revokeObjectURL(cfg.src); } catch (e) { /* ignore */ } setImg(null); };
  }, [cfg && cfg.src]);

  const base = img ? Math.max(VIEW / img.naturalWidth, VIEW / img.naturalHeight) : 1;
  const minZ = isLogo && img ? Math.min(1, Math.min(VIEW / img.naturalWidth, VIEW / img.naturalHeight) / base) : 1;
  const s = base * zoom;
  const w = img ? img.naturalWidth * s : VIEW;
  const hh = img ? img.naturalHeight * s : VIEW;
  const clampPos = (p, z) => {
    const ss = base * z;
    const mx = img ? Math.max(0, (img.naturalWidth * ss - VIEW) / 2) : 0;
    const my = img ? Math.max(0, (img.naturalHeight * ss - VIEW) / 2) : 0;
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
  };
  const setZ = (z) => { const nz = Math.max(minZ, Math.min(4, z)); setZoom(nz); setPos((p) => clampPos(p, nz)); };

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
      const out = isLogo ? 200 : OUT;
      const c = document.createElement('canvas');
      c.width = out; c.height = out;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.fillStyle = isLogo && light ? '#f4f4f5' : '#111';
      g.fillRect(0, 0, out, out);
      // the view (VIEW×VIEW) maps to the canvas; the image sits centred, scaled by s, moved by pos
      const k = out / VIEW;
      const dw = img.naturalWidth * s * k, dh = img.naturalHeight * s * k;
      g.drawImage(img, (out - dw) / 2 + pos.x * k, (out - dh) / 2 + pos.y * k, dw, dh);
      let q = 0.86;
      let url = c.toDataURL('image/jpeg', q);
      const cap = isLogo ? 40000 : 90000;
      while (url.length > cap && q > 0.5) { q -= 0.08; url = c.toDataURL('image/jpeg', q); }
      if (isLogo) {
        patchProfile({ sources: { [target.id]: { logo: url } } });
        toast('انحفظ لوكو ' + (target.name || ''), { icon: 'check' });
      } else {
        patchProfile({ photo: url });
        toast('انحفظت صورتك', { icon: 'check' });
      }
      if (target && target.back) target.back(); else app.closeSheet();
    } catch (e) {
      toast('ما گدرنا نحفظ الصورة', { icon: 'alert', tone: 'warn' });
    } finally { setBusy(false); }
  };

  return (
    <Sheet open={!!cfg} onClose={() => (target && target.back ? target.back() : app.closeSheet())} title={isLogo ? 'لوكو ' + (target.name || '') : 'صورتك'} className="photo-sheet"
      footer={<div className="add-foot"><Btn kind="primary" size="lg" block icon="check" onClick={save} disabled={!img || busy}>{isLogo ? 'احفظ اللوكو' : 'احفظ الصورة'}</Btn></div>}>
      <div className="photo-body">
        <div className={cx('photo-view', isLogo && 'is-logo', isLogo && light && 'is-light')} style={{ width: VIEW, height: VIEW }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}
          role="img" aria-label={isLogo ? 'حرّك اللوكو حتى تضبطه بالمربع' : 'حرّك الصورة حتى تضبط وجهك بالدائرة'}>
          {img ? <img src={img.src} alt="" draggable="false" style={{ width: w, height: hh, transform: 'translate(-50%, -50%) translate(' + pos.x + 'px, ' + pos.y + 'px)' }} /> : <span className="photo-wait" />}
          <span className={cx('photo-ring', isLogo && 'is-square')} />
        </div>
        <p className="hint center">{isLogo ? 'صغّره أو كبّره حتى يبين اللوكو مثل ما تريد بالمربع.' : 'اسحب الصورة حتى تضبطها، وكبّرها بإصبعين أو بالشريط.'}</p>
        <div className="photo-zoom">
          <Icon name="minus" size={18} />
          <Slider id="photo-z" value={Math.round(((zoom - minZ) * 100) / (4 - minZ))} min={0} max={100} onChange={(v) => setZ(minZ + (v * (4 - minZ)) / 100)} label="التكبير" valueText={Math.round(zoom * 100) + '%'} />
          <Icon name="plus" size={18} />
        </div>
        {isLogo ? <Seg size="sm" label="خلفية اللوكو" options={[{ value: 'dark', label: 'خلفية غامقة' }, { value: 'light', label: 'خلفية فاتحة' }]} value={light ? 'light' : 'dark'} onChange={(v) => setLight(v === 'light')} /> : null}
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

/** A dark logo on a see-through background would vanish on the dark tile: such logos start on a light one. */
function darkSeeThrough(im) {
  try {
    const n = 48, c = document.createElement('canvas');
    c.width = n; c.height = n;
    const g = c.getContext('2d');
    g.drawImage(im, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    let clear = 0, solid = 0, lum = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 40) { clear++; continue; }
      solid++; lum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    }
    return clear > n * n * 0.1 && solid > 0 && lum / solid < 0.42;
  } catch (e) { return false; }
}

/** An income source's tile: its logo, or its first letter. */
export function SrcLogo({ logo, name, className }) {
  return <span className={cx('src-logo', className, logo && 'has-img')}>{logo ? <img src={logo} alt="" draggable="false" /> : String(name || '').trim().charAt(0)}</span>;
}

/** The tile as a button: tap to add or change the logo. */
export function SrcLogoButton({ id, logo, name, className, back }) {
  const picker = usePhotoPicker({ kind: 'source', id, name, back });
  return (
    <span className="src-logo-wrap">
      <button type="button" className="src-logo-btn" onClick={picker.open} aria-label={(logo ? 'غيّر لوكو ' : 'ضيف لوكو لـ ') + name}>
        <SrcLogo logo={logo} name={name} className={className} />
        {logo ? null : <span className="src-logo-badge" aria-hidden="true"><Icon name="camera" size={12} /></span>}
      </button>
      {picker.input}
    </span>
  );
}
