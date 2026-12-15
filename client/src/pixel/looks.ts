import { DEPARTMENTS, roleById } from '@shared/roles';
import type { PropId, RoleDef } from '@shared/roles';
import type { Employee } from '@shared/types';
import { HAIR_COLORS, SKIN, type Look } from './characters';

export const PROP_COLORS: Record<PropId, string> = {
  headset: '#3a3a44',
  beret: '#b5487e',
  glasses: '#26211d',
  hardhat: '#e9c53a',
  tie: '#cf4a3d',
  ribbon: '#ffbe50',
  cap: '#3d6fb4',
  none: '#26211d',
  clipboard: '#26211d',
};

/** Внешний вид сотрудника: форма цвета отдела плюс предмет роли. */
export function lookFor(employee: Pick<Employee, 'avatar' | 'roleId'>, role: RoleDef | undefined): Look {
  const r = role ?? roleById(employee.roleId);
  if (r?.id === 'orchestrator') return orchestratorLook(r);
  const department = r?.department ?? 'dev';
  return {
    skin: employee.avatar.skin % SKIN.length,
    hair: employee.avatar.hair % HAIR_COLORS.length,
    hairStyle: employee.avatar.hairStyle % 4,
    shirt: DEPARTMENTS[department].shirt,
    prop: r?.prop ?? 'none',
    accent: PROP_COLORS[r?.prop ?? 'none'],
  };
}

export const orchestratorLook = (role: RoleDef | undefined): Look => ({
  skin: 0,
  hair: 1,
  hairStyle: 3,
  shirt: '#415079',
  pants: '#343455',
  prop: role?.prop ?? 'ribbon',
  accent: PROP_COLORS.ribbon,
});

export const departmentColor = (role: RoleDef | undefined, fallback = '#2f4b7c') =>
  role ? DEPARTMENTS[role.department].color : fallback;
