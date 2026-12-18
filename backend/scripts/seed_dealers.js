const path = require('path');
const dns = require('dns');
try { dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']); } catch (e) {}

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const mongoose = require('mongoose');
const Dealer = require('../models/Dealer');

const RAW_CSV = `"Name","Region","Added On"
"Loban Meditech","South 2 KA","25 Nov 2026"
"Borson systems","South 2 AP/TL","28 Oct 2026"
"MANAS MEDICARE SYSTEM","North","24 Oct 2026"
"Borson systems","South 2 KA","11 May 2026"
"Spectrum Biomedicals","South 2 AP/TL","11 May 2026"
"Dee Dee Enterprises","CG","11 May 2026"
"Cyrix Healthcare Pvt Ltd","South 1 KL","11 May 2026"
"Vesta Corporation","South 1 KL","11 May 2026"
"Sanmed Technologies","South 1 KL","11 May 2026"
"Magnus Medical Systems","South 1 KL","11 May 2026"
"Medi Green Systems","South 1 TN","11 May 2026"
"Vasanth Medical System","South 1 TN","11 May 2026"
"Prashan Medical Technologies","South 1 TN","11 May 2026"
"Treata Healthcare","South 1 TN","11 May 2026"
"Tamar Health care system & Service","South 1 TN","11 May 2026"
"Hindmed Systems","South 1 TN","11 May 2026"
"Lotus Medical Systems","South 1 TN","11 May 2026"
"Sai Lakshmi Graphics","South 1 TN","11 May 2026"
"Synergy Healthcare Solution","West 2","11 May 2026"
"Argon Medical Systems","West 2","11 May 2026"
"HMS Medical System","West 2","11 May 2026"
"Fortune Medicals","West 2","11 May 2026"
"A to Z Biomedical Services","West 2","11 May 2026"
"Life Support Medicare","West 2","11 May 2026"
"Futech Biomedicals","West 2","11 May 2026"
"Mediquip","West 2","11 May 2026"
"Kaaizen Medisystems","West 1","11 May 2026"
"Mohiniraj Enterprises","West 1","11 May 2026"
"Breath Care","West 1","11 May 2026"
"Borson Systems","West 1","11 May 2026"
"Precise Healthcare Solution","West 1","11 May 2026"
"Paarth Medicare","West 1","11 May 2026"
"Vighnaharta Enterprises","West 1","11 May 2026"
"Crearmed Private Limited","West 1","11 May 2026"
"Lifeline Medical Accessories","West 1","11 May 2026"
"Medical Instruments Sales and Services","West 1","11 May 2026"
"Kashis Medical Solutions","West 1","11 May 2026"
"Auric Medical Instruments","West 1","11 May 2026"
"Care Medical System","West 1","11 May 2026"
"Magnum Medi System","West 1","11 May 2026"
"Vanshika Medical Services","East","11 May 2026"
"Endovision  Surgical Enterprise","East","11 May 2026"
"HTS Healthcare","East","11 May 2026"
"Kailash Surgicals Pvt. Ltd","East","11 May 2026"
"Arti Enterprise","East","11 May 2026"
"Crimson Healthcare","East","11 May 2026"
"Meditekniq","East","11 May 2026"
"Digital Imaging Enterprises","East","11 May 2026"
"MediHunt Solutions","East","11 May 2026"
"Sai Krishna Instruments","East","11 May 2026"
"Shreya Surgicals","East","11 May 2026"
"Shree Balaji Biomedicals","East","11 May 2026"
"ABM Systems & Services","North","11 May 2026"
"I.S.Health Care Services","North","11 May 2026"
"Abdura Systems","North","11 May 2026"
"Meta Biomedics Private Limited.","North","11 May 2026"
"Aprameya Engineering","North","11 May 2026"
"Elixir Healthcare System","North","11 May 2026"
"Om Technology","North","11 May 2026"
"Medico Scientific Service Centre","North","11 May 2026"
"Medione Services","North","11 May 2026"`;

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

function parseCSVLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseAddedOnDate(dateStr) {
  const m = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/.exec(String(dateStr || '').trim());
  if (!m) return new Date();
  const day = parseInt(m[1], 10);
  const month = MONTHS[m[2].toLowerCase()];
  const year = parseInt(m[3], 10);
  if (month === undefined) return new Date();
  return new Date(Date.UTC(year, month, day, 0, 0, 0));
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDealersFromCSV(csvText) {
  const lines = csvText.split(/\r?\n/).filter(l => l.trim().length > 0);
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const [name, region, addedOn] = parseCSVLine(lines[i]);
    if (!name || !region) continue;
    const createdAt = parseAddedOnDate(addedOn);
    rows.push({ name, region, createdAt });
  }
  return rows;
}

async function seedDealers() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGO_URI is missing in environment');
  }

  await mongoose.connect(mongoUri);
  console.log(`Connected to MongoDB (${mongoose.connection.name})`);

  const entries = buildDealersFromCSV(RAW_CSV);
  let createdCount = 0;
  let skippedCount = 0;

  for (const item of entries) {
    const existing = await Dealer.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(item.name)}$`, 'i') },
      region: item.region,
    });

    if (!existing) {
      await Dealer.create({
        name: item.name,
        region: item.region,
        createdAt: item.createdAt,
        updatedAt: item.createdAt,
      });
      createdCount++;
    } else {
      skippedCount++;
    }
  }

  const totalDealers = await Dealer.countDocuments();
  const byRegion = await Dealer.aggregate([
    { $group: { _id: '$region', count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);

  console.log(`Seed complete: created=${createdCount}, skipped=${skippedCount}`);
  console.log(`Total dealers in DB: ${totalDealers}`);
  byRegion.forEach(r => {
    console.log(`  - ${r._id}: ${r.count}`);
  });

  await mongoose.disconnect();
}

seedDealers()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
