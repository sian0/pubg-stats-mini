/**
 * Serializes outbound official API calls and spaces them out.
 * With rpm = 10, callers start at least 6s apart, so the 10/min window is
 * respected without having to count requests inside a sliding window.
 */
export class RateLimiter {
  constructor({
    rpm = 10,
    minIntervalMs,
    now = () => Date.now(),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = {}) {
    this.minIntervalMs = minIntervalMs ?? Math.ceil(60000 / rpm);
    this.now = now;
    this.sleep = sleep;
    this.nextSlot = 0;
    this.tail = Promise.resolve();
  }

  schedule(task) {
    const run = async () => {
      const wait = Math.max(0, this.nextSlot - this.now());
      if (wait > 0) await this.sleep(wait);
      this.nextSlot = Math.max(this.now(), this.nextSlot) + this.minIntervalMs;
      return task();
    };
    const result = this.tail.then(run, run);
    this.tail = result.catch(() => {});
    return result;
  }
}
