import type { CategorySlug } from '$lib/domain/constants';
import type { GameLabels } from '$lib/domain/game-labels';
import type { CharacterEnergy } from '$lib/domain/types';
import { m } from '$lib/paraglide/messages.js';
import type { Locale } from '$lib/paraglide/runtime.js';

const specialEnergyMessages: Partial<
  Record<
    string,
    { fixed: typeof m.character_energy_acheron } | { dynamic: typeof m.character_energy_castorice }
  >
> = {
  '1308': { fixed: m.character_energy_acheron },
  '1407': { dynamic: m.character_energy_castorice },
  '1415': { fixed: m.character_energy_cyrene }
};

export function characterSpecialEnergyValue(
  avatarId: string,
  energy: CharacterEnergy,
  locale: Locale,
  labels: GameLabels['terms']
): string | undefined {
  if (energy.kind !== 'special') return undefined;
  const { max, resourceName } = energy;
  if (max !== null && avatarId === '1220')
    return m.character_energy_feixiao({ max, resource: labels.flyingAureus }, { locale });
  if (max !== null && avatarId === '1511')
    return m.character_energy_aha({ max, resource: labels.wishpower }, { locale });
  if (max !== null && resourceName && avatarId === '1408')
    return m.character_energy_phainon(
      {
        max,
        resource: resourceName
      },
      { locale }
    );
  if (max !== null && resourceName && avatarId === '1506')
    return m.character_energy_silver_wolf_999(
      {
        max,
        resource: resourceName
      },
      { locale }
    );
  const message = specialEnergyMessages[avatarId];
  if (!message) return undefined;
  if ('fixed' in message)
    return energy.max === null ? undefined : message.fixed({ max: energy.max }, { locale });
  return energy.max === null ? message.dynamic({}, { locale }) : undefined;
}

export function categorySingular(category: CategorySlug, labels: GameLabels['terms']): string {
  return {
    characters: labels.character,
    'light-cones': labels.lightCone,
    relics: labels.relicSet,
    enemies: m.category_enemy_singular()
  }[category];
}
