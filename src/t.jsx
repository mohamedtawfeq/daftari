/** @jsx h */
/** @jsxFrag Fragment */
const { createElement: h, Fragment, useState } = React;
function A({ n }) { const [x, setX] = useState(n); return <><b className="x" onClick={() => setX(x + 1)}>{x}</b>{[1,2].map(i => <i key={i}>{i}</i>)}</>; }
window.__A = A;
