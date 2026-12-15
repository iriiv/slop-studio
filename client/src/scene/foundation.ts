import { plant } from './art';
import { drawFurniture } from './isoFurniture';
import { drawExterior, wallRise } from './isoWalls';
import { office } from './map';

const back = -120;
const front = 170;
const span = 658;
const oak = ['#e8bf8e', '#edc491', '#eabc8c', '#e4b584'];
const maple = ['#dfac7e', '#ecb784', '#eab283', '#e7aa7a'];

function flooring(x: number, y: number) {
  // Entrance runner turns into a continuous aisle with a brass inlay.
  const runner = x < -462 && y >= 12 ? Math.abs(x + 558) - 36 : 100;
  const edge = Math.min(runner, x >= -558 && x < 475 ? Math.abs(y - 12) - 10 : 100);
  if (edge <= 0) {
    if (edge === 0) return '#563448';
    if (edge === -2) return '#ffdc91';
    if (edge === -4) return (x+y)&2 ? '#fbb979' : '#9a4c55';
    const diamond = Math.abs(((x+1006)%24)-12) + Math.abs(y-12);
    if (diamond === 3 || diamond === 0) return '#ffc680';
    return (x+y)&2 ? '#ab535a' : '#b55959';
  }
  if (x > 452 && y < -12) {
    const a = Math.floor((x + y*2)/24), b = Math.floor((x - y*2)/24);
    return (a+b)&1 ? '#84baba' : '#76a9af';
  }
  const row = Math.floor((y+160)/9);
  const plank = x+1024+row*23;
  if ((y+160)%9===0 || plank%62===0) return '#c48d68';
  if ((y+160)%9===1 && plank%62<39) return '#ffdaa7';
  return (x < -461 || x > 451 ? maple : oak)[(row*5 + Math.floor(plank/62)*3)%4];
}

function shell(c: CanvasRenderingContext2D) {
  for (let x = -span; x <= span; x++) {
    const top = back + wallRise(x);
    const bottom = front - (x < -609 ? Math.min(48, (-609-x)) : x < 0 ? 0 : wallRise(x));
    const strip = (y: number, height: number, color: string) => {
      c.fillStyle = color;
      c.fillRect(x, y, 1, height);
    };
    strip(bottom, 22, '#120f275c');
    strip(bottom, 15, '#231b33');
    strip(bottom, 12, x < 0 ? '#86555a' : '#563a52');
    strip(bottom, 7, x < 0 ? '#b6765c' : '#885055');
    strip(bottom, 2, '#ffdc9b');
    strip(bottom + 9, 1, '#392b42');
    if (x % 16 === 0) strip(bottom + 3, 5, '#4d3244');
    if (Math.abs(x) % 48 < 5) strip(bottom + 4, 2, '#ffd887');

    for (let y = top; y < bottom; y++) {
      strip(y, 1, flooring(x,y));
    }
    // Continuous wainscot, skirting, plaster and rafters on the two exterior walls.
    const left = x < 0;
    strip(top - 57, 58, '#251d36');
    strip(top - 55, 52, left ? '#b47054' : '#93565a');
    strip(top - 54, 3, left ? '#f4b875' : '#d89664');
    strip(top - 51, 1, '#ffe3aa');
    strip(top - 48, 34, left ? '#ffdfb5' : '#a1caca');
    strip(top - 48, 2, '#55344529');
    strip(top - 15, 1, '#563749');
    strip(top - 14, 2, left ? '#ffc982' : '#e8a666');
    strip(top - 12, 8, left ? '#b26d52' : '#85505a');
    if (!(x % 5)) strip(top - 12, 8, '#6133485f');
    strip(top - 4, 1, '#ffda8d');
    strip(top - 3, 2, '#79404a');
    if (Math.abs(x) >= span - 5 || Math.abs(x) === 548) {
      strip(top - 50, 50, '#4a2c3e');
      if (Math.abs(x) !== span && Math.abs(x) !== 548) strip(top - 49, 48, left ? '#bf704e' : '#8f4953');
    }
    if (bottom - top > 15) {
      strip(top + 1, 4, '#50314e32');
      strip(top + 5, 7, '#63384910');
    }
  }
  c.save();
  c.translate(0, back);
  drawExterior(c);
  c.restore();

  for (let step=0; step<5; step++) {
    const y = front - 2 + step*6;
    for (const [left,w,h,color] of [[-607,98,9,'#301e39'],[-605,94,7,'#985851'],[-605,94,4,'#e3a571'],[-605,94,1,'#ffe8ae'],[-594,72,6,'#904352'],[-594,72,4,'#ba5557']] as const) {
      c.fillStyle = color;
      c.fillRect(left-step,y,w+2*step,h);
    }
    c.fillStyle = '#ffdb86';
    for (const side of [-1,1]) c.fillRect(-559+side*(34+step),y,2,6);
  }
}

// Glass fins with a clear break at the runner. Narrow profiles keep adjacent desks visible.
function partition(c: CanvasRenderingContext2D, x: number, from: number, to: number) {
  for (let y=from; y<to; y+=24) {
    for (let i=0; i<24; i++) {
      const px=x+12-((y-from)%48 === 0 ? i : 23-i), py=y+i;
      const line=(dy:number,h:number,color:string)=>{
        c.fillStyle=color;
        c.fillRect(px,py+dy,1,h);
      };
      line(0,5,'#35244736');
      line(-38,38,'#72d1da80');
      line(-39,2,'#39516a');
      line(-38,1,'#efffff');
      line(-15,3,'#c8fffa99');
      line(-5,5,'#5995a4');
      line(-1,2,'#384659');
      for (let j=0;j<28;j++) if ((i*2+j)%29<4) line(j-35,1,'#f5fffbb0');
      if (i===0 || i===23) {
        line(-40,42,'#393451');
        line(-39,39,i===0?'#abccda':'#526886');
        line(-40,2,'#fafae0');
      }
    }
  }
}

export function foundation() {
  const canvas = document.createElement('canvas');
  canvas.width = office.width;
  canvas.height = office.height;
  const c = canvas.getContext('2d')!;
  c.translate(canvas.width / 2, canvas.height / 2);
  shell(c);
  const place = (id: Parameters<typeof drawFurniture>[1], x: number, y: number, flip = false) => {
    c.save();
    c.translate(x, y);
    if (flip) c.scale(-1, 1);
    drawFurniture(c, id, 0);
    c.restore();
  };
  for (const x of [-464,-194,-16,452]) {
    partition(c,x,-109,-13);
    partition(c,x,58,130);
    plant(c,x-4,151,true);
    plant(c,x+3,-2,false);
  }
  place('bench',-616,42,true);
  place('book-trolley',-627,-43);
  place('garden',-506,-86,true);
  place('parcel',-512,96);
  place('fern',-638,87);
  place('fern',-413,130);
  place('printer',-224,143);
  place('cooler',-158,67);
  place('bench',-83,118);
  place('book-trolley',-55,62);
  place('paint-cart',20,76);
  place('printer',214,85);
  place('parcel',215,132);
  place('fern',366,132);
  place('snacks',586,-54);
  place('games-table',599,101);
  place('lounge',office.lounge.x,office.lounge.y);
  for (const [x,y] of [[-624,9],[-496,20],[-442,-6],[-222,-6],[-163,142],[-52,-69],[141,-12],[293,-9],[416,95],[471,-39],[630,76],[488,131]]) {
    plant(c,x,y,true);
  }
  return canvas;
}

function drawGallery(c: CanvasRenderingContext2D, t: number, active: boolean, pending: boolean) {
  c.save();
  c.translate(office.gallery.x, office.gallery.y);
  if (active || pending) {
    for (let x = -63; x <= 63; x++) {
      const half = 32 - (Math.abs(x) >> 1);
      c.fillStyle = active ? '#68448b' : '#ad4857';
      c.fillRect(x, 31 - half, 1, 2 * half + 1);
      c.fillStyle = active ? '#fff9ce' : '#ffce66';
      c.fillRect(x, 32 - half, 1, 2 * half - 1);
    }
  }
  drawFurniture(c, 'gallery', 0);
  if (pending || active) {
    for (const [x, y] of [[-51, 2], [47, -8], [-17, -11], [18, 7]]) {
      const r = 2 + Math.round(Math.sin(4 * t + x));
      c.fillStyle = '#ffd357';
      c.fillRect(x - r, y, 2 * r + 1, 1);
      c.fillRect(x, y - r, 1, 2 * r + 1);
      c.fillStyle = '#fffee8';
      c.fillRect(x - 1, y - 1, 3, 3);
    }
  }
  c.restore();
}

export function drawRadio(c: CanvasRenderingContext2D, t: number, active: boolean, playing: boolean) {
  c.save();
  c.translate(office.turntable.x, office.turntable.y);
  drawFurniture(c, active ? 'turntable-active' : 'turntable', t);
  if (playing) {
    for (let i = 0; i < 3; i++) {
      const progress = (t * .48 + i / 3) % 1;
      const x = Math.round([0, 17, 31][i] + 4 * Math.sin(progress * 6 + i));
      const y = Math.round(-22 + i * 7 - progress * 29);
      c.globalAlpha = Math.min(1, progress * 8, (1 - progress) * 5);
      for (const offset of [1, 0]) {
        c.fillStyle = offset ? '#241a3d' : ['#ffdf79', '#ffb1dc', '#8fffe6'][i];
        c.fillRect(x, y + offset, 2, 7);
        c.fillRect(x, y + offset, 5, 2);
        c.fillRect(x - 3, y + 5 + offset, 4, 3);
      }
    }
  }
  c.restore();
}

export function drawAmenities(c: CanvasRenderingContext2D, t: number, coffeeActive: boolean, galleryActive: boolean, pendingReviews: boolean) {
  drawGallery(c, t, galleryActive, pendingReviews);
  c.save();
  c.translate(office.cafe.x, office.cafe.y);
  c.save();
  c.scale(-1, 1);
  drawFurniture(c, coffeeActive ? 'cafe-active' : 'cafe', 0);
  c.restore();
  // A pair of steam trails above the espresso machine.
  c.fillStyle = coffeeActive ? '#fff2a3' : '#fffdf3bd';
  for (const x of [-7, 0]) {
    for (let i = 0; i < 4; i++) {
      const y = (i * 3 + Math.floor(t * 8) + x + 12) % 12;
      c.fillRect(x + Math.round(Math.sin(y * .6)), -27 - y, 2, 2);
    }
  }
  c.restore();
  c.save();
  c.translate(-117, 47);
  drawFurniture(c, 'aquarium', t);
  c.restore();
  c.save();
  c.translate(623, -8);
  drawFurniture(c, 'arcade', t);
  c.restore();
}
