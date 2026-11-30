import { parentPort, workerData } from 'node:worker_threads';
import { compareSides, type CompareInput } from './compare-job';

parentPort!.postMessage(compareSides(workerData as CompareInput));
