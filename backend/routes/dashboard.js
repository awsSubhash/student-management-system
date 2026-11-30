const router = require('express').Router();
const Student = require('../models/Student');
const Course = require('../models/Course');
const Batch = require('../models/Batch');
const Enrolment = require('../models/Enrolment');
const Attendance = require('../models/Attendance');
const FeeInvoice = require('../models/FeeInvoice');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');

router.get('/stats', protect, asyncHandler(async (req, res) => {
  const today = new Date().toISOString().slice(0, 10);

  const [
    totalStudents, activeStudents, totalCourses, totalBatches,
    totalEnrolments, revenueAgg, todayAttendance,
    pendingFeesAgg,
    recentStudents, recentEnrolments
  ] = await Promise.all([
    Student.countDocuments(),
    Student.countDocuments({ status: 'Active' }),
    Course.countDocuments(),
    Batch.countDocuments(),
    Enrolment.countDocuments({ status: 'Active' }),
    Enrolment.aggregate([
      { $match: { status: 'Active' } },
      { $group: { _id: null, total: { $sum: '$final_amount' } } }
    ]),
    Attendance.countDocuments({ date: today }),
    FeeInvoice.aggregate([
      { $match: { status: { $in: ['Pending', 'Overdue'] } } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
    ]),
    Student.find().sort({ id: -1 }).limit(6),
    Enrolment.find().sort({ id: -1 }).limit(6)
      .populate('student').populate('course').populate('batch')
  ]);

  res.json({
    counts: {
      totalStudents, activeStudents, totalCourses, totalBatches,
      totalEnrolments,
      totalRevenue: revenueAgg[0]?.total || 0,
      todayAttendance,
      pendingFeesAmount: pendingFeesAgg[0]?.total || 0,
      pendingFeesCount: pendingFeesAgg[0]?.count || 0
    },
    recentStudents,
    recentEnrolments: recentEnrolments.map((e) => ({
      id: e.id,
      enrolment_code: e.enrolment_code,
      enrolment_date: e.enrolment_date,
      final_amount: e.final_amount,
      status: e.status,
      student_name: e.student?.name || null,
      student_code: e.student?.student_code || null,
      course_name: e.course?.name || null,
      batch_name: e.batch?.name || null
    }))
  });
}));

module.exports = router;
