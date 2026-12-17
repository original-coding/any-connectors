import { readFile } from "node:fs/promises";
import { loadConfig } from "../src/config.js";
const config = loadConfig();
try {
  const settings = JSON.parse(await readFile(`${config.dataDir}/settings.json`, "utf8"));
  console.log(settings.runtimeToken);
} catch {
  console.error("No local runtime token found. Start Any Connectors once first.");
  process.exit(1);
}
