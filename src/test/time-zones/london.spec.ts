/**
 * @jest-environment ./src/test/time-zones/environment.js
 * @jest-environment-options {"timeZone": "Europe/London"}
 */
import { pickJune5 } from './pick-june-5';

pickJune5('Europe/London');
