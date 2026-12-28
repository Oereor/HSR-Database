import {
  ENDGAME_MISSING_VALUE,
  type EndgameViewPresentation
} from '../../../src/lib/domain/endgame-view.js';
import { getEndgamePeriodPresentation } from '../../../src/lib/i18n/endgame.js';
import type { GameLabels } from '../../../src/lib/domain/game-labels.js';
import type { Locale } from '../locale-registry.js';

export interface LocaleProjectionPolicy {
  elementLabels: Record<string, string>;
  specialResistanceLabels: Record<string, string>;
  enemyName: (id: string) => string;
  skillName: (id: string) => string;
  endgameView: EndgameViewPresentation;
}

const common = {
  elementLabels: {
    Physical: 'Physical',
    Fire: 'Fire',
    Ice: 'Ice',
    Lightning: 'Lightning',
    Wind: 'Wind',
    Quantum: 'Quantum',
    Imaginary: 'Imaginary'
  }
};

const LOCALE_PROJECTION_POLICIES: Record<
  Locale,
  Omit<LocaleProjectionPolicy, 'endgameView'> & {
    endgameView: Pick<EndgameViewPresentation, 'unknownEnemy' | 'unavailable'>;
  }
> = {
  'zh-CN': {
    elementLabels: {
      Physical: '物理',
      Fire: '火',
      Ice: '冰',
      Lightning: '雷',
      Wind: '风',
      Quantum: '量子',
      Imaginary: '虚数'
    },
    specialResistanceLabels: {
      STAT_CTRL: '控制抵抗',
      STAT_CTRL_Frozen: '冻结抵抗',
      STAT_Confine: '禁锢抵抗',
      STAT_Entangle: '纠缠抵抗',
      STAT_DOT_Burn: '灼烧抵抗',
      STAT_DOT_Electric: '触电抵抗',
      STAT_DOT_Poison: '风化抵抗'
    },
    enemyName: (id) => `敌人 ${id}`,
    skillName: (id) => `技能 ${id}`,
    endgameView: {
      unknownEnemy: '未知敌方单位',
      unavailable: ENDGAME_MISSING_VALUE
    }
  },
  en: {
    ...common,
    specialResistanceLabels: {
      STAT_CTRL: 'Crowd Control RES',
      STAT_CTRL_Frozen: 'Frozen RES',
      STAT_Confine: 'Imprisonment RES',
      STAT_Entangle: 'Entanglement RES',
      STAT_DOT_Burn: 'Burn RES',
      STAT_DOT_Electric: 'Shock RES',
      STAT_DOT_Poison: 'Wind Shear RES'
    },
    enemyName: (id) => `Enemy ${id}`,
    skillName: (id) => `Skill ${id}`,
    endgameView: {
      unknownEnemy: 'Unknown enemy',
      unavailable: ENDGAME_MISSING_VALUE
    }
  }
};

export function getLocaleProjectionPolicy(
  locale: Locale,
  labels: GameLabels['endgameModes']
): LocaleProjectionPolicy {
  const policy = LOCALE_PROJECTION_POLICIES[locale];
  return {
    ...policy,
    endgameView: { ...policy.endgameView, ...getEndgamePeriodPresentation(locale, labels) }
  };
}
