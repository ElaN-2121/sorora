import { connectDb, disconnectDb } from '../config/db.js';
import { seedDatabase } from './seedData.js';

async function runSeed() {
  await connectDb();
  try {
    const result = await seedDatabase();
    console.log('Seed complete:', JSON.stringify(result.seeded));
  } finally {
    await disconnectDb();
  }
}

runSeed().catch((err) => {
  console.error('Seed failed:', err?.name || 'Error');
  process.exit(1);
});
