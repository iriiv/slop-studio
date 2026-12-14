import { DEPARTMENTS, roleById } from '@shared/roles';
import type { RoleDef } from '@shared/roles';
import type { Employee } from '@shared/types';
import { HAIR_COLORS, SKIN, type Look } from './characters';

export const PROP_COLORS: Record<string, string> = {
  headset: '#3a3a44',
  beret: '#b5487e',
  glasses: '#26211d',
  hardhat: '#e9c53a',
  tie: '#cf4a3d',
  crown: '#f2c230',
  cap: '#3d6fb4',
  none: '#26211d',
  clipboard: '#26211d',
};

/** Внешний вид сотрудника: форма цвета отдела плюс предмет роли. */
export function lookFor(employee: Pick<Employee, 'avatar' | 'roleId'>, role: RoleDef | undefined): Look {
  const r = role ?? roleById(employee.roleId);
  const department = r?.department ?? 'dev';
  return {
    skin: employee.avatar.skin % SKIN.length,
    hair: employee.avatar.hair % HAIR_COLORS.length,
    hairStyle: employee.avatar.hairStyle % 4,
    shirt: r?.id === 'orchestrator' ? '#f4f0e4' : DEPARTMENTS[department].shirt,
    pants: r?.id === 'orchestrator' ? '#d8d2c2' : undefined,
    prop: r?.prop ?? 'none',
    accent: PROP_COLORS[r?.prop ?? 'none'] ?? '#26211d',
  };
}

export const orchestratorLook = (role: RoleDef | undefined): Look => ({
  skin: 1,
  hair: 0,
  hairStyle: 0,
  shirt: '#f4f0e4',
  pants: '#d8d2c2',
  prop: role?.prop ?? 'crown',
  accent: '#f2c230',
});

export const departmentColor = (role: RoleDef | undefined, fallback = '#2f4b7c') =>
  role ? DEPARTMENTS[role.department].color : fallback;
