import type { CategorySlug } from '$lib/domain/constants';
import type { CharacterEnergy, RelicSetCategory } from '$lib/domain/types';
import { m } from '$lib/paraglide/messages.js';
import type { Locale } from '$lib/paraglide/runtime.js';

const specialEnergyMessages: Partial<
  Record<
    string,
    { fixed: typeof m.character_energy_acheron } | { dynamic: typeof m.character_energy_castorice }
  >
> = {
  '1308': { fixed: m.character_energy_acheron },
  '1220': { fixed: m.character_energy_feixiao },
  '1407': { dynamic: m.character_energy_castorice },
  '1415': { fixed: m.character_energy_cyrene },
  '1511': { fixed: m.character_energy_aha }
};

export function characterSpecialEnergyValue(
  avatarId: string,
  energy: CharacterEnergy,
  locale: Locale
): string | undefined {
  if (energy.kind !== 'special') return undefined;
  const { max, resourceName } = energy;
  if (max !== null && avatarId === '1408')
    return m.character_energy_phainon(
      {
        max,
        resource: resourceName ?? m.character_energy_phainon_resource_fallback({}, { locale })
      },
      { locale }
    );
  if (max !== null && avatarId === '1506')
    return m.character_energy_silver_wolf_999(
      {
        max,
        resource:
          resourceName ?? m.character_energy_silver_wolf_999_resource_fallback({}, { locale })
      },
      { locale }
    );
  const message = specialEnergyMessages[avatarId];
  if (!message) return undefined;
  if ('fixed' in message)
    return energy.max === null ? undefined : message.fixed({ max: energy.max }, { locale });
  return energy.max === null ? message.dynamic({}, { locale }) : undefined;
}

export function categorySingular(category: CategorySlug): string {
  return {
    characters: m.category_character_singular(),
    'light-cones': m.category_light_cone_singular(),
    relics: m.category_relic_singular(),
    enemies: m.category_enemy_singular()
  }[category];
}

export function relicCategoryLabel(category: RelicSetCategory): string {
  return category === 'cavern' ? m.relic_category_cavern() : m.relic_category_planar();
}
