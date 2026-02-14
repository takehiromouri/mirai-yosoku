import { canonicalTabs } from '../src/screenContracts.js';
export const expoRouterLayoutContract = {
    type: 'expo_router_tabs',
    tabs: canonicalTabs,
    deferredTabs: ['NOT_IN_PHASE_1']
};