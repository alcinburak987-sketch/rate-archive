import * as server from './api.js';
import * as files from './staticApi.js';

// "npm run build" makes the page that asks the API. "npm run build:static" makes
// the live site, which has no server and reads exported files instead.
export const { getCurrencies, getRates, getWhatIf } = import.meta.env.MODE === 'static' ? files : server;
