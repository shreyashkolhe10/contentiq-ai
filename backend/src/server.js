import { env, validateEnv } from './config/env.js';
import { connectDB } from './config/db.js';
import app from './app.js';

async function start() {
  validateEnv();
  try {
    await connectDB();
  } catch (err) {
    console.error(`MongoDB connection failed: ${err.message}`);
    console.error('Start MongoDB or fix MONGO_URI in backend/.env');
    process.exit(1);
  }
  app.listen(env.port, () => console.log(`API listening on http://localhost:${env.port}`));
}

start();
