import { parseSkillsInput } from '../utils/studentValidation.js';

function parseJsonArray(val) {
  if (!val) return null;
  if (Array.isArray(val)) return val;
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Deterministic eligibility evaluator for a single student against company criteria.
 * Never treats missing data as satisfying a mandatory criterion.
 */
export function evaluateStudentEligibility(student, criteria) {
  const failedReasons = [];
  const missingReasons = [];
  const passedChecks = [];

  const eligibleDepartments = parseJsonArray(criteria.eligibleDepartments)?.map((d) =>
    String(d).trim().toUpperCase()
  );
  const requiredSkills = parseJsonArray(criteria.requiredSkills)?.map((s) =>
    String(s).trim()
  );

  // 1. Department check
  if (eligibleDepartments && eligibleDepartments.length > 0) {
    if (!student.department || !String(student.department).trim()) {
      missingReasons.push('Department is missing');
    } else {
      const dept = student.department.trim().toUpperCase();
      if (!eligibleDepartments.includes(dept)) {
        failedReasons.push(
          `Department ${dept} not in eligible list (${eligibleDepartments.join(', ')})`
        );
      } else {
        passedChecks.push(`Dept ${dept}`);
      }
    }
  }

  // 2. 10th percentage check
  if (criteria.minimumTenthPercentage !== null && criteria.minimumTenthPercentage !== undefined) {
    if (student.tenthPercentage === null || student.tenthPercentage === undefined) {
      missingReasons.push('10th percentage is missing');
    } else if (student.tenthPercentage < criteria.minimumTenthPercentage) {
      failedReasons.push(
        `10th percentage ${student.tenthPercentage}% is below minimum ${criteria.minimumTenthPercentage}%`
      );
    } else {
      passedChecks.push(`10th ${student.tenthPercentage}% (>= ${criteria.minimumTenthPercentage}%)`);
    }
  }

  // 3. 12th / Diploma percentage check
  const hasMinTwelfth =
    criteria.minimumTwelfthPercentage !== null && criteria.minimumTwelfthPercentage !== undefined;
  const hasMinDiploma =
    criteria.minimumDiplomaPercentage !== null && criteria.minimumDiplomaPercentage !== undefined;

  if (hasMinTwelfth && hasMinDiploma) {
    const hasStudentTwelfth =
      student.twelfthPercentage !== null && student.twelfthPercentage !== undefined;
    const hasStudentDiploma =
      student.diplomaPercentage !== null && student.diplomaPercentage !== undefined;

    if (!hasStudentTwelfth && !hasStudentDiploma) {
      missingReasons.push('Both 12th and Diploma percentages are missing');
    } else {
      const twelfthOk =
        hasStudentTwelfth && student.twelfthPercentage >= criteria.minimumTwelfthPercentage;
      const diplomaOk =
        hasStudentDiploma && student.diplomaPercentage >= criteria.minimumDiplomaPercentage;

      if (!twelfthOk && !diplomaOk) {
        if (hasStudentTwelfth) {
          failedReasons.push(
            `12th percentage ${student.twelfthPercentage}% is below minimum ${criteria.minimumTwelfthPercentage}%`
          );
        }
        if (hasStudentDiploma) {
          failedReasons.push(
            `Diploma percentage ${student.diplomaPercentage}% is below minimum ${criteria.minimumDiplomaPercentage}%`
          );
        }
      } else if (twelfthOk) {
        passedChecks.push(
          `12th ${student.twelfthPercentage}% (>= ${criteria.minimumTwelfthPercentage}%)`
        );
      } else {
        passedChecks.push(
          `Diploma ${student.diplomaPercentage}% (>= ${criteria.minimumDiplomaPercentage}%)`
        );
      }
    }
  } else if (hasMinTwelfth) {
    if (student.twelfthPercentage !== null && student.twelfthPercentage !== undefined) {
      if (student.twelfthPercentage < criteria.minimumTwelfthPercentage) {
        failedReasons.push(
          `12th percentage ${student.twelfthPercentage}% is below minimum ${criteria.minimumTwelfthPercentage}%`
        );
      } else {
        passedChecks.push(
          `12th ${student.twelfthPercentage}% (>= ${criteria.minimumTwelfthPercentage}%)`
        );
      }
    } else if (student.diplomaPercentage !== null && student.diplomaPercentage !== undefined) {
      missingReasons.push(
        `12th percentage is missing (student holds Diploma ${student.diplomaPercentage}%; requires manual verification)`
      );
    } else {
      missingReasons.push('12th percentage is missing');
    }
  } else if (hasMinDiploma) {
    if (student.diplomaPercentage === null || student.diplomaPercentage === undefined) {
      missingReasons.push('Diploma percentage is missing');
    } else if (student.diplomaPercentage < criteria.minimumDiplomaPercentage) {
      failedReasons.push(
        `Diploma percentage ${student.diplomaPercentage}% is below minimum ${criteria.minimumDiplomaPercentage}%`
      );
    } else {
      passedChecks.push(
        `Diploma ${student.diplomaPercentage}% (>= ${criteria.minimumDiplomaPercentage}%)`
      );
    }
  }

  // 4. CGPA check
  if (criteria.minimumCgpa !== null && criteria.minimumCgpa !== undefined) {
    if (student.cgpa === null || student.cgpa === undefined) {
      missingReasons.push('CGPA is missing');
    } else if (student.cgpa < criteria.minimumCgpa) {
      failedReasons.push(`CGPA ${student.cgpa} is below minimum ${criteria.minimumCgpa}`);
    } else {
      passedChecks.push(`CGPA ${student.cgpa} (>= ${criteria.minimumCgpa})`);
    }
  }

  // 5. Active arrears check
  if (criteria.allowActiveArrears === false) {
    if (student.activeArrears === null || student.activeArrears === undefined) {
      missingReasons.push('Active arrears count is missing');
    } else if (student.activeArrears > 0) {
      failedReasons.push(
        `Has ${student.activeArrears} active arrear(s); active arrears are not allowed`
      );
    } else {
      passedChecks.push('0 active arrears');
    }
  }

  // 6. Backlog history check
  if (criteria.maxBacklogHistory !== null && criteria.maxBacklogHistory !== undefined) {
    if (student.backlogHistory === null || student.backlogHistory === undefined) {
      missingReasons.push('Backlog history count is missing');
    } else if (student.backlogHistory > criteria.maxBacklogHistory) {
      failedReasons.push(
        `Backlog history (${student.backlogHistory}) exceeds maximum allowed (${criteria.maxBacklogHistory})`
      );
    } else {
      passedChecks.push(
        `Backlog history ${student.backlogHistory} (<= ${criteria.maxBacklogHistory})`
      );
    }
  }

  // 7. Required skills check (case-insensitive substring/exact match)
  if (requiredSkills && requiredSkills.length > 0) {
    const studentSkills = parseSkillsInput(student.skills).map((s) => s.toLowerCase());
    if (studentSkills.length === 0) {
      missingReasons.push('Student skills record is missing');
    } else {
      const missingSkills = requiredSkills.filter(
        (reqSkill) => !studentSkills.some((s) => s === reqSkill.toLowerCase())
      );
      if (missingSkills.length > 0) {
        failedReasons.push(`Missing required skill(s): ${missingSkills.join(', ')}`);
      } else {
        passedChecks.push(`Skills matched (${requiredSkills.join(', ')})`);
      }
    }
  }

  // Final deterministic classification
  let status = 'ELIGIBLE';
  let reasons = [];
  let explanation = '';

  if (failedReasons.length > 0) {
    status = 'INELIGIBLE';
    reasons = [...failedReasons, ...missingReasons];
    explanation = `Ineligible: ${reasons.join('; ')}.`;
  } else if (missingReasons.length > 0) {
    status = 'MANUAL_VERIFICATION';
    reasons = [...missingReasons];
    explanation = `Manual verification required: ${missingReasons.join('; ')}.`;
  } else {
    status = 'ELIGIBLE';
    reasons = passedChecks.length > 0 ? passedChecks : ['All specified company criteria satisfied'];
    explanation =
      passedChecks.length > 0
        ? `Eligible: ${passedChecks.join(', ')}.`
        : 'Eligible: No restrictive criteria specified.';
  }

  return {
    status,
    reasons,
    explanation,
  };
}
