import { parentPort, workerData } from 'node:worker_threads';
import { runJob, type Job } from './review-job';

parentPort!.postMessage(runJob(workerData as Job));
