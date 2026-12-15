import { plant } from './art';
import { drawFurniture } from './isoFurniture';
import { drawExterior } from './isoWalls';
import { office, section } from './map';

const oak = ['#e8bf8e', '#edc491', '#eabc8c', '#e4b584'];
const maple = ['#dfac7e', '#ecb784', '#eab283', '#e7aa7a'];

function flooring(u: number, v: number) {
  // The runner leads straight from the steps to the front of the counter.
  const across = Math.abs(u + 266);
  if (v >= 300 && across <= 30) {
    if (across === 30) return '#563448';
    if (across === 28) return '#ffdc91';
    if (across === 26) return (u+v)&2 ? '#fbb979' : '#9a4c55';
    const diamond = Math.abs((v % 24)-12) + across;
    if (diamond === 4 || diamond === 0) return '#ffc680';
    return (u+v)&2 ? '#ab535a' : '#b55959';
  }
  // A continuous woven floor for the creative wing instead of five display plinths.
  if (u >= -80 && u <= 288 && v >= -285 && v <= 81) {
    const inset = Math.min(u+80,288-u,v+285,81-v);
    if (inset === 0) return '#895948';
    if (inset === 2 || inset === 5) return '#edba85';
    if (inset < 6) return '#af7865';
    if ((u+v)%5 === 0) return '#a87162';
    return ((u-v)&2) ? '#b77f6d' : '#bb8470';
  }
  if (v < -312) {
    if (!(u % 16) || !(v % 16)) return '#558b9a';
    return (Math.floor(u/16)+Math.floor(v/16))&1 ? '#84baba' : '#76a9af';
  }
  const row = Math.floor((v+504)/9);
  const plank = u+1024+row*23;
  if (v%9===0 || plank%62===0) return '#c48d68';
  if ((v+504)%9===1 && plank%62<39) return '#ffdaa7';
  return (v > 198 || u > 312 ? maple : oak)[(row*5 + Math.floor(plank/62)*3)%4];
}

function shell(c: CanvasRenderingContext2D) {
  for (let x = -814; x <= 810; x++) {
    const { top, bottom } = section(x);
    const offset = Math.floor(x/2);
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
      strip(y, 1, flooring(y+offset,y-offset));
    }
    // Continuous wainscot, skirting, plaster and rafters on the two exterior walls.
    const left = section(x+2).top < top;
    const corner = section(x-2).top === section(x+2).top;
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
    if (corner || x < -810 || x > 806) {
      strip(top - 50, 50, '#4a2c3e');
      if (!corner) strip(top - 49, 48, left ? '#bf704e' : '#8f4953');
    }
    if (bottom - top > 15) {
      strip(top + 1, 4, '#50314e32');
      strip(top + 5, 7, '#63384910');
    }
  }
  c.save();

  drawExterior(c);
  c.restore();

  // Stair treads follow the exposed v=414 edge.
  for (let step=0; step<5; step++) {
    for (let i=-40; i<=40; i++) {
      const x=-680+i-step*4, y=74+Math.floor(i/2)+step*5;
      c.fillStyle='#392437';
      c.fillRect(x,y,1,9);
      c.fillStyle=Math.abs(i)<30 ? '#9a4054' : '#a66651';
      c.fillRect(x,y,1,7);
      c.fillStyle=Math.abs(i)<28 ? '#c3565c' : '#ffda8b';
      c.fillRect(x,y,1,4);
      c.fillStyle=Math.abs(i)<28 ? '#df7765' : '#fff3ba';
      c.fillRect(x,y,1,1);
    }
  }
}

// A single uninterrupted pane with posts every 32 world units.
function partition(c: CanvasRenderingContext2D, u: number, v: number, length: number, axis: 1 | -1) {
  for (let i=0; i<=length; i++) {
    const x=u-v+axis*i, y=Math.floor((u+v+i)/2);
    const line=(dy:number,h:number,color:string)=>{
      c.fillStyle=color;
      c.fillRect(x,y+dy,1,h);
    };
    line(0,4,'#35244736');
    line(-33,33,'#70cfdb87');
    line(-35,3,'#334964');
    line(-34,1,'#e5ffff');
    line(-15,2,'#d7fffabf');
    line(-4,4,'#5995a4');
    line(-1,2,'#384659');
    for (let j=0;j<27;j++) if ((i+j)%32<3) line(j-31,1,'#f5fffbb0');
    if (i%32===0 || i===length) {
      line(-36,38,'#393451');
      line(-35,36,'#66889d');
      line(-36,2,'#fff5dc');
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
  partition(c,-286,195,90,1);
  partition(c,-148,215,88,-1);
  partition(c,-157,2,96,1);
  partition(c,20,78,76,-1);
  partition(c,-94,-114,84,-1);
  partition(c,104,-55,89,-1);
  partition(c,111,-293,94,1);
  partition(c,253,-169,52,1);
  place('bench',-733,-9,true);
  place('book-trolley',-660,-52);
  place('garden',-423,47,true);
  place('parcel',-591,93);
  place('fern',-757,18);
  place('fern',-308,123);
  place('printer',-209,94);
  place('cooler',-129,62);
  place('bench',-91,98);
  place('book-trolley',-6,43);
  place('paint-cart',32,40);
  place('printer',187,103);
  place('parcel',220,153);
  place('fern',320,105);
  place('snacks',589,-71);
  place('games-table',462,48);
  place('lounge',office.lounge.x,office.lounge.y);
  for (const [x,y] of [[-698,15],[-467,14],[-406,7],[-178,109],[-130,99],[-19,-87],[144,-118],[297,-112],[400,40],[449,-91],[650,32],[507,68],[714,-33]]) {
    plant(c,x,y,true);
  }
  for (const [x,y] of [[-593,59],[-639,-42],[-231,111],[177,81],[361,92],[604,51]]) {
    plant(c,x,y,false);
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
  c.translate(-73, 35);
  drawFurniture(c, 'aquarium', t);
  c.restore();
  c.save();
  c.translate(675, -42);
  drawFurniture(c, 'arcade', t);
  c.restore();
}
