const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const Admin = require('../models/Admin');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');

const signToken = (admin) =>
  jwt.sign(
    { id: admin.id, name: admin.name, email: admin.email },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );

router.post(
  '/login',
  [
    body('email').isEmail().withMessage('A valid email is required'),
    body('password').notEmpty().withMessage('Password is required')
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty())
      return res.status(400).json({ message: errors.array()[0].msg });

    const { email, password } = req.body;
    const admin = await Admin.findOne({ email: email.toLowerCase() });
    if (!admin)
      return res.status(401).json({ message: 'Invalid email or password' });

    const match = await bcrypt.compare(password, admin.password_hash);
    if (!match)
      return res.status(401).json({ message: 'Invalid email or password' });

    res.json({
      token: signToken(admin),
      admin: { id: admin.id, name: admin.name, email: admin.email }
    });
  })
);

router.get(
  '/me',
  protect,
  asyncHandler(async (req, res) => {
    const admin = await Admin.findOne({ id: req.admin.id });
    if (!admin) return res.status(404).json({ message: 'Admin not found' });
    res.json({ id: admin.id, name: admin.name, email: admin.email });
  })
);

module.exports = router;
