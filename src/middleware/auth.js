const jwt = require('jsonwebtoken');
const { query } = require('../config/db');

/**
 * Middleware to authenticate requests using Local JWT
 */
const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ 
      success: false, 
      message: 'No token provided' 
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Attach user info to request object
    // Assuming the token payload contains { id, email }
    req.user = decoded;
    next();
  } catch (err) {
    console.error('Auth Middleware Error:', err);
    return res.status(401).json({ 
      success: false, 
      message: 'Invalid or expired token' 
    });
  }
};

/**
 * Middleware to restrict access based on roles
 * @param {string[]} roles - Array of allowed roles
 */
const authorize = (roles = []) => {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ 
        success: false, 
        message: 'Unauthorized' 
      });
    }

    try {
      // Fetch user profile from the database to verify role
      const { rows } = await query(
        'SELECT role FROM users WHERE id = $1',
        [req.user.id]
      );

      const profile = rows[0];

      if (!profile) {
        return res.status(403).json({ 
          success: false, 
          message: 'Could not verify user role' 
        });
      }

      if (roles.length && !roles.includes(profile.role)) {
        return res.status(403).json({ 
          success: false, 
          message: 'Access denied: Insufficient permissions' 
        });
      }

      // Attach full profile info to user object if needed
      req.user.role = profile.role;
      
      next();
    } catch (err) {
      console.error('Authorize Middleware Error:', err);
      res.status(500).json({ 
        success: false, 
        message: 'Internal server error during authorization' 
      });
    }
  };
};

module.exports = { authenticate, authorize };
