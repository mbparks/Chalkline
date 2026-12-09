"""Regression tests for fast pen contact, interrupted input, and slow local saves."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import expect, sync_playwright
from browser_paint import board_items, button, wait_count

ROOT = Path(__file__).resolve().parents[1]


def pen(cdp, event, x, y):
    down=event!='mouseReleased'
    cdp.send('Input.dispatchMouseEvent',dict(type=event,x=x,y=y,pointerType='pen',
        button='left' if event!='mouseMoved' else 'none',buttons=1 if down else 0,
        force=.55 if down else 0,clickCount=1 if event!='mouseMoved' else 0))


def painted(page,x,y):
    return page.evaluate("""([x,y])=>[...document.querySelectorAll('#world path,#world polyline')]
        .some(el=>el.isPointInStroke(new DOMPoint(x,y).matrixTransform(el.getScreenCTM().inverse())))""",[x,y])


def hold_writes(page):
    # Hold a real transaction ahead of Chalkline's writes, without pausing input or rendering.
    page.evaluate("""async()=>{
        const req=indexedDB.open('chalkline');
        const db=await new Promise(resolve=>req.onsuccess=()=>resolve(req.result));
        await new Promise(resolve=>{
            const tx=db.transaction('boards','readwrite');
            let held=true;window.releaseInkWrites=()=>{held=false};
            const read=()=>{tx.objectStore('boards').get('__test_hold__').onsuccess=()=>{
                resolve();if(held)read();
            }};read();tx.oncomplete=()=>db.close();
        });
    }""")


def test_board(browser,url,fullscreen):
    page=browser.new_page(viewport={'width':1100,'height':800})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url);button(page,'New board').click()
    if fullscreen:
        button(page,'Full screen').click()
        expect(page.locator('#screen-tray')).to_be_visible()
    cdp=page.context.new_cdp_session(page)
    hold_writes(page)
    pen(cdp,'mousePressed',320,320);pen(cdp,'mouseMoved',385,320);pen(cdp,'mouseReleased',400,320)
    assert painted(page,365,320),'A completed stroke vanished before its save finished.'
    pen(cdp,'mousePressed',320,355);pen(cdp,'mouseMoved',390,355)
    page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    assert painted(page,360,355)
    page.evaluate('releaseInkWrites()');wait_count(page,1)
    assert painted(page,360,355),'Saving one stroke erased the live preview of the next.'
    pen(cdp,'mouseReleased',405,355);wait_count(page,2)
    # A tap and a flick delivered with no intervening move.
    pen(cdp,'mousePressed',470,390)
    assert painted(page,470,390),'A stationary pen tip gave no immediate feedback.'
    pen(cdp,'mouseReleased',470,390)
    pen(cdp,'mousePressed',320,420);pen(cdp,'mouseReleased',370,420)
    wait_count(page,4)
    items=board_items(page)
    assert len(items[-1]['points'])==2 and abs(items[-1]['w']-50)<.1
    assert painted(page,470,390)

    # An unexpected capture loss should retain the coordinates received so far.
    page.evaluate("""()=>document.querySelector('#stage').addEventListener('pointerdown',
        e=>window.inkPenId=e.pointerId,{once:true})""")
    pen(cdp,'mousePressed',320,470);pen(cdp,'mouseMoved',380,470)
    page.evaluate("document.querySelector('#stage').releasePointerCapture(inkPenId)")
    pen(cdp,'mouseMoved',385,471);pen(cdp,'mouseReleased',385,471);wait_count(page,5)
    assert painted(page,355,470)
    # Several short releases can queue before the first one reaches disk.
    hold_writes(page)
    for n in range(14):
        y=500+n*7
        pen(cdp,'mousePressed',320,y);pen(cdp,'mouseReleased',350,y)
    for n in range(14):
        assert painted(page,335,500+n*7)
    page.evaluate('releaseInkWrites()');wait_count(page,19)
    assert len({o['id'] for o in board_items(page)})==19
    page.keyboard.press('Control+z');wait_count(page,18)
    page.keyboard.press('Control+Shift+z');wait_count(page,19)
    page.reload();wait_count(page,19)
    assert all(o['kind']=='stroke' for o in board_items(page))
    assert not errors,errors
    page.close()


def interruptions(browser,url):
    page=browser.new_page(viewport={'width':1000,'height':800})
    page.goto(url);button(page,'New board').click()
    cdp=page.context.new_cdp_session(page)
    page.evaluate("""()=>document.querySelector('#stage').addEventListener('pointerdown',
        e=>window.currentPen=e.pointerId)""")
    button(page,'Highlighter').click()
    pen(cdp,'mousePressed',320,320);pen(cdp,'mouseMoved',380,320)
    # Pointer cancellation can carry (0,0). There must be no invented tail.
    def interrupt():
        page.evaluate("""()=>document.querySelector('#stage').dispatchEvent(new PointerEvent(
            'pointercancel',{bubbles:true,pointerType:'pen',pointerId:currentPen}))""")
    interrupt();pen(cdp,'mouseReleased',380,320)
    wait_count(page,1)
    mark=board_items(page)[0]
    assert mark['kind']=='marker' and abs(mark['w']-60)<.1 and mark['h']<.1
    expect(page.locator('#objects path')).to_have_attribute('stroke-opacity','0.43')
    pen(cdp,'mousePressed',320,355);interrupt();pen(cdp,'mouseReleased',320,355)
    assert len(board_items(page))==1

    # A rejected write must report the error and clear the unsaved preview.
    page.evaluate("""()=>{
        const put=IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put=function(...args){
            IDBObjectStore.prototype.put=put;
            throw new DOMException('Test storage limit','QuotaExceededError');
        };
    }""")
    pen(cdp,'mousePressed',320,400);pen(cdp,'mouseReleased',365,400)
    expect(page.locator('#toast')).to_contain_text('Test storage limit')
    expect(page.locator('#ink-feedback > *')).to_have_count(0)
    assert len(board_items(page))==1
    pen(cdp,'mousePressed',320,430);pen(cdp,'mouseReleased',365,430);wait_count(page,2)
    # Grouped samples are delivered before the next animation frame. Keep their
    # shape, the enclosing event and the true release position after decimation.
    pen(cdp,'mousePressed',320,500)
    page.evaluate("""()=>{
        const stage=document.querySelector('#stage');
        for(let group=0;group<100;group++){
            const samples=Array.from({length:90},(_,j)=>({
                clientX:320+(group*90+j)%110,clientY:500+(j%2)*3
            }));
            const move=new PointerEvent('pointermove',{bubbles:true,pointerType:'pen',pointerId:currentPen,
                clientX:samples.at(-1).clientX+1,clientY:505});
            Object.defineProperty(move,'getCoalescedEvents',{value:()=>samples});
            stage.dispatchEvent(move);
        }
    }""")
    pen(cdp,'mouseReleased',465,508);wait_count(page,3)
    long=board_items(page)[-1]
    assert 100<len(long['points'])<=8192 and long['points'][0]==[0,0] and long['points'][-1]==[1,1]
    assert abs(long['w']-145)<.1 and abs(long['h']-8)<.1
    page.close()


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d,sync_playwright() as w:
        server=subprocess.Popen([sys.executable,str(ROOT/'server.py')],env=dict(os.environ,DATA_DIR=d,PORT='0'),
            stdout=subprocess.PIPE,text=True)
        try:
            url=server.stdout.readline().split()[-1]
            browser=w.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
            for mode in (False,True):test_board(browser,url,mode)
            interruptions(browser,url)
            browser.close()
            print('PASS fast pen flicks, taps, save overlap, capture loss, rapid queued strokes, undo/redo and reload in both editors')
        finally:
            server.terminate();server.wait(timeout=5)
