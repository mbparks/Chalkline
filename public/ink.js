import {svg} from './art.js';
import {inkOpacity} from './paint.js';

// Buffer pointer samples independently of the browser's paint rate. The same SVG
// element stays on screen while a stroke grows and while its local save is pending.
export class InkStroke {
  constructor(layer,kind,point,style){
    this.points=[point];
    this.line=svg('polyline',{fill:'none',stroke:style.color,'stroke-width':style.weight,
      'stroke-linejoin':'round','stroke-linecap':'round','stroke-opacity':inkOpacity({kind,...style})});
    layer.append(this.line);
    this.drawn=0;
    this.frame=0;
    this.flush();
  }
  sample(point,minDistance=0){
    const last=this.points.at(-1);
    if(Math.hypot(point.x-last.x,point.y-last.y)<=minDistance)return;
    if(this.points.length>=8192){
      this.points=this.points.filter((_,i)=>i%2===0);
      this.drawn=0;
    }
    this.points.push(point);
  }
  schedule(){
    if(!this.frame&&this.drawn!==this.points.length)this.frame=requestAnimationFrame(()=>this.flush());
  }
  flush(){
    this.stopFrame();
    const list=this.line.points;
    if(this.drawn===0)list.clear();
    else if(this.drawn===1&&list.numberOfItems===2)list.removeItem(1);
    for(;this.drawn<this.points.length;this.drawn++){
      const p=this.points[this.drawn];
      this.appendPoint(p.x,p.y);
    }
    // Give a tap a round cap even before there is a second input sample.
    if(this.points.length===1){
      const p=this.points[0];this.appendPoint(p.x+.01,p.y+.01);
    }
  }
  appendPoint(x,y){
    const p=this.line.ownerSVGElement.createSVGPoint();
    p.x=x;p.y=y;this.line.points.appendItem(p);
  }
  stopFrame(){
    if(this.frame)cancelAnimationFrame(this.frame);
    this.frame=0;
  }
  discard(){
    this.stopFrame();this.line.remove();
  }
}
