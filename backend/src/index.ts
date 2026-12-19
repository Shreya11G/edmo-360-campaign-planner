import dotenv from 'dotenv';
dotenv.config();

import { createApp } from './app';
import { getProviderStatus } from './generators';

const port = Number(process.env.PORT) || 4000;
const app = createApp();

app.listen(port, () => {
  const provider = getProviderStatus();
  console.log(`\n🚀 EDMO 360 Campaign Planner API running on http://localhost:${port}`);
  console.log(`   Institution : Connected University (fictional)`);
  console.log(`   LLM Provider: ${provider.active.toUpperCase()} — ${provider.message}\n`);
});
