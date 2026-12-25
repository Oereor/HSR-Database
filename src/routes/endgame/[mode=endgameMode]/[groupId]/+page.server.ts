import { isEndgameMode } from '$lib/domain/endgame-view';
import { getEndgameGroup, getEndgameGroupEntries } from '$lib/server/endgame';
import { getGameLabels } from '$lib/server/generated';
import { error } from '@sveltejs/kit';

export const prerender = true;
export const entries = () => getEndgameGroupEntries('zh-CN');

export async function load({ params, locals }) {
  if (!isEndgameMode(params.mode) || !/^\d+$/.test(params.groupId)) error(404, '终局赛期不存在');
  const [group, gameLabels] = await Promise.all([
    getEndgameGroup(params.mode, Number(params.groupId), locals.locale),
    getGameLabels(locals.locale)
  ]);
  if (!group) error(404, '终局赛期不存在');
  return { group, gameLabels };
}
