import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { db, hashPassword, verifyPassword, generateResetCode, hashSecretToken } from '../db/store';
import { signAuthToken } from '../middleware/authMiddleware';
import { validateRegistration, isUniversityEmail } from '../../src/utils/validation';
import { IUserDocument } from '../db/schema';
import { User } from '../../src/types';
import { sendPasswordResetEmail } from '../services/emailService';

// Helper to format IUserDocument into client-safe User entity
export async function formatUserResponse(doc: IUserDocument): Promise<User> {
  const [univ, dept] = await Promise.all([
    db.findUniversityById(doc.universityId),
    db.findDepartmentById(doc.departmentId),
  ]);

  return {
    id: doc._id,
    name: doc.name,
    email: doc.email,
    role: doc.role,
    universityId: doc.universityId,
    universityName: univ?.name,
    universityShortName: univ?.shortName,
    departmentId: doc.departmentId,
    departmentName: dept?.name,
    phone: doc.phone,
    avatar: doc.avatar,
    bio: doc.bio,
    studentId: doc.studentId,
    designation: doc.designation,
    currentSemester: doc.currentSemester,
    isVerified: doc.isVerified,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function register(req: Request, res: Response): Promise<void> {
  try {
    const validation = validateRegistration(req.body);
    if (!validation.isValid) {
      res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: validation.errors,
      });
      return;
    }

    const {
      name,
      email,
      password,
      role,
      universityId,
      departmentId,
      phone,
      studentId,
      designation,
      currentSemester,
    } = req.body;

    const existingUser = await db.findUserByEmail(email);
    if (existingUser) {
      res.status(409).json({
        success: false,
        error: 'An account with this email address already exists. Please log in instead.',
      });
      return;
    }

    const [univ, dept] = await Promise.all([
      db.findUniversityById(universityId),
      db.findDepartmentById(departmentId),
    ]);

    if (!univ) {
      res.status(400).json({
        success: false,
        error: 'The selected university is not supported or not found.',
      });
      return;
    }

    if (!dept || dept.universityId !== universityId) {
      res.status(400).json({
        success: false,
        error: 'The selected department was not found for the chosen university.',
      });
      return;
    }

    if (!isUniversityEmail(email, univ.domain)) {
      res.status(400).json({
        success: false,
        error: `Registration for ${univ.shortName} requires an official university email ending with @${univ.domain}.`,
      });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const newUserId = `user-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const token = signAuthToken(newUserId, role);

    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
    const cleanStudentId = typeof studentId === 'string' ? studentId.trim() : undefined;
    const cleanDesignation = typeof designation === 'string' ? designation.trim() : undefined;
    const cleanSemester = typeof currentSemester === 'string' ? currentSemester.trim() : '';

    const newUserDoc: IUserDocument = {
      _id: newUserId,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      passwordHash: hash,
      salt,
      role,
      universityId,
      departmentId,
      phone: cleanPhone,
      avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(name.trim())}`,
      bio: role === 'student' ? `${dept.code} student at ${univ.shortName}.` : `${cleanDesignation || 'Faculty'} at ${univ.shortName}.`,
      studentId: role === 'student' ? cleanStudentId : undefined,
      designation: role === 'teacher' ? cleanDesignation : undefined,
      currentSemester: cleanSemester || (role === 'student' ? '1st Year, 1st Semester' : undefined),
      isVerified: false,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const createdUser = await db.createUser(newUserDoc);

    await db.createNotification({
      _id: `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      userId: newUserId,
      type: 'system',
      title: 'Welcome to UniMart!',
      message: `Welcome to the ${univ.shortName} community! Start buying, selling, and connecting on campus.`,
      isRead: false,
      createdAt: new Date().toISOString(),
    });

    const formattedUser = await formatUserResponse(createdUser);

    res.status(201).json({
      success: true,
      message: 'Account created successfully! Welcome to UniMart.',
      user: formattedUser,
      data: { user: formattedUser },
      token,
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({
      success: false,
      error: 'An unexpected error occurred during registration. Please try again.',
    });
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  try {
    const { email, password, rememberMe } = req.body;

    if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
      res.status(400).json({
        success: false,
        error: 'Email and password are required.',
      });
      return;
    }

    const user = await db.findUserByEmail(email);
    if (!user) {
      res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
      return;
    }

    const isValid = verifyPassword(password, user.passwordHash, user.salt);
    if (!isValid) {
      res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
      return;
    }

    if (user.status === 'suspended') {
      res.status(403).json({
        success: false,
        error: 'Your account has been suspended by an administrator.',
      });
      return;
    }

    const token = signAuthToken(user._id, user.role, Boolean(rememberMe));
    const formattedUser = await formatUserResponse(user);

    res.json({
      success: true,
      message: 'Logged in successfully.',
      user: formattedUser,
      token,
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      error: 'An unexpected error occurred during login.',
    });
  }
}

export async function getMe(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Not authenticated.' });
    return;
  }
  const formatted = await formatUserResponse(req.user);
  res.json({
    success: true,
    user: formatted,
    data: { user: formatted },
  });
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.json({ success: true, message: 'Logged out successfully.' });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string' || !email.trim()) {
      res.status(400).json({ success: false, error: 'Email address is required.' });
      return;
    }

    const user = await db.findUserByEmail(email);
    if (!user) {
      res.json({
        success: true,
        message: 'If this email is registered, a 6-digit password reset code has been sent.',
      });
      return;
    }

    const resetCode = generateResetCode();
    const tokenHash = hashSecretToken(resetCode);
    await db.updateUser(user._id, {
      resetPasswordToken: tokenHash,
      resetPasswordExpires: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    });

    const emailRes = await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      code: resetCode,
    });

    if (!emailRes.success && process.env.NODE_ENV === 'production') {
      res.status(502).json({
        success: false,
        error: 'Unable to dispatch password reset email right now. Please try again later.',
      });
      return;
    }

    res.json({
      success: true,
      message: 'If this email is registered, a 6-digit password reset code has been sent.',
    });
  } catch (err) {
    console.error('[Auth] forgotPassword error:', err);
    res.status(500).json({ success: false, error: 'Failed to process password reset request.' });
  }
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  try {
    const { email, token, newPassword } = req.body;

    if (!email || typeof email !== 'string' || !email.trim()) {
      res.status(400).json({ success: false, error: 'University email is required to verify your reset code.' });
      return;
    }

    if (!token || typeof token !== 'string' || !newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
      res.status(400).json({ success: false, error: 'Valid reset code and new password (min 6 chars) are required.' });
      return;
    }

    const cleanToken = token.trim();
    const user = await db.findUserByResetToken(hashSecretToken(cleanToken), email);

    if (!user || !user.resetPasswordExpires) {
      res.status(400).json({ success: false, error: 'Invalid or expired password reset code.' });
      return;
    }

    if (Date.now() > new Date(user.resetPasswordExpires).getTime()) {
      await db.updateUser(user._id, {
        resetPasswordToken: undefined,
        resetPasswordExpires: undefined,
      });
      res.status(400).json({ success: false, error: 'Password reset code has expired. Please request a new one.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    await db.updateUser(user._id, {
      passwordHash: hash,
      salt,
      resetPasswordToken: undefined,
      resetPasswordExpires: undefined,
    });

    res.json({ success: true, message: 'Password has been updated. You may now log in with your new credentials.' });
  } catch (err) {
    console.error('[Auth] resetPassword error:', err);
    res.status(500).json({ success: false, error: 'Failed to reset password.' });
  }
}
