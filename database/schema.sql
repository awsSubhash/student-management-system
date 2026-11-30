-- =========================================================
-- Student Management System — MySQL Schema
-- =========================================================
DROP DATABASE IF EXISTS student_management;
CREATE DATABASE student_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE student_management;

-- ---------- Admins ----------
CREATE TABLE admins (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100)  NOT NULL,
  email         VARCHAR(150)  NOT NULL UNIQUE,
  password_hash VARCHAR(255)  NOT NULL,
  created_at    TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------- Students ----------
CREATE TABLE students (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  student_code      VARCHAR(20)  NOT NULL UNIQUE,
  name              VARCHAR(150) NOT NULL,
  photo             VARCHAR(500) NULL,
  gender            ENUM('Male','Female','Other') NOT NULL,
  dob               DATE         NOT NULL,
  mobile            VARCHAR(20)  NOT NULL,
  email             VARCHAR(150) NOT NULL UNIQUE,
  address           VARCHAR(500) NULL,
  qualification     VARCHAR(150) NULL,
  registration_date DATE         NOT NULL,
  status            ENUM('Active','Inactive','Graduated') NOT NULL DEFAULT 'Active',
  created_at        TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_students_name  (name),
  INDEX idx_students_status(status)
) ENGINE=InnoDB;

-- ---------- Courses ----------
CREATE TABLE courses (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  course_code VARCHAR(30)  NOT NULL UNIQUE,
  name        VARCHAR(150) NOT NULL,
  description TEXT         NULL,
  duration    VARCHAR(50)  NOT NULL,
  fee         DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  status      ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  created_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------- Batches ----------
CREATE TABLE batches (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  batch_code   VARCHAR(30)  NOT NULL UNIQUE,
  name         VARCHAR(150) NOT NULL,
  course_id    INT          NOT NULL,
  start_date   DATE         NOT NULL,
  end_date     DATE         NOT NULL,
  start_time   TIME         NOT NULL,
  end_time     TIME         NOT NULL,
  max_students INT          NOT NULL DEFAULT 30,
  status       ENUM('Upcoming','Ongoing','Completed','Cancelled') NOT NULL DEFAULT 'Upcoming',
  created_at   TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_batch_course FOREIGN KEY (course_id)
    REFERENCES courses(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_batches_course (course_id),
  INDEX idx_batches_status (status)
) ENGINE=InnoDB;

-- ---------- Enrolments ----------
CREATE TABLE enrolments (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  enrolment_code VARCHAR(30) NOT NULL UNIQUE,
  student_id     INT NOT NULL,
  course_id      INT NOT NULL,
  batch_id       INT NOT NULL,
  enrolment_date DATE NOT NULL,
  course_fee     DECIMAL(10,2) NOT NULL,
  discount       DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  final_amount   DECIMAL(10,2) NOT NULL,
  status         ENUM('Active','Completed','Cancelled') NOT NULL DEFAULT 'Active',
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_enr_student FOREIGN KEY (student_id)
    REFERENCES students(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_enr_course FOREIGN KEY (course_id)
    REFERENCES courses(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_enr_batch FOREIGN KEY (batch_id)
    REFERENCES batches(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_enr_student (student_id),
  INDEX idx_enr_batch   (batch_id),
  INDEX idx_enr_status  (status)
) ENGINE=InnoDB;
