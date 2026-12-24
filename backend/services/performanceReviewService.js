const mongoose = require('mongoose');
const Service = require('../models/Service');
const EmpFRN = require('../models/EmpFRN');
const EmpOBPending = require('../models/EmpOBPending');
const UnderRepair = require('../models/UnderRepair');
const EstimationPending = require('../models/EstimationPending');
const CompletedFRN = require('../models/CompletedFRN');
const SCCompletedFRN = require('../models/SCCompletedFRN');
const Scrap = require('../models/Scrap');
const Employee = require('../models/Employee');
const Division = require('../models/Division');
const EPrfOb = require('../models/EPrfOb');
const ScPrfOb = require('../models/ScPrfOb');
const Ecr = require('../models/Ecr');
const ACr = require('../models/ACr');
const FqcNonsaleable = require('../models/FqcNonsaleable');
const FqcNonSaleableFs = require('../models/FqcNonSaleableFs');
const EmpNonSaleable = require('../models/EmpNonSaleable');
const EmpSaleable = require('../models/EmpSaleable');
const Ans = require('../models/Ans');
const Bir = require('../models/Bir');
const ClosedBir = require('../models/ClosedBir');
const PtBir = require('../models/PtBir');
const PtClosedBir = require('../models/PtClosedBir');
const TrackerSubmission = require('../models/TrackerSubmission');
const User = require('../models/User');
const Ecall = require('../models/Ecall');
const Eclose = require('../models/Eclose');
const EmpDailyWork = require('../models/EmpDailyWork');
const { getNextKey } = require('../utils/geminiKeys');

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
const geminiBackoffByScope = new Map();
const GEMINI_BACKOFF_MS = 5 * 60 * 1000;

function normalizeText(value) {
  return String(value || '').trim();
}

function normalizeUpper(value) {
  return normalizeText(value).toUpperCase();
}

function safeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const DIVISION_ALIAS_GROUPS = [
  ['SCHILLER AG', 'SAG', 'SCHILLER-AG'],
  ['MONITORS', 'PATIENT MONITORS', 'PATIENT MONITOR'],
];

function canonicalDivisionKey(value) {
  const upper = normalizeUpper(value).replace(/\s+/g, ' ');
  if (!upper) return '';
  for (const group of DIVISION_ALIAS_GROUPS) {
    if (group.includes(upper)) return group[0];
  }
  return upper;
}

function divisionAliasList(value) {
  const upper = normalizeUpper(value).replace(/\s+/g, ' ');
  if (!upper) return [];
  for (const group of DIVISION_ALIAS_GROUPS) {
    if (group.includes(upper)) return group;
  }
  return [upper];
}

function divisionRegexList(value) {
  return divisionAliasList(value).map(alias => new RegExp('^\\s*' + safeRegex(alias) + '\\s*$', 'i'));
}

function divisionMatches(actual, expected) {
  const expectedKey = canonicalDivisionKey(expected);
  if (!expectedKey) return false;
  return canonicalDivisionKey(actual) === expectedKey;
}

function parseAnyDate(value, fallback = null) {
  if (!value && fallback) return parseAnyDate(fallback, null);
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;

  const text = String(value).trim();
  if (!text) return fallback ? parseAnyDate(fallback, null) : null;

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) return date;
  }

  const dmy = text.match(/^(\d{2})[-\/\.](\d{2})[-\/\.](\d{4})$/);
  if (dmy) {
    const date = new Date(`${dmy[3]}-${dmy[2]}-${dmy[1]}T00:00:00`);
    if (!Number.isNaN(date.getTime())) return date;
  }

  const general = new Date(text);
  if (!Number.isNaN(general.getTime())) return general;

  return fallback ? parseAnyDate(fallback, null) : null;
}

function monthParts(month) {
  const str = String(month || '').trim();
  const matchMonth = str.match(/^(\d{4})-(\d{2})$/);
  const matchQuarter = str.match(/^(\d{4})-Q([1-4])$/);
  const matchHalf = str.match(/^(\d{4})-H([1-2])$/);
  const matchAnnual = str.match(/^(\d{4})-A$/);
  const matchRange = str.match(/^(\d{4})-(\d{2}):(\d{4})-(\d{2})$/);
  const matchDateRange = str.match(/^(\d{4})-(\d{2})-(\d{2}):(\d{4})-(\d{2})-(\d{2})$/);

  let year, start, end, shortMonth, longMonth, label, periodKey;

  if (matchMonth) {
    year = Number(matchMonth[1]);
    const monthIndex = Number(matchMonth[2]);
    start = new Date(Date.UTC(year, monthIndex - 1, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
    shortMonth = start.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });
    longMonth = start.toLocaleString('en-IN', { month: 'long', timeZone: 'UTC' });
    label = `${shortMonth} ${year}`;
    periodKey = `${year}-${String(monthIndex).padStart(2, '0')}`;
  } else if (matchQuarter) {
    year = Number(matchQuarter[1]);
    const q = Number(matchQuarter[2]);
    start = new Date(Date.UTC(year, (q - 1) * 3, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(year, q * 3, 1, 0, 0, 0, 0));
    label = `Q${q} ${year}`;
    periodKey = `${year}-Q${q}`;
    shortMonth = `Q${q}`;
    longMonth = `Quarter ${q}`;
  } else if (matchHalf) {
    year = Number(matchHalf[1]);
    const h = Number(matchHalf[2]);
    start = new Date(Date.UTC(year, (h - 1) * 6, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(year, h * 6, 1, 0, 0, 0, 0));
    label = `H${h} ${year}`;
    periodKey = `${year}-H${h}`;
    shortMonth = `H${h}`;
    longMonth = `Half ${h}`;
  } else if (matchAnnual) {
    year = Number(matchAnnual[1]);
    start = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0, 0));
    label = `Year ${year}`;
    periodKey = `${year}-A`;
    shortMonth = `${year}`;
    longMonth = `${year}`;
  } else if (matchDateRange) {
    year = Number(matchDateRange[1]);
    const startYear = Number(matchDateRange[1]);
    const startMonth = Number(matchDateRange[2]);
    const startDay = Number(matchDateRange[3]);
    const endYear = Number(matchDateRange[4]);
    const endMonth = Number(matchDateRange[5]);
    const endDay = Number(matchDateRange[6]);
    
    start = new Date(Date.UTC(startYear, startMonth - 1, startDay, 0, 0, 0, 0));
    // The end date should be inclusive, so we add 1 day to the bound
    end = new Date(Date.UTC(endYear, endMonth - 1, endDay + 1, 0, 0, 0, 0));
    
    const startLabel = start.toLocaleDateString('en-IN', { timeZone: 'UTC' });
    const displayEnd = new Date(Date.UTC(endYear, endMonth - 1, endDay, 0, 0, 0, 0));
    const endLabel = displayEnd.toLocaleDateString('en-IN', { timeZone: 'UTC' });
    
    label = startLabel === endLabel ? startLabel : `${startLabel} - ${endLabel}`;
    periodKey = str;
    shortMonth = label;
    longMonth = label;
  } else if (matchRange) {
    year = Number(matchRange[1]);
    const startYear = Number(matchRange[1]);
    const startMonth = Number(matchRange[2]);
    const endYear = Number(matchRange[3]);
    const endMonth = Number(matchRange[4]);
    
    start = new Date(Date.UTC(startYear, startMonth - 1, 1, 0, 0, 0, 0));
    end = new Date(Date.UTC(endYear, endMonth, 1, 0, 0, 0, 0));
    
    const startLabel = start.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }) + ' ' + startYear;
    // We display end label as endMonth - 1, because the bound is the START of the NEXT month
    const displayEnd = new Date(Date.UTC(endYear, endMonth - 1, 1, 0, 0, 0, 0));
    const endLabel = displayEnd.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }) + ' ' + endYear;
    
    label = startLabel === endLabel ? startLabel : `${startLabel} - ${endLabel}`;
    periodKey = str;
    shortMonth = label;
    longMonth = label;
  } else {
    throw new Error('Month must be in YYYY-MM, YYYY-Qx, YYYY-Hx, YYYY-A, YYYY-MM:YYYY-MM, or YYYY-MM-DD:YYYY-MM-DD format.');
  }

  return {
    year,
    month: matchMonth ? Number(matchMonth[2]) : null,
    start,
    end,
    monthKey: periodKey,
    shortMonth,
    longMonth,
    label,
  };
}

function isDateInRange(date, start, end) {
  if (!date) return false;
  return date >= start && date < end;
}

function diffDays(startValue, endValue) {
  const start = parseAnyDate(startValue);
  const end = parseAnyDate(endValue);
  if (!start || !end) return null;
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 86400000));
}

function rate(withinTarget, total) {
  return total > 0 ? withinTarget / total : null;
}

function percent(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

function completionPercent(withinTarget, total) {
  return percent(total > 0 ? (withinTarget / total) * 100 : 0);
}

function normalizeDivisionName(record, divisionLookup = null) {
  const division = record?.division;
  if (division && typeof division === 'object') {
    if (division.name) return normalizeUpper(division.name);
    if (division._id && record.divisionName) return normalizeUpper(record.divisionName);
    if (division._id && divisionLookup) {
      const mapped = divisionLookup.get(String(division._id));
      if (mapped) return normalizeUpper(mapped);
    }
  }
  if (division && typeof division !== 'object' && divisionLookup) {
    const mapped = divisionLookup.get(String(division));
    if (mapped) return normalizeUpper(mapped);
  }
  return normalizeUpper(record?.divisionName || division || '');
}

function matchesEmployee(record, employeeName) {
  const wanted = normalizeUpper(employeeName);
  if (!wanted) return true;
  const fields = [
    record?.submittedBy,
    record?.scEng,
    record?.eng,
    record?.engineer,
    record?.raEng,
    record?.updatedBy,
    record?.closedBy,
  ].map(normalizeUpper);
  return fields.includes(wanted);
}

function isConsumable(record) {
  const haystack = [
    record?.typeAcc,
    record?.defType,
    record?.partNo,
    record?.defMod,
    record?.commWarrDetails,
  ].join(' ').toLowerCase();
  return haystack.includes('consum');
}

function terminalDateForService(service, related) {
  const serviceId = String(service?._id || '');
  const dates = [
    parseAnyDate(service?.completedAt),
    parseAnyDate(service?.updatedAt),
    parseAnyDate(related.completedByServiceId.get(serviceId)?.closedAt),
    parseAnyDate(related.completedByServiceId.get(serviceId)?.createdAt),
    parseAnyDate(related.scCompletedByServiceId.get(serviceId)?.createdAt),
    parseAnyDate(related.scrapByServiceId.get(serviceId)?.createdAt),
  ].filter(Boolean);
  if (!dates.length) return null;
  dates.sort((a, b) => a - b);
  return dates[0];
}

function terminalDateForUnderRepair(doc, related) {
  const serviceId = String(doc?.serviceId || '');
  const dates = [
    parseAnyDate(doc?.repBrd),
    parseAnyDate(doc?.updatedAt),
    parseAnyDate(related.completedByServiceId.get(serviceId)?.closedAt),
    parseAnyDate(related.completedByServiceId.get(serviceId)?.createdAt),
    parseAnyDate(related.scCompletedByServiceId.get(serviceId)?.createdAt),
    parseAnyDate(related.scrapByServiceId.get(serviceId)?.createdAt),
  ].filter(Boolean);
  if (!dates.length) return null;
  dates.sort((a, b) => a - b);
  return dates[0];
}

function targetNext(prevRate) {
  if (prevRate === null || prevRate === undefined) return 0.9;
  return Math.max(0.85, Math.min(1, Number(prevRate) + 0.05));
}

function makeActivityRow(label, total, withinTarget, prevRateValue = null, targetDays = null) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeWithin = Math.max(0, Math.min(safeTotal, Number(withinTarget) || 0));
  const outOfTarget = Math.max(0, safeTotal - safeWithin);
  return {
    label,
    total: safeTotal,
    withinTarget: safeWithin,
    outOfTarget,
    targetDays,
    currentRate: rate(safeWithin, safeTotal),
    withinPercent: completionPercent(safeWithin, safeTotal),
    outOfTargetPercent: completionPercent(outOfTarget, safeTotal),
    prevRate: prevRateValue,
    nextRate: targetNext(prevRateValue),
  };
}

function percentFromRate(rateValue) {
  return percent((Number(rateValue) || 0) * 100);
}

// Helper to count days in a month
function countDaysInMonth(year, month, dayOfWeek) {
  let d = new Date(year, month - 1, 1);
  let count = 0;
  while (d.getMonth() === month - 1) {
    if (d.getDay() === dayOfWeek) {
      count++;
    }
    d.setDate(d.getDate() + 1);
  }
  return count;
}

function countDatesInMonth(year, month, dates) {
  const lastDay = new Date(year, month, 0).getDate();
  return dates.filter(day => day >= 1 && day <= lastDay).length;
}

function localDateKey(date) {
  if (!date || Number.isNaN(date.getTime())) return '';
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function getNonSundayDates(monthInfo) {
  const days = [];
  const date = new Date(monthInfo.start);
  const end = new Date(monthInfo.end);
  while (date < end) {
    const isThirdSaturday = (date.getDay() === 6 && date.getDate() >= 15 && date.getDate() <= 21);
    if (date.getDay() !== 0 && !isThirdSaturday) days.push(localDateKey(date));
    date.setDate(date.getDate() + 1);
  }
  return days;
}

function dayKeyInMonth(value, monthInfo) {
  const date = parseAnyDate(value);
  if (!date) return '';
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (local < monthInfo.start || local >= monthInfo.end) return '';
  if (local.getDay() === 0) return '';
  if (local.getDay() === 6) {
    const day = local.getDate();
    if (day >= 15 && day <= 21) return '';
  }
  return localDateKey(local);
}

function employeeRegex(employee) {
  return new RegExp(`^${safeRegex(employee)}$`, 'i');
}

function normalizePerson(value) {
  return normalizeUpper(value).replace(/[^A-Z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function personMatches(value, employee) {
  const haystack = normalizePerson(value);
  const needle = normalizePerson(employee);
  if (!haystack || !needle) return false;
  return haystack === needle || haystack.includes(needle) || needle.includes(haystack);
}

function recordMatchesEmployeeEntry(record, employee, userIds = []) {
  const idSet = new Set(userIds.map(String).filter(Boolean));
  const createdBy = String(record?.createdBy || record?.userId || '');
  if (createdBy && idSet.has(createdBy)) return true;
  return [
    record?.submittedBy,
    record?.engineer,
    record?.scEng,
    record?.scEngg,
    record?.addedBy,
    record?.updatedBy,
    record?.closedBy,
  ].some((value) => personMatches(value, employee));
}

function makeSimpleEmployeeNarratives(employee, monthInfo, callDays, dailyWorkDays, workingDays) {
  const missingCallDays = Math.max(0, workingDays - callDays);
  const missingDailyWorkDays = Math.max(0, workingDays - dailyWorkDays);
  return {
    justification: `${employee} updated call entries on ${callDays} working days and daily work on ${dailyWorkDays} working days in ${monthInfo.label}.`,
    corrective: missingCallDays || missingDailyWorkDays
      ? `Complete call entry and daily work updates on every non-Sunday working day; currently ${missingCallDays} call-entry days and ${missingDailyWorkDays} daily-work days are missing.`
      : 'Maintain the same daily update discipline for every non-Sunday working day.',
    hod: callDays === workingDays && dailyWorkDays === workingDays
      ? 'Daily reporting discipline is complete for the selected month.'
      : 'Daily reporting requires follow-up for the missing non-Sunday working days.',
    source: 'manual',
  };
}

async function getSimpleEmployeePerformanceData({ monthInfo, employee, selectedDivision }) {
  const workingDayKeys = getNonSundayDates(monthInfo);
  const workingDaySet = new Set(workingDayKeys);
  const workingDays = workingDayKeys.length;
  const empRegex = employeeRegex(employee);
  const employeeToken = normalizeText(employee).split(/\s+/).filter(Boolean)[0] || employee;
  const empTokenRegex = new RegExp(safeRegex(employeeToken), 'i');
  const monthStartKey = localDateKey(monthInfo.start);
  const monthEndDate = new Date(monthInfo.end.getTime() - 86400000);
  const monthEndKey = localDateKey(monthEndDate);

  const matchedUsers = await User.find({
    $or: [
      { name: empRegex },
      { name: empTokenRegex },
      { email: empRegex },
      { email: empTokenRegex },
      { userId: empRegex },
      { userId: empTokenRegex },
    ],
  }).select('_id name email userId').lean();
  
  const matchedEmployees = await Employee.find({
    $or: [
      { name: empRegex },
      { name: empTokenRegex },
      { email: empRegex },
      { email: empTokenRegex },
      { employeeId: empRegex },
      { employeeId: empTokenRegex },
    ],
  }).select('_id name email employeeId').lean();

  const userIds = [
    ...matchedUsers.map((user) => String(user._id)),
    ...matchedEmployees.map((emp) => String(emp._id))
  ];

  const monthDateFilter = {
    $or: [
      { callDate: { $gte: monthStartKey, $lte: monthEndKey } },
      { entryDate: { $gte: monthStartKey, $lte: monthEndKey } },
      { closeDate: { $gte: monthStartKey, $lte: monthEndKey } },
      { createdAt: { $gte: monthInfo.start, $lt: monthInfo.end } },
    ],
  };

  const [openCallDocs, closedCallDocs, dailyWorkDocs, currentOpenCallReviews] = await Promise.all([
    Ecall.find({
      ...monthDateFilter,
    }).lean(),
    Eclose.find({
      ...monthDateFilter,
    }).lean(),
    EmpDailyWork.find({
      $or: [
        { date: { $gte: monthStartKey, $lte: monthEndKey } },
        { createdAt: { $gte: monthInfo.start, $lt: monthInfo.end } },
      ],
    }).lean(),
    TrackerSubmission.find({ employee: { $in: userIds }, ...(monthInfo.monthKey.includes(':') ? { reportDate: { $gte: monthStartKey, $lte: monthEndKey } } : { month: monthInfo.monthKey }), type: 'OpenCallReview' }).lean(),
  ]);

  const callEntryDays = new Set();
  for (const doc of [...openCallDocs, ...closedCallDocs]) {
    if (!recordMatchesEmployeeEntry(doc, employee, userIds)) continue;
    const key = dayKeyInMonth(doc.callDate || doc.entryDate || doc.closeDate || doc.createdAt, monthInfo);
    if (workingDaySet.has(key)) callEntryDays.add(key);
  }

  const dailyWorkDays = new Set();
  for (const doc of dailyWorkDocs) {
    if (!recordMatchesEmployeeEntry(doc, employee, userIds)) continue;
    const key = dayKeyInMonth(doc.date || doc.createdAt, monthInfo);
    if (workingDaySet.has(key)) dailyWorkDays.add(key);
  }

  const openCallReviewDays = new Set((currentOpenCallReviews || []).map(doc => doc.reportDate));

  const currentActivityRows = [
    makeActivityRow('Call entries updated', workingDays, callEntryDays.size, null, null),
    makeActivityRow('Daily work updated', workingDays, dailyWorkDays.size, null, null),
    makeActivityRow('Open Call Review', workingDays, openCallReviewDays.size, null, null),
  ];

  const previousMonthDate = new Date(Date.UTC(monthInfo.year, monthInfo.month - 2, 1));
  const previousMonth = `${previousMonthDate.getUTCFullYear()}-${String(previousMonthDate.getUTCMonth() + 1).padStart(2, '0')}`;
  const previousMonthInfo = monthParts(previousMonth);
  const previousWorkingDayKeys = getNonSundayDates(previousMonthInfo);
  const previousWorkingDaySet = new Set(previousWorkingDayKeys);
  const previousStartKey = localDateKey(previousMonthInfo.start);
  const previousEndDate = new Date(previousMonthInfo.end.getTime() - 86400000);
  const previousEndKey = localDateKey(previousEndDate);

  const previousMonthDateFilter = {
    $or: [
      { callDate: { $gte: previousStartKey, $lte: previousEndKey } },
      { entryDate: { $gte: previousStartKey, $lte: previousEndKey } },
      { closeDate: { $gte: previousStartKey, $lte: previousEndKey } },
      { createdAt: { $gte: previousMonthInfo.start, $lt: previousMonthInfo.end } },
    ],
  };

  const [previousOpenCallDocs, previousClosedCallDocs, previousDailyWorkDocs, previousOpenCallReviews] = await Promise.all([
    Ecall.find({
      ...previousMonthDateFilter,
    }).lean(),
    Eclose.find({
      ...previousMonthDateFilter,
    }).lean(),
    EmpDailyWork.find({
      $or: [
        { date: { $gte: previousStartKey, $lte: previousEndKey } },
        { createdAt: { $gte: previousMonthInfo.start, $lt: previousMonthInfo.end } },
      ],
    }).lean(),
    TrackerSubmission.find({ employee: { $in: userIds }, ...(previousMonthInfo.monthKey.includes(':') ? { reportDate: { $gte: previousStartKey, $lte: previousEndKey } } : { month: previousMonthInfo.monthKey }), type: 'OpenCallReview' }).lean(),
  ]);

  const previousCallDays = new Set();
  for (const doc of [...previousOpenCallDocs, ...previousClosedCallDocs]) {
    if (!recordMatchesEmployeeEntry(doc, employee, userIds)) continue;
    const key = dayKeyInMonth(doc.callDate || doc.entryDate || doc.closeDate || doc.createdAt, previousMonthInfo);
    if (previousWorkingDaySet.has(key)) previousCallDays.add(key);
  }

  const previousDailyWorkDays = new Set();
  for (const doc of previousDailyWorkDocs) {
    if (!recordMatchesEmployeeEntry(doc, employee, userIds)) continue;
    const key = dayKeyInMonth(doc.date || doc.createdAt, previousMonthInfo);
    if (previousWorkingDaySet.has(key)) previousDailyWorkDays.add(key);
  }

  const previousOpenCallReviewDays = new Set((previousOpenCallReviews || []).map(doc => doc.reportDate));

  currentActivityRows[0].prevRate = rate(previousCallDays.size, previousWorkingDayKeys.length);
  currentActivityRows[0].nextRate = targetNext(currentActivityRows[0].prevRate);
  currentActivityRows[1].prevRate = rate(previousDailyWorkDays.size, previousWorkingDayKeys.length);
  currentActivityRows[1].nextRate = targetNext(currentActivityRows[1].prevRate);
  currentActivityRows[2].prevRate = rate(previousOpenCallReviewDays.size, previousWorkingDayKeys.length);
  currentActivityRows[2].nextRate = targetNext(currentActivityRows[2].prevRate);

  const totalTracked = workingDays * currentActivityRows.length;
  const completedCount = callEntryDays.size + dailyWorkDays.size;
  const pendingCount = Math.max(0, totalTracked - completedCount);
  const baseSummary = {
    month: monthInfo.monthKey,
    monthLabel: monthInfo.label,
    scope: 'employee',
    division: selectedDivision,
    employee: normalizeText(employee),
    totalTracked,
    completedCount,
    pendingCount,
    completionRate: completionPercent(completedCount, totalTracked),
    criticalPendingCount: pendingCount,
    supplierPendingCount: 0,
    scrapDelayedCount: 0,
    serviceCount: [...openCallDocs, ...closedCallDocs].filter((doc) => recordMatchesEmployeeEntry(doc, employee, userIds)).length,
    underRepairCount: 0,
    estimationCount: 0,
    scrapCount: 0,
    workingDays,
    sundayExcluded: new Date(monthInfo.year, monthInfo.month, 0).getDate() - workingDays,
    callEntryDays: callEntryDays.size,
    dailyWorkDays: dailyWorkDays.size,
  };

  const compliance = makeAuxiliaryMetrics(baseSummary, currentActivityRows);
  compliance.weeklyCrm = currentActivityRows[0].withinPercent;
  compliance.pendingActivity = currentActivityRows[1].withinPercent;
  compliance.callReportToHod = baseSummary.completionRate;
  compliance.fiveSRate = baseSummary.completionRate;
  compliance.repairReport = baseSummary.completionRate;
  compliance.trackerSubmissions = {};

  return {
    scope: 'employee',
    month: monthInfo.monthKey,
    monthLabel: monthInfo.label,
    sheetName: monthInfo.shortMonth,
    division: selectedDivision,
    employee: normalizeText(employee),
    employeeDivision: selectedDivision,
    activityRows: currentActivityRows,
    row14: null,
    row15: null,
    compliance,
    narratives: makeSimpleEmployeeNarratives(normalizeText(employee), monthInfo, callEntryDays.size, dailyWorkDays.size, workingDays),
    summary: baseSummary,
    calculationMode: 'call_daily_work_non_sunday',
  };
}

function getFirstFridayDate(year, month) {
  let d = new Date(year, month - 1, 1);
  while (d.getDay() !== 5) {
    d.setDate(d.getDate() + 1);
  }
  return d.getDate();
}

function shiftSundayDates(year, month, dates) {
  return dates.map(dNum => {
    const d = new Date(year, month - 1, dNum);
    return d.getDay() === 0 ? dNum + 1 : dNum;
  });
}

function buildReportDefinitions(year, month) {
  return [
    { type: 'CRM', expectedPerEmployee: countDaysInMonth(year, month, 2) },
    { type: 'PendingActivity', expectedPerEmployee: countDaysInMonth(year, month, 1) },
    { type: 'NonSaleable', expectedPerEmployee: countDatesInMonth(year, month, shiftSundayDates(year, month, [2, 16])) },
    { type: 'SupplierWarranty', expectedPerEmployee: countDatesInMonth(year, month, shiftSundayDates(year, month, [3, 16])) },
    { type: 'CriticalPendingReport', expectedPerEmployee: countDatesInMonth(year, month, shiftSundayDates(year, month, [2])) },
    { type: 'PIRequest', expectedPerEmployee: countDatesInMonth(year, month, shiftSundayDates(year, month, [20])) },
    { type: 'RRReport', expectedPerEmployee: countDatesInMonth(year, month, [getFirstFridayDate(year, month)]) },
    { type: 'BuyBack', expectedPerEmployee: [4, 8, 12].includes(month) ? countDatesInMonth(year, month, shiftSundayDates(year, month, [15])) : 0 }
  ];
}

async function getRealTrackerMetrics(scope, divisionName, employeeName, monthInfo) {
  const effectiveMonth = monthInfo.month || (monthInfo.start.getUTCMonth() + 1);
  const reportDefs = buildReportDefinitions(monthInfo.year, effectiveMonth);
  
  let empCount = 0;
  let matchQuery = {};
  if (monthInfo.monthKey.includes(':')) {
    const monthStartKey = localDateKey(monthInfo.start);
    const monthEndKey = localDateKey(new Date(monthInfo.end.getTime() - 86400000));
    matchQuery.reportDate = { $gte: monthStartKey, $lte: monthEndKey };
  } else {
    matchQuery.month = monthInfo.monthKey;
  }

  if (scope === 'division') {
    const Employee = require('../models/Employee');
    const divRegexes = divisionRegexList(divisionName);
    const divFilter = divRegexes.length > 1 ? { $in: divRegexes } : divRegexes[0];
    empCount = await Employee.countDocuments({ role: 'employee', division: divFilter });
    matchQuery.division = divFilter;
  } else {
    empCount = 1;
    const Employee = require('../models/Employee');
    const empDoc = await Employee.findOne({ name: employeeName, role: 'employee' }).lean();
    if (empDoc) {
      const divRegexes = divisionRegexList(empDoc.division);
      matchQuery.division = divRegexes.length > 1 ? { $in: divRegexes } : divRegexes[0];
    } else {
      empCount = 0; // Employee not found
    }
  }

  const actuals = {
    CRM: 0, PendingActivity: 0, NonSaleable: 0,
    SupplierWarranty: 0, CriticalPendingReport: 0, PIRequest: 0, RRReport: 0, BuyBack: 0
  };

  const submissionsObj = {};
  if (scope === 'division' || empCount > 0) {
    const submissions = await TrackerSubmission.aggregate([
      { $match: matchQuery },
      { $group: { _id: { type: "$type", date: "$reportDate" }, count: { $sum: 1 } } }
    ]);
    
    // actuals just count total unique type+date per employee?? No, TrackerSubmission is per employee.
    // the previous aggregate grouped by just type. We can group by type and push dates!
    const allSubs = await TrackerSubmission.find(matchQuery).lean();
    for (const sub of allSubs) {
      if (actuals[sub.type] !== undefined) {
        actuals[sub.type]++;
      }
      if (!submissionsObj[sub.type]) submissionsObj[sub.type] = [];
      submissionsObj[sub.type].push({ date: sub.reportDate, emp: sub.employee.toString() });
    }
  }

  const result = { submissionsObj };
  for (const def of reportDefs) {
    const expected = def.expectedPerEmployee; // Tracker submissions are unique per division
    const actual = actuals[def.type];
    const pct = expected > 0 ? percent((actual / expected) * 100) : percent(0);
    result[def.type] = pct;
  }
  
  return result;
}

function makeAuxiliaryMetrics(base, activityRows = []) {
  const criticalCount = Number(base.criticalPendingCount || 0);
  const supplierPending = Number(base.supplierPendingCount || 0);
  const scrapDelayed = Number(base.scrapDelayedCount || 0);
  const rowsWithData = activityRows.filter((row) => Number(row?.total || 0) > 0);
  const averageRate = rowsWithData.length
    ? rowsWithData.reduce((sum, row) => sum + Number(row.currentRate || 0), 0) / rowsWithData.length
    : Number(base.completionRate || 0) / 100;
  const rowRate = (label) => {
    const match = activityRows.find((row) => row.label === label);
    return match ? percentFromRate(match.currentRate) : percentFromRate(averageRate);
  };
  const completionRateValue = percent(base.completionRate || 0);
  const criticalPendingRate = base.totalTracked > 0
    ? percent(((base.totalTracked - criticalCount) / base.totalTracked) * 100)
    : completionRateValue;

  return {
    weeklyCrm: completionRateValue,
    pendingActivity: percentFromRate(averageRate),
    nonSaleable: rowRate('Non-Saleable'),
    supplierWarranty: rowRate('Pending FRN'),
    supplierPendingReview: supplierPending > 0
      ? Math.max(0, rowRate('Pending FRN') - supplierPending * 5)
      : rowRate('Pending FRN'),
    criticalPending: criticalPendingRate,
    purchaseIndent: rowRate('Estimation'),
    quarterlyBuyback: Math.max(0, percentFromRate(averageRate) - scrapDelayed * 5),
    callReportToHod: completionRateValue,
    fiveSRate: percentFromRate(averageRate),
    repairReport: rowRate('Under Repair'),
  };
}

function fallbackNarratives(scopeLabel, base) {
  const pendingText = base.pendingCount
    ? `${base.pendingCount} records are still pending with ${base.criticalPendingCount} critical items needing closer follow-up.`
    : 'No open backlog is pending right now.';
  const justification = `${scopeLabel} closed ${base.completedCount} out of ${base.totalTracked} tracked cases this month, while ${pendingText}`;
  const corrective = base.criticalPendingCount > 0
    ? 'Prioritize critical open items first, tighten daily follow-up on delayed repairs and estimations, and review execution aging every morning with the team.'
    : 'Keep the current closure discipline, continue same-day updates, and maintain weekly review of estimation, under-repair, and external repair queues.';
  const hod = base.completionRate >= 85
    ? `${scopeLabel} shows strong performance this month with stable execution and a controlled pending queue.`
    : `${scopeLabel} needs focused action on delayed executions and follow-up closure discipline in the coming month.`;
  return { justification, corrective, hod };
}

function extractJson(text) {
  if (!text) return null;
  const fenced = text.match(/```json\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function buildAiNarratives(scopeLabel, base, activityRows) {
  const fallback = fallbackNarratives(scopeLabel, base);
  let apiKey = '';
  try { apiKey = getNextKey(); } catch (e) { /* no keys configured */ }
  if (!apiKey) return { ...fallback, source: 'fallback' };

  const cooldownUntil = geminiBackoffByScope.get(scopeLabel);
  if (cooldownUntil && cooldownUntil > Date.now()) {
    return { ...fallback, source: 'fallback' };
  }

  const prompt = [
    'You are preparing a monthly service performance review summary.',
    'Return JSON only with keys: justification, corrective, hod.',
    'Each value must be a concise professional sentence.',
    `Scope: ${scopeLabel}`,
    `Metrics: ${JSON.stringify(base)}`,
    `Activities: ${JSON.stringify(activityRows.map((row) => ({ label: row.label, total: row.total, withinTarget: row.withinTarget, currentRate: row.currentRate })))}`,
  ].join('\n');

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!response.ok) {
      if (response.status === 429) {
        geminiBackoffByScope.set(scopeLabel, Date.now() + GEMINI_BACKOFF_MS);
      }
      throw new Error(`Gemini HTTP ${response.status}`);
    }
    const payload = await response.json();
    const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part?.text || '').join('') || '';
    const parsed = extractJson(text);
    if (!parsed) return { ...fallback, source: 'fallback' };

    geminiBackoffByScope.delete(scopeLabel);

    return {
      justification: normalizeText(parsed.justification) || fallback.justification,
      corrective: normalizeText(parsed.corrective) || fallback.corrective,
      hod: normalizeText(parsed.hod) || fallback.hod,
      source: 'gemini',
    };
  } catch (error) {
    if (error.message !== 'Gemini HTTP 429') {
      console.warn(`Gemini monthly summary failed for ${scopeLabel}:`, error.message);
    }
    return { ...fallback, source: 'fallback' };
  }
}

async function getPerformanceReviewOptions() {
  const [divisions, employees] = await Promise.all([
    Division.find().sort({ name: 1 }).lean(),
    Employee.find({ isActive: { $ne: false } }).sort({ name: 1 }).lean(),
  ]);

  return {
    divisions: divisions.map((division) => ({
      id: String(division._id),
      name: division.name,
    })),
    employees: employees.map((employee) => ({
      id: String(employee._id),
      name: employee.name,
      employeeId: employee.employeeId || '',
      division: employee.division || '',
      divisions: employee.divisions || [],
    })),
  };
}


async function getAllEmployeesPerformanceData({ monthInfo, selectedDivision }) {
  const workingDayKeys = getNonSundayDates(monthInfo);
  const workingDaySet = new Set(workingDayKeys);
  const workingDays = workingDayKeys.length;
  const monthStartKey = localDateKey(monthInfo.start);
  const monthEndDate = new Date(monthInfo.end.getTime() - 86400000);
  const monthEndKey = localDateKey(monthEndDate);

  const User = require('../models/User');
  const Employee = require('../models/Employee');
  const Ecall = require('../models/Ecall');
  const Eclose = require('../models/Eclose');
  const EmpDailyWork = require('../models/EmpDailyWork');
  const TrackerSubmission = require('../models/TrackerSubmission');


  
    let filter = { 
      isActive: { $ne: false }, 
      role: { $in: ['employee', 'service_coordinator'] } 
    };
    if (selectedDivision) {
      filter.$or = [
        { division: selectedDivision },
        { divisions: selectedDivision },
        { division: new RegExp(selectedDivision, 'i') },
        { divisions: new RegExp(selectedDivision, 'i') }
      ];
    }
    let employees = await User.find(filter).select('_id name email employeeId division divisions').lean();

  
  
    let legacyFilter = { isActive: { $ne: false } };
    if (selectedDivision) {
      legacyFilter.$or = [
        { division: selectedDivision },
        { divisions: selectedDivision },
        { division: new RegExp(selectedDivision, 'i') },
        { divisions: new RegExp(selectedDivision, 'i') }
      ];
    }
    const legacyEmployees = await Employee.find(legacyFilter).select('_id name email employeeId division divisions').lean();

  const seenNames = new Set(employees.map(e => e.name.toLowerCase()));
  for (const le of legacyEmployees) {
      if (!seenNames.has(le.name.toLowerCase())) {
        employees.push(le);
        seenNames.add(le.name.toLowerCase());
      }
    }

    const excludedNames = ['raam', 'vassougui v', 'siva hari thilipan', 'gajenthiran k', 'pradap k', 'service coordinator'];
    employees = employees.filter(e => e && e.name && !excludedNames.includes(e.name.trim().toLowerCase()));


  const monthDateFilter = {
    $or: [
      { callDate: { $gte: monthStartKey, $lte: monthEndKey } },
      { entryDate: { $gte: monthStartKey, $lte: monthEndKey } },
      { closeDate: { $gte: monthStartKey, $lte: monthEndKey } },
      { createdAt: { $gte: monthInfo.start, $lt: monthInfo.end } },
    ],
  };

  const [openCallDocs, closedCallDocs, dailyWorkDocs, openCallReviews] = await Promise.all([
    Ecall.find(monthDateFilter).lean(),
    Eclose.find(monthDateFilter).lean(),
    EmpDailyWork.find({
      $or: [
        { date: { $gte: monthStartKey, $lte: monthEndKey } },
        { createdAt: { $gte: monthInfo.start, $lt: monthInfo.end } },
      ],
    }).lean(),
    TrackerSubmission.find({ ...(monthInfo.monthKey.includes(':') ? { reportDate: { $gte: monthStartKey, $lte: monthEndKey } } : { month: monthInfo.monthKey }), type: 'OpenCallReview' }).lean(),
  ]);

  const allCalls = [...openCallDocs, ...closedCallDocs];
  const results = [];
  
  for (const emp of employees) {
    const userIds = [String(emp._id)];
    
    const callDays = new Set();
    for (const doc of allCalls) {
      if (recordMatchesEmployeeEntry(doc, emp.name, userIds)) {
        const key = dayKeyInMonth(doc.callDate || doc.entryDate || doc.closeDate || doc.createdAt, monthInfo);
        if (workingDaySet.has(key)) callDays.add(key);
      }
    }

    const workDays = new Set();
    for (const doc of dailyWorkDocs) {
      if (recordMatchesEmployeeEntry(doc, emp.name, userIds)) {
        const key = dayKeyInMonth(doc.date || doc.createdAt, monthInfo);
        if (workingDaySet.has(key)) workDays.add(key);
      }
    }

    const reviewDays = new Set();
    for (const doc of openCallReviews) {
      if (String(doc.employee) === String(emp._id) || (doc.employeeName && String(doc.employeeName).toLowerCase() === String(emp.name).toLowerCase())) {
        if (workingDaySet.has(doc.reportDate)) reviewDays.add(doc.reportDate);
      }
    }
    
    const callScore = callDays.size;
    const workScore = workDays.size;
    const reviewScore = reviewDays.size;
    
    const totalTracked = workingDays * 3;
    const completedCount = callScore + workScore + reviewScore;
    const completionRate = totalTracked > 0 ? Math.round((completedCount / totalTracked) * 100) : 0;
    
    let remark = 'Very Poor';
      if (completionRate >= 91) remark = 'Outstanding';
      else if (completionRate >= 81) remark = 'Excellent';
      else if (completionRate >= 61) remark = 'Very Good';
      else if (completionRate >= 41) remark = 'Satisfactory';
      else if (completionRate >= 21) remark = 'Needs Improvement';
    
    results.push({
      employee: emp.name,
      workingDays,
      callScore,
      workScore,
      reviewScore,
      completionRate,
      remark
    });
  }
  
  return {
    month: monthInfo.label,
    workingDays,
    employees: results
  };
}

async function getPerformanceReviewData({ scope, month, division, employee }) {
  if (!['division', 'employee'].includes(scope)) {
    throw new Error('Scope must be either division or employee.');
  }
  if (scope === 'division' && !normalizeText(division)) {
    throw new Error('Division is required for division review.');
  }
  // Employee validation removed

  const monthInfo = monthParts(month);
  const options = await getPerformanceReviewOptions();
  const divisionLookup = new Map(
    (options.divisions || []).map((item) => [String(item.id), item.name])
  );
  const selectedEmployee = options.employees.find((item) => normalizeUpper(item.name) === normalizeUpper(employee));
  const selectedDivision = scope === 'division'
    ? normalizeText(division)
    : normalizeText(selectedEmployee?.division || division);

  if (scope === 'employee') {
    return await getAllEmployeesPerformanceData({ monthInfo, selectedDivision });
  }

  const divAliasRegexes = selectedDivision ? divisionRegexList(selectedDivision) : [];
  const divStringFilter = divAliasRegexes.length > 1 ? { $in: divAliasRegexes } : divAliasRegexes[0];
  const matchingDivObjectIds = (options.divisions || [])
    .filter((item) => divisionMatches(item.name, selectedDivision))
    .map((item) => item.id)
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  let serviceQuery = {};
  if (scope === 'division' && selectedDivision) {
    const serviceOrList = [
      ...(matchingDivObjectIds.length ? [{ division: { $in: matchingDivObjectIds } }] : []),
      ...(divStringFilter ? [{ divisionName: divStringFilter }, { division: divStringFilter }] : []),
    ];
    serviceQuery = serviceOrList.length === 1 ? serviceOrList[0] : (serviceOrList.length > 1 ? { $or: serviceOrList } : {});
  } else if (employee) {
    const empRegex = new RegExp(`^${safeRegex(employee)}$`, 'i');
    serviceQuery = {
      $or: [{ eng: empRegex }, { scEng: empRegex }, { custName: empRegex }, { customer: empRegex }]
    };
  }

  const services = await Service.find(serviceQuery).populate('division', 'name').lean();
  const baseServices = services.filter((record) => {
    const recordDate = parseAnyDate(record.entryDate, record.createdAt);
    if (!isDateInRange(recordDate, monthInfo.start, monthInfo.end)) return false;
    if (scope === 'division') return divisionMatches(normalizeDivisionName(record, divisionLookup), selectedDivision);
    return matchesEmployee(record, employee);
  });

  const serviceIds = services.map((record) => String(record._id));
  const baseServiceIds = baseServices.map((record) => String(record._id));
  const serviceById = new Map(services.map((record) => [String(record._id), record]));
  const relatedFilter = serviceIds.length ? { serviceId: { $in: serviceIds } } : { _id: null };

  let divQueryFilter = {};
  let stringDivQueryFilter = {};
  if (scope === 'division' && selectedDivision) {
    const stringOrList = divStringFilter ? [{ division: divStringFilter }, { divisionName: divStringFilter }, { region: divStringFilter }] : [];
    stringDivQueryFilter = stringOrList.length === 1 ? stringOrList[0] : (stringOrList.length > 1 ? { $or: stringOrList } : {});
    const divOrList = [
      ...(serviceIds.length ? [{ serviceId: { $in: serviceIds } }] : []),
      ...(matchingDivObjectIds.length ? [{ division: { $in: matchingDivObjectIds } }] : []),
      ...(divStringFilter ? [{ division: divStringFilter }, { divisionName: divStringFilter }, { region: divStringFilter }] : []),
    ];
    divQueryFilter = divOrList.length === 1 ? divOrList[0] : (divOrList.length > 1 ? { $or: divOrList } : {});
  }

  const empRegex = employee ? new RegExp(`^${safeRegex(employee)}$`, 'i') : null;
  const [
    empFrnDocs, empObPendingDocs, underRepairDocs, estimationDocs, completedDocs, scCompletedDocs, scrapDocs,
    eprfobDocs, scPrfObDocs, ecrDocs, acrDocs,
    fqcNonsaleableDocs, fqcNonSaleableFsDocs, empNonSaleableDocs, empSaleableDocs, ansDocs,
    birDocs, closedBirDocs, ptBirDocs, ptClosedBirDocs
  ] = await Promise.all([
    EmpFRN.find(scope === 'division' ? divQueryFilter : { $or: [{ submittedBy: empRegex }, { scEng: empRegex }, { eng: empRegex }, { raEng: empRegex }] }).populate('division', 'name').lean(),
    EmpOBPending.find(scope === 'division' ? divQueryFilter : { $or: [{ employeeName: empRegex }, { submittedBy: empRegex }, { scEng: empRegex }, { eng: empRegex }] }).lean(),
    UnderRepair.find(scope === 'division' ? divQueryFilter : { $or: [{ engineer: empRegex }, { scEng: empRegex }, { raEng: empRegex }] }).lean(),
    EstimationPending.find(scope === 'division' ? divQueryFilter : { $or: [{ submittedBy: empRegex }, { scEng: empRegex }, { eng: empRegex }] }).lean(),
    CompletedFRN.find(scope === 'division' ? divQueryFilter : { $or: [{ closedBy: empRegex }, { scEng: empRegex }, { eng: empRegex }, { raEng: empRegex }] }).lean(),
    SCCompletedFRN.find(relatedFilter).lean(),
    Scrap.find(scope === 'division' ? divQueryFilter : { $or: [{ addedBy: empRegex }, { scEng: empRegex }, { engineer: empRegex }] }).lean(),
    EPrfOb.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ eng: empRegex }, { scEng: empRegex }] }).lean(),
    ScPrfOb.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ eng: empRegex }, { scEng: empRegex }] }).lean(),
    Ecr.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ eng: empRegex }, { scEng: empRegex }] }).lean(),
    ACr.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ eng: empRegex }, { scEng: empRegex }] }).lean(),
    FqcNonsaleable.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ engineer: empRegex }, { scEngineer: empRegex }] }).lean(),
    FqcNonSaleableFs.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ engineer: empRegex }, { scEngineer: empRegex }] }).lean(),
    EmpNonSaleable.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ engineer: empRegex }, { scEngineer: empRegex }] }).lean(),
    EmpSaleable.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ engineer: empRegex }, { scEngineer: empRegex }] }).lean(),
    Ans.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ engineer: empRegex }, { scEngineer: empRegex }] }).lean(),
    Bir.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ scEngineer: empRegex }, { psEngineer: empRegex }] }).lean(),
    ClosedBir.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ scEngineer: empRegex }, { psEngineer: empRegex }] }).lean(),
    PtBir.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ scEngineer: empRegex }, { psEngineer: empRegex }] }).lean(),
    PtClosedBir.find(scope === 'division' ? stringDivQueryFilter : { $or: [{ scEngineer: empRegex }, { psEngineer: empRegex }] }).lean(),
  ]);

  const baseServiceIdSet = new Set(baseServiceIds);
  const recordInScope = (record) => {
    const serviceId = String(record?.serviceId || '');
    const linkedService = serviceId ? serviceById.get(serviceId) : null;
    if (scope === 'division') {
      if (linkedService && divisionMatches(normalizeDivisionName(linkedService, divisionLookup), selectedDivision)) return true;
      if (serviceId && baseServiceIdSet.has(serviceId)) return true;
      const recordDivision = normalizeDivisionName(record, divisionLookup);
      const fallbackDivision = normalizeUpper(record?.divisionName || record?.division || record?.region || '');
      return divisionMatches(recordDivision, selectedDivision) || divisionMatches(fallbackDivision, selectedDivision);
    }
    return matchesEmployee(record, employee) ||
      (linkedService && matchesEmployee(linkedService, employee)) ||
      normalizeUpper(record?.employeeName) === normalizeUpper(employee);
  };
  const inSelectedMonth = (record, dateFields = ['entryDate', 'createdAt']) => {
    const firstDate = dateFields.map((field) => parseAnyDate(record?.[field])).find(Boolean);
    const fallbackDate = parseAnyDate(record?.createdAt);
    return isDateInRange(firstDate || fallbackDate, monthInfo.start, monthInfo.end);
  };
  const firstDate = (...values) => values.map((value) => parseAnyDate(value)).find(Boolean) || null;
  const firstByServiceId = (records, serviceId) => records
    .filter((record) => String(record?.serviceId || '') === String(serviceId || ''))
    .sort((a, b) => (firstDate(a.closedAt, a.createdAt, a.updatedAt)?.getTime() || 0) - (firstDate(b.closedAt, b.createdAt, b.updatedAt)?.getTime() || 0))[0] || null;
  const firstByMatcher = (records, matcher, datePicker) => records
    .filter(matcher)
    .sort((a, b) => ((datePicker(a)?.getTime() || 0) - (datePicker(b)?.getTime() || 0)))[0] || null;

  const filteredUnderRepair = underRepairDocs.filter((record) => {
    const recordDate = parseAnyDate(record.entryDate, record.createdAt);
    if (!isDateInRange(recordDate, monthInfo.start, monthInfo.end)) return false;
    if (scope === 'division') {
      const matchingService = baseServices.find((service) => String(service._id) === String(record.serviceId));
      return !!matchingService;
    }
    return true;
  });

  const filteredEstimation = estimationDocs.filter((record) => {
    const recordDate = parseAnyDate(record.estUpdatedAt || record.estDate || record.createdAt, record.createdAt);
    if (!isDateInRange(recordDate, monthInfo.start, monthInfo.end)) return false;
    if (scope === 'division') {
      const matchingService = baseServices.find((service) => String(service._id) === String(record.serviceId));
      return !!matchingService;
    }
    return true;
  });

  const filteredScrap = scrapDocs.filter((record) => {
    const recordDate = parseAnyDate(record.entryDate, record.createdAt);
    if (!isDateInRange(recordDate, monthInfo.start, monthInfo.end)) return false;
    if (scope === 'division') {
      const serviceDivision = normalizeUpper(record.division || record.region || '');
      return divisionMatches(serviceDivision, selectedDivision);
    }
    return true;
  });

  const related = {
    completedByServiceId: new Map(completedDocs.map((doc) => [String(doc.serviceId || ''), doc])),
    scCompletedByServiceId: new Map(scCompletedDocs.map((doc) => [String(doc.serviceId || ''), doc])),
    scrapByServiceId: new Map(filteredScrap.map((doc) => [String(doc.serviceId || ''), doc])),
  };

  const joinedText = (record) => [
    record?.type,
    record?.typeWork,
    record?.typeReport,
    record?.reportType,
    record?.finalRemarks,
    record?.fieldRemarks,
    record?.techRemarks,
    record?.notes,
    record?.commWarrDetails,
  ].join(' ');
  const isBirRecord = (record) => /\bBIR\b/i.test(joinedText(record));
  const isWarrantyReexportRecord = (record) => /(RE[- ]?EXPORT|SUPPLIER WARR?ANTY|SUPPLIER WARRANTY|EXTERNAL REPAIR)/i.test(joinedText(record));
  const isSupplierWarrantyUnderRepair = (record) => /(SUPPLIER WARR?ANTY|SUPPLIER WARRANTY)/i.test(joinedText(record));

  const pendingFrnRows = empFrnDocs.filter((record) => inSelectedMonth(record, ['entryDate', 'createdAt']) && recordInScope(record));
  const obPendingRows = empObPendingDocs.filter((record) => inSelectedMonth(record, ['entryDate', 'createdAt']) && recordInScope(record));
  const underRepairRows = filteredUnderRepair.filter((record) => !isSupplierWarrantyUnderRepair(record));

  const buildMergedToSoItems = () => {
    const byKey = new Map();
    const eprfobById = new Map();
    const scById = new Map();
    const naturalKey = (doc) => {
      const ref = normalizeUpper(doc?.refNo);
      if (!ref) return '';
      return [
        canonicalDivisionKey(doc?.division),
        normalizeUpper(doc?.type),
        ref,
      ].join('|');
    };
    const ensureBucket = (key, doc) => {
      const nat = naturalKey(doc);
      if (nat && byKey.has('nat:' + nat)) return byKey.get('nat:' + nat);
      if (key && byKey.has(key)) return byKey.get(key);
      const bucket = { sc: null, emp: null, ecr: null, acr: null };
      if (key) byKey.set(key, bucket);
      if (nat) byKey.set('nat:' + nat, bucket);
      return bucket;
    };

    for (const sc of scPrfObDocs) {
      if (!['TO', 'SO'].includes(normalizeUpper(sc.type)) || !recordInScope(sc)) continue;
      const bucket = ensureBucket('sc:' + String(sc._id), sc);
      bucket.sc = sc;
      scById.set(String(sc._id), bucket);
    }
    for (const emp of eprfobDocs) {
      if (!['TO', 'SO'].includes(normalizeUpper(emp.type)) || !recordInScope(emp)) continue;
      const linkedBucket = emp.sourceScPrfObId ? scById.get(String(emp.sourceScPrfObId)) : null;
      const bucket = linkedBucket || ensureBucket('emp:' + String(emp._id), emp);
      bucket.emp = emp;
      eprfobById.set(String(emp._id), bucket);
    }
    for (const ecr of ecrDocs) {
      if (!['TO', 'SO'].includes(normalizeUpper(ecr.type)) || !recordInScope(ecr)) continue;
      const linkedBucket = ecr.sourceEPrfObId ? eprfobById.get(String(ecr.sourceEPrfObId)) : null;
      const bucket = linkedBucket || ensureBucket('ecr:' + String(ecr._id), ecr);
      bucket.ecr = ecr;
    }
    for (const acr of acrDocs) {
      if (!['TO', 'SO'].includes(normalizeUpper(acr.type)) || !recordInScope(acr)) continue;
      const bucket = ensureBucket('acr:' + String(acr._id), acr);
      if (!bucket.acr) bucket.acr = acr;
    }

    const uniqueBuckets = [...new Set(byKey.values())];
    return uniqueBuckets.map(({ sc, emp, ecr, acr }) => {
      const startDate = firstDate(
        sc?.entryDate, emp?.entryDate, ecr?.entryDate, acr?.entryDate,
        sc?.raisedDate, emp?.raisedDate, ecr?.raisedDate, acr?.raisedDate,
        sc?.createdAt, emp?.createdAt, ecr?.createdAt, acr?.createdAt
      );
      const empClosed = emp && ['CLOSED', 'COMPLETED'].includes(normalizeUpper(emp.status));
      const scClosed = sc && ['CLOSED', 'COMPLETED'].includes(normalizeUpper(sc.status));
      const isClosed = Boolean(ecr || acr || empClosed || scClosed);
      const endDate = isClosed ? firstDate(
        ecr?.executedDate, ecr?.sparesReceivedAtSvc, ecr?.receivedDate,
        acr?.executedDate, acr?.sparesReceivedAtSvc, acr?.receivedDate,
        empClosed ? emp.executedDate : null, empClosed ? emp.sparesReceivedAtSvc : null, empClosed ? emp.receivedDate : null,
        scClosed ? sc.executedDate : null, scClosed ? sc.sparesReceivedAtSvc : null, scClosed ? sc.receivedDate : null,
        ecr?.updatedAt, ecr?.createdAt, acr?.updatedAt, acr?.createdAt,
        empClosed ? emp.updatedAt : null, scClosed ? sc.updatedAt : null
      ) : null;
      return { startDate, endDate, isClosed };
    });
  };

  const buildMergedNonSaleableItems = () => {
    const byKey = new Map();
    const nsKey = (doc) => {
      const sn = normalizeUpper(doc?.modelSn);
      const model = normalizeUpper(doc?.model);
      if (sn) return 'sn:' + [canonicalDivisionKey(doc?.division), sn, model].join('|');
      return 'id:' + String(doc?._id || Math.random());
    };
    const ensureBucket = (doc) => {
      const key = nsKey(doc);
      if (!byKey.has(key)) byKey.set(key, { open: null, closed: null });
      return byKey.get(key);
    };
    for (const open of [...fqcNonsaleableDocs, ...empNonSaleableDocs, ...ansDocs]) {
      if (!recordInScope(open)) continue;
      const bucket = ensureBucket(open);
      if (!bucket.open) bucket.open = open;
    }
    for (const closed of [...fqcNonSaleableFsDocs, ...empSaleableDocs]) {
      if (!recordInScope(closed)) continue;
      const bucket = ensureBucket(closed);
      if (!bucket.closed) bucket.closed = closed;
    }
    return [...byKey.values()].map(({ open, closed }) => {
      const startDate = firstDate(
        open?.entryDate, open?.fqcInDate,
        closed?.entryDate, closed?.fqcInwardDate, closed?.fqcInDate,
        open?.createdAt, closed?.createdAt
      );
      const openClosed = open && ['CLOSED', 'COMPLETED'].includes(normalizeUpper(open.status));
      const isClosed = Boolean(closed || openClosed);
      const endDate = isClosed ? firstDate(
        closed?.entryDate, closed?.fqcInwardDate, closed?.repShipDate, closed?.shipDateFqc,
        closed?.shipFqcDate, closed?.updatedAt, closed?.createdAt,
        openClosed ? open.repShipDate : null, openClosed ? open.shipFqcDate : null, openClosed ? open.updatedAt : null
      ) : null;
      return { startDate, endDate, isClosed };
    });
  };

  const buildMergedBirItems = () => {
    const byKey = new Map();
    const birKey = (doc) => {
      const ref = normalizeUpper(doc?.birRef || doc?.birRefNo);
      if (ref) return 'ref:' + ref;
      const ser = normalizeUpper(doc?.serial);
      const model = normalizeUpper(doc?.model);
      if (ser || model) return 'sm:' + [canonicalDivisionKey(doc?.division), ser, model].join('|');
      return 'id:' + String(doc?._id || Math.random());
    };
    const ensureBucket = (doc) => {
      const key = birKey(doc);
      if (!byKey.has(key)) byKey.set(key, { open: null, closed: null });
      return byKey.get(key);
    };
    for (const open of [...birDocs, ...ptBirDocs]) {
      if (!recordInScope(open)) continue;
      const bucket = ensureBucket(open);
      if (!bucket.open) bucket.open = open;
    }
    for (const closed of [...closedBirDocs, ...ptClosedBirDocs]) {
      if (!recordInScope(closed)) continue;
      const bucket = ensureBucket(closed);
      if (!bucket.closed) bucket.closed = closed;
    }
    return [...byKey.values()].map(({ open, closed }) => {
      const startDate = firstDate(
        open?.unitInwardDate, open?.fqcInwardDate,
        closed?.unitInwardDate, closed?.fqcInwardDate,
        open?.createdAt, closed?.createdAt
      );
      const openClosed = open && ['APPROVED', 'CLOSED'].includes(normalizeUpper(open.status));
      const isClosed = Boolean(closed || openClosed);
      const endDate = isClosed ? firstDate(
        closed?.tsVerificationDate, closed?.approvedDate, closed?.updatedAt, closed?.createdAt,
        openClosed ? open.tsVerificationDate : null, openClosed ? open.approvedDate : null, openClosed ? open.updatedAt : null
      ) : null;
      return { startDate, endDate, isClosed };
    });
  };

  const mergedToSoItems = buildMergedToSoItems();
  const mergedNonSaleableItems = buildMergedNonSaleableItems();
  const mergedBirItems = buildMergedBirItems();

  const toSoRows = mergedToSoItems.filter((item) => isDateInRange(item.startDate, monthInfo.start, monthInfo.end));
  const nonSaleableRows = mergedNonSaleableItems.filter((item) => isDateInRange(item.startDate, monthInfo.start, monthInfo.end));
  const birListRows = mergedBirItems.filter((item) => isDateInRange(item.startDate, monthInfo.start, monthInfo.end));

  const countWithinTarget = (records, targetDays) => records.filter((record) => {
    const endDate = terminalDateForService(record, related);
    const startDate = parseAnyDate(record.rcvdDate || record.entryDate, record.createdAt);
    const days = diffDays(startDate, endDate);
    return days !== null && days <= targetDays;
  }).length;

  const countUnderRepairWithinTarget = (records, targetDays) => records.filter((record) => {
    const endDate = terminalDateForUnderRepair(record, related);
    const startDate = parseAnyDate(record.entryDate, record.createdAt);
    const days = diffDays(startDate, endDate);
    return days !== null && days <= targetDays;
  }).length;

  const countEstimationWithinTarget = (records) => records.filter((record) => {
    const startDate = parseAnyDate(record.entryDate, record.createdAt);
    const endDate = parseAnyDate(record.estUpdatedAt || record.estDate || record.createdAt, record.createdAt);
    const limit = /holter/i.test(String(record.model || '')) ? 5 : 3;
    const days = diffDays(startDate, endDate);
    return days !== null && days <= limit;
  }).length;

  const countScrapWithinTarget = (records, targetDays) => records.filter((record) => {
    const startDate = parseAnyDate(record.entryDate, record.createdAt);
    const endDate = parseAnyDate(record.updatedAt || record.createdAt, record.createdAt);
    const days = diffDays(startDate, endDate);
    return days !== null && days <= targetDays;
  }).length;

  const pendingFrnConRows = pendingFrnRows.filter(isConsumable);
  const pendingFrnNonConRows = pendingFrnRows.filter((record) => !isConsumable(record));

  const pendingFrnWithin = pendingFrnNonConRows.filter((record) => {
    const startDate = firstDate(record.entryDate, record.createdAt);
    const underRepairMatch = firstByServiceId(underRepairDocs, record.serviceId);
    const completedMatch = firstByServiceId(completedDocs, record.serviceId);
    const endDate = [
      firstDate(underRepairMatch?.createdAt, underRepairMatch?.updatedAt),
      firstDate(completedMatch?.closedAt, completedMatch?.createdAt),
    ].filter(Boolean).sort((a, b) => a - b)[0] || null;
    const days = diffDays(startDate, endDate);
    return days !== null && days <= 3;
  }).length;

  const pendingFrnConWithin = pendingFrnConRows.filter((record) => {
    const startDate = firstDate(record.entryDate, record.createdAt);
    const underRepairMatch = firstByServiceId(underRepairDocs, record.serviceId);
    const completedMatch = firstByServiceId(completedDocs, record.serviceId);
    const endDate = [
      firstDate(underRepairMatch?.createdAt, underRepairMatch?.updatedAt),
      firstDate(completedMatch?.closedAt, completedMatch?.createdAt),
    ].filter(Boolean).sort((a, b) => a - b)[0] || null;
    const days = diffDays(startDate, endDate);
    return days !== null && days <= 3;
  }).length;

  const soPendingRows = filteredEstimation;
  const soPendingWithin = soPendingRows.filter((record) => {
    const startDate = firstDate(record.estUpdatedAt, record.estDate, record.createdAt);
    const completedMatch = firstByServiceId(completedDocs, record.serviceId);
    const endDate = firstDate(completedMatch?.closedAt, completedMatch?.createdAt);
    const days = diffDays(startDate, endDate);
    return days !== null && days <= 3;
  }).length;

  const underRepairWithin = underRepairRows.filter((record) => {
    const startDate = firstDate(record.entryDate, record.createdAt);
    const completedMatch = firstByServiceId(completedDocs, record.serviceId);
    const endDate = firstDate(completedMatch?.closedAt, completedMatch?.createdAt);
    const days = diffDays(startDate, endDate);
    return days !== null && days <= 8;
  }).length;

  const estimationWithin = obPendingRows.filter((record) => {
    const startDate = firstDate(record.entryDate, record.createdAt);
    const estimationMatch = firstByServiceId(estimationDocs, record.serviceId);
    const endDate = firstDate(estimationMatch?.createdAt, estimationMatch?.submittedAt, estimationMatch?.obUpdatedAt);
    const days = diffDays(startDate, endDate);
    return days !== null && days <= 3;
  }).length;

  const toSoWithin = toSoRows.filter((item) => {
    const days = diffDays(item.startDate, item.endDate);
    return days !== null && days <= 3;
  }).length;

  const nonSaleableWithin = nonSaleableRows.filter((item) => {
    const days = diffDays(item.startDate, item.endDate);
    return days !== null && days <= 5;
  }).length;

  const birWithin = birListRows.filter((item) => {
    const days = diffDays(item.startDate, item.endDate);
    return days !== null && days <= 5;
  }).length;

  const currentActivityRows = [
    makeActivityRow('Pending frn', pendingFrnNonConRows.length, pendingFrnWithin, null, 3),
    makeActivityRow('pending FRN con', pendingFrnConRows.length, pendingFrnConWithin, null, 3),
    makeActivityRow('SO Pending', soPendingRows.length, soPendingWithin, null, 3),
    makeActivityRow('Under Repair', underRepairRows.length, underRepairWithin, null, 8),
    makeActivityRow('TO/SO', toSoRows.length, toSoWithin, null, 3),
    makeActivityRow('Non-Saleable', nonSaleableRows.length, nonSaleableWithin, null, 5),
    makeActivityRow('BIR list', birListRows.length, birWithin, null, 5),
    makeActivityRow('Estimation', obPendingRows.length, estimationWithin, null, 3),
  ];

  let row14 = null;
  let row15 = null;
  if (scope === 'employee') {
    const lateEntryDays = new Set();
    let sameDayCount = 0;
    const frnEligible = baseServices.filter((record) => normalizeText(record.frnNo || record.scReNo));
    for (const record of frnEligible) {
      const entry = parseAnyDate(record.entryDate, record.createdAt);
      const frn = parseAnyDate(record.frnDate, record.createdAt);
      if (entry && frn) {
        const sameDay = entry.toISOString().slice(0, 10) === frn.toISOString().slice(0, 10);
        if (sameDay) sameDayCount += 1;
        else lateEntryDays.add(entry.toISOString().slice(0, 10));
      }
    }
    const workingDays = Math.max(1, new Set(baseServices.map((record) => {
      const date = parseAnyDate(record.entryDate, record.createdAt);
      return date ? date.toISOString().slice(0, 10) : null;
    }).filter(Boolean)).size || 1);
    row14 = makeActivityRow('No of days calls not entered', workingDays, Math.max(0, workingDays - lateEntryDays.size));
    row15 = makeActivityRow('No of FRN entered on the same day', frnEligible.length, sameDayCount);
  }

  const baseMonthNum = monthInfo.month || (monthInfo.start.getUTCMonth() + 1);
  const previousMonthDate = new Date(Date.UTC(monthInfo.year, baseMonthNum - 2, 1));
  const previousMonth = `${previousMonthDate.getUTCFullYear()}-${String(previousMonthDate.getUTCMonth() + 1).padStart(2, '0')}`;
  const previousMonthInfo = monthParts(previousMonth);
  const previousServices = services.filter((record) => {
    const recordDate = parseAnyDate(record.entryDate, record.createdAt);
    if (!isDateInRange(recordDate, previousMonthInfo.start, previousMonthInfo.end)) return false;
    if (scope === 'division') return divisionMatches(normalizeDivisionName(record, divisionLookup), selectedDivision);
    return matchesEmployee(record, employee);
  });

  const previousUnderRepair = underRepairDocs.filter((record) => {
    const recordDate = parseAnyDate(record.entryDate, record.createdAt);
    if (!isDateInRange(recordDate, previousMonthInfo.start, previousMonthInfo.end)) return false;
    if (scope === 'division') {
      const matchingService = previousServices.find((service) => String(service._id) === String(record.serviceId));
      return !!matchingService;
    }
    return true;
  });

  const previousEstimation = estimationDocs.filter((record) => {
    const recordDate = parseAnyDate(record.estUpdatedAt || record.estDate || record.createdAt, record.createdAt);
    if (!isDateInRange(recordDate, previousMonthInfo.start, previousMonthInfo.end)) return false;
    if (scope === 'division') {
      const matchingService = previousServices.find((service) => String(service._id) === String(record.serviceId));
      return !!matchingService;
    }
    return true;
  });

  const previousScrap = scrapDocs.filter((record) => {
    const recordDate = parseAnyDate(record.entryDate, record.createdAt);
    if (!isDateInRange(recordDate, previousMonthInfo.start, previousMonthInfo.end)) return false;
    if (scope === 'division') {
      const serviceDivision = normalizeUpper(record.division || record.region || '');
      return divisionMatches(serviceDivision, selectedDivision);
    }
    return true;
  });

  const previousIwCamcStock = previousServices.filter((record) => ['IW', 'CAMC', 'STOCK'].includes(normalizeUpper(record.unitSts)));
  const previousPendingFrnCon = previousIwCamcStock.filter(isConsumable);
  const previousPendingFrnNonCon = previousIwCamcStock.filter((record) => !isConsumable(record));
  const previousBirRows = mergedBirItems.filter((item) => isDateInRange(item.startDate, previousMonthInfo.start, previousMonthInfo.end));

  // Previous month TO/SO rows (merged ScPrfOb + EPrfOb + Ecr + ACr in previous month scope)
  const previousToSoRows = mergedToSoItems.filter((item) => isDateInRange(item.startDate, previousMonthInfo.start, previousMonthInfo.end));

  // Previous month OB Pending (Estimation) rows scoped to previous month services
  const previousObPendingRows = empObPendingDocs.filter((record) => {
    const recordDate = parseAnyDate(record.entryDate || record.createdAt);
    return isDateInRange(recordDate, previousMonthInfo.start, previousMonthInfo.end) && recordInScope(record);
  });

  // Previous month Non-Saleable rows
  const previousNonSaleableRows = mergedNonSaleableItems.filter((item) => isDateInRange(item.startDate, previousMonthInfo.start, previousMonthInfo.end));

  const previousUnderRepairRows = previousUnderRepair.filter((record) => !isSupplierWarrantyUnderRepair(record));

  // Align exactly with currentActivityRows order:
  // [0] Pending frn, [1] pending FRN con, [2] SO Pending, [3] Under Repair,
  // [4] TO/SO, [5] Non-Saleable, [6] BIR list, [7] Estimation
  const previousRows = [
    previousPendingFrnNonCon,
    previousPendingFrnCon,
    previousEstimation,       // SO Pending uses estimation data
    previousUnderRepairRows,
    previousToSoRows,
    previousNonSaleableRows,
    previousBirRows,
    previousObPendingRows,
  ];

  const previousWithinCounters = [
    (rows) => countWithinTarget(rows, 3),            // [0] Pending frn
    (rows) => countWithinTarget(rows, 3),            // [1] pending FRN con
    (rows) => rows.filter((record) => {              // [2] SO Pending
      const startDate = firstDate(record.estUpdatedAt, record.estDate, record.createdAt);
      const completedMatch = firstByServiceId(completedDocs, record.serviceId);
      const endDate = firstDate(completedMatch?.closedAt, completedMatch?.createdAt);
      const days = diffDays(startDate, endDate);
      return days !== null && days <= 3;
    }).length,
    (rows) => countUnderRepairWithinTarget(rows, 8), // [3] Under Repair
    (rows) => rows.filter((item) => {                // [4] TO/SO
      const days = diffDays(item.startDate, item.endDate);
      return days !== null && days <= 3;
    }).length,
    (rows) => rows.filter((item) => {                // [5] Non-Saleable
      const days = diffDays(item.startDate, item.endDate);
      return days !== null && days <= 5;
    }).length,
    (rows) => rows.filter((item) => {                // [6] BIR list
      const days = diffDays(item.startDate, item.endDate);
      return days !== null && days <= 5;
    }).length,
    (rows) => rows.filter((record) => {              // [7] Estimation
      const startDate = firstDate(record.entryDate, record.createdAt);
      const estimationMatch = firstByServiceId(estimationDocs, record.serviceId);
      const endDate = firstDate(estimationMatch?.createdAt, estimationMatch?.submittedAt, estimationMatch?.obUpdatedAt);
      const days = diffDays(startDate, endDate);
      return days !== null && days <= 3;
    }).length,
  ];

  currentActivityRows.forEach((row, index) => {
    const previousSet = previousRows[index] || [];
    const counter = previousWithinCounters[index];
    const prevWithin = counter ? counter(previousSet) : 0;
    const total = previousSet.length;
    
    // User clarified: they want the actual completion rate (% Execution) of the previous month.
    row.prevRate = rate(prevWithin, total);
    row.nextRate = targetNext(row.prevRate);
  });
  if (row14 || row15) {
    const previousLateEntryDays = new Set();
    let previousSameDayCount = 0;
    const previousFrnEligible = previousServices.filter((record) => normalizeText(record.frnNo || record.scReNo));
    for (const record of previousFrnEligible) {
      const entry = parseAnyDate(record.entryDate, record.createdAt);
      const frn = parseAnyDate(record.frnDate, record.createdAt);
      if (entry && frn) {
        const sameDay = entry.toISOString().slice(0, 10) === frn.toISOString().slice(0, 10);
        if (sameDay) previousSameDayCount += 1;
        else previousLateEntryDays.add(entry.toISOString().slice(0, 10));
      }
    }
    const previousWorkingDays = Math.max(1, new Set(previousServices.map((record) => {
      const date = parseAnyDate(record.entryDate, record.createdAt);
      return date ? date.toISOString().slice(0, 10) : null;
    }).filter(Boolean)).size || 1);

    if (row14) {
      row14.prevRate = rate(Math.max(0, previousWorkingDays - previousLateEntryDays.size), previousWorkingDays);
      row14.nextRate = targetNext(row14.prevRate);
    }
    if (row15) {
      row15.prevRate = rate(previousSameDayCount, previousFrnEligible.length);
      row15.nextRate = targetNext(row15.prevRate);
    }
  }

  const totalTracked = currentActivityRows.reduce((sum, row) => sum + row.total, 0) + (row15?.total || 0);
  const completedCount = currentActivityRows.reduce((sum, row) => sum + row.withinTarget, 0) + (row15?.withinTarget || 0);
  const pendingCount = Math.max(0, totalTracked - completedCount);
  const criticalPendingCount = baseServices.filter((record) => {
    const date = parseAnyDate(record.entryDate, record.createdAt);
    return date && diffDays(date, new Date()) > 15 && normalizeText(record.status).toLowerCase() !== 'completed';
  }).length;

  const baseSummary = {
    month: monthInfo.monthKey,
    monthLabel: monthInfo.label,
    scope,
    division: selectedDivision,
    employee: normalizeText(employee),
    totalTracked,
    completedCount,
    pendingCount,
    completionRate: completionPercent(completedCount, totalTracked),
    criticalPendingCount,
    supplierPendingCount: 0,
    scrapDelayedCount: Math.max(0, filteredScrap.length - countScrapWithinTarget(filteredScrap, 30)),
    serviceCount: baseServices.length,
    underRepairCount: filteredUnderRepair.length,
    estimationCount: filteredEstimation.length,
    scrapCount: filteredScrap.length,
  };

  const actualEmployeeName = selectedEmployee ? selectedEmployee.name : employee;
  const realTrackers = await getRealTrackerMetrics(scope, selectedDivision, actualEmployeeName, monthInfo);
  const compliance = makeAuxiliaryMetrics(
    baseSummary,
    [...currentActivityRows, ...(row14 ? [row14] : []), ...(row15 ? [row15] : [])]
  );
  // Override fake compliance with real tracker percentages
  compliance.weeklyCrm = realTrackers.CRM;
  compliance.pendingActivity = realTrackers.PendingActivity;
  compliance.nonSaleable = realTrackers.NonSaleable;
  compliance.supplierWarranty = realTrackers.SupplierWarranty;
  compliance.criticalPending = realTrackers.CriticalPendingReport;
  compliance.purchaseIndent = realTrackers.PIRequest;
  compliance.rrReport = realTrackers.RRReport;
  compliance.buyBack = realTrackers.BuyBack;
  compliance.trackerSubmissions = realTrackers.submissionsObj;

  const narratives = {
    ...fallbackNarratives(
      scope === 'division'
        ? `${selectedDivision} division review`
        : `${normalizeText(employee)} individual review`,
      baseSummary
    ),
    source: 'manual',
  };

  return {
    scope,
    month: monthInfo.monthKey,
    monthLabel: monthInfo.label,
    sheetName: monthInfo.shortMonth,
    division: selectedDivision,
    employee: normalizeText(employee),
    employeeDivision: selectedEmployee?.division || selectedDivision,
    activityRows: currentActivityRows,
    row14,
    row15,
    compliance,
    narratives,
    summary: baseSummary,
  };
}



async function getCommercialPerformanceData({ month }) {
  const monthInfo = monthParts(month);
  
  const Service = require('../models/Service');
  const Ctodr = require('../models/Ctodr');
  const EmpFRN = require('../models/EmpFRN');
  const EstimationPending = require('../models/EstimationPending');
  const ScPrfOb = require('../models/ScPrfOb');
  const ScCsr = require('../models/ScCsr');
  const Cdr = require('../models/Cdr');

  const getDiff = (d1, d2) => {
    const date1 = parseAnyDate(d1);
    const date2 = parseAnyDate(d2);
    if (!date1 || !date2 || isNaN(date1.getTime()) || isNaN(date2.getTime())) return null;
    const utc1 = Date.UTC(date1.getFullYear(), date1.getMonth(), date1.getDate());
    const utc2 = Date.UTC(date2.getFullYear(), date2.getMonth(), date2.getDate());
    return (utc2 - utc1) / (1000 * 60 * 60 * 24);
  };

  const categorize = (diff) => {
    if (diff === null || isNaN(diff)) return null;
    if (diff < 1) return '< 1 day';
    if (diff <= 2) return '1 to 2 days';
    return '> 2 days';
  };

  const categorize15_30 = (diff) => {
    if (diff === null || isNaN(diff)) return null;
    if (diff < 15) return '< 15 days';
    if (diff <= 30) return '15 to 30 days';
    return '> 30 days';
  };

  // Ensure start and end cover the whole month
  const start = monthInfo.start;
  const end = monthInfo.end;

  const isDateInRange = (date, s, e) => {
    if (!date || isNaN(date.getTime())) return false;
    return date.getTime() >= s.getTime() && date.getTime() < e.getTime();
  };

  const Scrap = require('../models/Scrap');

  const [allServices, allTodrs, allScPrfObs, allEPrfObs, allEcrs, allScSrs, allCdrs, allScraps] = await Promise.all([
    Service.find({}, 'entryDate frnDate division divisionName createdAt').populate('division', 'name').lean(),
    Ctodr.find({}, 'toRaisedDate sparesReceivedDate entryDate sourceId division createdAt').lean(),
    ScPrfOb.find({}, 'entryDate sparesReceivedAtSvc raisedDate division type refNo createdAt').lean(),
    EPrfOb.find({}, 'entryDate sparesReceivedAtSvc raisedDate division type refNo sourceScPrfObId createdAt').lean(),
    Ecr.find({}, 'entryDate sparesReceivedAtSvc raisedDate executedDate division type refNo sourceEPrfObId createdAt').lean(),
    ScCsr.find({}, 'toRaisedDate sparesReceivedDate closeDate fromLocation toLocation division createdAt').lean(),
    Cdr.find({}, 'entryDate sparesReceivedDate sourceId division').lean(),
    Scrap.find({}, 'shipDateFromSc dcInvoiceDate awbDate division createdAt').lean(),
  ]);

  const services = allServices.filter(s => isDateInRange(parseAnyDate(s.entryDate, s.createdAt), start, end));
  
  const todrs = allTodrs.filter(t => {
    const raisedDate = parseAnyDate(t.toRaisedDate);
    const receivedDate = parseAnyDate(t.sparesReceivedDate);
    const entryDate = parseAnyDate(t.entryDate, t.createdAt);
    return raisedDate && receivedDate && isDateInRange(entryDate, start, end);
  });
  
  // Merge ScPrfOb + EPrfOb + Ecr so TO/SO entries closed via EPrfOb/Ecr or ScPrfOb are all captured without double counting
  const mergedComPrfMap = new Map();
  const comScIdMap = new Map();
  const comEmpIdMap = new Map();
  const comNatKey = (doc) => {
    const ref = normalizeUpper(doc?.refNo);
    if (!ref) return '';
    return [canonicalDivisionKey(doc?.division), normalizeUpper(doc?.type || 'TO'), ref].join('|');
  };
  for (const p of allScPrfObs) {
    const rec = { ...p };
    mergedComPrfMap.set('sc:' + String(p._id), rec);
    comScIdMap.set(String(p._id), rec);
    const nk = comNatKey(p);
    if (nk) mergedComPrfMap.set('nat:' + nk, rec);
  }
  for (const ep of allEPrfObs) {
    const nk = comNatKey(ep);
    let rec = (ep.sourceScPrfObId && comScIdMap.get(String(ep.sourceScPrfObId))) || (nk && mergedComPrfMap.get('nat:' + nk));
    if (rec) {
      if (!rec.sparesReceivedAtSvc && ep.sparesReceivedAtSvc) rec.sparesReceivedAtSvc = ep.sparesReceivedAtSvc;
      if (!rec.raisedDate && ep.raisedDate) rec.raisedDate = ep.raisedDate;
      if (!rec.entryDate && ep.entryDate) rec.entryDate = ep.entryDate;
    } else {
      rec = { ...ep };
      mergedComPrfMap.set('emp:' + String(ep._id), rec);
      if (nk) mergedComPrfMap.set('nat:' + nk, rec);
    }
    comEmpIdMap.set(String(ep._id), rec);
  }
  for (const ec of allEcrs) {
    const nk = comNatKey(ec);
    let rec = (ec.sourceEPrfObId && comEmpIdMap.get(String(ec.sourceEPrfObId))) || (nk && mergedComPrfMap.get('nat:' + nk));
    const receivedDateVal = ec.sparesReceivedAtSvc || ec.executedDate;
    if (rec) {
      if (!rec.sparesReceivedAtSvc && receivedDateVal) rec.sparesReceivedAtSvc = receivedDateVal;
      if (!rec.raisedDate && ec.raisedDate) rec.raisedDate = ec.raisedDate;
      if (!rec.entryDate && ec.entryDate) rec.entryDate = ec.entryDate;
    } else {
      rec = { ...ec, sparesReceivedAtSvc: receivedDateVal };
      mergedComPrfMap.set('ecr:' + String(ec._id), rec);
      if (nk) mergedComPrfMap.set('nat:' + nk, rec);
    }
  }
  const scPrfObs = [...new Set(mergedComPrfMap.values())].filter(p => isDateInRange(parseAnyDate(p.entryDate, p.createdAt), start, end));
  
  const scSrs = allScSrs.filter(s => {
    const raisedDate = parseAnyDate(s.toRaisedDate);
    const receivedDate = parseAnyDate(s.sparesReceivedDate);
    const closedDate = parseAnyDate(s.closeDate, s.createdAt);
    return raisedDate && receivedDate && isDateInRange(closedDate, start, end);
  });

  const cdrs = allCdrs.filter(c => {
    const reqDate = parseAnyDate(c.entryDate);
    const recDate = parseAnyDate(c.sparesReceivedDate);
    return reqDate && recDate && isDateInRange(reqDate, start, end);
  });

  const scraps = allScraps.filter(s => isDateInRange(parseAnyDate(s.shipDateFromSc), start, end));

  const divisionsMap = {};
  const ensureDivision = (div) => {
    const rawDiv = String(div || 'Unknown').trim().replace(/\s+/g, ' ').toUpperCase();
    const d = rawDiv === 'UNKNOWN' ? 'UNKNOWN' : (canonicalDivisionKey(rawDiv) || rawDiv);
    if (!divisionsMap[d]) {
      divisionsMap[d] = {
        'FRN ( Inward - SVC )': { '< 1 day': 0, '1 to 2 days': 0, '> 2 days': 0, total: 0 },
        'TO ( Raised - Received )': { '< 1 day': 0, '1 to 2 days': 0, '> 2 days': 0, total: 0 },
        'TO/SO ( Entry - Received )': { '< 1 day': 0, '1 to 2 days': 0, '> 2 days': 0, total: 0 },
        'SR ( Raised - Received )': { '< 1 day': 0, '1 to 2 days': 0, '> 2 days': 0, total: 0 },
        'DR ( Requested - Received )': { '< 1 day': 0, '1 to 2 days': 0, '> 2 days': 0, total: 0 },
        'Field TO/SO ( ER Raised - Entry )': { '< 1 day': 0, '1 to 2 days': 0, '> 2 days': 0, total: 0 },
        'Re-Export (Ship Date-DC Date)': { '< 1 day': 0, '1 to 2 days': 0, '> 2 days': 0, total: 0 },
        'Re-Export ( DC Date - AWB Date )': { '< 15 days': 0, '15 to 30 days': 0, '> 30 days': 0, total: 0 }
      };
    }
    return divisionsMap[d];
  };

  const toSourceIds = [...new Set([
    ...todrs.map(t => t.sourceId),
    ...cdrs.map(c => c.sourceId)
  ].filter(id => id && /^[0-9a-fA-F]{24}$/.test(String(id))).map(String))];
  const toSourceMap = new Map();
  if (toSourceIds.length) {
    const [empFrns, servicesRef, estimations] = await Promise.all([
      EmpFRN.find({ _id: { $in: toSourceIds } }, 'division divisionName').populate('division', 'name').lean(),
      Service.find({ _id: { $in: toSourceIds } }, 'division divisionName').populate('division', 'name').lean(),
      EstimationPending.find({ _id: { $in: toSourceIds } }, 'division divisionName').populate('division', 'name').lean(),
    ]);
    [...empFrns, ...servicesRef, ...estimations].forEach(doc => toSourceMap.set(String(doc._id), doc));
  }

  const divisionNameForTo = (row) => {
    if (row.division) return row.division;
    const source = row.sourceId ? toSourceMap.get(String(row.sourceId)) : null;
    if (!source) return 'Unknown';
    return source.division?.name || source.divisionName || source.division || 'Unknown';
  };

  for (const s of services) {
    const diff = getDiff(s.entryDate || s.createdAt, s.frnDate);
    const cat = categorize(diff);
    if (cat) {
      const divName = s.division?.name || s.divisionName || s.division || 'Unknown';
      if (!divName || String(divName).toUpperCase() === 'UNKNOWN') continue;
      const divData = ensureDivision(divName);
      divData['FRN ( Inward - SVC )'][cat]++;
      divData['FRN ( Inward - SVC )'].total++;
    }
  }

  for (const t of todrs) {
    const diff = getDiff(t.toRaisedDate, t.sparesReceivedDate);
    const cat = categorize(diff);
    if (cat) {
      const divData = ensureDivision(divisionNameForTo(t));
      divData['TO ( Raised - Received )'][cat]++;
      divData['TO ( Raised - Received )'].total++;
    }
  }

  for (const p of scPrfObs) {
    // 1. TO/SO ( Entry - Received )
    const endDate = p.sparesReceivedAtSvc;
    let diff = getDiff(p.entryDate, endDate);
    let cat = categorize(diff);
    if (cat) {
      const divData = ensureDivision(p.division);
      divData['TO/SO ( Entry - Received )'][cat]++;
      divData['TO/SO ( Entry - Received )'].total++;
    }
    
    // 2. Field TO/SO ( ER Raised - Entry )
    const diffRaised = getDiff(p.raisedDate, p.entryDate);
    const catRaised = categorize(diffRaised);
    if (catRaised) {
      const divData = ensureDivision(p.division);
      divData['Field TO/SO ( ER Raised - Entry )'][catRaised]++;
      divData['Field TO/SO ( ER Raised - Entry )'].total++;
    }
  }

  for (const s of scSrs) {
    const fromLoc = String(s.fromLocation || '').toLowerCase();
    const toLoc = String(s.toLocation || '').toLowerCase();
    if (fromLoc.includes('serv') && toLoc.includes('pdy')) {
      const diff = getDiff(s.toRaisedDate, s.sparesReceivedDate);
      const cat = categorize(diff);
      if (cat) {
        const divData = ensureDivision(s.division);
        divData['SR ( Raised - Received )'][cat]++;
        divData['SR ( Raised - Received )'].total++;
      }
    }
  }

  for (const c of cdrs) {
    const diff = getDiff(c.entryDate, c.sparesReceivedDate);
    const cat = categorize(diff);
    if (cat) {
      const divData = ensureDivision(divisionNameForTo(c));
      divData['DR ( Requested - Received )'][cat]++;
      divData['DR ( Requested - Received )'].total++;
    }
  }

  for (const s of scraps) {
    const diff1 = getDiff(s.dcInvoiceDate, s.shipDateFromSc);
    const cat1 = categorize(diff1);
    if (cat1) {
      const divName = s.division || 'Unknown';
      const divData = ensureDivision(divName);
      divData['Re-Export (Ship Date-DC Date)'][cat1]++;
      divData['Re-Export (Ship Date-DC Date)'].total++;
    }

    const diff2 = getDiff(s.dcInvoiceDate, s.awbDate);
    const cat2 = categorize15_30(diff2);
    if (cat2) {
      const divName = s.division || 'Unknown';
      const divData = ensureDivision(divName);
      divData['Re-Export ( DC Date - AWB Date )'][cat2]++;
      divData['Re-Export ( DC Date - AWB Date )'].total++;
    }
  }

  return divisionsMap;
}

async function getRepairTeamPerformanceData({ month }) {
  const monthInfo = monthParts(month);
  
  const RTFRN = require('../models/RTFRN');
  const RTOB = require('../models/RTOB');
  const RTUR = require('../models/rturModel');
  const RTRR = require('../models/Rtrr');
  const RTCRL = require('../models/rtcrlModel');
  const RTCRR = require('../models/Rtcrr');

  const getDiff = (d1, d2) => {
    const date1 = parseAnyDate(d1);
    const date2 = parseAnyDate(d2);
    if (!date1 || !date2 || isNaN(date1.getTime()) || isNaN(date2.getTime())) return null;
    const utc1 = Date.UTC(date1.getFullYear(), date1.getMonth(), date1.getDate());
    const utc2 = Date.UTC(date2.getFullYear(), date2.getMonth(), date2.getDate());
    return (utc2 - utc1) / (1000 * 60 * 60 * 24);
  };

  const categorize = (diff) => {
    if (diff === null || isNaN(diff)) return null;
    if (diff < 1) return '< 1 day';
    if (diff <= 3) return '1 to 3 days';
    return '> 3 days';
  };

  const start = monthInfo.start;
  const end = monthInfo.end;
  const isDateInRange = (date, s, e) => {
    if (!date || isNaN(date.getTime())) return false;
    return date.getTime() >= s.getTime() && date.getTime() < e.getTime();
  };

  const [activeFrns, activeObs, activeUrs, activeRrs, closedCrls, closedRrs] = await Promise.all([
    RTFRN.find().lean(),
    RTOB.find().lean(),
    RTUR.find().lean(),
    RTRR.find().lean(),
    RTCRL.find().lean(),
    RTCRR.find().lean()
  ]);

  const divisionsMap = {};
  const ensureDivision = (div) => {
    const d = 'All Divisions';
    if (!divisionsMap[d]) {
      divisionsMap[d] = {
        'Pending FRN': { '< 1 day': 0, '1 to 3 days': 0, '> 3 days': 0, total: 0, RP: 0 },
        'OB Pending': { '< 1 day': 0, '1 to 3 days': 0, '> 3 days': 0, total: 0, RP: 0 },
        'Under Repair': { '< 1 day': 0, '1 to 3 days': 0, '> 3 days': 0, total: 0, RP: 0 },
        'Re-Repair': { '< 1 day': 0, '1 to 3 days': 0, '> 3 days': 0, total: 0, RP: 0 }
      };
    }
    return divisionsMap[d];
  };

  const now = new Date();
  const isCurrentMonth = (monthInfo.year === now.getFullYear() && monthInfo.month === (now.getMonth() + 1));

  const processActive = (items, actKey, dateField) => {
    for (const item of items) {
      const divData = ensureDivision(item.division);
      // Increment RP for active items only if querying the current month
      if (isCurrentMonth) {
        divData[actKey].RP++;
      }
      
      const d = parseAnyDate(item[dateField], item.createdAt);
      if (isDateInRange(d, start, end)) {
        divData[actKey].total++;
      }
    }
  };

  processActive(activeFrns, 'Pending FRN', 'entryDate');
  processActive(activeObs, 'OB Pending', 'entryDate');
  processActive(activeUrs, 'Under Repair', 'entryDate');
  processActive(activeRrs, 'Re-Repair', 'revertedDate');

  const processClosed = (items, actKey, categoryCheck, entryField, closedField) => {
    for (const item of items) {
      if (categoryCheck && item.category !== categoryCheck) continue;
      const dEntry = parseAnyDate(item[entryField], item.createdAt);
      const dClosed = parseAnyDate(item[closedField], item.updatedAt || item.createdAt);
      const dCheck = dClosed || dEntry;
      if (isDateInRange(dCheck, start, end)) {
        const divData = ensureDivision(item.division);
        divData[actKey].total++;

        const diff = getDiff(dEntry, dClosed || new Date());
        const cat = categorize(diff);
        if (cat) {
          divData[actKey][cat]++;
        }
      }
    }
  };

  processClosed(closedCrls, 'Pending FRN', 'PFRN', 'entryDate', 'closedDate');
  processClosed(closedCrls, 'OB Pending', 'OB', 'entryDate', 'closedDate');
  processClosed(closedCrls, 'Under Repair', 'UR', 'entryDate', 'closedDate');
  
  for (const item of closedRrs) {
    const dEntry = parseAnyDate(item.revertedDate || item.entryDate, item.createdAt);
    const dClosed = parseAnyDate(item.reRepDate || item.closedDate, item.updatedAt || item.createdAt);
    const dCheck = dClosed || dEntry;
    if (isDateInRange(dCheck, start, end)) {
      const divData = ensureDivision(item.division);
      divData['Re-Repair'].total++;

      const diff = getDiff(dEntry, dClosed || new Date());
      const cat = categorize(diff);
      if (cat) {
        divData['Re-Repair'][cat]++;
      }
    }
  }

  return divisionsMap;
}


async function getProductTeamPerformanceData({ month }) {
  const monthInfo = monthParts(month);
  const start = monthInfo.start;
  const end = monthInfo.end;
  
  const User = require('../models/User');
  const PtCallRegister = require('../models/PtCallRegister');
  const PtClose = require('../models/PtClose');
  const PtDailyWork = require('../models/PtDailyWork');
  const Bir = require('../models/Bir');
  const PtBir = require('../models/PtBir');
  const PtClosedBir = require('../models/PtClosedBir');
  const Division = require('../models/Division');
  
  const getDiff = (d1, d2) => {
    const date1 = parseAnyDate(d1);
    const date2 = parseAnyDate(d2);
    if (!date1 || !date2 || isNaN(date1.getTime()) || isNaN(date2.getTime())) return null;
    const utc1 = Date.UTC(date1.getFullYear(), date1.getMonth(), date1.getDate());
    const utc2 = Date.UTC(date2.getFullYear(), date2.getMonth(), date2.getDate());
    return (utc2 - utc1) / (1000 * 60 * 60 * 24);
  };
  
  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  
  const workingDayKeys = getNonSundayDates(monthInfo);
  const workingDaySet = new Set(workingDayKeys);
  const workingDays = workingDayKeys.length;
  
  const monthStartKey = localDateKey(monthInfo.start);
  const monthEndDate = new Date(monthInfo.end.getTime() - 86400000);
  const monthEndKey = localDateKey(monthEndDate);
  
  // 1. Fetch Product Team Members
  const ptUsers = await User.find({ role: 'pt' }).lean();
  
  // 2. PT Employee Performance
  const employeesData = [];

  // Fetch all PT close entries in the date range
  const ptCloses = await PtClose.find({
    $or: [
      { callDate: { $gte: monthStartKey, $lte: monthEndKey } },
      { closeDate: { $gte: monthStartKey, $lte: monthEndKey } },
      { entryDate: { $gte: monthStartKey, $lte: monthEndKey } },
      { createdAt: { $gte: monthInfo.start, $lt: monthInfo.end } }
    ]
  }).lean();

  const ptDailyWorks = await PtDailyWork.find({
    $or: [
      { date: { $gte: monthStartKey, $lte: monthEndKey } },
      { createdAt: { $gte: monthInfo.start, $lt: monthInfo.end } }
    ]
  }).lean();

  for (const user of ptUsers) {
    const userId = String(user._id);

    // Count distinct working days where this PT user created a PtClose entry
    // Match by createdBy ObjectId OR string names
    const callDays = new Set();
    for (const doc of ptCloses) {
      const docUserId = String(doc.userId || doc.createdBy || '');
      const matchName = String(user.name || '').trim().toLowerCase();
      if (
        docUserId === userId ||
        (doc.submittedBy && String(doc.submittedBy).trim().toLowerCase() === matchName) ||
        (doc.engineer && String(doc.engineer).trim().toLowerCase() === matchName) ||
        (doc.scEngg && String(doc.scEngg).trim().toLowerCase() === matchName) ||
        (doc.scEng && String(doc.scEng).trim().toLowerCase() === matchName)
      ) {
        const dateVal = doc.entryDate || doc.closeDate || doc.callDate || doc.createdAt;
        const key = dayKeyInMonth(dateVal, monthInfo);
        if (workingDaySet.has(key)) callDays.add(key);
      }
    }

    // Count distinct working days where this PT user created a PtDailyWork entry
    // PtDailyWork uses 'userId' field (ObjectId) to track who created it
    const workDays = new Set();
    for (const doc of ptDailyWorks) {
      const docUserId = String(doc.userId || doc.createdBy || '');
      const matchName = String(user.name || '').trim().toLowerCase();
      if (
        docUserId === userId ||
        (doc.addedBy && String(doc.addedBy).trim().toLowerCase() === matchName)
      ) {
        const dateVal = doc.date || doc.createdAt;
        const key = dayKeyInMonth(dateVal, monthInfo);
        if (workingDaySet.has(key)) workDays.add(key);
      }
    }

    const callScore = callDays.size;
    const workScore = workDays.size;
    const totalTracked = workingDays * 2;
    const completedCount = callScore + workScore;
    const completionRate = totalTracked > 0 ? Math.round((completedCount / totalTracked) * 100) : 0;
    let remark = 'Very Poor';
    if (completionRate >= 91) remark = 'Outstanding';
    else if (completionRate >= 81) remark = 'Excellent';
    else if (completionRate >= 61) remark = 'Very Good';
    else if (completionRate >= 41) remark = 'Satisfactory';
    else if (completionRate >= 21) remark = 'Needs Improvement';

    employeesData.push({
      employee: user.name,
      workingDays,
      callScore,
      workScore,
      completionRate,
      remark
    });
  }
  
  // 3. BIR List Tracker
  const birData = [];
  
  const ClosedBir = require('../models/ClosedBir');
  const EBir = require('../models/EBir');
  const EClosedBir = require('../models/EClosedBir');

  const allPtBirs = await PtBir.find().lean();
  const allPtClosedBirs = await PtClosedBir.find().lean();

  const [allBirDocs, allClosedBirDocs, allEBirDocs, allEClosedBirDocs] = await Promise.all([
    Bir.find().select('birRef birRefNo status isDeleted').lean(),
    ClosedBir.find().select('birRef birRefNo status isDeleted').lean(),
    EBir.find().select('birRef birRefNo status isDeleted').lean(),
    EClosedBir.find().select('birRef birRefNo status isDeleted').lean(),
  ]);

  const activeMasterBirRefs = new Set();
  [...allBirDocs, ...allClosedBirDocs, ...allEBirDocs, ...allEClosedBirDocs].forEach(doc => {
    if (doc && !doc.isDeleted && String(doc.status || '').toLowerCase() !== 'deleted') {
      const ref = String(doc.birRef || doc.birRefNo || '').trim();
      if (ref) activeMasterBirRefs.add(ref);
    }
  });

  const isNotDeleted = (b) => {
    if (!b) return false;
    if (b.isDeleted || String(b.status || '').toLowerCase() === 'deleted') return false;
    const ref = String(b.birRef || b.birRefNo || '').trim();
    if (!ref) return false;
    if (activeMasterBirRefs.size > 0 && !activeMasterBirRefs.has(ref)) return false;
    return true;
  };

  const validPtClosedBirs = allPtClosedBirs.filter(isNotDeleted);
  const closedRefMap = new Map();
  validPtClosedBirs.forEach(b => {
    const ref = String(b.birRef || b.birRefNo || '').trim();
    const tsDate = parseAnyDate(b.tsVerificationDate);
    const dateToUse = tsDate || parseAnyDate(b.approvedDate, parseAnyDate(b.unitInwardDate, b.createdAt));
    if (isDateInRange(dateToUse, start, end)) {
      if (!closedRefMap.has(ref)) {
        closedRefMap.set(ref, b);
      }
    }
  });

  const validPtBirs = allPtBirs.filter(b => {
    if (!isNotDeleted(b)) return false;
    const ref = String(b.birRef || b.birRefNo || '').trim();
    if (closedRefMap.has(ref)) return false;
    return true;
  });

  const openRefMap = new Map();
  validPtBirs.forEach(b => {
    const ref = String(b.birRef || b.birRefNo || '').trim();
    const tsDate = parseAnyDate(b.tsVerificationDate);
    const dateToUse = tsDate || parseAnyDate(b.unitInwardDate, b.createdAt);
    if (isDateInRange(dateToUse, start, end)) {
      if (!openRefMap.has(ref)) {
        openRefMap.set(ref, b);
      }
    }
  });

  const ptcbirs = Array.from(closedRefMap.values());
  const ptbirs = Array.from(openRefMap.values());
  
  let withinTargetCount = 0;
  for (const doc of ptcbirs) {
    const tsDate = parseAnyDate(doc.tsVerificationDate);
    const startRefDate = parseAnyDate(doc.unitInwardDate, doc.createdAt);
    const diff = getDiff(startRefDate, tsDate || parseAnyDate(doc.approvedDate));
    if (diff === null || diff <= 7) {
      withinTargetCount++;
    }
  }
  
  const total = ptbirs.length + ptcbirs.length;
  const rate = total > 0 ? Math.round((withinTargetCount / total) * 100) : 0;
  let remark = 'Very Poor';
  if (rate >= 91) remark = 'Outstanding';
  else if (rate >= 81) remark = 'Excellent';
  else if (rate >= 61) remark = 'Very Good';
  else if (rate >= 41) remark = 'Satisfactory';
  else if (rate >= 21) remark = 'Needs Improvement';
  
  birData.push({
    division: 'All Divisions',
    total,
    completed: withinTargetCount,
    rate,
    remark
  });
  
  return {
    month: monthInfo.label,
    workingDays,
    employees: employeesData,
    birData
  };
}

module.exports = {
  getProductTeamPerformanceData,
  getCommercialPerformanceData,
  getRepairTeamPerformanceData,
  getPerformanceReviewOptions,
  getPerformanceReviewData,
};
