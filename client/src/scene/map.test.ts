import assert from 'node:assert/strict';
import test from 'node:test';
import { DEPARTMENTS, HIRABLE_ROLES, ORCHESTRATOR, type RoleDef } from '../../../shared/roles';
import { occupants, type EmployeeView } from './actors';
import { departmentRoom, fitOffice, insideRoom, labelLayout, office, roomIds, roomModelGroup, type OfficeId } from './map';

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

test('labels have sufficient separation from minimum scale through maximum zoom', () => {
  for (let step = 34; step <= 800; step++) {
    const scale = step / 100;
    const { width, rise, size } = labelLayout(scale);
    assert.ok(width >= 42);
    assert.ok(rise >= 8);
    for (const a of office.rooms) for (const b of office.rooms) {
      if (a.id === b.id) continue;
      const dx = Math.abs(a.x - b.x) * scale;
      const dy = Math.abs(a.y - b.y) * scale;
      const h = size === 'overview' ? 24 : width < 178 ? 32 : 47;
      const w = size === 'overview' ? 38 : width + 8;
      assert.ok(dx > w || dy > h, a.id + ' and ' + b.id + ' at ' + scale);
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

test('the entrance, technical team, gallery, creative wing and cafe run left to right', () => {
  const expected = ['orchestrator', ...departments.map(officeFor)].sort();
  const main = office.rooms.find((r) => r.id === 'orchestrator')!;
  const dev = office.rooms.find(room => room.id === 'dev')!;
  const qa = office.rooms.find(room => room.id === 'qa')!;
  assert.ok(main.x < dev.x && Math.abs(dev.x - qa.x) < 60 && dev.y < qa.y);
  assert.ok(qa.x < office.gallery.x && office.gallery.x < office.lounge.x);
  assert.deepEqual([...roomIds].sort(), expected);
  assert.deepEqual(office.rooms.map((room) => room.id).sort(), expected);
  for (const room of office.rooms) {
    assert.ok(Math.abs(room.x) + 76 <= office.width / 2, room.id);
    assert.ok(room.y - 22 >= -office.height / 2 && room.y + 80 <= office.height / 2, room.id);
    if (['art', 'design', 'audio', 'marketing', 'copy'].includes(room.id)) {
      assert.ok(room.x > office.gallery.x && room.x < office.cafe.x);
    }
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
