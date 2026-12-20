import User from '../models/User.js';
import { verifyAccessToken } from '../utils/tokens.js';

// Bearer-token auth: verifies the access token, then loads the account so
// deactivated users lose access immediately, not at token expiry.
export default async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');

    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (error) {
      const message =
        error.name === 'TokenExpiredError' ? 'Access token expired' : 'Invalid access token';
      return res.status(401).json({ success: false, message });
    }

    if (payload.type !== 'access') {
      return res.status(401).json({ success: false, message: 'Invalid access token' });
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    if (!user.isActive) {
      return res.status(401).json({ success: false, message: 'Account is inactive' });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}
