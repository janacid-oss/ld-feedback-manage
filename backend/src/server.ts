import { app } from "./app";
import { env } from "./config/env";

app.listen(env.port, () => {
  console.log(`L&D Feedback Manager backend listening on :${env.port}`);
});
