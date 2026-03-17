import { runAgent } from "./agent";

const userQuery =
  process.argv.slice(2).join(" ") ||
  "What is the current top idea for hiring AI engineers?";

runAgent(userQuery).catch((err) => {
  console.error(err);
  process.exit(1);
});
