import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import User from '../models/User.js';
import Session from '../models/Session.js';
import {
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_MAX_AGE_MS,
  clearRefreshCookie,
  hashToken,
  newJti,
  setRefreshCookie,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/tokens.js';

const BCRYPT_ROUNDS = 12;
let dummyHashPromise;

// Same generic 401 whether the email exists or not, and bcrypt still runs on
// the unknown-email path so response timing does not reveal account existence.
async function burnBcryptTime() {
  if (!dummyHashPromise) dummyHashPromise = bcrypt.hash(crypto.randomUUID(), BCRYPT_ROUNDS);
  const hash = await dummyHashPromise;
  await bcrypt.compare('invalid-password', hash);
}

async function issueSession(user, res) {
  const refreshToken = signRefreshToken(user._id, newJti());
  await Session.create({
    user: user._id,
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_MAX_AGE_MS),
  });
  setRefreshCookie(res, refreshToken);
  return signAccessToken(user);
}

export async function register(req, res, next) {
  try {
    const { name, email, password } = req.body;

    if (await User.exists({ email })) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    let user;
    try {
      // Only schema fields are read from req.body; role/isVerified/isActive
      // always come from their defaults, never from the client.
      user = await User.create({ name, email, passwordHash });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ success: false, message: 'An account with this email already exists' });
      }
      throw error;
    }

    const accessToken = await issueSession(user, res);
    return res.status(201).json({ success: true, data: { user: user.toJSON(), accessToken } });
  } catch (error) {
    return next(error);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+passwordHash');

    let passwordMatches = false;
    if (user) {
      passwordMatches = await bcrypt.compare(password, user.passwordHash);
    } else {
      await burnBcryptTime();
    }

    if (!user || !passwordMatches || !user.isActive) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const accessToken = await issueSession(user, res);
    return res.status(200).json({ success: true, data: { user: user.toJSON(), accessToken } });
  } catch (error) {
    return next(error);
  }
}

export async function refresh(req, res, next) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    const expired = () => {
      clearRefreshCookie(res);
      return res.status(401).json({ success: false, message: 'Session expired. Please log in again' });
    };

    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      return expired();
    }
    if (payload.type !== 'refresh') return expired();

    const session = await Session.findOne({ tokenHash: hashToken(token) });
    if (!session) return expired();

    if (session.revokedAt) {
      // Reuse of an already-rotated token: assume theft and revoke everything.
      await Session.updateMany({ user: session.user, revokedAt: null }, { revokedAt: new Date() });
      return expired();
    }

    // Atomic rotation: concurrent refreshes with the same token -> exactly one wins.
    const rotated = await Session.updateOne(
      { _id: session._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    if (rotated.modifiedCount === 0) return expired();

    if (session.expiresAt.getTime() <= Date.now()) return expired();

    const user = await User.findById(session.user);
    if (!user || !user.isActive) {
      await Session.updateMany({ user: session.user, revokedAt: null }, { revokedAt: new Date() });
      return expired();
    }

    const accessToken = await issueSession(user, res);
    return res.status(200).json({ success: true, data: { user: user.toJSON(), accessToken } });
  } catch (error) {
    return next(error);
  }
}

export async function logout(req, res, next) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (token) {
      try {
        const payload = verifyRefreshToken(token);
        if (payload.type === 'refresh') {
          await Session.updateOne(
            { tokenHash: hashToken(token), revokedAt: null },
            { revokedAt: new Date() }
          );
        }
      } catch {
        // Invalid/expired cookie: nothing to revoke, clearing it below is enough.
      }
    }
    clearRefreshCookie(res);
    return res.status(200).json({ success: true, message: 'Logged out successfully' });
  } catch (error) {
    return next(error);
  }
}

export async function me(req, res) {
  // req.user is a Mongoose doc: toJSON transform strips passwordHash.
  return res.status(200).json({ success: true, data: { user: req.user } });
}

export async function updateMe(req, res, next) {
  try {
    const { name, bio, avatar } = req.body;
    const updates = {};
    if (name !== undefined) updates.name = name;
    if (bio !== undefined) updates.bio = bio;
    if (avatar !== undefined) updates.avatar = avatar;

    // Explicit field list: email, passwordHash, role and account status are unreachable.
    const user = await User.findByIdAndUpdate(req.user._id, { $set: updates }, {
      returnDocument: 'after',
      runValidators: true,
    });

    return res.status(200).json({ success: true, data: { user } });
  } catch (error) {
    return next(error);
  }
}
