// routes/completedFrnRoutes.js
const router       = require('express').Router();
const mongoose     = require('mongoose');
const CompletedFRN = require('../models/CompletedFRN');
const { protect, adminOnly } = require('../middleware/authMiddleware');

// ── Helper: flexible date parser & pdays ─────────────────
function parseFlexibleDate(val) {
  if (!val) return null;
  if (val instanceof Date) return Number.isFinite(val.getTime()) ? val : null;
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (val > 25000 && val < 100000) {
      return new Date(Math.round((val - 25569) * 86400000));
    }
    const d = new Date(val);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  const s = String(val).trim();
  if (!s || s === '-' || /^n\/?a$/i.test(s)) return null;

  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const y = parseInt(m[1], 10), mo = parseInt(m[2], 10), da = parseInt(m[3], 10);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return new Date(Date.UTC(y, mo - 1, da));
    }
  }

  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s+.*)?$/);
  if (m) {
    let da = parseInt(m[1], 10);
    let mo = parseInt(m[2], 10);
    let y = parseInt(m[3], 10);
    if (y < 100) y += 2000;
    if (mo > 12 && da <= 12) { const tmp = da; da = mo; mo = tmp; }
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return new Date(Date.UTC(y, mo - 1, da));
    }
  }

  const parsed = new Date(s);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function toUtcDayMs(dt, useIstOffset = false) {
  if (!dt || !Number.isFinite(dt.getTime())) return null;
  if (!useIstOffset) {
    return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
  }
  const ist = new Date(dt.getTime() + 330 * 60000);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
}

function livePdays(doc, linkedSvc = null, linkedUr = null) {
  const raw = doc && doc.pdays;
  if (raw !== null && raw !== undefined && raw !== '') {
    const num = Number(raw);
    if (Number.isFinite(num)) return Math.trunc(num);
  }

  const startCandidates = [
    doc?.rcvdDate,
    doc?.entryDate,
    linkedSvc?.rcvdDate,
    linkedSvc?.entryDate,
    linkedUr?.entryDate,
    doc?.createdAt,
  ];
  let startDate = null;
  let startIsTimestamp = false;
  for (let i = 0; i < startCandidates.length; i++) {
    const c = startCandidates[i];
    const d = parseFlexibleDate(c);
    if (d) {
      startDate = d;
      startIsTimestamp = c instanceof Date || (typeof c === 'string' && c.includes('T'));
      break;
    }
  }
  if (!startDate) return 0;

  const endCandidates = [
    doc?.closedAt,
    doc?.shipDateComm,
    doc?.shipDateSC,
    doc?.repBrdDate,
    doc?.createdAt,
  ];
  let endDate = null;
  let endIsTimestamp = false;
  for (let i = 0; i < endCandidates.length; i++) {
    const c = endCandidates[i];
    const d = parseFlexibleDate(c);
    if (d) {
      endDate = d;
      endIsTimestamp = c instanceof Date || (typeof c === 'string' && c.includes('T'));
      break;
    }
  }
  if (!endDate) {
    endDate = new Date();
    endIsTimestamp = true;
  }

  const startDay = toUtcDayMs(startDate, startIsTimestamp);
  const endDay = toUtcDayMs(endDate, endIsTimestamp);
  if (startDay === null || endDay === null) return 0;
  return Math.max(0, Math.floor((endDay - startDay) / 86400000));
}

// ── Serialise to frontend shape ───────────────────────────
function toDTO(d) {
  return {
    _id:              d._id,
    serviceId:        d.serviceId        || '',
    frnId:            d.frnId            || null,
    scCompletedFrnId: d.scCompletedFrnId || null,
    entryDate:        d.entryDate        || '',
    scRno:            d.scRno            || '',
    scEng:            d.scEng            || '',
    frnNo:            d.frnNo            || '',
    region:           d.region           || '',
    branch:           d.branch           || d.region || '',
    eng:              d.eng              || d.engineer || d.engineerName || d.fieldEngineer || '',
    customer:         d.customer         || d.customerName || d.custName || '',
    model:            d.model            || '',
    unitSl:           d.unitSl           || d.unitSerialNo || '',
    unitStatus:       d.unitStatus       || '',
    partNo:           d.partNo           || d.partNumber || d.part_no || '',
    defMod:           d.defMod           || '',
    defGir:           d.defGir           || '',
    bscon:            d.bscon            || '',
    raEng:            d.raEng            || '',
    repBrdDate:       d.repBrdDate       || '',
    dcNo:             d.dcNo             || '',
    defUnitGir:       d.defUnitGir       || '',
    repGirSno:        d.repGirSno        || '',
    finalRemarks:     d.finalRemarks     || '',
    techRemarks:      d.techRemarks      || '',
    components:       d.components       || '',
    typeWork:         d.typeWork         || '',
    reportType:       d.reportType       || '',
    destination:      d.destination      || '',
    shipDateSC:       d.shipDateSC       || '',
    shipDateComm:     d.shipDateComm     || '',
    pdays:            livePdays(d),
    closedBy:         d.closedBy         || '',
    closedAt:         d.closedAt         || null,
    timestamp:        d.closedAt         || d.createdAt || null,
    createdAt:        d.createdAt,
  };
}

async function enrichCompletedFRN(docs) {
  if (!Array.isArray(docs) || !docs.length) return [];
  const Service = require('../models/Service');
  const UnderRepair = require('../models/UnderRepair');
  
  const dtos = docs.map(toDTO);
  const hasStoredPdays = d => d.pdays !== null && d.pdays !== undefined && d.pdays !== '' && Number.isFinite(Number(d.pdays));
  const missing = docs.filter((raw, idx) => {
    const d = dtos[idx];
    return (!d.eng && !d.engineer) || !d.customer || !d.partNo || !d.unitSl || !d.bscon || !raw.branch || (!raw.entryDate && !hasStoredPdays(raw));
  });
  if (!missing.length) return dtos;

  const rawServiceIds = missing.map(d => String(d.serviceId || '').trim()).filter(Boolean);
  const scRnos = [...new Set(missing.map(d => String(d.scRno || '').trim()).filter(Boolean))];
  const validObjectIds = [...new Set(rawServiceIds.filter(id => mongoose.Types.ObjectId.isValid(id)).map(id => new mongoose.Types.ObjectId(id)))];
  const stringServiceIds = [...new Set(rawServiceIds)];

  const serviceOr = [];
  if (validObjectIds.length) serviceOr.push({ _id: { $in: validObjectIds } });
  if (stringServiceIds.length) serviceOr.push({ serviceId: { $in: stringServiceIds } });
  if (scRnos.length) serviceOr.push({ scReNo: { $in: scRnos } });

  const urOr = [];
  if (stringServiceIds.length) urOr.push({ serviceId: { $in: stringServiceIds } });
  if (scRnos.length) urOr.push({ scRno: { $in: scRnos } });

  const [services, underRepairs] = await Promise.all([
    serviceOr.length ? Service.find({ $or: serviceOr }).select('_id serviceId scReNo eng engineer engineerName fieldEngineer custName customer customerName partNo partNumber unitSl bscon branch reg rcvdDate entryDate').lean().catch(() => []) : [],
    urOr.length ? UnderRepair.find({ $or: urOr }).select('serviceId scRno eng engineer custName customer partNo unitSl bscon branch reg entryDate').lean().catch(() => []) : []
  ]);

  const svcMap = new Map();
  (services || []).forEach(s => {
    svcMap.set(String(s._id), s);
    if (s.serviceId) svcMap.set(String(s.serviceId), s);
    if (s.scReNo) svcMap.set(String(s.scReNo), s);
  });
  const urMap = new Map();
  (underRepairs || []).forEach(u => {
    if (u.serviceId) urMap.set(String(u.serviceId), u);
    if (u.scRno) urMap.set(String(u.scRno), u);
  });

  return dtos.map((dto, idx) => {
    const rawDoc = docs[idx];
    const sId = String(dto.serviceId || '');
    const scNo = String(dto.scRno || '');
    const linkedSvc = (sId && svcMap.get(sId)) || (scNo && svcMap.get(scNo));
    const linkedUr = (sId && urMap.get(sId)) || (scNo && urMap.get(scNo));

    if (!dto.eng) {
      dto.eng = linkedUr?.eng || linkedUr?.engineer || linkedSvc?.eng || linkedSvc?.engineer || linkedSvc?.engineerName || linkedSvc?.fieldEngineer || '';
    }
    if (!dto.customer) {
      dto.customer = linkedUr?.custName || linkedUr?.customer || linkedSvc?.custName || linkedSvc?.customer || linkedSvc?.customerName || '';
    }
    if (!dto.partNo) {
      dto.partNo = linkedUr?.partNo || linkedSvc?.partNo || linkedSvc?.partNumber || '';
    }
    if (!dto.unitSl) {
      dto.unitSl = linkedUr?.unitSl || linkedSvc?.unitSl || '';
    }
    if (!dto.bscon) {
      dto.bscon = linkedUr?.bscon || linkedSvc?.bscon || '';
    }
    if (!rawDoc.branch) {
      dto.branch = linkedUr?.branch || linkedSvc?.branch || dto.branch || dto.region || '';
    }
    if (!dto.entryDate) {
      dto.entryDate = linkedUr?.entryDate || linkedSvc?.entryDate || '';
    }
    if (!hasStoredPdays(rawDoc)) {
      dto.pdays = livePdays(rawDoc, linkedSvc, linkedUr);
    }
    return dto;
  });
}

// ══════════════════════════════════════════════════════════
// EMPLOYEE ROUTES  →  mounted at /api/emp/completed-frn
// ══════════════════════════════════════════════════════════

// ── GET — records for the logged-in employee (read-only) ──
router.get('/', protect, async (req, res) => {
  try {
    let filter = {};
    if (req.user.role !== 'admin' && req.user.role !== 'superadmin') {
      const { getServiceIdsFilter } = require('../utils/visibility');
      filter = await getServiceIdsFilter(req.user);
    }

    const { region, unitStatus, typeWork, from, to, eng, search } = req.query;
    if (region)     filter.region     = region;
    if (unitStatus) filter.unitStatus = unitStatus;
    if (typeWork)   filter.typeWork   = new RegExp(typeWork, 'i');
    if (eng)        filter.$or        = [{ eng: new RegExp(eng, 'i') }, { raEng: new RegExp(eng, 'i') }];
    if (from || to) {
      filter.entryDate = {};
      if (from) filter.entryDate.$gte = from;
      if (to)   filter.entryDate.$lte = to;
    }
    if (search) {
      const sRe = new RegExp(String(search).trim(), 'i');
      filter.$or = [
        { scRno: sRe }, { frnNo: sRe }, { customer: sRe },
        { model: sRe }, { partNo: sRe }, { defMod: sRe }, { defGir: sRe }
      ];
    }

    const rawLimit = req.query.limit;
    const parsedLimit = rawLimit && String(rawLimit).toLowerCase() !== 'all' ? parseInt(rawLimit, 10) : 0;
    let queryExec = CompletedFRN.find(filter).sort({ createdAt: -1 });
    if (Number.isFinite(parsedLimit) && parsedLimit > 0) {
      queryExec = queryExec.limit(parsedLimit);
    }
    const docs = await queryExec.lean();
    const enriched = await enrichCompletedFRN(docs);
    res.json(enriched);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── GET single record ─────────────────────────────────────
router.get('/:id', protect, async (req, res) => {
  try {
    const doc = await CompletedFRN.findById(req.params.id).lean();
    if (!doc) return res.status(404).json({ message: 'Record not found.' });
    if (req.user.role !== 'admin' && req.user.role !== 'superadmin') {
      const { hasDivisionAccessToService } = require('../utils/visibility');
      const allowed = await hasDivisionAccessToService(req.user, doc.serviceId);
      if (!allowed) return res.status(403).json({ message: 'Access denied.' });
    }
    const enriched = await enrichCompletedFRN([doc]);
    res.json(enriched[0] || toDTO(doc));
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ══════════════════════════════════════════════════════════
// ADMIN ROUTES  →  mounted at /api/completed-frn
// ══════════════════════════════════════════════════════════

// ── GET all (Admin) ───────────────────────────────────────
router.get('/admin/all', protect, adminOnly, async (req, res) => {
  try {
    const { region, unitStatus, typeWork, from, to, eng, search } = req.query;
    const query = {};
    if (region)     query.region     = region;
    if (unitStatus) query.unitStatus = unitStatus;
    if (typeWork)   query.typeWork   = new RegExp(typeWork, 'i');
    if (eng)        query.$or        = [{ eng: new RegExp(eng, 'i') }, { raEng: new RegExp(eng, 'i') }];
    if (from || to) {
      query.entryDate = {};
      if (from) query.entryDate.$gte = from;
      if (to)   query.entryDate.$lte = to;
    }
    if (search) {
      const sRe = new RegExp(String(search).trim(), 'i');
      query.$or = [
        { scRno: sRe }, { frnNo: sRe }, { customer: sRe },
        { model: sRe }, { partNo: sRe }, { defMod: sRe }, { defGir: sRe }
      ];
    }

    const rawLimit = req.query.limit;
    const parsedLimit = rawLimit && String(rawLimit).toLowerCase() !== 'all' ? parseInt(rawLimit, 10) : 0;
    let queryExec = CompletedFRN.find(query).sort({ createdAt: -1 });
    if (Number.isFinite(parsedLimit) && parsedLimit > 0) {
      queryExec = queryExec.limit(parsedLimit);
    }
    const docs = await queryExec.lean();
    const enriched = await enrichCompletedFRN(docs);
    res.json(enriched);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ── POST — create a completed FRN record ──────────────────
// Called automatically when SCCompletedFRN is marked closed/shipped.
router.post('/', protect, async (req, res) => {
  try {
    const {
      serviceId, frnId, scCompletedFrnId,
      entryDate, scRno, scEng, frnNo,
      region, eng, customer, model, unitStatus,
      partNo, defMod, defGir, raEng, repBrdDate, dcNo,
      defUnitGir, repGirSno, finalRemarks, techRemarks, components,
      typeWork, reportType, destination, shipDateSC, shipDateComm, pdays,
    } = req.body;

    if (!scRno) return res.status(400).json({ message: 'scRno is required.' });

    const closedAt = new Date();
    const computedPdays = livePdays({ entryDate, shipDateSC, shipDateComm, repBrdDate, closedAt, pdays });

    const doc = await CompletedFRN.create({
      serviceId, frnId, scCompletedFrnId,
      entryDate, scRno, scEng, frnNo,
      region, eng, customer, model, unitStatus,
      partNo,
      defMod, defGir, raEng, repBrdDate, dcNo,
      defUnitGir: defUnitGir || 'NA',
      repGirSno, finalRemarks, techRemarks, components,
      typeWork, reportType, destination, shipDateSC, shipDateComm,
      pdays: computedPdays,
      closedBy:  req.user?.name || '',
      closedAt,
    });

    res.status(201).json(toDTO(doc));
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

// ── DELETE (Admin only) ───────────────────────────────────
router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    const doc = await CompletedFRN.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Record not found.' });
    res.json({ success: true, message: 'Record deleted.' });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;
