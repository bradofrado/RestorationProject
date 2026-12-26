/**
 * @jest-environment ./src/test/time-zones/environment.js
 * @jest-environment-options {"timeZone": "America/Denver"}
 */
import { pickJune5 } from './pick-june-5';

pickJune5('America/Denver');
