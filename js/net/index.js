// Brücke zwischen den Netzmodulen und dem Spiel, dessen übrige Dateien einfache Skripte sind.
import { Party } from './party.js';
import { cleanCode, relayRunning } from './room.js';

const { WR } = globalThis;
WR.net = { Party, cleanCode, relayRunning };
WR.onNet?.();
