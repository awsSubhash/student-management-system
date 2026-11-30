exports.notFound = (req, res) =>
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });

exports.errorHandler = (err, req, res, next) => {
  console.error('❌', err.message);

  // Duplicate key (email, student_code, course_code, batch_code, etc.)
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || 'field';
    // Friendly names
    const labels = {
      email: 'email', student_code: 'student code', course_code: 'course code',
      batch_code: 'batch code', enrolment_code: 'enrolment code', id: 'record'
    };
    return res.status(409).json({
      message: `A record with that ${labels[field] || field} already exists.`
    });
  }

  // Mongoose validation
  if (err.name === 'ValidationError') {
    const first = Object.values(err.errors)[0];
    return res.status(400).json({ message: first?.message || 'Validation failed' });
  }

  // Mongoose CastError (usually bad numeric ID)
  if (err.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid identifier format' });
  }

  // Multer file-size
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ message: 'Image too large. Max size is 2 MB.' });
  }

  res.status(err.status || 500).json({
    message: err.message || 'Internal server error'
  });
};
