import {paintControls,targetPaint} from './paint-controls.js';
import {brushKind,supportsFill,withPaint,validatePaint} from './paint.js';
import {selectedValues} from './analytics.js';
import {definition,loadSymbols,rotateSymbol} from './symbols.js';
import {editChart} from './chart-editor.js';
import {chooseShape,editLabels} from './shape-picker.js';
import {routeGeometry} from './routes.js';
import {connectorStyles} from './connectors.js';
import {baseId,compareLayers,layerKey,layerOf,layersOf,maxLayers,visibleItems,writableLayer} from './layers.js';
import {copies,detach,indexItems,linkedChanges} from './diagram.js';
import {icon,mark,lampArt,svg} from './art.js';
import * as S from './store.js';
import * as V from './boardview.js';
import * as Screen from './fullscreen.js';
import {board,template,templates,obj,newId,picture,boardPicture,ink,butter,peach,mint,lilac,bounds} from './model.js';
import {importFile,output,readImage,readPDF,readPage} from './files.js';
import {$,el,button,dialog,close,field,form,actions,run,toast,showError} from './dialog.js';

let current=null,tool='stroke',undoStack=[],redoStack=[],busySync=false,networkError='',posting=0,mode='',focusIndex=-1,remoteFocus=null;
let smart=false,pendingSymbol=null;
let activeLayer=baseId;
let renderLayerPanel=null;
const activeWritable=()=>current && writableLayer(current,activeLayer);
function chooseLayer(id) {
  if(id!==activeLayer)V.cancelWire();
  activeLayer=id;
  try { sessionStorage.setItem('chalkline-layer-'+current.id,id); } catch {}
  layerIndicator();
}
function layerIndicator() {
  const layer=layersOf(current).find(item=>item.id===activeLayer);
  const control=$('[data-action="layers"]');
  control.querySelector('span').textContent='Layers · '+(layer?.name||'Base');
  control.title=readonly()?'Board layers':'Drawing layer: '+(layer?.name||'Base');
  control.classList.toggle('layer-inactive',!activeWritable());
}
const colorNames={'#243a31':'Forest','#b45539':'Rust','#3a718f':'Ocean','#675183':'Plum','#388166':'Jade','#f3d778':'Butter','#f8bfa5':'Peach','#b7d6bf':'Mint','#cbbde0':'Lilac','#a5cede':'Sky','#e4b243':'Gold','#79b998':'Sea green','#bda4e1':'Lavender','#f49873':'Coral','#86b6da':'Blue'};
let routeVersion=0,libraryVersion=0,refreshVersion=0;
const colors={symbol:ink,wire:ink,stroke:ink,marker:'#e4b243',arrow:ink,rect:ink,ellipse:ink,note:butter,text:ink};
const deviceShapes=new Set(['relay-coil','contact-no','contact-nc','linked-contacts','overload']);
const defaults={};
try{
  const saved=JSON.parse(localStorage.getItem('chalkline-paint-v1')||'{}');
  for(const kind of Object.keys(colors)){
    const value=saved?.[kind];if(!value||typeof value!=='object')continue;
    const style={};
    for(const key of ['color','weight','strokeOpacity','fillColor','fillOpacity','outlineColor']){
      if(value[key]!==undefined)style[key]=value[key];
    }
    if(style.color!==undefined&&!/^#[0-9a-f]{6}$/i.test(style.color))continue;
    if(style.weight!==undefined&&(!Number.isFinite(style.weight)||style.weight<.1||style.weight>160))continue;
    validatePaint({kind,...style});defaults[kind]=style;
    if(style.color)colors[kind]=style.color;
  }
}catch{}
function toolStyle(kind){
  return {color:colors[kind]||ink,weight:kind==='marker'?15:3,...defaults[kind]};
}
function presetStyle(spec){
  const {color,fillColor,fillOpacity}=toolStyle('symbol');
  const style={color},connector=spec.route==='self'?'call':spec.route;
  if(supportsFill({kind:'arrow',connector})){
    if(fillColor!==undefined)style.fillColor=fillColor;
    if(fillOpacity!==undefined)style.fillOpacity=fillOpacity;
  }
  return {connector,...style};
}
function syncBrush(){
  const shapeStyles={};
  for(const kind of ['rect','ellipse']){
    const {fillColor,fillOpacity}=toolStyle(kind);shapeStyles[kind]={};
    if(fillColor!==undefined)shapeStyles[kind].fillColor=fillColor;
    if(fillOpacity!==undefined)shapeStyles[kind].fillOpacity=fillOpacity;
  }
  V.setStyle(toolStyle(tool),shapeStyles);
}
function saveToolStyle(kind,patch){
  defaults[kind]=withPaint(defaults[kind],patch);
  if(patch.color)colors[kind]=patch.color;
  try{localStorage.setItem('chalkline-paint-v1',JSON.stringify(defaults));}catch{}
  syncBrush();context();
}
const labels={symbol:'Shape library',wire:'Wire',bendpoint:'Bendpoint',select:'Select',hand:'Pan',stroke:'Pen',marker:'Highlighter',note:'Sticky note',text:'Text',rect:'Rectangle',ellipse:'Ellipse',arrow:'Arrow',erase:'Eraser',image:'Insert image or PDF'};
const tools=Object.keys(labels);
const $dialog=$('#dialog');
const readonly=()=>current?.room?.role==='view';
const plain=(c,s)=>c.append(el('p','dialog-text',s));
const doAction=name=>()=>run(()=>action(name));
document.querySelectorAll('[data-mark]').forEach(n=>n.append(mark()));
document.querySelectorAll('[data-icon]').forEach(n=>n.prepend(icon(n.dataset.icon)));
document.querySelectorAll('[data-after]').forEach(n=>n.append(icon(n.dataset.after)));
document.querySelectorAll('[data-action]').forEach(n=>n.addEventListener('click',doAction(n.dataset.action)));
$('#hero-art').append(lampArt());
function tile(key,title,sub,img,fn){
  const b=el('button','tile '+key);b.type='button';const t=el('div','tile-thumb');t.append(img);const f=el('div','tile-bottom'),label=el('div');
  label.append(el('strong','',title),el('p','',sub));f.append(label,icon(key==='recent'?'next':'external'));b.append(t,f);b.onclick=()=>run(fn);return b;
}
for(const [key,title,sub] of templates)$('#templates').append(tile(key,title,sub,picture(template(key).items,18),()=>create(template(key))));
const library=$('#library');
async function showLibrary(){
  const version=++libraryVersion,bs=(await S.list()).sort((a,b)=>b.modified-a.modified);
  if(version!==libraryVersion)return;
  library.replaceChildren();$('#count').textContent=bs.length;
  if(!bs.length){const n=el('div','empty-library'),t=el('div');t.append(el('strong','','No boards yet'),el('p','','Create a board or import a Chalkline backup.'));n.append(icon('folder'),t);library.append(n);}
  for(const b of bs){
    const status=b.room?(b.room.role==='view'?'View link':'Shared board'):'On this device';
    const sub=status+' · '+new Date(b.modified).toLocaleDateString(undefined,{month:'short',day:'numeric'});
    library.append(tile('recent',b.title,sub,visibleItems(b).length?boardPicture(b,18):icon('file'),()=>{location.hash='board='+b.id;}));
  }
}
async function create(b){await S.insert(b);location.hash='board='+b.id;}
function updateStatus(){
  if(!current)return;
  const s=$('#save-status');s.className=networkError?'error':'';
  if(posting)s.textContent='Saving…';
  else if(networkError)s.textContent=current.room?'Saved here · '+networkError:networkError;
  else if(current.pending?.length)s.textContent='Saved here · Sync pending';
  else s.textContent=current.room?(readonly()?'Shared · View only':'Shared · Synced'):'Saved on this device';
  s.title=s.textContent;
}
function setCurrent(b,reset=false){
  ++refreshVersion;current=b;$('#board-title').textContent=b.title;$('#board-title').disabled=readonly();document.title=b.title+' · Chalkline';
  if(reset){try{activeLayer=sessionStorage.getItem('chalkline-layer-'+b.id)||baseId;}catch{activeLayer=baseId;}}
  if(!layersOf(b).some(layer=>layer.id===activeLayer))activeLayer=baseId;
  layerIndicator();V.setBoard(b,reset);renderLayerPanel?.();if(reset){undoStack=[];redoStack=[];networkError='';remoteFocus=null;setTool(readonly()?'hand':'stroke');}updateStatus();toolbar();
}
async function route(){
  const version=++routeVersion;close();if(mode)exitPresent();Screen.leave(false);V.cancelWire();current=null;networkError='';posting=0;
  const q=new URLSearchParams(location.hash.slice(1));let b;
  try{
    if(q.has('room')){
      const [id,token]=q.get('room').split('.');
      if(!/^[0-9a-f]{24}$/.test(id)||!/^[-\w]{43}$/.test(token||''))throw Error('The invite link is incomplete. Ask the board owner for a fresh copy.');
      b=await S.join(id,token);
    }else if(q.has('board')){b=await S.get(q.get('board'));if(!b)throw Error('This board is unavailable on this device. Use a share link or import a backup.');}
    if(version!==routeVersion)return;
    $('#home').hidden=!!b;$('#editor').hidden=!b;
    if(b){setCurrent(b,true);tick();}else{document.title='Chalkline · Whiteboard studio';await showLibrary();}
  }catch(e){
    if(version!==routeVersion)return;$('#home').hidden=false;$('#editor').hidden=true;await showLibrary();
    const c=dialog('Board unavailable');plain(c,e.message);actions(c,[['Retry','redo',route],['Go to board room','boards',()=>{location.hash='';close();}]]);
  }
}
S.events.addEventListener('change',e=>run(async()=>{
  if(!current){if(!$('#home').hidden)await showLibrary();return;}
  if(current.id!==e.detail)return;const n=++refreshVersion,id=current.id,b=e.snapshot===undefined?await S.get(id):e.snapshot;if(n!==refreshVersion||current?.id!==id)return;
  if(!b){location.hash='';return;}setCurrent(b);context();
}));
async function tick(){
  if(busySync||!current?.room)return;busySync=true;const b=current;
  try{
    if(mode==='host')await S.api(S.roomURL(b.room)+'/focus','POST',{focus:V.viewport()},b.room.token);
    await S.sync(b.id,focus=>{if(current?.id!==b.id)return;remoteFocus=focus;if(mode==='follow'){
      $('#pres-label').textContent=focus?'Following presenter':'Waiting for presenter';if(focus)V.frame(focus,0);
    }});
    if(current?.id===b.id)networkError='';
  }catch(e){if(current?.id===b.id)networkError=e.message==='Failed to fetch'||e.name==='AbortError'?'Host offline · retrying':e.message;}
  finally{busySync=false;updateStatus();}
}
setInterval(tick,1250);window.addEventListener('online',tick);
const prefs={penOnly:false,dock:'left'};
try{
  const saved=JSON.parse(localStorage.getItem('chalkline-input')||'{}');
  prefs.penOnly=saved.penOnly===true;prefs.dock=saved.dock==='right'?'right':'left';
}catch{}
function applyInput(){
  V.setPenOnly(prefs.penOnly);document.body.dataset.dock=prefs.dock;
  $('[data-action="input"]').setAttribute('title',prefs.penOnly?'Pen-only drawing · Input settings':'Pen and touch');
}
function persistInput(){applyInput();try{localStorage.setItem('chalkline-input',JSON.stringify(prefs));}catch{toast('Input settings apply to this session.');}}
applyInput();
function inputSettings(){
  const c=dialog('Pen and touch'),label=el('label','pref-toggle');
  const check=el('input');check.type='checkbox';check.checked=prefs.penOnly;
  label.append(check,el('span','','Pen-only drawing'));c.append(label);
  plain(c,'Use the pen to edit. One finger pans and two fingers zoom. A mouse can still edit.');
  check.onchange=()=>{prefs.penOnly=check.checked;persistInput();};
  const dock=el('label','field','Tool dock'),side=el('select');
  for(const value of ['left','right']){const opt=el('option','',value==='left'?'Left edge':'Right edge');opt.value=value;side.append(opt);}
  side.value=prefs.dock;side.onchange=()=>{prefs.dock=side.value;persistInput();};dock.append(side);c.append(dock,button('Done','check',close,'primary'));
}
function toolbar(){
  const box=$('#toolbox');
  const key=[tool,readonly(),!!undoStack.length,!!redoStack.length].join(':');
  if(box.dataset.state===key)return;box.dataset.state=key;box.replaceChildren();
  const items=readonly()?['hand']:['stroke','erase','undo','redo','separator',...tools.filter(t=>t!=='stroke'&&t!=='erase')];
  for(const name of items){
    if(name==='separator'){box.append(el('span','tool-rule'));continue;}
    if(name==='undo'||name==='redo'){
      const redo=name==='redo',b=button(redo?'Redo':'Undo',name,()=>historyStep(redo),'',true);
      b.disabled=!(redo?redoStack:undoStack).length;box.append(b);continue;
    }
    const choose=()=>{
      if(name==='image')return $('#media-file').click();
      if(name==='symbol')return openShapes();
      setTool(name);
    };
    const b=button(labels[name],name,choose,'',true);
    if(name==='bendpoint'){b.title='Bendpoint (B)';b.setAttribute('aria-keyshortcuts','B');}
    b.dataset.tool=name;b.classList.toggle('active',name===tool);b.setAttribute('aria-pressed',String(name===tool));box.append(b);
  }
}
function setTool(t){
  if(t!=='symbol')pendingSymbol=null;
  tool=t;V.setTool(t);syncBrush();toolbar();context();
}
let contextKey='';
function context(o=V.currentSelection()){
  const items=V.selection();
  const busy=!!posting&&(items.length>0||!brushKind(tool));
  const key=JSON.stringify([current?.id,readonly(),mode,tool,pendingSymbol?.id,colors[tool],defaults[tool],smart,V.multipleMode(),V.wirePending(),V.removeBendMode(),busy,items]);
  if(key===contextKey)return;
  contextKey=key;buildContext(o,items);
  if(busy)for(const control of $('#context').querySelectorAll('button,select,input'))control.disabled=true;
}
function addPaintControls(box,items,toolTarget){
  const targets=items.length?items:[toolTarget];
  paintControls(box,targets,{
    preview:patch=>{if(items.length)V.previewPaint(new Map(items.map(o=>[o.id,targetPaint(o,patch)])));},
    cancel:V.clearPaintPreview,
    apply:async(patch,name)=>{
      const focus=document.activeElement?.getAttribute('aria-label')===name;
      try{
        if(!items.length)saveToolStyle(tool,targetPaint(toolTarget,patch));
        else{
          const changed=items.filter(o=>Object.entries(targetPaint(o,patch)).some(([k,v])=>o[k]!==v));
          if(changed.length)await commit(mutations(changed.map(o=>withPaint(o,targetPaint(o,patch)))),mutations(changed));
        }
      }finally{
        V.clearPaintPreview();
        if(focus&&document.activeElement===document.body)$('#context').querySelector('[aria-label="'+name+'"]')?.focus({preventScroll:true});
      }
    }
  });
}
function buildContext(o,items){
  const box=$('#context');box.replaceChildren();box.hidden=true;if(readonly()||mode)return;
  if(V.wirePending()){
    box.hidden=false;
    const routing=tool==='bendpoint';
    box.append(el('span','placement-name',routing?'Tap each corner, then the destination pin or wire.':'Choose the wire endpoint'),
      routing?button('Finish at next click','check',()=>setTool('wire')):button('Add bends','bendpoint',()=>setTool('bendpoint')),
      button('Cancel wire','close',V.cancelWire));
    return;
  }
  if(tool==='bendpoint'){
    box.hidden=false;
    const remove=V.removeBendMode(),toggle=button('Remove bends','minus',V.toggleBendRemoval);
    toggle.classList.toggle('active',remove);toggle.setAttribute('aria-pressed',String(remove));
    box.append(el('span','placement-name',remove?'Tap a bend to remove it.':'Tap a line to add a bend. Drag to move it.'),toggle);
    return;
  }
  if(tool==='symbol'&&pendingSymbol&&!items.length){
    box.hidden=false;
    box.append(el('span','placement-name',pendingSymbol.name),button('Place at center',null,()=>placeSymbol(V.center())),button('Cancel placement','close',()=>setTool('select'),'',true));
    const target=pendingSymbol.route?{kind:'arrow',...presetStyle(pendingSymbol)}:{kind:'symbol',symbolId:pendingSymbol.id,...toolStyle('symbol')};
    addPaintControls(box,[],target);
    return;
  }
  const locked=items.some(item=>item.locked),many=items.length>1;
  if(tool==='select'){
    box.hidden=false;
    const toggle=button('Select multiple','multi',V.toggleMultiple,'');
    toggle.classList.toggle('active',V.multipleMode());toggle.setAttribute('aria-pressed',String(V.multipleMode()));box.append(toggle);
    if(many)box.append(el('span','selection-count',items.length+' selected'));
  }
  if(items.length){
    const allLocked=items.every(item=>item.locked);
    box.hidden=false;
    box.append(button(allLocked?'Unlock selection':'Lock selection',allLocked?'unlock':'lock',()=>changeLock(items,!allLocked),'',true));
    if(locked){
      if(!allLocked)box.append(button('Unlock selection','unlock',()=>changeLock(items,false),'',true));
      box.append(el('span','selection-count','Locked'));return;
    }
    const sameGroup=items[0].group&&items.every(item=>item.group===items[0].group);
    if(many&&!sameGroup&&items.every(item=>layerOf(item)===layerOf(items[0])))box.append(button('Group selection','group',()=>groupSelection(items),'',true));
    if(items.some(item=>item.group))box.append(button('Ungroup selection','unlink',()=>groupSelection(items,true),'',true));
    if(many){
      if(items.every(o=>deviceShapes.has(o.symbolId)))box.append(button('Link device tags',null,async()=>{
        const deviceId=newId(),tag=items.find(o=>o.labels[0])?.labels[0]||'K1';
        await commit(mutations(items.map(o=>({...o,deviceId,labels:[tag,...o.labels.slice(1)]}))),mutations(items));
      }));
      addPaintControls(box,items);
      box.append(button('Duplicate selection','copy',()=>duplicateSelection(items),'',true),button('Delete selection','bin',()=>deleteSelection(items),'',true));return;
    }
    if(o?.anchors)box.append(button('Detach arrow','unlink',()=>commit([{key:o.id,value:detach(o,indexItems(current.items))}]),'',true));
  }
  const k=o?.kind||tool;
  if(!(o||Object.hasOwn(colors,k)))return;
  box.hidden=false;
  addPaintControls(box,items,{kind:k,...toolStyle(k)});
  if(Object.hasOwn(colors,k)){
    const notes=k==='note',palette=notes?[butter,peach,mint,lilac,'#a5cede']:k==='marker'?['#e4b243','#79b998','#bda4e1','#f49873','#86b6da']:[ink,'#b45539','#3a718f','#675183','#388166'];
    for(const c of palette){
      const b=button('Color '+(colorNames[c]||c),null,async()=>{
        if(o){await commit([{key:o.id,value:{...o,[notes?'fillColor':'color']:c}}],[{key:o.id,value:o}]);context(V.currentSelection());}
        else saveToolStyle(k,notes?{fillColor:c}:{color:c});
      },'swatch',true);
      const i=el('i');i.style.setProperty('--c',c);b.append(i);b.setAttribute('aria-pressed',String((notes?(o?.fillColor??o?.color??defaults[k]?.fillColor??colors[k]):o?.color||colors[k])===c));box.append(b);
    }
    if(!o&&['rect','ellipse','arrow','wire'].includes(k)){
      const sel=el('select');sel.setAttribute('aria-label','Line width');for(const [w,label] of [[2,'Fine'],[3,'Medium'],[6,'Bold']]){const opt=el('option','',label);opt.value=w;sel.append(opt);}sel.value=toolStyle(k).weight;sel.onchange=()=>saveToolStyle(k,{weight:Number(sel.value)});box.append(sel);
    }
  }
  if(!o&&tool==='stroke'){
    const toggle=button('Recognize lines, rectangles and ellipses','smart',()=>{smart=!smart;V.smartShapes(smart);context();toast('Smart shapes '+(smart?'on':'off')+'.');},'',true);
    toggle.setAttribute('aria-pressed',String(smart));toggle.classList.toggle('active',smart);box.append(toggle);
  }
  if(o){
    if(o.symbolId==='bi-slicer'||o.symbolId==='bi-tree'){
      const slicer=o.symbolId==='bi-slicer',picker=el('select');
      picker.setAttribute('aria-label',slicer?'Filter selection':'Drill into group');
      picker.append(new Option(slicer?'All values':'All groups',''));
      for(const value of new Set(o.chartData.slice(1).map(r=>r[0])))picker.append(new Option(value,value));
      const values=selectedValues(o.chartOptions);
      if(slicer&&values.length>1){const multi=new Option(values.length+' selected','');multi.disabled=true;picker.prepend(multi);picker.selectedIndex=0;}
      else picker.value=(slicer?values[0]:o.chartOptions?.branch)||'';
      picker.onchange=()=>{const v=picker.value,patch=slicer?{selected:v,selectedValues:JSON.stringify(v?[v]:[])}:{branch:v};
        run(()=>commit(mutations([{...o,chartOptions:{...o.chartOptions,...patch}}]),mutations([o])));};
      box.append(picker);
    }
    if(o.kind==='symbol'){
      if(definition(o.symbolId)?.fields.length)box.append(button(definition(o.symbolId).chart?'Edit chart data':'Edit shape labels','edit',()=>editSymbol(o),'',true));
      if(o.deviceId)box.append(button('Unlink device tag','unlink',()=>{const value={...o};delete value.deviceId;return commit(mutations([value]),mutations([o]));},'',true));
      if(o.symbolId==='flow-destination'||o.symbolId==='cross-sheet')box.append(button('Go to matching reference',null,()=>{
        const matches=visibleItems(current).filter(v=>['flow-destination','cross-sheet','offpage'].includes(v.symbolId)&&v.labels[0]&&v.labels[0]===o.labels[0]);
        const target=matches[(matches.findIndex(v=>v.id===o.id)+1)%matches.length];
        if(target&&target.id!==o.id){V.frame(bounds([target]),85);V.select(target.id);}else toast('Place another reference with the same destination name on this board.');
      }));
      box.append(button('Rotate shape 90°','rotate',()=>commit(mutations([rotateSymbol(o)]),mutations([o])),'',true));
    }
    if(o.kind==='arrow'){
      const style=el('select');style.setAttribute('aria-label','Connector style');
      for(const [key,name] of Object.entries(connectorStyles))style.append(new Option(name,key));
      style.value=o.connector||'arrow';
      style.onchange=()=>run(()=>{
        const next={...o,connector:style.value};
        if(!supportsFill(next)){delete next.fillColor;delete next.fillOpacity;}
        return commit(mutations([next]),mutations([o]));
      });
      box.append(style,button('Add bendpoint','plus',()=>V.editBend('add'),''));
      if(o.connector==='wire')box.append(button(o.lineJumps?'Hide crossing bridges':'Show crossing bridges',null,()=>commit(mutations([{...o,lineJumps:!o.lineJumps}]),mutations([o]))));
      if(['dimension','horizontal','vertical'].includes(o.connector))box.append(button('Calibrate dimension',null,()=>calibrate(o)));
      if(o.points.length>2)box.append(button('Remove last bendpoint','minus',()=>V.editBend('remove'),'',true));
      box.append(button('Connector labels','edit',()=>edgeEditor(o),'',true));
    }
    if(['text','note'].includes(o.kind))box.append(button('Edit text','edit',()=>textDialog(o.kind,o,o),'',true));
    box.append(button('Duplicate object','copy',()=>duplicate(o),'',true),button('Delete object','bin',()=>commit([{key:o.id,value:null}]),'',true));
  }
}
function previousValue(key){
  if(key==='title')return current.title;
  if(key.startsWith('layer:'))return layersOf(current).find(layer=>layerKey(layer.id)===key)??null;
  return current.items.find(item=>item.id===key)??null;
}
async function commit(changes,expected,record=true){
  if(!current||readonly())return;const id=current.id;
  if(record){
    const originals=new Map((expected||[]).map(c=>[c.key,c]));
    changes=linkedChanges(current.items,changes);
    if(expected)expected=changes.map(c=>originals.get(c.key)||{key:c.key,value:current.items.find(o=>o.id===c.key)??null});
  }
  const before=changes.map(({key})=>({key,value:previousValue(key)}));
  if(!expected)expected=before;
  posting++;context();updateStatus();
  try{
    const b=await S.edit(id,changes,expected);if(current?.id!==id)return;
    if(record){undoStack.push({before,after:changes});if(undoStack.length>80)undoStack.shift();redoStack=[];}
    if(!b.room)networkError='';
    if(current!==b)setCurrent(b);else toolbar();
    context();tick();return b;
  }catch(e){if(current?.id===id){networkError=e.message;showError(e.message);}throw e;}
  finally{if(current?.id===id){posting=Math.max(0,posting-1);if(!posting)context();updateStatus();}}
}
async function historyStep(redo){
  const from=redo?redoStack:undoStack,to=redo?undoStack:redoStack;const step=from.at(-1);if(!step)return;
  try{await commit(redo?step.after:step.before,redo?step.before:step.after,false);}
  catch(e){if(e.message.startsWith('That object changed')){from.pop();toolbar();}throw e;}
  from.pop();to.push(step);toolbar();
}
const mutations=items=>items.map(value=>({key:value.id,value}));
function addObject(item){
  if(!activeWritable())throw Error('Choose a visible, unlocked drawing layer in Layers.');
  return commit([{key:item.id,value:{...item,layerId:item.layerId??activeLayer}}]);
}
async function duplicateSelection(items){
  const result=copies(current.items,items,newId);await commit(mutations(result));V.selectMany(result.map(o=>o.id));
}
const duplicate=o=>duplicateSelection([o]);
function deleteSelection(items){return commit(items.map(o=>({key:o.id,value:null})),mutations(items));}
function changeLock(items,lock){
  const values=items.map(o=>{const value={...o};if(lock)value.locked=true;else delete value.locked;return value;});
  return commit(mutations(values),mutations(items));
}
function groupSelection(items,ungroup=false){
  const id=newId(),values=items.map(o=>{const copy={...o};if(ungroup)delete copy.group;else copy.group=id;return copy;});
  return commit(mutations(values),mutations(items));
}
function textDialog(kind,p,old){
  const label=kind==='note'?'Sticky note':'Text';
  form((old?'Edit ':'Add ')+label.toLowerCase(),label,old?.text||'',async text=>{
    const o=old?{...old,text}:obj(kind,p.x,p.y,kind==='note'?175:270,kind==='note'?120:70,{text,...toolStyle(kind)});
    if(old)await commit([{key:o.id,value:o}],[{key:old.id,value:old}]);
    else await addObject(o);
    setTool('select');V.select(o.id);
  },{multi:true,max:8192,submit:old?'Save changes':'Add to board'});
}
function openShapes(){
  if(!activeWritable())throw Error('Choose a visible, unlocked drawing layer in Layers.');
  chooseShape(spec=>{pendingSymbol=spec;setTool('symbol');$('#stage').focus();toast('Tap the board to place '+spec.name+'.');});
}
async function placeSymbol(p){
  if(!pendingSymbol||readonly())return;
  const spec=pendingSymbol,[w,h]=spec.size;
  if(spec.id==='net-label'){
    const wire=V.wireNear(p);
    if(wire){
      setTool('select');V.select(wire.id);
      form('Label wire','Net name',wire.edgeLabels?.[1]||'',async name=>{
        const labels=[...(wire.edgeLabels||['','',''])];labels[1]=name;
        await commit(mutations([{...wire,edgeLabels:labels}]),mutations([wire]));
      },{max:120,submit:'Attach label'});return;
    }
  }
  if(spec.route){
    const self=spec.route==='self',points=self?[p,{x:p.x+65,y:p.y},{x:p.x+65,y:p.y+48},{x:p.x,y:p.y+48}]:[{x:p.x-70,y:p.y+12},{x:p.x+70,y:p.y-12}];
    const item={...obj('arrow',0,0,1,1),...routeGeometry(points),...presetStyle(spec)};
    item.edgeLabels=['',spec.routeLabel||({dimension:'32 mm',horizontal:'32 mm',vertical:'32 mm',leader:'Callout',call:'Call',async:'Message',reply:'Return',self:'Self call'})[spec.route]||'',''];
    await addObject(item);setTool('select');V.select(item.id);return;
  }
  const item=obj('symbol',p.x-w/2,p.y-h/2,w,h,{symbolId:spec.id,labels:spec.fields.map(field=>field[1]),...toolStyle('symbol')});
  if(spec.chart)item.chartData=structuredClone(spec.chart.example);
  else delete item.outlineColor;
  const id=current.id;
  if(spec.id==='junction')await V.placeJunction(item);else await addObject(item);
  if(current?.id===id){setTool('select');V.select(item.id);}
}
function calibrate(o){
  const panel=dialog('Calibrate dimension'),v=V.visibleObject(o);
  const a=v.points[0],b=v.points.at(-1),dx=(b[0]-a[0])*v.w,dy=(b[1]-a[1])*v.h;
  const span=o.connector==='horizontal'?Math.abs(dx):o.connector==='vertical'?Math.abs(dy):Math.hypot(dx,dy);
  const length=field(panel,'Known distance between current endpoints','number',o.measurement?String(span*o.measurement.scale):'');
  length.step='any';const unit=field(panel,'Unit','text',o.measurement?.unit||'mm');unit.maxLength=20;
  panel.append(button('Apply calibration',null,async()=>{
    const scale=length.valueAsNumber/span;if(!Number.isFinite(scale)||scale<=0)throw Error('Use distinct endpoints and a positive known distance.');
    await commit(mutations([{...o,measurement:{scale,unit:unit.value.trim()}}]),mutations([o]));close();
  }),button('Use entered label',null,async()=>{const copy={...o};delete copy.measurement;await commit(mutations([copy]),mutations([o]));close();}));
}
function edgeEditor(o){
  const panel=dialog('Connector labels');
  const inputs=['Start role or multiplicity','Center label or dimension','End role or multiplicity'].map((name,i)=>{
    const input=field(panel,name,'text',o.edgeLabels?.[i]||'');input.maxLength=120;return input;
  });
  panel.append(button('Save labels','check',async()=>{await commit(mutations([{...o,edgeLabels:inputs.map(n=>n.value)}]),mutations([o]));close();},'primary'));
}
function editSymbol(item){
  const spec=definition(item.symbolId);
  if(spec?.chart){editChart(spec,item,patch=>commit(mutations([{...item,...patch}]),mutations([item])));return;}
  if(spec?.fields.length)editLabels(spec,item,labels=>{
    const peers=item.deviceId&&labels[0]!==item.labels[0]?current.items.filter(o=>o.id!==item.id&&o.deviceId===item.deviceId):[];
    if(peers.some(o=>o.locked||!writableLayer(current,layerOf(o))))throw Error('Unlock the linked device contacts before renaming the tag.');
    return commit(mutations([{...item,labels},...peers.map(o=>({...o,labels:[labels[0],...o.labels.slice(1)]}))]),mutations([item,...peers]));
  });
}
V.configure({
  placeSymbol:p=>run(()=>placeSymbol(p)),editSymbol,
  addConnected:(item,extras,old,previous)=>run(()=>commit(mutations([...extras,previous?item:{...item,layerId:activeLayer}]),[...mutations(old),...extras.filter(e=>!old.some(o=>o.id===e.id)).map(e=>({key:e.id,value:null})),{key:item.id,value:previous||null}])),
  add:item=>run(()=>addObject(item)),
  commit:(changes,expected)=>run(()=>commit(changes,expected)),
  canDraw:activeWritable,drawingLayer:()=>activeLayer,text:textDialog,select:context,wireState:context,hint:toast
});
function layerPanel(){
  const panel=dialog('Layers');
  plain(panel,readonly()?'Layer visibility follows the shared board.':'Choose a layer for new marks. Visibility and locks apply to everyone on this board.');
  const list=el('div','layer-list'), footer=el('div','layer-footer');
  panel.append(list,footer);
  function saveLayer(previous,next){
    return commit([{key:layerKey(next.id),value:next}],[{key:layerKey(next.id),value:previous}],false);
  }
  function refresh(){
    if(!panel.isConnected||!$dialog.open){renderLayerPanel=null;return;}
    const layers=[...layersOf(current)].sort(compareLayers).reverse();
    const focused=document.activeElement?.dataset.layerControl;
    list.replaceChildren();footer.replaceChildren();
    for(const layer of layers){
      const row=el('div','layer-row'),active=layer.id===activeLayer;
      function control(label,symbol,fn){
        const b=button(label+' '+layer.name,symbol,fn,'flat layer-control',true);
        b.dataset.layerControl=layer.id+'-'+symbol;row.append(b);return b;
      }
      if(readonly()){
        row.append(el('strong','layer-name',layer.name),el('span','layer-status',
          [layer.visible?'Visible':'Hidden',layer.locked?'Locked':'Unlocked'].join(' · ')));
      }else{
        const pick=button(layer.name,null,()=>{chooseLayer(layer.id);refresh();},'layer-pick');
        pick.dataset.layerControl=layer.id+'-pick';
        pick.setAttribute('aria-label','Draw on '+layer.name);
        pick.setAttribute('aria-pressed',String(active));
        pick.disabled=!layer.visible||layer.locked;
        const dot=el('i','layer-dot');
        pick.prepend(dot);row.append(pick);
        control(layer.visible?'Hide':'Show',layer.visible?'eye':'hidden',()=>saveLayer(layer,{...layer,visible:!layer.visible}));
        control(layer.locked?'Unlock':'Lock',layer.locked?'lock':'unlock',()=>saveLayer(layer,{...layer,locked:!layer.locked}));
        control('Rename','edit',()=>form('Rename layer','Layer name',layer.name,
          name=>saveLayer(layer,{...layer,name}),{max:64,submit:'Save name'}));
      }
      list.append(row);
    }
    if(!readonly()){
      const add=button('Add layer','plus',()=>form('Add layer','Layer name','',
        async name=>{
          const id=newId(),order=Math.max(Date.now(),...layers.map(layer=>layer.order+1));
          await saveLayer(null,{id,name,order,visible:true,locked:false});chooseLayer(id);
        },{max:64,submit:'Add layer'}),'secondary');
      add.disabled=layers.length>=maxLayers;footer.append(add);
      const selected=V.selection();
      if(selected.length&&!selected.some(item=>item.locked)){
        const destinations=layers.filter(layer=>layer.visible&&!layer.locked&&selected.some(item=>layerOf(item)!==layer.id));
        if(destinations.length){
          const label=el('label','field','Move selection to'),select=el('select');
          const prompt=el('option','','Choose layer…');prompt.value='';select.append(prompt);
          destinations.forEach(layer=>{const option=el('option','',layer.name);option.value=layer.id;select.append(option);});
          select.onchange=()=>run(async()=>{
            const id=select.value;if(!id)return;
            await commit(mutations(selected.map(item=>({...item,layerId:id}))),mutations(selected));
            chooseLayer(id);close();
          });
          label.append(select);footer.append(label);
        }
      }
    }
    footer.append(button('Done','check',close,'primary'));
    if(focused)Array.from(list.querySelectorAll('[data-layer-control]')).find(b=>b.dataset.layerControl===focused)?.focus();
  }
  renderLayerPanel=refresh;
  refresh();
}

function boardMenu(){
  const c=dialog('Board actions');
  const arr=[['Export editable board','down',()=>exportCurrent('json')],['Export PNG image','image',()=>exportCurrent('png')],['Export SVG drawing','down',()=>exportCurrent('svg')],['Print or save PDF','print',()=>exportCurrent('print')],['Browse objects','boards',objectList]];
  arr.unshift([Screen.isFullscreen()?'Exit full screen':'Full screen','fullscreen',()=>{close();return Screen.isFullscreen()?Screen.leave():Screen.enter();}]);
  if(!readonly())arr.unshift(['Shape library','symbol',openShapes]);
  if(!readonly())arr.push(['Rename board','edit',rename]);
  arr.push(['Make a local copy','copy',()=>create(board(current.title.slice(0,173)+' (copy)',structuredClone(current.items),structuredClone(layersOf(current))))],['Help and shortcuts','help',help],['Remove from this device','bin',removeBoard,'danger']);
  actions(c,arr);
}
function objectList(){
  const c=dialog('Board objects'),shown=visibleItems(current);if(!shown.length){plain(c,'There are no visible objects.');return;}
  actions(c,shown.map((o,i)=>[(i+1)+'. '+(o.kind==='symbol'?[definition(o.symbolId)?.name,o.labels.find(Boolean)].filter(Boolean).join(' · '):(o.text?.slice(0,45)||labels[o.kind]||'Lamp illustration')),o.kind==='lamp'?'image':o.kind,()=>{close();if(!readonly()){setTool('select');V.select(o.id);}V.frame(bounds([V.visibleObject(o)]),70);$('#stage').focus();}]));
}
function rename(){form('Rename board','Board title',current.title,v=>commit([{key:'title',value:v}]));}
async function exportCurrent(type){if(type==='print')close();await output(current,type);close();if(type!=='print')toast(type.toUpperCase()+' download ready.');}
function removeBoard(){
  const b=current,c=dialog('Remove this board?');plain(c,b.room?'This removes the copy and stored link from this browser. The shared board stays on your host.':'This removes the board from this browser. Download an editable backup to keep it.');actions(c,[['Export editable backup','down',()=>output(b,'json')],['Remove from this device','bin',async()=>{await S.remove(b.id);location.hash='';close();},'danger']]);
}
function help(){
  const c=dialog('Using Chalkline');plain(c,'Create a blank board or open a template. Boards save automatically in this browser. Share publishes a board to your Chalkline host.');
  const ul=el('ul','help-list');for(const s of ['Choose Pen to set thickness and ink opacity. Select existing strokes to adjust them together.','Choose a shape’s line color, fill color and fill opacity in its toolbar. Choose No fill for an outline.','Toggle Smart shapes beside the pen width to straighten lines and tidy rectangles and ellipses.','Select an object to move it. Drag its lower-right handle to resize. Double-click text to edit it.','Shift-, Ctrl- or Cmd-click to toggle objects. On touch, turn on Select multiple and tap. Drag empty space across symbols and wires to box-select. Group or lock the selection from its toolbar.','Press S for the shape library. Pick a shape, then tap the canvas. Press W, click or tap the first terminal, then the destination. Escape or Cancel wire clears the preview. You can also drag between terminals.','Open Layers to protect a reference drawing, add a markup layer, and toggle a layer during review.','Press B for Bendpoint. Tap a segment to insert a bend or drag a dot to move it. During wiring choose Add bends, tap the corners, then tap the destination terminal. Drag a solid bend to move it. Double-click a bend to remove it. Release a new wire on an existing wire to form a junction.','Use Arrow between the sides of two objects to attach it. Its ends follow when either object moves.','Shift+F opens full-screen editing. Tools opens the drawing palette and dot grid. Board opens board actions. Tap the same tab to tuck its controls away.','Pinch to zoom. Use Pan or hold Space and drag. F fits the whole board.','V selects, P draws, N places a note and T places text. Arrow keys nudge a selection. Delete removes it.','Undo with Ctrl/Cmd+Z. Redo with Ctrl/Cmd+Shift+Z. Escape leaves presentation.','Use Board actions to export a backup, PNG or SVG. Browse objects gives keyboard access to each object.'])ul.append(el('li','',s));c.append(ul,el('p','dialog-text','Chalkline v1.10.1 · Green Shoe Garage'));
}
function shareLinks(c,info){
  const r=current.room;plain(c,'Anyone with a link receives its listed access. Keep edit links with your collaborators.');
  const pairs=r.role==='view'?[['View link',r.token]]:[['Edit link',r.token],...(r.viewToken?[['View link',r.viewToken]]:[])];
  const local=['localhost','127.0.0.1','[::1]','0.0.0.0'].includes(location.hostname);
  const bases=info.publicUrl?[info.publicUrl]:local&&info.inviteBases?.length?info.inviteBases:[location.href.split('#')[0]];
  if(local&&!info.publicUrl&&!info.inviteBases?.length)plain(c,'These links open on this computer. For another device, enable LAN listening and open the host’s LAN address, or configure PUBLIC_URL.');
  else plain(c,bases.length>1?'Choose the address on your workshop network.':'Invite address: '+new URL(bases[0]).host);
  let picker;
  if(bases.length>1){
    picker=el('select');picker.setAttribute('aria-label','Workshop network address');
    bases.forEach(base=>{const opt=el('option','',base);opt.value=base;picker.append(opt);});c.append(picker);
  }
  for(const [label,token] of pairs){
    const url=new URL(bases[0]);url.hash='room='+r.id+'.'+token;const div=el('div','share-route'),n=field(div,label,'text',url.href);n.readOnly=true;
    picker?.addEventListener('change',()=>{const dest=new URL(picker.value);dest.hash=url.hash;n.value=dest.href;});
    div.append(button('Copy '+label.toLowerCase(),'copy',async()=>{n.select();try{await navigator.clipboard.writeText(n.value);toast('Link copied.');}catch{if(document.execCommand('copy'))toast('Link copied.');else toast('Link selected. Copy it to share.');}},'secondary'));c.append(div);
  }
}
async function sharing(){
  const c=dialog('Share board');if(current.room){const info=await S.api('./api/status').catch(()=>({}));if(c.isConnected)shareLinks(c,info);return;}
  plain(c,'This board is saved on this device. Create a shared copy on this host to work together. Future edits sync both ways.');
  const info=await S.api('./api/status');if(!c.isConnected)return;
  const key=info.keyRequired?field(c,'Host creation key','password'):null;
  const b=button('Create share links','share',async()=>{b.disabled=true;try{const updated=await S.publish(current,key?.value);setCurrent(updated);await sharing();tick();}finally{b.disabled=false;}},'primary');c.append(b);
}
function beginPresent(p){
  close();Screen.leave(false);mode=p;focusIndex=-1;document.body.classList.add('presentation');V.present(true);$('#pres-controls').hidden=false;
  $('#pres-label').textContent=p==='follow'?'Waiting for presenter':p==='host'?'Presenting live':'Presentation';
  $('#pres-prev').hidden=$('#pres-next').hidden=p==='follow'||!visibleItems(current).length;
  if(p==='follow'&&remoteFocus)V.frame(remoteFocus,0);else V.fit();tick();
}
function exitPresent(){
  const was=mode;mode='';document.body.classList.remove('presentation');$('#pres-controls').hidden=true;
  if(current){V.present(false);context();if(was==='host'&&current.room)S.api(S.roomURL(current.room)+'/focus','POST',{focus:null},current.room.token).catch(()=>{});}
}
function presentMenu(){
  if(!current.room){beginPresent('local');return;}
  const c=dialog('Presentation');const opts=[['Present on this screen','present',()=>beginPresent('local')],['Follow the live presenter','select',()=>beginPresent('follow')]];
  if(!readonly())opts.unshift(['Present to this board','share',()=>beginPresent('host')]);actions(c,opts);
}
function advance(by){const objs=visibleItems(current);if(!objs.length)return;focusIndex=(focusIndex+by+objs.length)%objs.length;V.frame(bounds([V.visibleObject(objs[focusIndex])]),Math.min(80,$('#stage').clientWidth*.12));tick();}
for(const [id,dir,sym] of [['pres-prev',-1,'back'],['pres-next',1,'next']]){const b=button(dir===1?'Next object':'Previous object',sym,()=>advance(dir),'',true);b.id=id;$('#pres-controls').insertBefore(b,$('[data-action="exitpresent"]'));}
async function action(a){
  switch(a){
    case 'fullscreen':return Screen.enter();
    case 'exit-screen':return Screen.leave();
    case 'screen-tools':return Screen.togglePanel('tools');
    case 'screen-board':return Screen.togglePanel('board');
    case 'screen-grid':return Screen.toggleGrid();
    case 'layers':return layerPanel();
    case 'input':return inputSettings();
    case 'new':return create(board());
    case 'example':return create(template('lamp'));
    case 'import':return $('#open-file').click();
    case 'help':return help();
    case 'home':location.hash='';return;
    case 'menu':return boardMenu();
    case 'zoomin':return V.zoom(1.25);
    case 'zoomout':return V.zoom(.8);
    case 'fit':return V.fit();
    case 'present':return presentMenu();
    case 'exitpresent':return exitPresent();
    case 'share':return sharing();
  }
}
$('#board-title').onclick=rename;
$('#open-file').onchange=e=>run(async()=>{const f=e.target.files[0];e.target.value='';if(f){const data=await importFile(f);await create(board(data.title,data.items,data.schema>=2?data.layers:undefined));}});
async function placeImage(o){await addObject(o);setTool('select');V.select(o.id);}
async function media(f){
  if(!current||readonly())return;
  if(!activeWritable())throw Error('Choose a visible, unlocked drawing layer in Layers.');
  const p=V.center(),id=current.id;
  if(f.type==='application/pdf'||f.name?.toLowerCase().endsWith('.pdf')){
    const c=dialog('Insert PDF page');plain(c,'Reading the PDF on this device…');const pdf=await readPDF(f);
    if(!c.isConnected||!$dialog.open){pdf.destroy();return;}
    c.replaceChildren();plain(c,'Choose a page to place on the board as an image. Draw over it with the pen or highlighter.');
    const n=field(c,'Page (1–'+pdf.numPages+')','number','1');n.min=1;n.max=pdf.numPages;
    $dialog.addEventListener('close',()=>pdf.destroy(),{once:true});
    const b=button('Insert page','image',async()=>{const page=Number(n.value);if(!Number.isInteger(page)||page<1||page>pdf.numPages)throw Error('Choose a page in the listed range.');
      b.disabled=true;try{const o=await readPage(pdf,page,p);if(current?.id===id&&$dialog.open&&c.isConnected){await placeImage(o);close();}}finally{b.disabled=false;}},'primary');c.append(b);
  }else{const o=await readImage(f,p);if(current?.id===id)await placeImage(o);}
}
$('#media-file').onchange=e=>run(()=>{const f=e.target.files[0];e.target.value='';if(f)return media(f);});
$('#stage').ondragover=e=>e.preventDefault();$('#stage').ondrop=e=>{e.preventDefault();if(!readonly()&&e.dataTransfer.files.length)run(()=>media(e.dataTransfer.files[0]));};
window.addEventListener('paste',e=>{if(!current||readonly()||$dialog.open)return;const f=e.clipboardData.files[0];if(f){e.preventDefault();run(()=>media(f));}});
window.addEventListener('keydown',e=>{
  if(!current||$dialog.open||e.target.matches('input,textarea,select')||e.altKey)return;
  if(mode){if(e.key==='Escape'){exitPresent();return;}if(mode!=='follow'&&['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();advance(e.key==='ArrowRight'?1:-1);}return;}
  const cmd=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
  if(!cmd&&e.shiftKey&&k==='f'){
    e.preventDefault();if(!e.repeat){if(Screen.isFullscreen())Screen.leave();else Screen.enter();}return;
  }
  if(k==='escape'&&V.cancelWire()){e.preventDefault();return;}
  if(k==='escape'&&Screen.isFullscreen()){e.preventDefault();Screen.leave();return;}
  if(cmd&&k==='z'){e.preventDefault();run(()=>historyStep(e.shiftKey));return;}
  if(cmd&&k==='g'&&!readonly()&&tool==='select'){
    const items=V.selection();if(items.length>1&&!items.some(o=>o.locked)&&items.every(o=>e.shiftKey||layerOf(o)===layerOf(items[0]))){e.preventDefault();run(()=>groupSelection(items,e.shiftKey));}return;
  }
  if(cmd&&k==='a'&&tool==='select'&&!readonly()){e.preventDefault();V.selectMany(current.items.filter(o=>!o.locked&&writableLayer(current,layerOf(o))).map(o=>o.id));return;}
  if(cmd)return;
  if(k===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();V.setSpace(true);return;}
  if(k==='f'){V.fit();return;}if(readonly())return;
  if(k==='s'){run(openShapes);return;}
  const items=V.selection(),o=V.currentSelection(),editable=items.length&&!items.some(item=>item.locked);
  if(items.length&&(k==='delete'||k==='backspace')){e.preventDefault();if(editable)run(()=>deleteSelection(items));return;}
  if(items.length&&['arrowleft','arrowright','arrowup','arrowdown'].includes(k)){
    e.preventDefault();if(!editable)return;
    if(items.length===1&&o?.points?.length===2&&o?.anchors?.start&&o?.anchors?.end){toast('Detach the arrow to move it freely.');return;}
    const d=e.shiftKey?10:1,dx=k==='arrowright'?d:k==='arrowleft'?-d:0,dy=k==='arrowdown'?d:k==='arrowup'?-d:0;
    const moving=V.movingItems();run(()=>commit(mutations(moving.map(o=>({...o,x:o.x+dx,y:o.y+dy}))),mutations(moving)));return;
  }
  if(k==='enter'&&e.target===$('#stage')&&tool==='symbol'&&pendingSymbol){e.preventDefault();run(()=>placeSymbol(V.center()));return;}
  if(editable&&o?.kind==='symbol'&&k==='enter'&&e.target===$('#stage')){editSymbol(o);return;}
  if(editable&&o&&k==='enter'&&['text','note'].includes(o.kind)&&e.target===$('#stage')){textDialog(o.kind,o,o);return;}
  const name={w:'wire',b:'bendpoint',v:'select',h:'hand',p:'stroke',n:'note',t:'text',r:'rect',a:'arrow',e:'erase',escape:'select'}[k];if(name)setTool(name);
});
window.addEventListener('keyup',e=>{if(e.code==='Space')V.setSpace(false);});window.addEventListener('blur',()=>V.setSpace(false));
async function start(){
  try{await loadSymbols();}catch(e){const c=dialog('Shape library unavailable');plain(c,e.message);actions(c,[['Retry','redo',()=>location.reload()]]);return;}
  try{await S.initStore();window.addEventListener('hashchange',route);await route();}
  catch(e){const c=dialog('Local storage unavailable');plain(c,'Allow browser storage for this site and reload to create or recover your boards. '+e.message);}
  if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
start();

