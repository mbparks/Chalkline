export const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}) {
  const el = document.createElementNS(NS, tag);
  for (const [name, val] of Object.entries(attrs)) el.setAttribute(name, val);
  return el;
}
const paths = {
  fullscreen:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  exitfullscreen:'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6',
  grid:'M5 5h.15M12 5h.15M19 5h.15M5 12h.15M12 12h.15M19 12h.15M5 19h.15M12 19h.15M19 19h.15',
  symbol:'M3 3h8v8H3zM17 3l5 5-5 5-5-5zM13 18a5 5 0 1 1-10 0 5 5 0 0 1 10 0z',
  wire:'M4 7h7v10h9M4 7a2 2 0 1 0-4 0 2 2 0 0 0 4 0zM23 17a2 2 0 1 0-4 0 2 2 0 0 0 4 0z',
  bendpoint:'M2 19 9.5 7.5M14.5 7.5 22 17M9.5 3h5v5h-5z',
  rotate:'M5 8a8 8 0 1 1-1 7M5 3v5h5',
  layers:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  hidden:'M3 3l18 18M9 5.5c5-2 10 2 13 6.5l-3 3M6 7.5L2 12s4 7 10 7q2 0 4-1',
  group:'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M7 8h6v7H7zM13 11h4v7h-6v-3', lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2', unlock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8-1', multi:'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M8 12h8m-4-4v8', unlink:'M3 3l18 18M8 15l-2 2a3 3 0 0 1-4-4l4-4m11 7 4-4a3 3 0 0 0-4-4l-2 2',
  smart:'M3 3h9v9H3zM21 16a5 5 0 1 1-10 0 5 5 0 0 1 10 0z', print:'M7 8V3h10v5M6 17H3V9h18v8h-3M7 14h10v7H7zM17 11h1',
  plus:'M12 5v14M5 12h14', up:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5', down:'M12 3v13m-5-5 5 5 5-5M4 16v4h16v-4',
  next:'M5 12h14m-6-6 6 6-6 6', external:'M6 18 18 6M7 6h11v11', back:'M19 12H5m6-6-6 6 6 6', close:'m6 6 12 12M18 6 6 18',
  boards:'M3 4h8v7H3zM14 4h7v7h-7zM3 14h8v7H3zM14 14h7v7h-7z', file:'M5 3h10l4 4v14H5zM14 3v5h5', folder:'M3 6h7l2 3h9v10H3z',
  share:'M7 11l9-5M7 13l9 5M7.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  select:'m5 3 14 10-7 1-3 7z', hand:'M8 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v6q0 7-6 7h-2q-3 0-5-3l-4-5q-1-3 2-2l3 3z',
  stroke:'m4 16 12-12 4 4L8 20l-5 1zM13 7l4 4', marker:'m4 17 9-12 7 5-9 12zM12 7l7 5M3 21h5', note:'M4 3h16v11l-7 7H4zM13 21v-7h7', text:'M3 6V4h18v2M12 4v16m-4 0h8',
  rect:'M4 4h16v16H4z', ellipse:'M21 12a9 8 0 1 1-18 0 9 8 0 1 1 18 0z', arrow:'M3 19 20 5M12 5h8v8', erase:'m3 14 10-11 8 7-10 11H9zM7 10l8 7M10 21h11', 
  image:'M3 4h18v16H3zM4 17l5-6 5 5 3-3 4 4M16 8h.1',
  undo:'M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12',redo:'m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12', minus:'M5 12h14',
  fit:'M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6', more:'M5 12h.1M12 12h.1M19 12h.1',
  present:'M3 4h18v13H3zM12 17v4m-4 0h8', check:'m4 12 5 5L20 6', bin:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15', copy:'M8 8h12v13H8zM16 8V3H3v13h5',
  help:'M9 9a3 3 0 1 1 5 2c-1.7 1-2 1.6-2 3m0 3h.1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0z', sort:'M3 5h16M3 11h12M3 17h7', edit:'m4 15 11-11 5 5L9 20H4z', clock:'M12 6v6l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z'
};
export function icon(name) {
  const el=svg('svg',{viewBox:'0 0 24 24',width:20,height:20,fill:'none',stroke:'currentColor','stroke-width':name==='more'?3.8:1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'});
  el.append(svg('path',{d:paths[name]}));return el;
}
// Original side elevation for the workshop example. The same geometry appears on the board.
export function lampArt() {
  const el=svg('svg',{viewBox:'0 0 400 240',fill:'none','aria-hidden':'true'});
  const add=(tag,attrs,parent=el)=>{const e=svg(tag,attrs);parent.append(e);return e};
  const line=(d,c='#b9d7c2',width=1.3)=>add('path',{d,stroke:c,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round'});
  // Bench line, registration marks and extension lines.
  line('M32 205h330 M67 212h255 M115 61v142 M102 116h174 M198 36v148','#547b69',.6);
  for (const [x,y] of [[62,50],[346,48],[62,189],[346,190]]) line('M'+(x-4)+' '+y+'h8m-4-4v8','#779782',.8);
  // Cast base, turned socket, paired lower links and spring pack.
  line('M124 200q2-9 13-11l42-3q15 1 26 8l8 5v5h-89z M126 199q42-8 85 1 M145 187l2-7h29l6 7 M151 179v-18h13v19');
  line('m156 167-46-62 5-5 49 61z m8-9-34-63 6-3 36 61z');
  line('m127 113 5-4 20 30-5 4z M131 113l5 1-2 5 6-1-2 6 6-1-2 5 6 0-1 5 4 0');
  // Twin upper arms, knuckles and cable.
  line('m112 98 84-51 5 7-84 52z m21-6 64-33 4 6-65 34z M115 105q-13 12 8 30l25 37q4 5-1 12 M121 95q48-42 71-50');
  for(const [cx,cy,r] of [[115,102,9],[133,95,5],[159,164,7],[198,53,7]]) {
    add('circle',{cx,cy,r,fill:'#1d4034',stroke:'#c8dfc9','stroke-width':1.5});add('circle',{cx,cy,r:r*.34,stroke:'#c8dfc9'});
  }
  // Articulated neck, bell shade, rolled rim and bulb.
  line('m200 48 12-9 7 9-15 11 M211 38q5-6 10 0l8 9-9 8z M222 52q5-11 13-10l11 14-11 12z');
  line('M233 46q15 0 31 4l38 10-46 46-12-34q-3-9-11-17z M255 106q-6-9 16-32t32-15q6 9-17 32t-31 15z M257 102q7-17 24-31t21-11 M263 100q10-6 23-19t13-19 M279 78q11 2 11-8');
  line('M292 97l16 17m-7-27 23 17m-45 3 10 20','#edc867',1.7);
  // Callouts are deliberately kept clear of moving links.
  line('M117 102 86 78H40 M204 53l30-27h62 M177 189l52-24h70','#86a995',.8);
  const label=(x,y,s)=>{const t=add('text',{x,y,fill:'#c3d8c6','font-family':'monospace','font-size':6.2,'letter-spacing':1});t.textContent=s};
  label(40,74,'PIVOT / B');label(243,22,'SHADE');label(246,161,'CAST BASE');
  return el;
}
export function mark() {
  const el=svg('svg',{viewBox:'0 0 40 40',width:35,height:35,'aria-hidden':'true'});
  el.append(svg('rect',{width:40,height:40,rx:10,fill:'#234d3e'}),svg('path',{d:'m8 24 14-15h5L13 24z m6 6 17-18v7L20 30z',fill:'#f7ebc9'}),svg('circle',{cx:28,cy:29,r:2.5,fill:'#ef9c69'}));return el;
}

