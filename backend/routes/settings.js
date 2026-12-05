const router = require('express').Router();
const FeeStructure = require('../models/FeeStructure');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');

// GET all fee rules
router.get('/fees', protect, asyncHandler(async (req, res) => {
  const rules = await FeeStructure.find().sort({ class_level: 1, board: 1, subjects: 1 });
  res.json(rules);
}));

// UPDATE a fee rule
router.put('/fees/:id', protect, asyncHandler(async (req, res) => {
  const { monthly_fee } = req.body;
  const updated = await FeeStructure.findOneAndUpdate(
    { id: parseInt(req.params.id, 10) },
    { monthly_fee: Number(monthly_fee) },
    { new: true }
  );
  if (!updated) return res.status(404).json({ message: 'Fee rule not found' });
  res.json(updated);
}));

module.exports = router;
