import { loadDeploymentLock, prepareHSRAssets } from './prepare.js';

const lock = await loadDeploymentLock();
const { result } = await prepareHSRAssets(lock.hsrAssets);
console.log(`[deploy:cache] hsr-assets-checkout result=${result} reason=pinned-source`);
