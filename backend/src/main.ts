import { createApp } from './server.js';

const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? '127.0.0.1';

const app = createApp();

app.listen(port, host, () => {
  console.log(`Agent Builder simulator listening on http://${host}:${port}/agent-builder`);
});
