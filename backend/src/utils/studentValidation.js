/**
 * Validates a student record's completeness and academic bounds.
 * Returns normalized validationStatus ("VALID" | "INCOMPLETE" | "INVALID")
 * and an array of human-readable validationIssues.
 */
export function validateStudentRecord(student) {
  const issues = [];

  if (!student.registerNumber || !String(student.registerNumber).trim()) {
    issues.push('Missing register number');
  }
  if (!student.name || !String(student.name).trim()) {
    issues.push('Missing student name');
  }
  if (!student.email || !String(student.email).trim()) {
    issues.push('Missing email address');
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(student.email).trim())) {
    issues.push('Invalid email format');
  }

  if (!student.department || !String(student.department).trim()) {
    issues.push('Missing department');
  }

  const checkRange = (val, label, min, max) => {
    if (val === null || val === undefined || val === '') return false;
    const num = Number(val);
    if (Number.isNaN(num) || num < min || num > max) {
      issues.push(`${label} out of valid range (${min}-${max})`);
      return true;
    }
    return false;
  };

  let hasInvalidRange = false;
  if (student.tenthPercentage === null || student.tenthPercentage === undefined) {
    issues.push('Missing 10th percentage');
  } else {
    hasInvalidRange = checkRange(student.tenthPercentage, '10th percentage', 0, 100) || hasInvalidRange;
  }

  const hasTwelfth = student.twelfthPercentage !== null && student.twelfthPercentage !== undefined;
  const hasDiploma = student.diplomaPercentage !== null && student.diplomaPercentage !== undefined;

  if (!hasTwelfth && !hasDiploma) {
    issues.push('Missing 12th and Diploma percentage');
  } else {
    if (hasTwelfth) {
      hasInvalidRange = checkRange(student.twelfthPercentage, '12th percentage', 0, 100) || hasInvalidRange;
    }
    if (hasDiploma) {
      hasInvalidRange = checkRange(student.diplomaPercentage, 'Diploma percentage', 0, 100) || hasInvalidRange;
    }
  }

  if (student.cgpa === null || student.cgpa === undefined) {
    issues.push('Missing CGPA');
  } else {
    hasInvalidRange = checkRange(student.cgpa, 'CGPA', 0, 10) || hasInvalidRange;
  }

  if (student.activeArrears === null || student.activeArrears === undefined) {
    issues.push('Missing active arrears count');
  } else {
    const arr = Number(student.activeArrears);
    if (Number.isNaN(arr) || arr < 0 || !Number.isInteger(arr)) {
      issues.push('Invalid active arrears count');
      hasInvalidRange = true;
    }
  }

  if (student.backlogHistory !== null && student.backlogHistory !== undefined) {
    const bh = Number(student.backlogHistory);
    if (Number.isNaN(bh) || bh < 0 || !Number.isInteger(bh)) {
      issues.push('Invalid backlog history count');
      hasInvalidRange = true;
    }
  }

  let validationStatus = 'VALID';
  if (hasInvalidRange || issues.some((i) => i.startsWith('Invalid'))) {
    validationStatus = 'INVALID';
  } else if (issues.length > 0) {
    validationStatus = 'INCOMPLETE';
  }

  return {
    validationStatus,
    validationIssues: issues,
  };
}

export function normalizeDepartment(dept) {
  if (!dept || !String(dept).trim()) return null;
  return String(dept).trim().toUpperCase();
}

export function parseSkillsInput(skills) {
  if (!skills) return [];
  if (Array.isArray(skills)) {
    return skills.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof skills === 'string') {
    const trimmed = skills.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((s) => String(s).trim()).filter(Boolean);
        }
      } catch {
        // Fallback to comma split
      }
    }
    return trimmed.split(/[,;|]/).map((s) => s.trim()).filter(Boolean);
  }
  return [];
}
