"""Run with Playwright for Python and Chromium. CHROME_BIN can select a system browser."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def board_items(page):
    return page.evaluate("""async () => {
        const store = await import('./store.js');
        return (await store.get(location.hash.slice(7))).items;
    }""")


def point(page, x, y):
    return page.evaluate("""([x,y]) => {
        const p = new DOMPoint(x,y).matrixTransform(document.querySelector('#world').getScreenCTM());
        return [p.x,p.y];
    }""", [x,y])


def drag(page, a, b):
    page.mouse.move(*point(page,*a))
    page.mouse.down()
    page.mouse.move(*point(page,*b), steps=10)
    page.mouse.up()


def control(page, name, value):
    field = page.get_by_label(name, exact=True)
    field.fill(value)
    # Playwright fill fires input and change for native color and range controls.
    expect(field).to_have_value(value)


def wait_count(page, count):
    expect(page.locator('#objects > [data-item]')).to_have_count(count)


def download(page, name, path):
    button(page, 'Board actions').click()
    with page.expect_download() as event:
        button(page, name).click()
    event.value.save_as(path)


def run_checks(page, browser, output):
    button(page, "New board").click()
    button(page, "Pen").click()
    control(page, "Pen thickness", "9.5")
    control(page, "Ink opacity", "37")
    control(page, "Ink color", "#336699")
    drag(page, (-160, -72), (-65, -70))
    wait_count(page, 1)
    stroke = board_items(page)[0]
    assert (stroke['weight'],stroke['strokeOpacity'],stroke['color']) == (9.5,.37,'#336699')
    selection = page.locator('#objects > [data-item]')
    expect(selection.first.locator('path')).to_have_attribute('stroke-opacity','0.37')

    button(page, "Rectangle").click()
    control(page, 'Line color', '#18642a')
    control(page, 'Fill color', '#c04020')
    control(page, 'Fill opacity', '25')
    drag(page, (-125, -25), (-15, 50))
    wait_count(page, 2)
    shape = selection.nth(1).locator('rect')
    for key,val in [('stroke','#18642a'),('fill','#c04020'),('fill-opacity','0.25'),('stroke-opacity','1')]:
        expect(shape).to_have_attribute(key,val)
    button(page,'Select').click()
    page.mouse.click(*point(page,-65,15))
    # Several input events in one drag produce one undoable edit.
    slider=page.get_by_label('Fill opacity', exact=True)
    slider.evaluate("""e=>{for(const v of [51,67]){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}}""")
    expect(shape).to_have_attribute('fill-opacity','0.67')
    assert board_items(page)[1]['fillOpacity']==.25
    slider.dispatch_event('change')
    page.wait_for_function("document.querySelector('#context input[aria-label=\"Fill opacity\"]')?.disabled===false")
    button(page,'Undo').click()
    expect(shape).to_have_attribute('fill-opacity','0.25')
    button(page,'Redo').click()
    expect(shape).to_have_attribute('fill-opacity','0.67')
    page.get_by_label('Fill mode',exact=True).select_option('none')
    expect(shape).to_have_attribute('fill','none')
    page.get_by_label('Fill mode',exact=True).select_option('color')
    control(page,'Fill color','#c04020')
    page.reload();expect(shape).to_have_attribute('fill','#c04020')
    button(page,'Pen').click()
    expect(page.get_by_label('Pen thickness',exact=True)).to_have_value('9.5')
    expect(page.get_by_label('Ink opacity',exact=True)).to_have_value('37')

    def place(name, x,y):
        button(page,'Shape library').click()
        page.get_by_label('Search shapes').fill(name)
        button(page,name).click()
        page.mouse.click(*point(page,x,y))

    # Get a clear view for precise placement after the automatic fit on reload.
    page.evaluate("async()=>{const v=await import('./boardview.js');v.frame({x:-270,y:-220,w:540,h:440},60)}")
    place('Decision',95,45);wait_count(page,3)
    control(page,'Line color','#102030');control(page,'Fill color','#00aa88');control(page,'Fill opacity','45')
    decision=selection.nth(2)
    expect(decision.locator('path[fill="#00aa88"]')).to_have_attribute('fill-opacity','0.45')
    assert decision.locator('path[fill="#00aa88"]').get_attribute('d')=='M50 3L97 40 50 77 3 40Z'
    assert decision.locator('path[stroke="currentColor"]').count()==1
    place('Line chart',80,160);wait_count(page,4)
    control(page,'Background color','#ddffaa');control(page,'Fill opacity','10');control(page,'Line color','#885533')
    card=selection.nth(3).locator('[data-chart-type=line] > rect').first
    expect(card).to_have_attribute('fill-opacity','0.1');expect(card).to_have_attribute('stroke','#885533')

    button(page,'Share').click();button(page,'Create share links').click()
    view=page.get_by_label('View link',exact=True).input_value();button(page,'Close').click()
    peer=browser.new_page();peer.goto(view)
    expect(peer.locator('#objects [data-chart-type=line] > rect').first).to_have_attribute('fill','#ddffaa')
    expect(peer.locator('#objects path[fill="#00aa88"]')).to_have_attribute('fill-opacity','0.45')
    expect(peer.locator('#objects path[stroke="#336699"]')).to_have_attribute('stroke-width','9.5')
    download(page,'Export editable board',output/'board.json')
    backup=json.loads((output/'board.json').read_text());assert backup['schema']==6
    assert backup['items'][1]['fillOpacity']==.67
    download(page,'Export SVG drawing',output/'board.svg')
    assert 'stroke-opacity="0.37"' in (output/'board.svg').read_text()
    assert 'fill-opacity="0.45"' in (output/'board.svg').read_text()
    download(page,'Export PNG image',output/'board.png')
    assert (output/'board.png').read_bytes().startswith(b'\x89PNG')
    page.evaluate('window.print=()=>window.didPrint=true')
    button(page,'Board actions').click();button(page,'Print or save PDF').click()
    assert page.evaluate('window.didPrint')
    expect(page.locator('#print-sheet path[fill="#00aa88"]')).to_have_attribute('fill-opacity','0.45')
    button(page,'Board room').click()
    page.locator('#open-file').set_input_files(str(output/'board.json'))
    wait_count(page,4)
    expect(page.locator('#objects path[fill="#00aa88"]')).to_have_attribute('fill-opacity','0.45')
    peer.close()


def check_touch_and_legacy(browser,url):
    mobile=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
    mobile.goto(url)
    base=dict(x=0,y=0,w=90,h=.01,z=1,color='#224466',weight=3,points=[[0,0],[1,0]])
    items=[dict(base,id='pen',kind='stroke'),dict(base,id='marker',y=35,kind='marker',weight=12)]
    data=dict(format='chalkline',schema=1,title='Legacy ink',items=items)
    mobile.locator('#open-file').set_input_files(dict(name='legacy.json',mimeType='application/json',buffer=json.dumps(data).encode()))
    wait_count(mobile,2)
    expect(mobile.locator('#objects [data-item=marker] path')).to_have_attribute('stroke-opacity','0.43')
    button(mobile,'Select').tap();button(mobile,'Select multiple').tap()
    for y in [0,35]:
        mobile.touchscreen.tap(*point(mobile,45,y))
    expect(mobile.locator('.selection-count')).to_have_text('2 selected')
    control(mobile,'Ink opacity','0')
    assert all(o['strokeOpacity']==0 for o in board_items(mobile))
    control(mobile,'Pen thickness','8')
    assert all(o['weight']==8 for o in board_items(mobile))
    button(mobile,'Undo').tap()
    assert {o['weight'] for o in board_items(mobile)}=={3,12}
    button(mobile,'Undo').tap()
    expect(mobile.locator('#objects [data-item=marker] path')).to_have_attribute('stroke-opacity','0.43')
    assert mobile.evaluate('document.documentElement.scrollWidth<=innerWidth')
    mobile.close()


def check_recognized_shapes(browser,url):
    page=browser.new_page(viewport={'width':1100,'height':800})
    page.goto(url);button(page,'New board').click()
    button(page,'Rectangle').click()
    control(page,'Fill color','#ffee44');control(page,'Fill opacity','12')
    button(page,'Pen').click();control(page,'Ink opacity','35');control(page,'Pen thickness','6')
    button(page,'Recognize lines, rectangles and ellipses').click()
    coords=[(-90,-30),(30,-30),(30,70),(-90,70),(-90,-30)]
    page.mouse.move(*point(page,*coords[0]));page.mouse.down()
    for vertex in coords[1:]:
        page.mouse.move(*point(page,*vertex),steps=9)
    page.mouse.up();wait_count(page,1)
    item=board_items(page)[0]
    assert (item['kind'],item['weight'],item['strokeOpacity'],item['fillColor'],item['fillOpacity'])==('rect',6,.35,'#ffee44',.12)
    page.close()


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as directory,sync_playwright() as w:
        host=subprocess.Popen([sys.executable,str(ROOT/'server.py')],env=dict(os.environ,DATA_DIR=directory,PORT='0'),stdout=subprocess.PIPE,text=True)
        try:
            url=host.stdout.readline().split()[-1]
            browser=w.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
            page=browser.new_page(viewport={'width':1280,'height':850});errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url);page.set_default_timeout(6000)
            run_checks(page,browser,Path(directory))
            check_touch_and_legacy(browser,url)
            check_recognized_shapes(browser,url)
            assert not errors,errors
            print('PASS pen width and opacity, independent fills, preview/undo, symbols, chart cards, saved defaults, sharing and export/reimport')
            browser.close()
        finally:
            host.terminate();host.wait(timeout=5)
