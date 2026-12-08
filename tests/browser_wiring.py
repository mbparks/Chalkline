"""Exercise click-to-connect and drag wiring in Chromium with real pointer events."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import expect, sync_playwright

from browser_paint import board_items, button, point, wait_count

ROOT = Path(__file__).resolve().parents[1]


def symbol(key, kind, x, y, turns=0):
    w,h=(84,112) if turns%2 else (112,84)
    return dict(id=key,kind='symbol',symbolId=kind,x=x,y=y,w=w,h=h,turns=turns,
                z=1,weight=3,color='#243a31',labels=[''])


def load_board(page,url):
    page.goto(url)
    parts=[symbol('source','battery',0,80,1),symbol('load','resistor',190,0),
           symbol('cell','cell',340,100,1)]
    board=dict(format='chalkline',schema=6,title='Bench circuit',items=parts,
               layers=[dict(id='base',name='Base',order=0,visible=True,locked=False)])
    page.locator('#open-file').set_input_files(dict(name='bench.json',mimeType='application/json',
                                                   buffer=json.dumps(board).encode()))
    wait_count(page,3)
    button(page,'Wire').click()


def click_at(page,x,y):
    page.mouse.click(*point(page,x,y))


def assert_attachments(wire,start,end):
    assert wire['connector']=='wire'
    assert wire['anchors']=={'start':{'id':start[0],'side':start[1]},
                              'end':{'id':end[0],'side':end[1]}},wire


def desktop(browser,url):
    page=browser.new_page(viewport={'width':1200,'height':820})
    errors=[]
    page.on('pageerror',lambda exc:errors.append(str(exc)))
    load_board(page,url)
    click_at(page,42,80)  # Upper terminal of a vertical battery.
    page.mouse.move(*point(page,125,65))
    assert len(board_items(page))==3,board_items(page)
    expect(page.locator('#wire-preview line')).to_be_visible()
    # Clicking the starting pin again must not create a zero-length wire.
    click_at(page,42,80)
    assert len(board_items(page))==3
    page.mouse.move(*point(page,191,43))
    preview=page.locator('#wire-preview line')
    for attribute,value in [('x1','42'),('y1','80'),('x2','190'),('y2','42')]:
        expect(preview).to_have_attribute(attribute,value)
    click_at(page,191,43)  # Inside the resistor terminal's snap tolerance.
    wait_count(page,4)
    wire=next(o for o in board_items(page) if o['kind']=='arrow')
    assert_attachments(wire,('source','pin-left'),('load','pin-left'))
    coords=lambda w:[(w['x']+u*w['w'],w['y']+v*w['h']) for u,v in w['points']]
    assert coords(wire)==[(42,80),(190,42)],coords(wire)
    expect(page.locator('#wire-preview line')).to_have_count(0)
    button(page,'Undo').click();wait_count(page,3)
    button(page,'Redo').click();wait_count(page,4)
    click_at(page,42,192)
    page.keyboard.press('Escape')
    expect(page.locator('#wire-preview line')).to_have_count(0)
    assert len(board_items(page))==4
    # Starting a different wire and switching tools also discards the preview.
    click_at(page,42,192)
    expect(button(page,'Cancel wire')).to_be_visible()
    button(page,'Select').click();expect(page.locator('#wire-preview line')).to_have_count(0)
    button(page,'Wire').click()
    page.mouse.move(*point(page,382,100));page.mouse.down()
    page.mouse.move(*point(page,302,42),steps=5);page.mouse.up()
    wait_count(page,5)
    other=next(o for o in board_items(page) if o.get('anchors',{}).get('start',{}).get('id')=='cell')
    assert_attachments(other,('cell','pin-left'),('load','pin-right'))
    # Finish a click-started branch on the interior of the original wire.
    click_at(page,42,192);click_at(page,116,61);wait_count(page,8)
    junction=next(o for o in board_items(page) if o.get('symbolId')=='junction')
    assert sum(a['id']==junction['id'] for o in board_items(page) for a in o.get('anchors',{}).values())==3
    click_at(page,42,80)
    expect(button(page,'Cancel wire')).to_be_visible()
    page.reload();wait_count(page,8)
    expect(page.locator('#wire-preview line')).to_have_count(0)
    assert sum(o.get('connector')=='wire' for o in board_items(page))==4
    assert not errors,errors
    page.close()


def touch(browser,url):
    page=browser.new_page(viewport={'width':430,'height':844},is_mobile=True,has_touch=True)
    load_board(page,url)
    page.touchscreen.tap(*point(page,42,80))
    expect(button(page,'Cancel wire')).to_be_visible()
    button(page,'Cancel wire').tap()
    assert len(board_items(page))==3
    page.touchscreen.tap(*point(page,382,100));page.touchscreen.tap(*point(page,302,42))
    wait_count(page,4)
    wire=next(o for o in board_items(page) if o['kind']=='arrow')
    assert_attachments(wire,('cell','pin-left'),('load','pin-right'))
    page.close()


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as directory,sync_playwright() as w:
        host=subprocess.Popen([sys.executable,str(ROOT/'server.py')],
                              env=dict(os.environ,DATA_DIR=directory,PORT='0'),stdout=subprocess.PIPE,text=True)
        try:
            url=host.stdout.readline().split()[-1]
            browser=w.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
            desktop(browser,url);touch(browser,url)
            browser.close()
            print('PASS desktop and touch wiring, rotated terminals, live preview, cancellation, drag, junctions, undo/redo and reload')
        finally:
            host.terminate();host.wait(timeout=5)
