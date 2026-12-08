"""Exercise editable fullscreen and its tab-sized fallback with real pointer input."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from browser_paint import board_items, button, drag, point, wait_count
from browser_wiring import assert_attachments, click_at, load_board

ROOT = Path(__file__).resolve().parents[1]
CHROME = os.environ.get('CHROME_BIN')


def same_position(a, b):
    assert max(abs(x-y) for x,y in zip(a,b)) < 0.1,(a,b)


def desktop(browser,url):
    page=browser.new_page(viewport={'width':1200,'height':820})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    load_board(page,url)
    # Start a wire before changing modes. Zoom and screen coordinates must survive.
    button(page,'Zoom in').click()
    click_at(page,42,80)
    start=point(page,42,80)
    zoom=page.locator('#zoom-val').inner_text()
    button(page,'Full screen').click()
    page.wait_for_function('document.fullscreenElement===document.documentElement')
    assert page.locator('#zoom-val').inner_text()==zoom
    same_position(point(page,42,80),start)
    for selector in ['#toolbox','#context','#board-header','#view-controls']:
        expect(page.locator(selector)).to_be_hidden()
    expect(page.locator('#wire-preview line')).to_have_count(1)
    assert page.locator('#surface').evaluate('e=>getComputedStyle(e).backgroundImage')=='none'
    click_at(page,190,42);wait_count(page,4)
    wire=next(o for o in board_items(page) if o.get('connector')=='wire')
    assert_attachments(wire,('source','pin-left'),('load','pin-left'))

    button(page,'Tools').click()
    expect(button(page,'Wire')).to_have_attribute('aria-pressed','true')
    button(page,'Dot grid').click()
    expect(button(page,'Dot grid')).to_have_attribute('aria-pressed','true')
    button(page,'Bendpoint').click();button(page,'Tools').click()
    drag(page,(116,61),(116,110))
    page.wait_for_function("""async()=>{const s=await import('./store.js');
        return (await s.get(location.hash.slice(7))).items.find(o=>o.connector==='wire').points.length===3}""")
    page.keyboard.press('p');drag(page,(90,150),(134,150));wait_count(page,5)
    assert any(o['kind']=='stroke' for o in board_items(page))
    button(page,'Board').click()
    expect(button(page,'Board')).to_have_attribute('aria-expanded','true')
    expect(button(page,'Layers')).to_be_visible()
    expect(page.locator('#toolbox')).to_be_hidden()
    same_position(point(page,42,80),start)
    button(page,'Layers').click();expect(page.get_by_role('dialog')).to_be_visible()
    button(page,'Done').click()
    button(page,'Tools').click()
    expect(page.locator('#board-header')).to_be_hidden()
    expect(button(page,'Pen')).to_have_attribute('aria-pressed','true')
    button(page,'Exit full screen').click()
    page.wait_for_function('!document.fullscreenElement')
    expect(button(page,'Full screen')).to_be_visible()
    same_position(point(page,42,80),start)
    # Browser-controlled exit must also restore regular editor chrome.
    page.keyboard.press('Shift+F')
    page.wait_for_function('!!document.fullscreenElement')
    page.evaluate('document.exitFullscreen()')
    expect(page.locator('#screen-tray')).to_be_hidden()
    expect(button(page,'Pen')).to_be_visible()

    button(page,'Board actions').click()
    page.get_by_role('dialog').get_by_role('button',name='Full screen',exact=True).click()
    page.wait_for_function('!!document.fullscreenElement')
    button(page,'Board').click();button(page,'Present').click()
    expect(button(page,'Exit presentation')).to_be_visible()
    expect(page.locator('#screen-tray')).to_be_hidden()
    button(page,'Exit presentation').click()
    button(page,'Share').click();button(page,'Create share links').click()
    view=page.get_by_label('View link',exact=True).input_value()
    guest=browser.new_page();guest.goto(view);wait_count(guest,5)
    button(guest,'Full screen').click();button(guest,'Tools').click()
    expect(button(guest,'Pan')).to_be_visible()
    expect(button(guest,'Pen')).to_have_count(0)
    before=guest.locator('#objects').inner_html()
    button(guest,'Tools').click();drag(guest,(100,70),(120,90))
    assert guest.locator('#objects').inner_html()==before
    guest.close()
    assert not errors,errors
    page.close()


def touch_fallback(browser,url):
    page=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
    # Simulate a browser or iframe that does not offer native fullscreen.
    page.add_init_script("Object.defineProperty(document,'fullscreenEnabled',{value:false})")
    page.goto(url);button(page,'New board').tap();button(page,'Full screen').tap()
    expect(page.locator('#empty-hint')).to_be_hidden()
    assert not page.evaluate('document.fullscreenElement')
    point_before=point(page,0,0)
    for state in ['Tools','Board','Board']:
        button(page,state).tap()
        same_position(point(page,0,0),point_before)
        if state=='Tools':
            toolbar=page.locator('#toolbox').bounding_box()
            tray=page.locator('#screen-tray').bounding_box()
            assert toolbar['y']+toolbar['height']<=tray['y']
            expect(button(page,'Pen')).to_be_visible()
    expect(page.locator('#board-header')).to_be_hidden()
    expect(page.locator('#toolbox')).to_be_hidden()
    page.touchscreen.tap(*point(page,0,0));wait_count(page,1)
    assert board_items(page)[0]['kind']=='stroke'
    page.keyboard.press('Escape')
    expect(page.locator('#screen-tray')).to_be_hidden()
    button(page,'Full screen').tap()
    button(page,'Board').tap();button(page,'Board room').tap()
    expect(button(page,'New board')).to_be_visible()
    button(page,'New board').tap()
    expect(page.locator('#screen-tray')).to_be_hidden()
    expect(button(page,'Pen')).to_be_visible()
    page.close()


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as directory,sync_playwright() as w:
        host=subprocess.Popen([sys.executable,str(ROOT/'server.py')],stdout=subprocess.PIPE,
            text=True,env=dict(os.environ,DATA_DIR=directory,PORT='0'))
        try:
            url=host.stdout.readline().split()[-1]
            browser=w.chromium.launch(executable_path=CHROME,args=['--no-sandbox'])
            desktop(browser,url);touch_fallback(browser,url)
            browser.close()
            print('PASS native full screen, camera, hidden-menu edits, dialogs, presentation, view links, touch and fallback')
        finally:
            host.terminate();host.wait(timeout=5)
