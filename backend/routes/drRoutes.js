const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Dr = require('../models/Dr');
const { protect } = require('../middleware/authMiddleware');

const EmpFRN = require('../models/EmpFRN');
const Service = require('../models/Service');
const EstimationPending = require('../models/EstimationPending');
const Cdr = require('../models/Cdr');

function todayIso() {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dateIso(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
}

function splitLegacyDescription(record) {
  if (record.model || !record.description || !record.description.includes('|')) return;
  const [model, ...descParts] = String(record.description).split('|');
  const description = descParts.join('|').trim();
  if (model.trim() && description) {
    record.model = model.trim();
    record.description = description;
  }
}

function validateDatePayload(body) {
  const today = todayIso();
  if (Object.prototype.hasOwnProperty.call(body, 'sparesReceivedDate') && body.sparesReceivedDate) {
    const value = dateIso(body.sparesReceivedDate);
    if (!value || value > today) return 'Spares Rcd Date cannot be a future date.';
  }
  return '';
}

// GET all DR entries
router.get('/', protect, async (req, res) => {
  try {
    const records = await Dr.find().sort({ entryDate: -1, createdAt: -1 }).lean();
    const sourceIds = [...new Set(
      records
        .map(r => r.sourceId)
        .filter(id => id && /^[0-9a-fA-F]{24}$/.test(String(id)))
    )];
    
    const docMap = new Map();
    if (sourceIds.length > 0) {
      const projection = 'model defMod defBrdModName defGir defGirNo defUnitGir unitSts unitStatus qty quantity division divisionName';
      const [empFrns, services, estPendings] = await Promise.all([
        EmpFRN.find({ _id: { $in: sourceIds } }).select(projection).populate('division', 'name').lean(),
        Service.find({ _id: { $in: sourceIds } }).select(projection).populate('division', 'name').lean(),
        EstimationPending.find({ _id: { $in: sourceIds } }).select(projection).lean()
      ]);
      empFrns.forEach(d => docMap.set(String(d._id), d));
      services.forEach(d => { const k = String(d._id); if (!docMap.has(k)) docMap.set(k, d); });
      estPendings.forEach(d => { const k = String(d._id); if (!docMap.has(k)) docMap.set(k, d); });
    }
    
    // Dynamically fetch 'mod brd name' for descriptions
    for (let r of records) {
      splitLegacyDescription(r);
      if (r.sourceId && docMap.has(String(r.sourceId))) {
        const doc = docMap.get(String(r.sourceId));
        const mName = doc.model || '';
        const bName = doc.defMod || doc.defBrdModName || r.description || '';
        if (mName) r.model = mName;
        if (bName) r.description = bName;
        r.defGirNo = doc.defGir || doc.defGirNo || doc.defUnitGir || '';
        r.unitStatus = doc.unitSts || doc.unitStatus || '';
        r.quantity = doc.qty || doc.quantity || r.quantity || 1;
        r.division = (doc.division && doc.division.name) ? doc.division.name : (doc.divisionName || '');
      }
    }
    res.json(records);
  } catch (error) {
    console.error('Error fetching DR records:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST new DR entry
router.post('/', protect, async (req, res) => {
  try {
    const newRecord = new Dr({
      ...req.body,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    const savedRecord = await newRecord.save();
    res.status(201).json(savedRecord);
  } catch (error) {
    console.error('Error creating DR record:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST bulk fulfill DR entries (must be before /:id)
router.post('/bulk-fulfill', protect, async (req, res) => {
  try {
    const { ids, sparesReceivedDate } = req.body;
    if (!ids || !Array.isArray(ids) || !ids.length) {
      return res.status(400).json({ message: 'ids array is required' });
    }
    const dateError = validateDatePayload({ sparesReceivedDate });
    if (dateError) return res.status(400).json({ message: dateError });

    const validIds = ids.filter(id => mongoose.Types.ObjectId.isValid(id));
    if (!validIds.length) {
      return res.status(400).json({ message: 'No valid ObjectIds provided' });
    }

    const records = await Dr.find({ _id: { $in: validIds } }).lean();
    if (!records.length) {
      return res.json({ success: true, fulfilledCount: 0, fulfilledIds: [] });
    }

    const missingDate = records.find(r => !sparesReceivedDate && !r.sparesReceivedDate);
    if (missingDate) {
      return res.status(400).json({
        message: `Spares Received Date is mandatory before moving to Closed DR for FRN No: ${missingDate.frnNo || '-'}`
      });
    }

    const closedDate = new Date();
    const closedDocs = records.map(record => {
      const payload = { ...record };
      delete payload._id;
      delete payload.__v;
      payload.quantity = Number(payload.quantity) || 1;
      payload.closedDate = closedDate;
      payload.updatedAt = closedDate;
      if (sparesReceivedDate) {
        payload.sparesReceivedDate = sparesReceivedDate;
      }
      return payload;
    });

    await Cdr.insertMany(closedDocs, { ordered: false });
    const fulfilledIds = records.map(r => r._id);
    await Dr.deleteMany({ _id: { $in: fulfilledIds } });

    res.json({ success: true, fulfilledCount: closedDocs.length, fulfilledIds });
  } catch (error) {
    console.error('Error bulk fulfilling DR records:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT bulk update DR entries (must be before PUT /:id)
router.put('/bulk-update', protect, async (req, res) => {
  try {
    const { ids, sparesReceivedDate } = req.body;
    if (!ids || !Array.isArray(ids) || !ids.length) {
      return res.status(400).json({ message: 'ids array is required' });
    }
    const dateError = validateDatePayload({ sparesReceivedDate });
    if (dateError) return res.status(400).json({ message: dateError });

    const validIds = ids.filter(id => mongoose.Types.ObjectId.isValid(id));
    if (!validIds.length) {
      return res.status(400).json({ message: 'No valid ObjectIds provided' });
    }

    const updateData = { updatedAt: new Date() };
    if (sparesReceivedDate !== undefined) updateData.sparesReceivedDate = sparesReceivedDate || null;

    await Dr.updateMany({ _id: { $in: validIds } }, { $set: updateData });
    const results = await Dr.find({ _id: { $in: validIds } }).lean();

    res.json(results);
  } catch (error) {
    console.error('Error bulk updating DR records:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// POST fulfill single DR entry
router.post('/:id/fulfill', protect, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid DR record ID' });
    }
    const dateError = validateDatePayload(req.body || {});
    if (dateError) return res.status(400).json({ message: dateError });

    const record = await Dr.findById(req.params.id).lean();
    if (!record) return res.status(404).json({ message: 'Record not found' });

    const sparesDate = (req.body && req.body.sparesReceivedDate) || record.sparesReceivedDate;
    if (!sparesDate) {
      return res.status(400).json({
        message: `Spares Received Date is mandatory before moving to Closed DR for FRN No: ${record.frnNo || '-'}`
      });
    }

    const payload = { ...record };
    delete payload._id;
    delete payload.__v;
    payload.quantity = Number(payload.quantity) || 1;
    payload.sparesReceivedDate = sparesDate;
    payload.closedDate = new Date();
    payload.updatedAt = new Date();

    const closedDoc = await Cdr.create(payload);
    await Dr.findByIdAndDelete(req.params.id);

    res.json({ success: true, closedId: closedDoc._id });
  } catch (error) {
    console.error('Error fulfilling DR record:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT update a DR entry
router.put('/:id', protect, async (req, res) => {
  try {
    const dateError = validateDatePayload(req.body);
    if (dateError) return res.status(400).json({ message: dateError });

    const record = await Dr.findByIdAndUpdate(
      req.params.id,
      { ...req.body, updatedAt: new Date() },
      { new: true }
    );
    if (!record) return res.status(404).json({ message: 'Record not found' });
    res.json(record);
  } catch (error) {
    console.error('Error updating DR record:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE a DR entry
router.delete('/:id', protect, async (req, res) => {
  try {
    const record = await Dr.findByIdAndDelete(req.params.id);
    if (!record) return res.status(404).json({ message: 'Record not found' });
    res.json({ message: 'Record deleted successfully' });
  } catch (error) {
    console.error('Error deleting DR record:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
