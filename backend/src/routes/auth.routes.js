import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { loginSchema, registerOfficerSchema } from '../validators/schemas.js';
import { logAudit } from '../services/audit.service.js';

const router = express.Router();

function signToken(officer) {
  return jwt.sign(
    { sub: officer.id, email: officer.email, role: officer.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const officer = await prisma.placementOfficer.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (!officer) {
      throw new AppError('Invalid email or password.', 401);
    }

    const valid = await bcrypt.compare(password, officer.passwordHash);
    if (!valid) {
      throw new AppError('Invalid email or password.', 401);
    }

    const token = signToken(officer);

    await logAudit({
      officerId: officer.id,
      action: 'OFFICER_LOGIN',
      entityType: 'PlacementOfficer',
      entityId: officer.id,
      details: { email: officer.email },
    });

    res.json({
      token,
      officer: {
        id: officer.id,
        name: officer.name,
        email: officer.email,
        role: officer.role,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/register', requireAuth, async (req, res, next) => {
  try {
    const { name, email, password } = registerOfficerSchema.parse(req.body);
    const normalizedEmail = email.toLowerCase();

    const existing = await prisma.placementOfficer.findUnique({
      where: { email: normalizedEmail },
    });
    if (existing) {
      throw new AppError('An officer with this email already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const officer = await prisma.placementOfficer.create({
      data: {
        name,
        email: normalizedEmail,
        passwordHash,
        role: 'PLACEMENT_OFFICER',
      },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    });

    await logAudit({
      officerId: req.officer.id,
      action: 'OFFICER_CREATED',
      entityType: 'PlacementOfficer',
      entityId: officer.id,
      details: { email: officer.email },
    });

    res.status(201).json({ officer });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ officer: req.officer });
});

export default router;
