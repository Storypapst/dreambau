import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { loadWorkStateStore } from "./work-state/runtime.js";

const port = Number(process.env.PORT ?? 3000);
const workStateStore = loadWorkStateStore(process.env.WORK_STATE_CONFIG_PATH, loadConfig().databasePath);
const app = createApp({ workStateStore });
app.listen(port, "0.0.0.0", () => console.log(`testmails listening on ${port}`));
