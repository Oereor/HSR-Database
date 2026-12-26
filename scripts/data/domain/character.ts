import type {
  CharacterDomain,
  NeutralCharacterProfile,
  NeutralEnergy,
  NeutralExtraEffect,
  NeutralSkillCombatLevel,
  NeutralSkillVariant,
  NeutralSpecialEffectRelation,
  NeutralTrace
} from '../../../src/lib/domain/neutral.js';
import { rarityFromCode } from '../../../src/lib/domain/constants.js';
import { configuredCharacterDetailIconKey } from '../character-detail-icons.js';
import { decimalOf } from '../decimal.js';
import { hashOf } from '../raw.js';
import { characterStatFields, normalizeStatProgression } from '../stats.js';
import { classifyAvatarSkill, classifyProductSkill, isPlayerFacingSkillConfig } from '../skills.js';
import { normalizeSpecialEffectLinks } from '../special-effects.js';
import { buildExEidolons, buildSeriesSkills } from './character-extensions.js';
import {
  byId,
  decimalString,
  parameterized,
  params,
  rows,
  textSource,
  type Raw
} from './shared.js';

export interface CharacterSource {
  tables: Record<string, unknown>;
}

const list = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.trim() ? value.trim().split(/\s+/) : [];
  return [];
};
const ids = (value: unknown): string[] => list(value).map(String);
const unique = <T>(values: T[]): T[] => [...new Set(values)];
// These statuses name the same resource that gates the owning character's Ultimate.
const specialEnergyStatusIds: Readonly<Record<string, string>> = {
  '1408': '100140810', // MAvatar_Phainon_00_SPOverflow
  '1506': '10015062' // MAvatar_SilverWolf999_00_SP
};
const supportGlobalBuffTagHash = '12601813654230214900';

export function getSpecialEnergyAvatarIds(ultraSkills: readonly Raw[]): Set<string> {
  return new Set(
    ultraSkills
      .filter((row) => row.UltraSkillType === 'SpecialSP')
      .map((row) => String(row.AvatarID))
  );
}

export function readCharacterEnergy(avatar: Raw, specialIds: ReadonlySet<string>): NeutralEnergy {
  const id = String(avatar.AvatarID);
  const special = specialIds.has(id);
  // Castorice's cap is calculated in combat and is omitted from the static config.
  if (special && id === '1407' && !Object.hasOwn(avatar, 'SPNeed'))
    return { kind: 'special', max: null };

  const field = `AvatarConfig[${id}].SPNeed`;
  const max = Number(decimalOf(avatar.SPNeed, field));
  if (!Number.isFinite(max) || max <= 0) throw new Error(`${field}.Value 必须为有限正数`);
  return { kind: special ? 'special' : 'standard', max };
}

export function readCharacterSkillTag(
  value: unknown,
  table: NonNullable<NeutralSkillCombatLevel['tagTable']>,
  id: string,
  level: number
): Pick<NeutralSkillCombatLevel, 'tagSource' | 'tagSourceEmpty' | 'tagTable'> {
  if (value === undefined) return { tagTable: table };
  if (
    value === null ||
    (typeof value === 'string' && !value.trim()) ||
    (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)
  )
    return { tagTable: table, tagSourceEmpty: true };
  const tagSource = textSource(value);
  if (!tagSource) throw new Error(`[${table}.${id}:${level}.SkillTag] invalid text reference`);
  return { tagTable: table, tagSource };
}

function buildSkillVariant(
  skillId: string,
  skillRows: Raw[],
  order: number,
  source: NeutralSkillVariant['source'],
  progressionId: string | undefined,
  visibility: 'visible' | 'hidden',
  onUnsupportedHidden: (diagnostic: string) => void,
  ldSkills: ReadonlySet<Raw>
): NeutralSkillVariant | undefined {
  const ordered = [...skillRows].sort((a, b) => Number(a.Level ?? 1) - Number(b.Level ?? 1));
  const first = ordered[0];
  if (!first) return undefined;
  const category = classifyProductSkill(first, {
    source: source === 'memosprite' ? 'AvatarServantSkillConfig' : 'AvatarSkillConfig',
    skillId,
    productReachable: visibility === 'visible',
    onUnsupportedHidden
  });
  if (!category) return undefined;
  const combatLevels: NeutralSkillCombatLevel[] = ordered.map((row) => ({
    level: Number(row.Level ?? 1),
    ...readCharacterSkillTag(
      row.SkillTag,
      source === 'memosprite'
        ? 'AvatarServantSkillConfig'
        : ldSkills.has(row)
          ? 'AvatarSkillConfigLD'
          : 'AvatarSkillConfig',
      skillId,
      Number(row.Level ?? 1)
    ),
    ...(typeof row.SkillEffect === 'string' && row.SkillEffect
      ? { effectCode: row.SkillEffect }
      : {}),
    ...(textSource(row.SkillNeed)
      ? { specialResourceSource: parameterized(row.SkillNeed, row.ParamList) }
      : {}),
    ...(Number.isFinite(Number(decimalString(row.BPNeed)))
      ? { bpNeed: Number(decimalString(row.BPNeed)) }
      : {}),
    ...(Number.isFinite(Number(decimalString(row.BPAdd)))
      ? { bpAdd: Number(decimalString(row.BPAdd)) }
      : {}),
    ...(Number.isFinite(Number(decimalString(row.SPBase)))
      ? { spBase: Number(decimalString(row.SPBase)) }
      : {}),
    ...(Number.isFinite(Number(decimalString(row.StanceDamageDisplay)))
      ? { stanceDamageDisplay: Number(decimalString(row.StanceDamageDisplay)) }
      : {}),
    ...(Array.isArray(row.ShowStanceList) ? { showStanceList: params(row.ShowStanceList) } : {})
  }));
  return {
    id: skillId,
    category,
    order,
    source,
    attackType: typeof first.AttackType === 'string' ? first.AttackType : undefined,
    nameSource: textSource(first.SkillName) ?? parameterized(first.SkillName, []),
    typeSource: textSource(first.SkillTypeDesc),
    visibility,
    iconPath: typeof first.SkillIcon === 'string' ? first.SkillIcon : undefined,
    levels: ordered.map((row) => ({
      level: Number(row.Level ?? 1),
      descriptionSource: parameterized(row.SkillDesc, row.ParamList),
      params: params(row.ParamList)
    })),
    combatLevels,
    progressionId,
    extraEffectIds: unique([...ids(first.ExtraEffectIDList), ...ids(first.SimpleExtraEffectIDList)])
  };
}

function buildProfile(
  avatar: Raw,
  energy: NeutralEnergy,
  tables: Record<string, unknown>,
  traceRows: Raw[],
  enhancedId: number,
  avatarSkills: Map<string, Raw[]>,
  servantSkills: Map<string, Raw[]>,
  specialLinks: ReturnType<typeof normalizeSpecialEffectLinks>,
  properties: Map<string, Raw>,
  onUnsupportedHidden: (diagnostic: string) => void,
  ldSkills: ReadonlySet<Raw>
): NeutralCharacterProfile {
  const progressionBySkill = new Map<string, string>();
  for (const row of traceRows)
    for (const skillId of ids(row.LevelUpSkillID))
      progressionBySkill.set(skillId, String(row.PointID));
  const skills: NeutralSkillVariant[] = [];
  for (const [order, skillId] of ids(avatar.SkillList).entries()) {
    const skillRows = avatarSkills.get(skillId) ?? [];
    if (!skillRows.length)
      throw new Error(
        `[character/fk] AvatarConfig record=${avatar.AvatarID} field=SkillList references missing AvatarSkillConfig=${skillId}`
      );
    const visible = isPlayerFacingSkillConfig(skillRows, `AvatarSkillConfig.${skillId}`)
      ? 'visible'
      : 'hidden';
    const variant = buildSkillVariant(
      skillId,
      skillRows,
      order,
      'avatar',
      progressionBySkill.get(skillId),
      visible,
      onUnsupportedHidden,
      ldSkills
    );
    if (variant) skills.push(variant);
    for (const [index, buff] of rows(tables, 'AvatarGlobalBuffConfig')
      .filter(
        (row) => String(row.AvatarID) === String(avatar.AvatarID) && String(row.SkillID) === skillId
      )
      .entries()) {
      const category = classifyAvatarSkill(skillRows[0] ?? {});
      if (!category) continue;
      const effectCode =
        (typeof buff.SkillEffect === 'string' && buff.SkillEffect.trim()) ||
        (hashOf(buff.SkillTag) === supportGlobalBuffTagHash
          ? 'Support'
          : variant?.combatLevels?.[0]?.effectCode);
      skills.push({
        id: `${skillId}:global-buff:${index + 1}`,
        category,
        order: order + (index + 1) / 100,
        source: 'avatar-global-buff',
        nameSource: textSource(buff.Name) ?? {
          kind: 'direct',
          ref: { kind: 'symbolic', key: `global-buff:${skillId}:name` }
        },
        typeSource: textSource(skillRows[0]?.SkillTypeDesc),
        levels: [
          {
            level: 1,
            descriptionSource: parameterized(buff.Desc, buff.ParamList),
            params: params(buff.ParamList)
          }
        ],
        combatLevels: [
          {
            level: 1,
            ...readCharacterSkillTag(
              buff.SkillTag,
              'AvatarGlobalBuffConfig',
              `${skillId}:global-buff:${index + 1}`,
              1
            ),
            ...(effectCode ? { effectCode } : {})
          }
        ],
        progressionId: undefined,
        extraEffectIds: unique([
          ...ids(buff.ExtraEffectIDList),
          ...ids(buff.SimpleExtraEffectIDList)
        ])
      });
    }
  }
  for (const relation of rows(tables, 'AvatarSpecialSkillTree').filter(
    (row) => String(row.AvatarID) === String(avatar.AvatarID)
  )) {
    const skillId = String(relation.ShowSkill);
    const existing = skills.find((skill) => skill.id === skillId);
    if (existing) {
      existing.visibility = 'visible';
      continue;
    }
    const skillRows = avatarSkills.get(skillId) ?? [];
    if (!skillRows.length)
      throw new Error(
        `[character/fk] AvatarSpecialSkillTree record=${avatar.AvatarID} field=ShowSkill references missing AvatarSkillConfig=${skillId}`
      );
    const variant = buildSkillVariant(
      skillId,
      skillRows,
      skills.length,
      'avatar',
      progressionBySkill.get(skillId),
      'visible',
      onUnsupportedHidden,
      ldSkills
    );
    if (variant) skills.push(variant);
  }
  const servantConfigs = rows(tables, 'AvatarServantConfig').filter((servant) =>
    ids(servant.SkillIDList).some((skillId) =>
      traceRows.some(
        (trace) => Number(trace.PointType) === 4 && ids(trace.LevelUpSkillID).includes(skillId)
      )
    )
  );
  let servantOrder = 100000;
  for (const servant of servantConfigs) {
    for (const [index, skillId] of ids(servant.SkillIDList).entries()) {
      const skillRows = servantSkills.get(skillId) ?? [];
      if (!skillRows.length)
        throw new Error(
          `[character/fk] AvatarServantConfig record=${servant.ServantID ?? avatar.AvatarID} field=SkillIDList references missing AvatarServantSkillConfig=${skillId}`
        );
      const visible = isPlayerFacingSkillConfig(skillRows, `AvatarServantSkillConfig.${skillId}`)
        ? 'visible'
        : 'hidden';
      const variant = buildSkillVariant(
        skillId,
        skillRows,
        servantOrder + index,
        'memosprite',
        progressionBySkill.get(skillId),
        visible,
        onUnsupportedHidden,
        ldSkills
      );
      if (variant) skills.push(variant);
    }
    servantOrder += ids(servant.SkillIDList).length;
  }
  const traceGroups = new Map<string, Raw[]>();
  for (const row of traceRows) {
    if (Number(row.EnhancedID ?? 0) !== enhancedId) continue;
    const id = String(row.PointID);
    traceGroups.set(id, [...(traceGroups.get(id) ?? []), row]);
  }
  const traces: NeutralTrace[] = [...traceGroups.values()].flatMap((group) => {
    const row =
      [...group]
        .sort((a, b) => Number(a.Level ?? 1) - Number(b.Level ?? 1))
        .find((candidate) => candidate.PointName || candidate.PointDesc) ?? group[0];
    if (!row || ![1, 3, 5].includes(Number(row.PointType))) return [];
    const propertyType = Array.isArray(row.StatusAddList)
      ? String((row.StatusAddList[0] as Raw | undefined)?.PropertyType ?? '') || undefined
      : undefined;
    const property = propertyType ? properties.get(propertyType) : undefined;
    const anchor = /^Point(\d+)$/.exec(String(row.AnchorType ?? ''));
    return [
      {
        id: String(row.PointID),
        type: Number(row.PointType) === 1 ? 'stat' : 'ability',
        propertyType,
        sourcePointType: Number(row.PointType ?? 0),
        prerequisiteIds: ids(row.PrePoint),
        nameSource: textSource(row.PointName),
        descriptionSource: parameterized(row.PointDesc, row.ParamList),
        params: params(row.ParamList),
        iconPath: typeof row.IconPath === 'string' ? row.IconPath : undefined,
        promotionLimit:
          row.AvatarPromotionLimit === undefined ? undefined : Number(row.AvatarPromotionLimit),
        characterLevelLimit:
          row.AvatarLevelLimit === undefined ? undefined : Number(row.AvatarLevelLimit),
        anchorOrder: anchor ? Number(anchor[1]) : undefined,
        statDescriptionSource: textSource(property?.PropertyNameSkillTree),
        statBonuses: Array.isArray(row.StatusAddList)
          ? row.StatusAddList.flatMap((status: Raw) => {
              const raw =
                status.Value && typeof status.Value === 'object'
                  ? (status.Value as Raw).Value
                  : status.Value;
              if (
                (typeof raw !== 'string' && typeof raw !== 'number') ||
                !/^-?\d+(?:\.\d+)?$/.test(String(raw)) ||
                !Number.isFinite(Number(raw)) ||
                typeof status.PropertyType !== 'string'
              )
                return [];
              return [
                {
                  propertyType: status.PropertyType,
                  value: decimalString(
                    raw
                  ) as import('../../../src/lib/domain/endgame.js').DecimalString
                }
              ];
            })
          : undefined,
        statValues: Array.isArray(row.StatusAddList)
          ? params(row.StatusAddList.map((status: Raw) => status.Value))
          : undefined,
        extraEffectIds: unique([...ids(row.ExtraEffectIDList), ...ids(row.SimpleExtraEffectIDList)])
      }
    ];
  });
  const ranks = byId(rows(tables, 'AvatarRankConfig'), 'RankID');
  const eidolons = ids(avatar.RankIDList).flatMap((rankId) => {
    const rank = ranks.get(rankId);
    if (!rank)
      throw new Error(
        `[character/fk] AvatarConfig record=${avatar.AvatarID} field=RankIDList references missing AvatarRankConfig=${rankId}`
      );
    return [
      {
        id: rankId,
        rank: Number(rank.Rank ?? 0),
        nameSource: textSource(rank.Name),
        descriptionSource: parameterized(rank.Desc, rank.Param),
        params: params(rank.Param),
        extraEffectIds: unique([
          ...ids(rank.ExtraEffectIDList),
          ...ids(rank.SimpleExtraEffectIDList)
        ]),
        iconPath: typeof rank.IconPath === 'string' ? rank.IconPath : undefined
      }
    ];
  });
  const profileSkillIds = new Set(skills.map((skill) => skill.id));
  const relations: NeutralSpecialEffectRelation[] = [
    ...specialLinks.avatar
      .filter(
        (link) =>
          profileSkillIds.has(link.skillId) ||
          link.linkedAvatarIds.includes(String(avatar.AvatarID)) ||
          link.simplifiedLinkedAvatarIds.includes(String(avatar.AvatarID))
      )
      .map((link) => ({
        kind: 'avatar-skill-link' as const,
        skillId: link.skillId,
        linkedAvatarIds: link.linkedAvatarIds,
        simplifiedLinkedAvatarIds: link.simplifiedLinkedAvatarIds,
        order: link.sourceOrder
      })),
    ...specialLinks.servant
      .filter((link) => profileSkillIds.has(link.skillId))
      .map((link) => ({
        kind: 'servant-skill-link' as const,
        skillId: link.skillId,
        order: link.order,
        linkedAvatarId: link.linkedAvatarId,
        tarotFigurePath: link.tarotFigurePath,
        tarotIconPath: link.tarotIconPath
      }))
  ];
  const avatarId = String(avatar.AvatarID);
  for (let index = 0; index < skills.length; index += 1) {
    const skill = skills[index];
    const progressionRow = skill.progressionId
      ? traceRows.find((row) => String(row.PointID) === skill.progressionId)
      : undefined;
    if (progressionRow && typeof progressionRow.IconPath === 'string')
      skills[index] = {
        ...skill,
        progressionIconPath: progressionRow.IconPath,
        progressionPointType: Number(progressionRow.PointType ?? 0),
        progressionDefaultUnlock: progressionRow.DefaultUnlock === true
      };
  }
  return {
    energy,
    skills,
    traces,
    eidolons,
    seriesSkills: buildSeriesSkills(avatarId, skills, tables),
    exEidolons: buildExEidolons(avatarId, tables),
    specialEffects: relations
  };
}

export interface CharacterDomainBuild {
  characters: CharacterDomain[];
  extraEffects: NeutralExtraEffect[];
  unsupportedHiddenSkillDiscriminants: string[];
}

export function buildCharacterDomain(source: CharacterSource): CharacterDomainBuild {
  const tables = source.tables;
  const unsupportedHiddenSkillDiscriminants = new Set<string>();
  const avatars = [
    ...rows(tables, 'AvatarConfig'),
    ...rows(tables, 'AvatarConfigLD').filter(
      (avatar) =>
        !rows(tables, 'AvatarConfig').some(
          (base) => String(base.AvatarID) === String(avatar.AvatarID)
        )
    )
  ];
  const avatarsById = byId(avatars, 'AvatarID');
  const seriesKeys = new Set<string>();
  for (const row of rows(tables, 'AvatarSeriesSkill')) {
    const key = `${row.SkillID}:${row.Level}`;
    if (!avatarsById.has(String(row.AvatarID)) || seriesKeys.has(key))
      throw new Error(
        `[character/series] invalid owner or duplicate relation ${row.AvatarID}:${key}`
      );
    seriesKeys.add(key);
  }
  const exIds = new Set<string>();
  for (const row of rows(tables, 'AvatarExRankConfig')) {
    const key = String(row.PHFMCACHFIJ);
    if (!/^\d+$/.test(key) || !avatarsById.has(String(row.ACCJKGEKHKP)) || exIds.has(key))
      throw new Error(`[character/ex-rank] invalid owner or duplicate ID ${key}`);
    exIds.add(key);
  }
  for (const row of rows(tables, 'AvatarSkillConfig'))
    for (const exId of ids(row.RelatedExRankIDList))
      if (!exIds.has(exId))
        throw new Error(
          `[character/ex-rank] Skill ${row.SkillID} references missing ExRank ${exId}`
        );
  const items = byId(rows(tables, 'ItemConfigAvatar'), 'ID');
  const paths = byId(rows(tables, 'AvatarBaseType'), 'ID');
  const elements = byId(rows(tables, 'DamageType'), 'ID');
  const properties = byId(rows(tables, 'AvatarPropertyConfig'), 'PropertyType');
  const avatarStatuses = byId(rows(tables, 'AvatarStatusConfig'), 'StatusID');
  const specialIds = getSpecialEnergyAvatarIds(rows(tables, 'AvatarUltraSkillConfig'));
  const equipment = byId(rows(tables, 'AvatarEquipRecommend'), 'AvatarID');
  const relic = byId(rows(tables, 'AvatarRelicRecommend'), 'AvatarID');
  const avatarSkills = new Map<string, Raw[]>();
  for (const row of rows(tables, 'AvatarSkillConfig')) {
    const id = String(row.SkillID);
    avatarSkills.set(id, [...(avatarSkills.get(id) ?? []), row]);
  }
  const servantSkills = new Map<string, Raw[]>();
  for (const row of rows(tables, 'AvatarServantSkillConfig')) {
    const id = String(row.SkillID);
    servantSkills.set(id, [...(servantSkills.get(id) ?? []), row]);
  }
  const tracesByAvatar = new Map<string, Raw[]>();
  for (const row of rows(tables, 'AvatarSkillTreeConfig')) {
    const id = String(row.AvatarID);
    tracesByAvatar.set(id, [...(tracesByAvatar.get(id) ?? []), row]);
  }
  const enhanced = byId(rows(tables, 'AvatarConfigEnhanced'), 'AvatarID');
  const multiplePaths = byId(rows(tables, 'MultiplePathAvatarConfig'), 'AvatarID');
  const specialLinks = normalizeSpecialEffectLinks(
    rows(tables, 'AvatarSkillLink'),
    rows(tables, 'AvatarServantSkillLink')
  );
  const ldSkills = new Set(rows(tables, 'AvatarSkillConfigLD'));
  const extraEffects: NeutralExtraEffect[] = rows(tables, 'ExtraEffectConfig').map((row) => ({
    id: String(row.ExtraEffectID),
    nameSource: textSource(row.ExtraEffectName),
    descriptionSource: parameterized(row.ExtraEffectDesc, row.DescParamList),
    params: params(row.DescParamList),
    iconPath: typeof row.ExtraEffectIconPath === 'string' ? row.ExtraEffectIconPath : undefined
  }));
  const characters = avatars.map((avatar) => {
    const id = String(avatar.AvatarID);
    const cap = readCharacterEnergy(avatar, specialIds);
    const iconCode = cap.kind === 'special' ? 'SpecialMaxSP' : 'MaxSP';
    const iconPath = properties.get(iconCode)?.IconPath;
    const statusId = cap.kind === 'special' ? specialEnergyStatusIds[id] : undefined;
    const energy: NeutralEnergy = {
      ...cap,
      ...(statusId
        ? {
            resourceStatus: {
              id: statusId,
              nameSource: textSource(avatarStatuses.get(statusId)?.StatusName)
            }
          }
        : {}),
      iconCode,
      iconPath: typeof iconPath === 'string' ? iconPath : undefined
    };
    const traceRows = tracesByAvatar.get(id) ?? [];
    const enhancedConfig = enhanced.get(id);
    const multiplePath = multiplePaths.get(id);
    const baseAvatarId =
      avatar.BaseAvatarID !== undefined
        ? String(avatar.BaseAvatarID)
        : multiplePath?.BaseAvatarID === undefined
          ? undefined
          : String(multiplePath.BaseAvatarID);
    const gender = multiplePath?.Gender ?? avatar.Gender;
    const baseProfile = buildProfile(
      avatar,
      energy,
      tables,
      traceRows,
      0,
      avatarSkills,
      servantSkills,
      specialLinks,
      properties,
      (diagnostic) => unsupportedHiddenSkillDiscriminants.add(diagnostic),
      ldSkills
    );
    const enhancedProfile = enhancedConfig
      ? buildProfile(
          enhancedConfig,
          energy,
          tables,
          traceRows,
          Number(enhancedConfig.EnhancedID ?? 0),
          avatarSkills,
          servantSkills,
          specialLinks,
          properties,
          (diagnostic) => unsupportedHiddenSkillDiscriminants.add(diagnostic),
          ldSkills
        )
      : undefined;
    const promotionRows = rows(tables, 'AvatarPromotionConfig').filter(
      (row) => String(row.AvatarID) === id
    );
    const recommendation = equipment.get(id);
    const relicRecommendation = relic.get(id);
    return {
      id,
      baseAvatarId,
      gender:
        gender === 'GENDER_WOMAN' || gender === 'Female' || gender === 'female'
          ? 'female'
          : gender === 'GENDER_MAN' || gender === 'Male' || gender === 'male'
            ? 'male'
            : undefined,
      pathCode: String(avatar.AvatarBaseType ?? ''),
      elementCode: String(avatar.DamageType ?? ''),
      rarity: rarityFromCode(String(avatar.Rarity ?? '')) ?? 0,
      stats: {
        ...normalizeStatProgression(promotionRows, characterStatFields, {
          speed: Number(decimalString(promotionRows[0]?.SpeedBase)),
          criticalChance: Number(decimalString(promotionRows[0]?.CriticalChance)),
          criticalDamage: Number(decimalString(promotionRows[0]?.CriticalDamage)),
          aggro: Number(decimalString(promotionRows[0]?.BaseAggro))
        }),
        iconKeys: Object.fromEntries(
          [
            ['hp', 'MaxHP'],
            ['attack', 'Attack'],
            ['defence', 'Defence'],
            ['speed', 'Speed']
          ].flatMap(([field, propertyType]) => {
            const key = configuredCharacterDetailIconKey(
              'property',
              propertyType,
              properties.get(propertyType)?.IconPath,
              `AvatarPropertyConfig.${propertyType}`
            );
            return key ? [[field, key]] : [];
          })
        )
      },
      profiles: { base: baseProfile, ...(enhancedProfile ? { enhanced: enhancedProfile } : {}) },
      equipmentRecommendation: {
        lightConeIds: ids(recommendation?.EquipmentList),
        cavernSetIds: ids(relicRecommendation?.Set4IDList),
        planarSetIds: ids(relicRecommendation?.Set2IDList),
        mainStatOptions: [
          ['BODY', 'PropertyList3'],
          ['FOOT', 'PropertyList4'],
          ['NECK', 'PropertyList5'],
          ['OBJECT', 'PropertyList6']
        ].map(([slot, field]) => ({ slot, propertyTypes: ids(relicRecommendation?.[field]) })),
        subStatPropertyTypes: ids(relicRecommendation?.SubAffixPropertyList)
      },
      naming: {
        avatarName: textSource(avatar.AvatarName),
        fullName: textSource(avatar.AvatarFullName)
      },
      assetKeys: { avatarId: id },
      descriptionSource: textSource(items.get(id)?.ItemBGDesc),
      pathNameSource: textSource(paths.get(String(avatar.AvatarBaseType))?.BaseTypeText),
      elementNameSource: textSource(elements.get(String(avatar.DamageType))?.DamageTypeName)
    } satisfies CharacterDomain;
  });
  const charactersById = new Map(characters.map((character) => [character.id, character]));
  for (const character of characters) {
    for (const profile of [character.profiles.base, character.profiles.enhanced].filter(
      (profile) => !!profile
    )) {
      for (const series of profile.seriesSkills) {
        const targets = series.states[0].relatedAvatarIds;
        if (
          new Set(targets).size !== targets.length ||
          series.states.some(
            (state) => JSON.stringify(state.relatedAvatarIds) !== JSON.stringify(targets)
          )
        )
          throw new Error(`[character/series] inconsistent related avatars ${series.skillId}`);
        for (const [order, linkedAvatarId] of targets.entries()) {
          const target = charactersById.get(linkedAvatarId)?.profiles.base;
          if (
            !target ||
            target.seriesSkills.length !== 1 ||
            series.states.some(
              (state) =>
                !target.seriesSkills[0].states.some((candidate) => candidate.level === state.level)
            )
          )
            throw new Error(
              `[character/series] unresolved related avatar ${series.skillId}:${linkedAvatarId}`
            );
          profile.specialEffects.push({
            kind: 'series-skill-link',
            skillId: series.skillId,
            targetSkillId: target.seriesSkills[0].skillId,
            linkedAvatarId,
            order
          });
        }
      }
      for (const ex of profile.exEidolons)
        if (
          ex.relatedSkillIds.some(
            (skillId) => !profile.skills.some((skill) => skill.id === skillId)
          )
        )
          throw new Error(`[character/ex-rank] invalid skill ownership ${ex.entityId}`);
    }
  }
  return {
    characters,
    extraEffects,
    unsupportedHiddenSkillDiscriminants: [...unsupportedHiddenSkillDiscriminants].sort()
  };
}
