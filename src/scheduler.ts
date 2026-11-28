import { config } from "./config.ts";
import { getSetting, setSetting } from "./db.ts";
import { isBusy, startRun } from "./runner.ts";

import { isDue, nextRun, zonedParts } from "./time.ts";

export { nextRun };

export function startScheduler() {
  const tick = async () => {
    try {
      if (isBusy()) return;
      if (await getSetting<boolean>("paused", false)) return;
      const last = await getSetting<string | null>("lastScheduledDate", null);
      const now = new Date();
      if (!isDue(now, last)) return;
      await setSetting("lastScheduledDate", zonedParts(now).date); // mark first: never run twice a day
      const id = await startRun({ trigger: "schedule" });
      console.log(`scheduler: started run #${id}`);
    } catch (e) {
      console.error("scheduler tick failed:", e);
    }
  };
  setInterval(tick, 30_000);
  setTimeout(tick, 5_000);
  console.log(
    `scheduler: days ${config.schedule.days.join(",")} at ${config.schedule.time} ${config.schedule.timeZone}`
  );
}
