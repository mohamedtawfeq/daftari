/** @jsx h */
/** @jsxFrag Fragment */
// The sign-in screen for Firebase mode. There is no sign-up: the owner's account is made in the Firebase console.
const { createElement: h, Fragment, useState } = React;
import { LOGO } from './logo.js';
import { Btn } from './ui.jsx';
import { signIn, resetPassword } from './firebase.js';

export function Login() {
  const [email, setEmail] = useState(() => { try { return localStorage.getItem('daftari.fb.email') || ''; } catch (e) { return ''; } });
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');

  const submit = async (e) => {
    if (e) e.preventDefault();
    if (busy) return;
    if (!email.trim() || !pass) { setErr('اكتب الإيميل وكلمة السر.'); return; }
    setBusy(true); setErr(''); setNote('');
    try { localStorage.setItem('daftari.fb.email', email.trim()); } catch (x) { /* ignore */ }
    const m = await signIn(email, pass);
    if (m) { setErr(m); setBusy(false); }
  };
  const forgot = async () => {
    if (!email.trim()) { setErr('اكتب إيميلك أول، وبعدها دوس «نسيت كلمة السر».'); return; }
    setErr(''); setNote('');
    const m = await resetPassword(email);
    if (m) setErr(m); else setNote('إذا الإيميل مسجل، راح توصلك رسالة بيها رابط تغيير كلمة السر.');
  };

  return (
    <div className="onb">
      <form className="onb-card login" onSubmit={submit} noValidate>
        <div className="brand onb-brand brand-logo"><img className="logo-img" src={LOGO} alt="" /><span className="brand-name">دفتري</span></div>
        <div className="onb-body">
          <h1>سجّل دخولك</h1>
          <p>دفترك محفوظ بحسابك، وما يشوفه غيرك.</p>
          <label className="field" htmlFor="li-email">
            <span className="field-label">الإيميل</span>
            <span className="field-box"><input id="li-email" type="email" dir="ltr" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} /></span>
          </label>
          <label className="field" htmlFor="li-pass">
            <span className="field-label">كلمة السر</span>
            <span className="field-box"><input id="li-pass" type="password" dir="ltr" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></span>
          </label>
          {err ? <p className="login-err" role="alert">{err}</p> : null}
          {note ? <p className="hint" role="status">{note}</p> : null}
        </div>
        <div className="onb-foot">
          <Btn kind="ghost" onClick={forgot}>نسيت كلمة السر</Btn>
          <Btn kind="primary" size="lg" type="submit" disabled={busy}>{busy ? 'يدخل…' : 'دخول'}</Btn>
        </div>
      </form>
    </div>
  );
}
