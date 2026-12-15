import { framesFor, type Look } from '../pixel/characters';
import { office } from './map';

type Ctx = CanvasRenderingContext2D;

const reader: Look = { skin: 2, hair: 0, hairStyle: 0, shirt: '#e59134', prop: 'glasses', accent: '#24233b' };
const guest: Look = { skin: 0, hair: 5, hairStyle: 2, shirt: '#e55969', prop: 'none', accent: '#fff2d6' };
const player: Look = { skin: 1, hair: 2, hairStyle: 1, shirt: '#498bb7', prop: 'headset', accent: '#3a3158' };
const ink = '#291d36';

// Keep the seat and shoes anchored while the upper body moves.
function sit(c: Ctx, frame: HTMLCanvasElement, lean: number, facing: number) {
  c.fillStyle = '#301c4659';
  c.fillRect(-7, 0, 14, 3);
  c.drawImage(frame, 0, 17, 18, 7, -10 + facing, 0, 20, 7);
  c.drawImage(frame, 0, 0, 18, 18, -10, -18 + lean, 20, 20);
}

function read(c: Ctx, t: number) {
  c.save();
  c.translate(office.lounge.x + 20, office.lounge.y + 19);
  const page = t % 6;
  const lean = page < .5 || page > 4 ? 1 : 0;
  sit(c, framesFor(reader).down[0], lean, -2);
  c.translate(-2, lean);
  c.fillStyle = ink;
  c.fillRect(-7, -4, 14, 7);
  c.fillStyle = '#c23b59';
  c.fillRect(-6, -3, 12, 5);
  c.fillStyle = '#ab354f';
  c.fillRect(1, -3, 5, 5);
  c.fillStyle = '#fff5cb';
  c.fillRect(-6, -4, 5, 2);
  c.fillRect(1, -4, 5, 2);
  c.fillStyle = '#793452';
  c.fillRect(-1, -2, 2, 4);
  c.fillStyle = '#ffcb5b';
  c.fillRect(-4, -3, 1, 3);
  c.fillStyle = '#c38259';
  c.fillRect(-7, -1, 2, 2);
  c.fillRect(5, -1, 2, 2);
  if (page > 5.4) {
    const edge = Math.round((5.7 - page) * 16);
    c.fillStyle = '#fffbe6';
    c.fillRect(0, -6, edge || 1, 3);
  }
  c.restore();
}

function drink(c: Ctx, t: number) {
  c.save();
  c.translate(office.cafe.x, office.cafe.y + 24);
  const phase = t % 7;
  const lift = Math.round(3 * Math.max(0, Math.min(1, (phase - 2) * 2, (4 - phase) * 2)));
  sit(c, framesFor(guest).right[0], lift === 3 ? 1 : 0, 2);
  c.fillStyle = ink;
  c.fillRect(-3, -lift, 5, lift + 2);
  c.fillStyle = guest.shirt;
  c.fillRect(-3, -3, 4, 4);
  c.fillRect(-2, -lift, 4, lift + 1);
  c.fillStyle = '#ac415a';
  c.fillRect(-3, 0, 4, 1);
  c.translate(5, -lift);
  c.fillStyle = ink;
  c.fillRect(-2, -3, 7, 6);
  c.fillStyle = '#e5f7f0';
  c.fillRect(-1, -2, 5, 4);
  c.fillStyle = '#964834';
  c.fillRect(0, -2, 3, 1);
  c.fillStyle = '#398a98';
  c.fillRect(-1, 0, 5, 2);
  c.fillStyle = '#ffdab3';
  c.fillRect(-3, -1, 3, 2);
  c.restore();
}

function play(c: Ctx, t: number) {
  c.save();
  c.translate(office.arcade.x + 15, office.arcade.y + 36);
  const lean = Math.round(Math.sin(t * 3));
  const tap = Math.sin(t * 13) > 0 ? 1 : 0;
  c.fillStyle = '#29163c69';
  c.fillRect(-7, -1, 15, 4);
  // Keep the hand on the buttons as the player leans into the game.
  c.fillStyle = ink;
  c.fillRect(3, -11, 6, 6);
  c.fillRect(6, -13, 5, 7);
  c.fillRect(7, -18 + tap, 5, 10);
  c.fillStyle = player.shirt;
  c.fillRect(4, -10, 4, 4);
  c.fillRect(7, -12, 3, 5);
  c.fillRect(8, -14, 3, 5);
  c.fillStyle = '#9bdeff';
  c.fillRect(8, -14, 3, 1);
  c.fillStyle = '#ecaf7b';
  c.fillRect(8, -17 + tap, 3, 3);
  const frame = framesFor(player).up[0];
  c.drawImage(frame, 0, 18, 18, 6, -10, -4, 20, 6);
  c.drawImage(frame, 0, 13, 13, 5, -10 + lean, -10, 15, 6);
  c.drawImage(frame, 0, 0, 18, 13, -10 + lean, -24, 20, 14);
  c.restore();
}

// These visitors are scenery. They never enter a department's hire list or hit areas.
export function drawVisitors(c: Ctx, t: number) {
  read(c, t);
  drink(c, t);
  play(c, t);
}
