import { mobileScreenContracts } from '../../src/screenContracts.js';

export const myPageScreen = mobileScreenContracts.find((screen) => screen.route === '/my');
