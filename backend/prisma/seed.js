import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Initializing PlacementPilot AI officer account...');

  const officerEmail = (process.env.OFFICER_DEFAULT_EMAIL || 'officer@placementpilot.edu').toLowerCase();
  const officerPassword = process.env.OFFICER_DEFAULT_PASSWORD || 'PlacementAdmin@2026';
  const officerName = process.env.OFFICER_DEFAULT_NAME || 'Dr. Priya Nair';

  const passwordHash = await bcrypt.hash(officerPassword, 10);

  const officer = await prisma.placementOfficer.upsert({
    where: { email: officerEmail },
    update: { name: officerName, passwordHash },
    create: {
      name: officerName,
      email: officerEmail,
      passwordHash,
      role: 'PLACEMENT_OFFICER',
    },
  });

  console.log(`Placement Officer account ready: ${officer.email}`);
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
