const express = require('express');
const Csr = require('../models/Csr');
const ScSr = require('../models/ScSr');
const ScCsr = require('../models/ScCsr');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

function canUseSr(user) {
  const role = String(user?.role || '').toLowerCase();
  return ['employee', 'field_engineer', 'service_team', 'repair_team', 'service_coordinator', 'admin', 'superadmin', 'administrator', 'user'].includes(role);
}

function isPrivileged(user) {
  const role = String(user?.role || '').toLowerCase();
  return ['service_coordinator', 'admin', 'superadmin', 'administrator'].includes(role);
}

function getUserDivisions(user) {
  const values = user?.activeDivision
    ? [user.activeDivision]
    : (Array.isArray(user?.divisions) && user.divisions.length ? [...user.divisions] : [user?.division]);
  return [...new Set(values.map(v => String(v || '').trim()).filter(Boolean))];
}

router.use((req, res, next) => {
  if (!canUseSr(req.user)) {
    return res.status(403).json({ message: 'Not allowed to access CSR items.' });
  }
  next();
});

router.get('/', async (req, res) => {
  try {
    const { from, to, division } = req.query;
    const filter = {};
    if (from || to) {
      filter.closeDate = {};
      if (from) filter.closeDate.$gte = from;
      if (to) filter.closeDate.$lte = to;
    }
    if (division) filter.division = division;

    if (!isPrivileged(req.user)) {
      const userDivisions = getUserDivisions(req.user);
      if (!userDivisions.length) return res.json([]);
      if (division && !userDivisions.some(d => d.toLowerCase() === String(division).trim().toLowerCase())) {
        return res.json([]);
      }
      if (!division) filter.division = { $in: userDivisions };
    }

    const docs = await Csr.find(filter).sort({ closeDate: -1, createdAt: -1 }).lean();
    
    // Fetch related ScCsr/ScSr to fill in missing toNo, toRaisedDate, and sparesReceivedDate
    const needLookup = docs.filter(d => !d.toNo || !d.toRaisedDate || !d.sparesReceivedDate);
    const srRefs = needLookup.map(d => d.srRef).filter(Boolean);
    const girNos = needLookup.map(d => d.girNo).filter(Boolean);

    if (srRefs.length > 0 || girNos.length > 0) {
      const orConds = [];
      if (srRefs.length) orConds.push({ srRef: { $in: srRefs } });
      if (girNos.length) orConds.push({ girNo: { $in: girNos } });
      const query = orConds.length === 1 ? orConds[0] : { $or: orConds };
      const projection = 'srRef girNo partNo toNo toRaisedDate sparesReceivedDate';

      const [scsrs, scCsrs] = await Promise.all([
        ScSr.find(query, projection).lean(),
        ScCsr.find(query, projection).lean(),
      ]);

      const bySrRef = {};
      const byGirPart = {};
      const byGir = {};
      [...scsrs, ...scCsrs].forEach(item => {
        if (item.srRef) bySrRef[String(item.srRef)] = item;
        if (item.girNo && item.partNo) byGirPart[`${item.girNo}_${item.partNo}`] = item;
        if (item.girNo) byGir[item.girNo] = item;
      });

      for (const d of docs) {
        const related =
          (d.srRef && bySrRef[String(d.srRef)]) ||
          (d.girNo && d.partNo && byGirPart[`${d.girNo}_${d.partNo}`]) ||
          (d.girNo && byGir[d.girNo]);
        if (related) {
          if (!d.toNo && related.toNo) d.toNo = related.toNo;
          if (!d.toRaisedDate && related.toRaisedDate) d.toRaisedDate = related.toRaisedDate;
          if (!d.sparesReceivedDate && related.sparesReceivedDate) d.sparesReceivedDate = related.sparesReceivedDate;
        }
      }
    }

    docs.forEach(d => {
      const sparesDate = d.sparesReceivedDate || d.sparesRcdDate || null;
      d.sparesReceivedDate = sparesDate;
      d.sparesRcdDate = sparesDate;
    });

    res.json(docs);
  } catch (err) {
    console.error('[GET /api/csr]', err);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

module.exports = router;
