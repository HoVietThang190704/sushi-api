const path = require('path');
const dotenv = require('dotenv');

// Load .env from apps/api/.env first, then workspace root .env as fallback
dotenv.config({ path: path.join(__dirname, '..', '.env') });
dotenv.config({ path: path.join(__dirname, '..', '..', '..', '.env') });

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL || 'admin@gmail.com')
    .trim()
    .toLowerCase();
  const rawPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@123.';
  const fullName = (process.env.SEED_ADMIN_NAME || 'Super Admin').trim();
  const forceResetPassword =
    process.argv.includes('--reset-password') ||
    process.env.FORCE_RESET_ADMIN_PASSWORD === 'true';

  console.log(`🔐 Bootstrapping production admin account (${email})...`);

  // 1. Ensure DEFAULT StoreConfig exists on a brand-new database (never overwrites existing config)
  await prisma.storeConfig.upsert({
    where: { key: 'DEFAULT' },
    update: {},
    create: {
      key: 'DEFAULT',
      customerOrderingEnabled: true,
      contactPhone: '0988888888',
    },
  });

  // 2. Create or verify SUPER_ADMIN user
  const existing = await prisma.user.findUnique({ where: { email } });

  if (!existing) {
    const passwordHash = await bcrypt.hash(rawPassword, 10);
    const created = await prisma.user.create({
      data: {
        email,
        fullName,
        passwordHash,
        role: 'SUPER_ADMIN',
        branchId: null,
        isActive: true,
        mustChangePassword: false,
      },
    });
    console.log(
      `✅ Created SUPER_ADMIN: ${created.email} (id: ${created.id})`,
    );
  } else if (forceResetPassword) {
    const passwordHash = await bcrypt.hash(rawPassword, 10);
    await prisma.user.update({
      where: { email },
      data: {
        passwordHash,
        role: 'SUPER_ADMIN',
        isActive: true,
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
      },
    });
    console.log(
      `✅ Reset password & ensured SUPER_ADMIN role for existing account: ${email}`,
    );
  } else {
    if (existing.role !== 'SUPER_ADMIN' || !existing.isActive) {
      await prisma.user.update({
        where: { email },
        data: {
          role: 'SUPER_ADMIN',
          isActive: true,
        },
      });
      console.log(
        `✅ Activated & promoted existing account to SUPER_ADMIN: ${email} (password unchanged)`,
      );
    } else {
      console.log(
        `ℹ️  SUPER_ADMIN ${email} already exists (password unchanged; pass --reset-password to overwrite).`,
      );
    }
  }
}

main()
  .catch((err) => {
    console.error('❌ Failed to seed admin account:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
