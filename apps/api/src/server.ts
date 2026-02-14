import { createApiApp } from './app.js';

const app = createApiApp();
const port = Number(process.env.PORT ?? 3000);

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`mirai-yosoku api listening on :${port}`);
});
