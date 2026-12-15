import { Interior } from '../scene/art';
import { drawPerson, occupants, type EmployeeView } from '../scene/actors';
import { drawAmenities, drawRadio, foundation } from '../scene/foundation';
import { office, project, type OfficeId } from '../scene/map';
import { drawVisitors } from '../scene/visitors';
import { drawCat } from '../scene/cat';
import { drawPlanBoard } from '../scene/planBoard';

const shirts = ['#fa8865', '#55d7bc', '#a88aea', '#589bdf', '#ffce51', '#ec77a4'];
function agent(room: OfficeId, index: number): EmployeeView {
  return {
    id: room + index, name: '', hiredAt: '', room, status: 'idle',
    look: {
      skin: index % 4, hair: (index + 2) % 6, hairStyle: index % 3,
      shirt: shirts[index % shirts.length], accent: '#342956',
      prop: index % 3 === 0 ? 'headset' : index % 3 === 1 ? 'glasses' : 'none',
    },
  };
}

// A close-up of the actual office without the interactive camera or a project connection.
export function createPreview(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  const floor = foundation();
  const rooms = office.rooms.filter(room => Math.abs(room.x) < 370 && room.y < 190).map(room => ({
    ...room, art: new Interior(room.id),
    staff: room.id === 'dev' ? [agent('dev', 0), agent('dev', 1), agent('dev', 2)] :
      room.id === 'qa' ? [agent('qa', 3), agent('qa', 5)] : [agent(room.id, 4)],
  }));
  const runner = agent('dev', 4);
  return (t: number) => {
    c.setTransform(1, 0, 0, 1, canvas.width / 2, canvas.height / 2 - 12);
    c.drawImage(floor, -floor.width / 2, -floor.height / 2);
    drawPlanBoard(c, false, [true, true, false]);
    drawAmenities(c, t, false, false, false);
    drawRadio(c, t, false, true);
    drawVisitors(c, t);
    drawCat(c, t, office.catRoute);
    for (const room of rooms) {
      c.save();
      c.translate(room.x, room.y);
      room.art.paint(c, t, false);
      for (const person of occupants(room.staff, t + 4, null)) drawPerson(c, person, t, false);
      c.restore();
      // The centre aisle sits in front of engineering and behind the QA desks.
      if (room.id === 'dev') {
        const phase = (t + 4.5) % 28;
        const u = Math.min(154, Math.round(Math.min(phase, 28 - phase) * 25) - 158);
        const waiting = u === 154;
        drawPerson(c, {
          ...runner, ...project(u, 1),
          direction: waiting ? 'down' : phase < 14 ? 'right' : 'left',
          step: waiting ? 0 : 1 + Math.floor(t * 7) % 2,
        }, t, false);
      }
    }
  };
}
