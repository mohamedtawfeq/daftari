/** @jsx h */
const { createElement: h } = React;
import { Icon, ICON_NAMES } from '../src/icons.jsx';
function Sheet() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 10, padding: 16, background: '#000', color: '#f5f5f7', fontFamily: 'sans-serif' }}>
      {ICON_NAMES.map((n) => (
        <div key={n} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: 8, borderRadius: 12, background: '#111113' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Icon name={n} size={44} />
            <span style={{ color: '#ff6b2c', '--ic-k': '#111113' }}><Icon name={n} size={44} fill /></span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Icon name={n} size={22} />
            <span style={{ width: 34, height: 34, borderRadius: 9, display: 'grid', placeItems: 'center', background: 'linear-gradient(180deg,#2c2c31,#1c1c20)', boxShadow: 'inset 0 .5px 0 rgba(255,255,255,.14)' }}><Icon name={n} size={19} /></span>
            <span style={{ width: 34, height: 34, borderRadius: 9, display: 'grid', placeItems: 'center', background: 'linear-gradient(180deg,#ff8a4c,#ff5f1f)', color: '#1a0c05' }}><Icon name={n} size={19} /></span>
          </div>
          <small style={{ color: '#888', fontSize: 11 }}>{n}</small>
        </div>
      ))}
    </div>
  );
}
ReactDOM.createRoot(document.getElementById('root')).render(<Sheet />);
