const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');

function runJobs(jobs, workerData, chunk = 8) {
  const limit = Number(process.env.PAINT_WORKERS) || Math.min(3, os.cpus().length);
  const n = Math.max(1, Math.min(limit, Math.ceil(jobs.length / chunk)));
  const queue = [];
  for (let i = 0; i < jobs.length; i += chunk) queue.push(jobs.slice(i, i + chunk));
  const results = [];
  return new Promise((resolve, reject) => {
    let live = n;
    for (let w = 0; w < n; w++) {
      const worker = new Worker(path.join(__dirname, 'worker.js'), { workerData });
      const next = () => {
        const batch = queue.shift();
        if (batch) worker.postMessage(batch);
        else {
          worker.terminate();
          if (--live === 0) resolve(results);
        }
      };
      worker.on('message', (out) => {
        results.push(...out);
        next();
      });
      worker.on('error', reject);
      next();
    }
  });
}

module.exports = { runJobs };
