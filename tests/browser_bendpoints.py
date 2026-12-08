"""Exercise the Bendpoint tool using real mouse and emulated touch input."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import expect, sync_playwright

from browser_paint import board_items, button, drag, point, wait_count
from browser_wiring import assert_attachments, click_at, load_board

ROOT = Path(__file__).resolve().parents[1]


def wait_vertices(page, count, key=None):
    page.wait_for_function("""async ([n,key]) => {
        const store=await import('./store.js');
        const board=await store.get(location.hash.slice(7));
        return board.items.find(o=>key ? o.id===key : o.connector==='wire')?.points.length===n;
    }""", arg=[count,key])


def wire_points(page):
    wire=next(o for o in board_items(page) if o.get('connector')=='wire')
    assert_attachments(wire,('source','pin-left'),('load','pin-left'))
    return [(wire['x']+u*wire['w'],wire['y']+v*wire['h']) for u,v in wire['points']]


def close_to(actual, expected):
    assert len(actual)==len(expected)
    for (x,y),(u,v) in zip(actual,expected):
        assert abs(x-u)<1 and abs(y-v)<1,(actual,expected)


def desktop(browser,url):
    page=browser.new_page(viewport={'width':1200,'height':820})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    load_board(page,url)
    click_at(page,42,80)
    page.keyboard.press('b')
    expect(button(page,'Bendpoint')).to_have_attribute('aria-pressed','true')
    click_at(page,42,42)
    click_at(page,120,42)
    expect(page.locator('#wire-preview polyline')).to_be_visible()
    assert len(board_items(page))==3
    click_at(page,190,42)
    wait_count(page,4)
    close_to(wire_points(page),[(42,80),(42,42),(120,42),(190,42)])
    button(page,'Undo').click();wait_count(page,3)
    button(page,'Redo').click();wait_count(page,4)
    # Insert away from the midpoint and a little off the stroke; it projects onto the segment.
    click_at(page,145,43);wait_vertices(page,5)
    close_to(wire_points(page),[(42,80),(42,42),(120,42),(145,42),(190,42)])
    drag(page,(145,42),(148,67))
    page.wait_for_function("document.querySelector('#overlays circle[cy]') && [...document.querySelectorAll('#overlays circle')].some(c=>Math.abs(c.cy.baseVal.value-67)<1)")
    close_to(wire_points(page),[(42,80),(42,42),(120,42),(148,67),(190,42)])
    button(page,'Remove bends').click()
    click_at(page,120,42);wait_vertices(page,4)
    close_to(wire_points(page),[(42,80),(42,42),(148,67),(190,42)])
    click_at(page,190,42);click_at(page,300,100)
    assert len(board_items(page))==4 and len(wire_points(page))==4
    button(page,'Undo').click();wait_vertices(page,5)
    button(page,'Redo').click();wait_vertices(page,4)
    page.reload();wait_count(page,4)
    close_to(wire_points(page),[(42,80),(42,42),(148,67),(190,42)])
    # Finishing a routed wire in open space is explicit. Cancelling discards all corners.
    button(page,'Wire').click();click_at(page,42,192)
    button(page,'Add bends').click();click_at(page,125,180)
    page.keyboard.press('Escape');expect(page.locator('#wire-preview polyline')).to_have_count(0)
    assert len(board_items(page))==4
    button(page,'Wire').click();click_at(page,42,192)
    button(page,'Add bends').click();click_at(page,125,180)
    button(page,'Finish at next click').click();click_at(page,150,155)
    wait_count(page,5)
    free=next(o for o in board_items(page) if o.get('anchors',{}).get('start',{}).get('side')=='pin-right')
    assert len(free['points'])==3 and 'end' not in free['anchors']
    # Finish on an existing wire after a corner and undo the branch as one edit.
    button(page,'Wire').click();click_at(page,382,100)
    button(page,'Add bends').click();click_at(page,330,75);click_at(page,42,60)
    wait_count(page,8)
    j=next(o for o in board_items(page) if o.get('symbolId')=='junction')
    assert sum(a['id']==j['id'] for o in board_items(page) for a in o.get('anchors',{}).values())==3
    button(page,'Undo').click();wait_count(page,5)
    attached=next(o for o in board_items(page) if o.get('anchors',{}).get('end',{}).get('id')=='load')
    def drawn_points(board):
        line=board.locator('#objects [data-item="'+attached['id']+'"] polyline').first
        return line.evaluate("""line=>{
            const inverse=document.querySelector('#world').getScreenCTM().inverse();
            const transform=inverse.multiply(line.getScreenCTM());
            return [...line.points].map(p=>{const v=p.matrixTransform(transform);return [v.x,v.y]});
        }""")
    button(page,'Select').click();drag(page,(42,130),(67,145))
    expected=[(67,95),(42,42),(148,67),(190,42)]
    page.wait_for_function("""id => {
        const line=document.querySelector('#objects [data-item="'+id+'"] polyline');
        return line && Math.abs(line.points[0].x-25)<1;
    }""",arg=attached['id'])
    close_to(drawn_points(page),expected)
    button(page,'Share').click();button(page,'Create share links').click()
    viewer=browser.new_page()
    viewer.goto(page.get_by_label('View link',exact=True).input_value());wait_count(viewer,5)
    close_to(drawn_points(viewer),expected)
    expect(button(viewer,'Bendpoint')).to_have_count(0)
    viewer.close()
    assert not errors,errors
    page.close()


def touch(browser,url):
    page=browser.new_page(viewport={'width':430,'height':844},is_mobile=True,has_touch=True)
    load_board(page,url)
    tap=lambda x,y:page.touchscreen.tap(*point(page,x,y))
    tap(42,80);button(page,'Add bends').tap();tap(42,42);tap(190,42)
    wait_vertices(page,3)
    close_to(wire_points(page),[(42,80),(42,42),(190,42)])
    tap(110,42);wait_vertices(page,4)
    cdp=page.context.new_cdp_session(page)
    for event,at in [('touchStart',(110,42)),('touchMove',(120,90)),('touchEnd',None)]:
        coords=[dict(zip(('x','y'),point(page,*at)))] if at else []
        cdp.send('Input.dispatchTouchEvent',dict(type=event,touchPoints=coords))
    button(page,'Remove bends').tap()
    close_to(wire_points(page),[(42,80),(42,42),(120,90),(190,42)])
    tap(120,90);wait_vertices(page,3)
    page.close()


def connectors(browser,url):
    page=browser.new_page(viewport={'width':1200,'height':820})
    page.goto(url)
    layers=[dict(id=i,name=i,order=n,visible=i!='hidden',locked=i=='locked')
            for n,i in enumerate(['base','locked','hidden'])]
    routes=[dict(id=i,kind='arrow',connector=style,x=0,y=y,w=250,h=.01,z=n,
                 points=[[0,0],[1,0]],color='#243a31',weight=3,layerId=layer,locked=i=='fixed')
            for n,(i,style,layer,y) in enumerate([
                ('rel','aggregation','base',0),('fixed','wire','base',60),
                ('frozen','wire','locked',100),('dim','horizontal','base',140),('invisible','wire','hidden',30)])]
    board=dict(format='chalkline',schema=6,title='Connectors',layers=layers,items=routes)
    page.locator('#open-file').set_input_files(dict(name='routes.json',mimeType='application/json',
                                                   buffer=json.dumps(board).encode()))
    wait_count(page,4)
    button(page,'Bendpoint').click()
    for y in [60,100,140,30]:click_at(page,100,y)
    assert all(len(o['points'])==2 for o in board_items(page))
    drag(page,(100,0),(100,35));wait_vertices(page,3,'rel')
    button(page,'Undo').click();wait_vertices(page,2,'rel')
    drag_start=point(page,100,0)
    page.mouse.move(*drag_start);page.mouse.down();page.mouse.move(*point(page,90,40))
    page.keyboard.press('Escape');page.mouse.up()
    assert all(len(o['points'])==2 for o in board_items(page))
    page.close()


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as directory,sync_playwright() as w:
        server=subprocess.Popen([sys.executable,str(ROOT/'server.py')],
            env=dict(os.environ,DATA_DIR=directory,PORT='0'),stdout=subprocess.PIPE,text=True)
        try:
            url=server.stdout.readline().split()[-1]
            browser=w.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
            desktop(browser,url);touch(browser,url);connectors(browser,url)
            browser.close()
            print('PASS Bendpoint toolbar, keyboard, touch, protected routes, multi-corner routing, anchors, branching, undo, redo and reload')
        finally:
            server.terminate();server.wait(timeout=5)
