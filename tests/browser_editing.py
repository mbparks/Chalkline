"""Optional end-to-end regression suite. Run from the project root with Playwright and Chromium."""
import json,sys,os,tempfile,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1];os.chdir(root); spec=json.loads((root/'public/symbols.json').read_text())
def sym(id,name,x,y):
    s=next(s for s in spec if s['id']==name)
    return dict(id=id,symbolId=name,kind='symbol',x=x,y=y,w=100,h=60,color='#243a31',weight=3,z=1,labels=[f[1] for f in s['fields']])
wire=dict(id='w',kind='arrow',x=100,y=30,w=180,h=.01,points=[[0,0],[1,0]],color='#243a31',weight=3,z=2,connector='wire',anchors={'start':{'id':'a','side':'pin-right'},'end':{'id':'b','side':'pin-left'}})
def bundle(items):
    return dict(format='chalkline',schema=4,layers=[dict(id='base',name='Base',order=0,visible=True,locked=False)],title='Board regression',items=items)
def btn(p,t):return p.get_by_role('button',name=t,exact=True)
def click(p,t):btn(p,t).click()
def read(p):return p.evaluate("async()=>{const s=await import('./store.js');return (await s.get(location.hash.slice(7))).items}")
def xy(p,x,y):
    return p.evaluate("([x,y])=>{let a=new DOMPoint(x,y).matrixTransform(document.querySelector('#world').getScreenCTM());return [a.x,a.y]}",[x,y])
def drag(p,a,b):
    p.mouse.move(*xy(p,*a));p.mouse.down();p.mouse.move(*xy(p,*b),steps=9);p.mouse.up();p.wait_for_timeout(100)
def tap(p,x,y):p.mouse.click(*xy(p,x,y))
def get(p,id):return next(o for o in read(p) if o['id']==id)
def chart(p,name):
    click(p,'Shape library');p.get_by_label('Search shapes').fill(name);click(p,name);click(p,'Place at center');click(p,'Edit chart data')
def import_fixture(p,fixture):
    p.locator('#open-file').set_input_files(dict(name='test.chalkline.json',mimeType='application/json',buffer=json.dumps(fixture).encode()))
    expect(p.locator('#board-title')).to_have_text('Board regression');p.wait_for_timeout(150);click(p,'Select')
with tempfile.TemporaryDirectory() as td,sync_playwright() as w:
    host=subprocess.Popen([sys.executable,'server.py'],env=dict(os.environ,DATA_DIR=td,PORT='0'),stdout=subprocess.PIPE,text=True)
    try:
        url=host.stdout.readline().split()[-1];br=w.chromium.launch(executable_path=os.environ.get('CHROME_BIN'),args=['--no-sandbox'])
        p=br.new_page(viewport={'width':1260,'height':830});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.set_default_timeout(5000);p.goto(url)
        items=[sym('a','resistor',0,0),sym('b','resistor',280,0),wire,sym('c','resistor',0,160)]
        import_fixture(p,bundle(items))
        tap(p,50,30);p.keyboard.down('Shift');tap(p,138,30);p.keyboard.up('Shift')
        expect(p.locator('.selection-count')).to_have_text('2 selected')
        p.keyboard.down('Control');tap(p,330,30);p.keyboard.up('Control')
        expect(p.locator('.selection-count')).to_have_text('3 selected');tap(p,50,30);expect(p.locator('.selection-count')).to_have_text('3 selected')
        drag(p,(125,80),(175,20));expect(btn(p,'Add bendpoint')).to_be_visible()
        drag(p,(190,30),(185,85));assert len(get(p,'w')['points'])==3,get(p,'w')
        click(p,'Undo');assert len(get(p,'w')['points'])==2
        click(p,'Redo');assert len(get(p,'w')['points'])==3
        click(p,'Connector labels');p.get_by_label('Center label or dimension').fill('SDA');click(p,'Save labels');expect(p.locator('#objects')).to_contain_text('SDA')
        p.reload();expect(p.locator('#objects')).to_contain_text('SDA');click(p,'Select')
        # Start a wire at another resistor and end halfway along the sloped trunk.
        click(p,'Wire');drag(p,(100,190),(142.5,57.5));objs=read(p);j=[o for o in objs if o.get('symbolId')=='junction'];assert len(j)==1,(objs,errors)
        links=[o for o in objs if any(v['id']==j[0]['id'] for v in o.get('anchors',{}).values())];assert len(links)==3
        click(p,'Undo');assert len(read(p))==4
        click(p,'Redo');assert len(read(p))==7
        click(p,'Share');click(p,'Create share links');view=p.get_by_label('View link',exact=True).input_value();click(p,'Close')
        peer=br.new_page();peer.goto(view);expect(peer.locator('#objects > g')).to_have_count(7);expect(peer.locator('#objects')).to_contain_text('SDA')
        print('PASS additive selection, crossing marquee, draggable midpoint, undo/redo, persistent wire labels and transactional branching in a shared view',flush=True)
        chart(p,'Pivot matrix');p.locator('summary').filter(has_text='Display and filtering').click()
        expect(p.get_by_role('img',name='Chart preview')).to_contain_text('30')
        p.get_by_label('Aggregation',exact=True).select_option('Count');expect(p.get_by_role('img',name='Chart preview')).to_contain_text('4 records')
        with p.expect_file_chooser() as req:click(p,'Import file…')
        req.value.set_files(dict(name='sample.csv',mimeType='text/csv',buffer=b'Region,Product,Sales\nEast,Motor,12\nWest,Pump,15'))
        expect(btn(p,'Use data')).to_be_enabled();click(p,'Use data')
        p.get_by_label('Aggregation',exact=True).select_option('Sum');expect(p.get_by_role('img',name='Chart preview')).to_contain_text('27')
        p.get_by_label('Shared filter group (optional)').fill('demo');click(p,'Save chart')
        chart(p,'Filter pane / slicer');p.locator('summary').click();p.get_by_label('Shared filter group (optional)').fill('demo');p.get_by_label('Selected value').select_option('East');click(p,'Save chart')
        expect(p.locator('#objects [data-chart-type=pivot]')).to_contain_text('1 record');expect(peer.locator('#objects [data-chart-type=pivot]')).to_contain_text('1 record')
        assert [r[-1] for r in next(o for o in read(p) if o.get('symbolId')=='bi-pivot')['chartData'][1:]]==[12,15]
        chart(p,'Histogram');p.locator('summary').click();p.get_by_label('Explicit bin edges, comma-separated').fill('0,2,4');click(p,'Save chart')
        allok=p.evaluate("""async()=>{
          const {catalog,symbolDrawing}=await import('./symbols.js');const {validateItem}=await import('./model.js');
          for(const s of catalog()){const item={kind:'symbol',symbolId:s.id,id:'test',x:0,y:0,w:100,h:80,color:'#243a31',weight:3,z:0,labels:s.fields.map(f=>f[1]),...(s.chart?{chartData:s.chart.example}:{})};validateItem(item);
          const svg=symbolDrawing(item);if(/NaN|Infinity|undefined/.test(svg.outerHTML))throw Error(s.id+' has invalid SVG');}return catalog().length;
        }""");assert allok==len(spec)
        print('PASS catalog rendering, long-form CSV pivot, SUM/COUNT, linked slicer locally and in a viewer, histogram editor',flush=True)
        mobile=br.new_page(viewport={'width':420,'height':850},is_mobile=True,has_touch=True);mobile.goto(url);import_fixture(mobile,bundle(items))
        btn(mobile,'Select multiple').tap()
        for x,y in [(50,30),(150,30),(330,30)]:mobile.touchscreen.tap(*xy(mobile,x,y))
        expect(mobile.locator('.selection-count')).to_have_text('3 selected')
        print('PASS touch multi-select of two symbols and a wire',flush=True)
        assert not errors,errors
    finally:host.terminate();host.wait(timeout=5)

