import assert from 'node:assert/strict';
import test from 'node:test';
import { DEPARTMENTS, HIRABLE_ROLES, ORCHESTRATOR, type RoleDef } from '../../../shared/roles';
import { occupants, type EmployeeView } from './actors';
import { insidePlanBoard, planPanel, planSign } from './planBoard';
import {
  departmentRoom, fitOffice, gallerySign, halfSide, insideRoom, labelLayout, office, project,
  roomIds, roomModelGroup, section, signPosition, type OfficeId, type Pt,
} from './map';

const departments = Object.keys(DEPARTMENTS) as (keyof typeof DEPARTMENTS)[];
const officeFor = (department: keyof typeof DEPARTMENTS): OfficeId => department === 'content' ? 'copy' : department;

test('every hire belongs to the office of their department, including reviewers and writers', () => {
  assert.equal(departmentRoom(ORCHESTRATOR.room), 'orchestrator');
  assert.equal(departmentRoom('review'), 'qa');
  assert.equal(roomModelGroup('orchestrator'), 'orchestrator');
  for (const role of HIRABLE_ROLES) {
    assert.equal(departmentRoom(role.room), officeFor(role.department), role.id);
    assert.equal(roomModelGroup(departmentRoom(role.room)), role.department, role.id);
  }
});

test('the viewport changes camera scale without rearranging desks', () => {
  for (const [w, h] of [[1280, 720], [900, 900], [390, 844], [320, 568]]) {
    const { center, fit, initialZoom } = fitOffice(w, h);
    assert.equal(center.x, w / 2);
    assert.equal(center.y, (h - (w <= 700 ? 50 : 58)) / 2);
    assert.ok(fit * initialZoom >= (w <= 700 ? .93 : .74));
    assert.ok(fit * office.width <= w);
    assert.ok(fit * office.height <= h);
  }
});

test('the first view includes the receptionist and her sign, even on a phone', () => {
  const desk = office.rooms.find(room => room.id === 'orchestrator')!;
  for (const [w, h, toolbar] of [[1440, 900, 72], [1280, 720, 104], [390, 844, 132], [320, 568, 132]]) {
    const { center, fit, initialZoom, initialX } = fitOffice(w, h, toolbar);
    const scale = fit * initialZoom;
    const sign = signPosition(desk, scale);
    const x = center.x + initialX + sign.x * scale;
    assert.ok(x > 60 && x < w - 60);
    assert.ok(center.y + sign.y * scale > toolbar + 18);
    assert.ok(center.y + (desk.y + 48) * scale < h - 58);
  }
});

test('labels have sufficient separation from minimum scale through maximum zoom', () => {
  for (let step = 26; step <= 800; step++) {
    const scale = step / 100;
    const { width, rise, size } = labelLayout(scale);
    assert.ok(width >= 42);
    assert.ok(rise >= 8);
    const signs = [
      ...office.rooms.map(room => ({ id: room.id, ...signPosition(room, scale) })),
      { id: 'gallery', ...gallerySign },
      { id: 'plan', ...planSign },
    ];
    for (const a of signs) for (const b of signs) {
      if (a.id === b.id) continue;
      const dx = Math.abs(a.x - b.x) * scale;
      const dy = Math.abs(a.y - b.y) * scale;
      const h = size === 'overview' ? 24 : width < 178 ? 32 : 47;
      const w = size === 'overview' ? (scale < .32 ? 24 : 38) : width + 8;
      assert.ok(dx > w || dy > h, a.id + ' and ' + b.id + ' at ' + scale);
    }
  }
});

test('only the cork panel takes plan clicks, clear of the glass, rails and other rooms', () => {
  const { x, y } = project(planPanel.u, planPanel.v);
  const front = project(-134, 136);
  for (let dx = 0; dx < planPanel.width; dx++) {
    const bottom = y - Math.floor(dx / 2);
    assert.ok(insidePlanBoard(x + dx, bottom - 42));
    assert.ok(insidePlanBoard(x + dx, bottom - 5));
    assert.ok(!insidePlanBoard(x + dx, bottom - 4));
    assert.ok(!insidePlanBoard(x + dx, bottom - 43));
    const frontRail = front.y + Math.floor((x + dx - front.x) / 2) - 34;
    assert.ok(frontRail - (bottom - 5) >= 5, 'clearance above the foreground frame');
  }
  for (const dx of [-12, -1, planPanel.width, planPanel.width + 12]) {
    assert.ok(!insidePlanBoard(x + dx, y - Math.floor(dx / 2) - 20));
  }
  for (let u = -5; u < 68; u++) for (let v = -84; v < 5; v++) {
    if (!insidePlanBoard(x + u, y + v)) continue;
    for (const room of office.rooms) {
      assert.ok(!insideRoom(x + u - room.x, y + v - room.y, room.id), room.id);
    }
  }
});

test('clicks include desks and aisles but exclude corners', () => {
  for (const side of [-1, 1]) {
    for (const [x, top, bottom] of [[0, -22, 80], [40, -2, 60], [76, 16, 42]]) {
      assert.ok(insideRoom(side * x, top));
      assert.ok(insideRoom(side * x, bottom));
      assert.ok(!insideRoom(side * x, top - 0.1));
      assert.ok(!insideRoom(side * x, bottom + 0.1));
    }
    assert.ok(!insideRoom(side * 76.1, 25));
  }
});

// Compare positions on the floor, where rows run parallel to the u axis.
function floorPoint({ x, y }: Pt) {
  const row = y - project(0, 0).y;
  return { u: row + x / 2, v: row - x / 2 };
}

function centre(id: OfficeId) {
  const room = office.rooms.find(room => room.id === id)!;
  return floorPoint({ x: room.x, y: room.y + (id === 'orchestrator' ? 0 : 40) });
}

test('all four edges of the square meet the floor sections and fit the canvas', () => {
  const centreY = project(0, 0).y;
  assert.deepEqual(project(2, 0), { x: 2, y: centreY + 1 });
  assert.deepEqual(project(0, 2), { x: -2, y: centreY + 1 });
  assert.ok(2 * halfSide < office.width / 2);
  assert.ok(centreY - halfSide - 82 >= -office.height / 2, 'back walls');
  assert.ok(centreY + halfSide + 25 <= office.height / 2, 'front fascia');
  for (let n = -halfSide; n <= halfSide; n += 2) {
    for (const p of [project(-halfSide, n), project(n, -halfSide)]) assert.equal(p.y, section(p.x).top);
    for (const p of [project(halfSide, n), project(n, halfSide)]) assert.equal(p.y, section(p.x).bottom);
  }
});

test('every department has one station area inside the office, with three rooms along the front', () => {
  const expected = ['orchestrator', ...departments.map(officeFor)].sort();
  assert.deepEqual([...roomIds].sort(), expected);
  assert.deepEqual(office.rooms.map((room) => room.id).sort(), expected);
  for (const room of office.rooms) {
    const { u, v } = centre(room.id);
    assert.ok(Math.max(Math.abs(u), Math.abs(v)) < halfSide, room.id);
    assert.ok(Math.abs(room.x) + 76 <= office.width / 2, room.id);
    assert.ok(room.y - 22 >= -office.height / 2 && room.y + 80 <= office.height / 2, room.id);
  }
  const marketing = centre('marketing'), design = centre('design'), audio = centre('audio');
  assert.ok(marketing.v > halfSide / 2);
  assert.equal(marketing.v, design.v);
  assert.equal(design.v, audio.v);
  assert.ok(marketing.u < design.u && design.u < audio.u);
  assert.equal(design.u - marketing.u, audio.u - design.u);
  assert.equal(centre('art').u, audio.u);
  assert.equal(centre('copy').u, audio.u);
});

test('development and QA face the same clear central aisle', () => {
  const dev = centre('dev'), qa = centre('qa');
  assert.equal(dev.u, 0);
  assert.equal(qa.u, dev.u);
  assert.ok(dev.v < 0 && qa.v === -dev.v);
  for (let u = -120; u <= 120; u += 2) {
    const { x, y } = project(u, 0);
    for (const room of office.rooms) {
      assert.ok(!insideRoom(x - room.x, y - room.y, room.id), room.id + ' obstructs aisle at ' + u);
    }
  }
});

test('the left entrance leads to a seated, clickable receptionist', () => {
  const front = floorPoint(office.entrance), desk = centre('orchestrator');
  assert.equal(front.v, halfSide);
  assert.ok(front.u < -halfSide / 2 && desk.u < -halfSide / 2);
  assert.ok(desk.v > 0 && desk.v < front.v && Math.abs(desk.u - front.u) < 64);
  const assistant = { ...employee(ORCHESTRATOR, 0), id: 'orchestrator' };
  for (const t of [0, 4, 8, 12]) {
    const [{ x, y, direction }] = occupants([assistant], t, null);
    assert.deepEqual({ x, y, direction }, { x: -18, y: 16, direction: 'down' });
    assert.ok(insideRoom(x, y, 'orchestrator'));
    assert.ok(insideRoom(x, y - 36, 'orchestrator'));
  }
});

test('coffee and radio share the upper left, with references at the back and games to the right', () => {
  for (const p of [office.lounge, office.cafe, office.turntable]) {
    const { u, v } = floorPoint(p);
    assert.ok(u < -halfSide / 2 && v < 0);
  }
  const cafe = floorPoint(office.cafe), radio = floorPoint(office.turntable);
  assert.equal(cafe.v, radio.v);
  assert.ok(cafe.u < radio.u && radio.u - cafe.u <= 80);
  const gallery = floorPoint(office.gallery), arcade = floorPoint(office.arcade);
  assert.ok(Math.abs(gallery.u) < halfSide / 2 && gallery.v < -halfSide / 2);
  assert.ok(arcade.u > halfSide / 2 && centre('art').v < arcade.v && arcade.v < centre('copy').v);
  for (const p of [office.lounge, office.cafe, office.turntable, office.gallery, office.arcade, office.aquarium, ...office.catRoute]) {
    const { top, bottom } = section(p.x);
    assert.ok(top <= p.y && p.y < bottom, 'outside floor at ' + p.x + ', ' + p.y);
  }
});

test('no map pixel targets multiple teams', () => {
  const { width, height, rooms } = office;
  for (let y = -height / 2; y <= height / 2; y++) {
    for (let x = -width / 2; x <= width / 2; x++) {
      let hit: OfficeId | undefined;
      for (const room of rooms) {
        if (!insideRoom(x - room.x, y - room.y, room.id)) continue;
        if (hit) assert.fail(hit + ' and ' + room.id + ' overlap at ' + x + ', ' + y);
        hit = room.id;
      }
    }
  }
});

function employee(role: RoleDef, index: number): EmployeeView {
  const { color, shirt } = DEPARTMENTS[role.department];
  return {
    id: role.id + '-' + index, name: role.title, room: role.room, hiredAt: '', status: 'idle',
    look: { skin: index % 4, hair: index % 6, hairStyle: 0, shirt, accent: color, prop: role.prop },
  };
}

for (const department of departments) {
  test(`${department} staff stay distinct and inside their office as they walk or work`, () => {
    const roles = HIRABLE_ROLES.filter((role) => role.department === department);
    assert.ok(roles.length > 0);
    // Individual hires can repeat a role. Test every seating count, then the overflow selection.
    for (let count = 0; count <= 11; count++) {
      const staff = Array.from({ length: count }, (_, i) => employee(roles[i % roles.length], i));
      const selected = count > 9 ? staff[count - 1].id : null;
      for (const mode of ['idle', 'working', 'mixed'] as const) {
        staff.forEach((person, i) => {
          person.status = mode === 'mixed' ? (['error', 'idle', 'working'] as const)[i % 3] : mode;
        });
        // Fifteen seconds covers the longest walking cycle.
        for (let t = 0; t <= 15; t += 0.25) {
          const people = occupants(staff, t, selected);
          const context = `${department} / ${mode} / ${count} staff at ${t}s`;
          assert.equal(people.length, Math.min(count, 9), context);
          assert.equal(new Set(people.map((p) => p.id)).size, people.length, context);
          if (selected) assert.ok(people.some((p) => p.id === selected), context);
          const seats = new Set<string>();
          for (const { id, x, y } of people) {
            assert.ok(insideRoom(x, y, officeFor(department)) && insideRoom(x, y - 23, officeFor(department)), `${context}: ${id} at (${x}, ${y})`);
            seats.add(x + ',' + y);
          }
          assert.equal(seats.size, people.length, context);
        }
      }
    }
  });
}
