import {preserveCanvasPosition} from './boardview.js';
import {$,toast} from './dialog.js';

const editor=$('#editor'),stage=$('#stage'),tray=$('#screen-tray');
const toolsButton=$('[data-action="screen-tools"]'),boardButton=$('[data-action="screen-board"]');
const root=document.documentElement;
let session=null;
let dotGrid=false;
try{dotGrid=localStorage.getItem('chalkline-fullscreen-grid')==='on';}catch{}

export const isFullscreen=()=>session!==null;

function setPanel(panel){
  editor.dataset.screenPanel=panel;
  toolsButton.setAttribute('aria-expanded',String(panel==='tools'));
  boardButton.setAttribute('aria-expanded',String(panel==='board'));
}

export function togglePanel(panel){
  if(!session)return;
  const closing=editor.dataset.screenPanel===panel;
  setPanel(closing?'':panel);
  const focus=closing?(panel==='tools'?toolsButton:boardButton):panel==='tools'?
    $('#toolbox button.active')||$('#toolbox button:not(:disabled)'):$('#board-header button');
  focus?.focus({preventScroll:true});
}

function displayGrid(){
  editor.classList.toggle('screen-grid',dotGrid);
  $('#screen-grid').setAttribute('aria-pressed',String(dotGrid));
}
export function toggleGrid(){
  dotGrid=!dotGrid;displayGrid();
  try{localStorage.setItem('chalkline-fullscreen-grid',dotGrid?'on':'off');}catch{}
}

function releaseNative(){
  if(document.fullscreenElement===root)document.exitFullscreen().catch(()=>{});
}

export async function enter(){
  if(session||editor.hidden)return;
  const state={native:false},previous=stage.getBoundingClientRect();
  session=state;setPanel('');displayGrid();tray.hidden=false;
  preserveCanvasPosition(previous);stage.focus({preventScroll:true});
  if(!document.fullscreenEnabled||!root.requestFullscreen||document.fullscreenElement)return;
  try{
    await root.requestFullscreen();
    if(session)session.native=document.fullscreenElement===root;
    else releaseNative();
  }catch{
    if(session===state)toast('The board fills this tab.');
  }
}

export function leave(restoreFocus=true){
  if(!session)return;
  const previous=stage.getBoundingClientRect(),{native}=session;
  session=null;tray.hidden=true;setPanel('');delete editor.dataset.screenPanel;
  preserveCanvasPosition(previous);
  if(native)releaseNative();
  if(restoreFocus)$('#enter-screen').focus({preventScroll:true});
}

document.addEventListener('fullscreenchange',()=>{
  if(session?.native&&document.fullscreenElement!==root)leave();
});
