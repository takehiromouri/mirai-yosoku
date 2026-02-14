import { mobileScreenContracts } from '../../src/screenContracts.js';

export const homeScreen = mobileScreenContracts.find((screen) => screen.route === '/home');
