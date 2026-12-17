const path = require('path');
const dns = require('dns');
try { dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']); } catch (e) {}

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const mongoose = require('mongoose');
const Division = require('../models/Division');

const RAW_CSV = `"Division Name","Supplier","Model Name","Model Description"
"SCHILLER AG","SCHILLER-AG","AT-1",""
"SCHILLER AG","SCHILLER-AG","AR-12 PLUS",""
"SCHILLER AG","SCHILLER-AG","AT-2",""
"SCHILLER AG","SCHILLER-AG","AT-102 PLUS",""
"SCHILLER AG","SCHILLER-AG","AT-2 PLUS",""
"SCHILLER AG","SCHILLER-AG","BP-200 PLUS",""
"SCHILLER AG","SCHILLER-AG","BR-102 PLUS",""
"SCHILLER AG","SCHILLER-AG","FD-12 PLUS",""
"SCHILLER AG","SCHILLER-AG","SP-1",""
"SCHILLER AG","SCHILLER-SAS","Fred Easy",""
"SCHILLER AG","SCHILLER-SAS","Maglife Serenity",""
"SCHILLER AG","SCHILLER-AG","AT-102",""
"SCHILLER AG","SCHILLER-AG","MS-2010",""
"SCHILLER AG","SCHILLER-AG","MS-2015",""
"SCHILLER AG","SCHILLER-AG","FT-1",""
"SCHILLER AG","SCHILLER-AG","CS-200",""
"SCHILLER AG","SCHILLER-AG","CS-200 Excllence",""
"SCHILLER AG","SCHILLER-AG","CS-200 Office software",""
"SCHILLER AG","SCHILLER-AG","TM1400 MED",""
"SCHILLER AG","SCHILLER-AG","AT-170",""
"SCHILLER AG","SCHILLER-AG","DS-20",""
"SCHILLER AG","SCHILLER-AG","PC SPIRO SP-260",""
"SCHILLER AG","SCHILLER-AG","AT-1 G2",""
"SCHILLER AG","SCHILLER-AG","Easy Pulse",""
"SCHILLER AG","SCHILLER-SAS","Fred Easy Port",""
"SCHILLER AG","SCHILLER-SAS","Fred PA1",""
"SCHILLER AG","SCHILLER-SAS","Maglife Light",""
"SCHILLER AG","SCHILLER-AG","CS-200 Excellence ergospiro",""
"SCHILLER AG","SCHILLER-AG","AT-102 G2",""
"SCHILLER AG","SCHILLER-AG","CS-104 Spiro set",""
"SCHILLER AG","SCHILLER-AG","Medilog AR",""
"SCHILLER AG","SCHILLER-AG","AT-180",""
"SCHILLER AG","SCHILLER-AG","CS-200 Office ErgoSpiro",""
"SCHILLER AG","SCHILLER-AG","Ergo sana 910 Plus",""
"SCHILLER AG","SCHILLER-AG","Ergometer 911 Plus",""
"SCHILLER AG","SCHILLER-AG","Ergo couch Ergometer 911L",""
"SCHILLER AG","SCHILLER-SAS","Defigard HD-7",""
"SCHILLER AG","SCHILLER-AG","SP-1 G2",""
"SCHILLER AG","SCHILLER-AG","Resusci Anne QCPR",""
"SCHILLER AG","SCHILLER-AG","CS-104 with MS-12 USB",""
"SCHILLER AG","SCHILLER-AG","Medilog FD",""
"SCHILLER AG","SCHILLER-AG","CS-200 Office - MS 12 USB",""
"SCHILLER AG","SCHILLER-AG","CS-200 Office - MS 12 Blue",""
"SCHILLER AG","SCHILLER-AG","CS-200 Office Ergo - MS 12 USB",""
"SCHILLER AG","SCHILLER-AG","CS-200 Office Ergo - MS 12 Blue",""
"SCHILLER AG","SCHILLER-AG","Darwin2 software",""
"SCHILLER AG","SCHILLER-AG","CS 104 software",""
"SCHILLER AG","SCHILLER-AG","Schiller Link",""
"SCHILLER AG","SCHILLER-AG","Schiller Gateway",""
"SCHILLER AG","SCHILLER-AG","SEMA Software",""
"SHIPL","SHIPL","SPANDAN",""
"SHIPL","SHIPL","DG-400",""
"SHIPL","SHIPL","NEW C+",""
"SHIPL","SHIPL","OXYWAVE",""
"SHIPL","TREADMILL","MUSTANG",""
"SHIPL","TREADMILL","COLT",""
"SHIPL","SHIPL","SAMVID",""
"SHIPL","TREADMILL","MUSTANG V2",""
"SHIPL","SHIPL","DG-400X",""
"SHIPL","SHIPL","CARDIOVIT CS-10",""
"SHIPL","SHIPL","CARDIOVIT CS-20",""
"SHIPL","SHIPL","CARDIOVIT CS-20 BT",""
"SHIPL","SHIPL","CARDIOVIT PC SPIRO",""
"SHIPL","SHIPL","TRUSCOPE CNS-L",""
"SHIPL","SHIPL","TRUSCOPE CNS-I",""
"SHIPL","SHIPL","AQUILON",""
"SHIPL","SHIPL","A-MAC S23",""
"SHIPL","SHIPL","CARDIOVIT AT-102",""
"SHIPL","SHIPL","MEDICAL AIR COMPRESSOR EOS-PN30",""
"SHIPL","SHIPL","A-MAC E1",""
"SHIPL","SHIPL","A-MAC E6",""
"SHIPL","SHIPL","Aquilon TS",""
"SHIPL","SHIPL","CARDIOVIT",""
"SHIPL","SHIPL","NEW OXYWAVE",""
"SHIPL","SHIPL","TRUSCOPE P12",""
"SHIPL","SHIPL","TRUSCOPE P15",""
"SHIPL","SHIPL","TRUSCOPE P18",""
"SHIPL","SHIPL","TRUSCOPE P22",""
"SHIPL","SHIPL","TRUSCOPE P1 EMS MODULE",""
"SHIPL","SHIPL","TRUSCOPE MPS MODULE",""
"VENTILATOR","TECME","GRAPHNET TS",""
"VENTILATOR","TECME","GRAPHNET  NEO",""
"VENTILATOR","STEPHAN","SOPHIE",""
"VENTILATOR","STEPHAN","F120",""
"VENTILATOR","FISHER PAYKEL","MR 810",""
"VENTILATOR","EKOM","DKDS50",""
"VENTILATOR","TAURUS","VA11",""
"VENTILATOR","TECME","GRAPHNET ADV",""
"VENTILATOR","TECME","GRAPHNET TS With Capno",""
"VENTILATOR","TECME","AQUILON TS",""
"VENTILATOR","STEPHAN","DE_SOPHIE",""
"VENTILATOR","TECME","BRINA",""
"VENTILATOR","TECME","PN-3000 Air Compressor",""
"VENTILATOR","Flight Medical","Flight 60T",""
"VENTILATOR","Flight Medical","Flight 60",""
"VENTILATOR","Flight Medical","Ventoux VC3",""
"VENTILATOR","SIERA","Sirio Baby",""
"VENTILATOR","SHENZHEN COMEN","Aquilon NV8",""
"VENTILATOR","Compamedic","Ventifact",""
"VENTILATOR","Guandong Pigeon","PN 3000",""
"VENTILATOR","Nice Neo Tech","NNT 8050",""
"VENTILATOR","Nice Neo Tech","NNT 8010",""
"VENTILATOR","GGM","VH-2600A",""
"VENTILATOR","GGM","VH-2100A",""
"VENTILATOR","FISHER PAYKEL","MR 850",""
"VENTILATOR","BAMC MEDICAL LIMITED","BAMC Air Compressor",""
"VENTILATOR","Compamedic","CH 330",""
"VENTILATOR","Compamedic","CH 340",""
"VENTILATOR","Compamedic","CH 580",""
"VENTILATOR","TAURUS","T-7",""
"VENTILATOR","TAURUS","T-3",""
"VENTILATOR","Flight Medical","AQUILON",""
"VENTILATOR","Guandong Pigeon","MEDICAL AIR COMPRESSOR EOS-PN30",""
"INJECTOR","GUERBET","ANGIOMAT ILLUMENA",""
"INJECTOR","GUERBET","CT9000ADV",""
"INJECTOR","GUERBET","OPTIONE",""
"INJECTOR","GUERBET","OPTISTAR ELITE",""
"INJECTOR","GUERBET","OPTIVANTAGE  DH",""
"INJECTOR","GUERBET","ANGIOMAT ILLUMENA NEO",""
"INJECTOR","GUERBET","READY BOX WARMER",""
"INJECTOR","GUERBET","OTHERS",""
"RADIOLOGY","NUROLOGICA","CERETOM NL 3000",""
"RADIOLOGY","NUROLOGICA","BODYTOM NL 4000",""
"RADIOLOGY","NUROLOGICA","OMNITOM NL 5000",""
"RADIOLOGY","MEDTECH","ROSA BRAIN",""
"RADIOLOGY","MEDTECH","ROSA SPIN",""
"RADIOLOGY","MEDIFA OT TABLE","MAT5000 IV",""
"RADIOLOGY","INTERMEDICAL","RADIUS XP DFG 20KW",""
"RADIOLOGY","INTERMEDICAL","RADIUS XP FP 20KW",""
"RADIOLOGY","INTERMEDICAL","RADIUS XP DFG 30KW",""
"GANSHORN","NIOX","NIOX VERO",""
"GANSHORN","THORASYS","Tremoflo C-100",""
"GANSHORN","GANSHORN","Eucapsys",""
"GANSHORN","GANSHORN","Spiro Scout",""
"GANSHORN","GANSHORN","PowerCube Body Plus",""
"GANSHORN","GANSHORN","PowerCube Diffusion Plus",""
"GANSHORN","ICaltech","Antlia Pro",""
"GANSHORN","GANSHORN","Alti Trainer",""
"GANSHORN","Physio assist","SIMEOX",""
"MONITORS","Biolight","TS Ultra Q5",""
"MONITORS","Biolight","TS Ultra Q7",""
"MONITORS","Biolight","TS III",""
"MONITORS","Biolight","TS II",""
"MONITORS","Biolight","TS M10",""
"MONITORS","Biolight","Biovission CMS",""
"MONITORS","Biolight","TS Vital Signs",""
"MONITORS","Biolight","TS P15",""
"MONITORS","Biolight","TS P18",""
"MONITORS","Biolight","TS P22",""
"MONITORS","Biolight","TS Classic",""
"MONITORS","Biolight","TS Elite A3",""
"MONITORS","Biolight","TS Elite A5",""
"MONITORS","Biolight","TS Elite A6",""
"MONITORS","Biolight","TS Elite A8",""
"MONITORS","Biolight","TS CNS G2",""
"MONITORS","Biolight","TS Touch",""
"MONITORS","Biolight","TS Mini",""
"MONITORS","Biolight","Touchmini",""
"MONITORS","SOLUS","Solus 1S",""
"MONITORS","Biolight","IBP Module",""
"MONITORS","Biolight","ICG Module",""
"MONITORS","Biolight","CO Module",""
"MONITORS","Biolight","Nellcor SPO2 Module",""
"MONITORS","Biolight","Masimo SPO2 Module",""
"MONITORS","Biolight","EEG Module",""
"MONITORS","Biolight","BIS module",""
"MONITORS","Biolight","AG Module",""
"MONITORS","Biolight","ETCO2 Module",""
"MONITORS","Biolight","MPS Module",""
"MONITORS","Biolight","EMS Module",""
"MONITORS","Biolight","NMT Module",""
"MONITORS","Biolight","TS P12",""
"ANESTHESIA","AEONMED","AEON7200A - 3G",""
"ANESTHESIA","AEONMED","AEON8100A",""
"ANESTHESIA","AEONMED","AEON8600A",""
"ANESTHESIA","AEONMED","AEON7200A - 2G",""
"ANESTHESIA","AEONMED","VP300 Sevoflurane vaporizer",""
"ANESTHESIA","AEONMED","VP300 Isoflurane vaporizer",""
"MONITORS CON","Biolight","TS Ultra Q5",""
"MONITORS CON","Biolight","TS Ultra Q7",""
"MONITORS CON","Biolight","TS III",""
"MONITORS CON","Biolight","TS II",""
"MONITORS CON","Biolight","TS M10",""
"MONITORS CON","Biolight","Biovission CMS",""
"MONITORS CON","Biolight","TS Vital Signs",""
"MONITORS CON","Biolight","TS P15",""
"MONITORS CON","Biolight","TS P18",""
"MONITORS CON","Biolight","TS P22",""
"MONITORS CON","Biolight","TS Classic",""
"MONITORS CON","Biolight","TS Elite A3",""
"MONITORS CON","Biolight","TS Elite A5",""
"MONITORS CON","Biolight","TS Elite A6",""
"MONITORS CON","Biolight","TS Elite A8",""
"MONITORS CON","Biolight","TS CNS G2",""
"MONITORS CON","Biolight","TS Touch",""
"MONITORS CON","Biolight","TS Mini",""
"MONITORS CON","Biolight","Touchmini",""
"MONITORS CON","SOLUS","Solus 1S",""
"MONITORS CON","Biolight","IBP Module",""
"MONITORS CON","Biolight","ICG Module",""
"MONITORS CON","Biolight","CO Module",""
"MONITORS CON","Biolight","Nellcor SPO2 Module",""
"MONITORS CON","Biolight","Masimo SPO2 Module",""
"MONITORS CON","Biolight","EEG Module",""
"MONITORS CON","Biolight","BIS module",""
"MONITORS CON","Biolight","AG Module",""
"MONITORS CON","Biolight","ETCO2 Module",""
"MONITORS CON","Biolight","MPS Module",""
"MONITORS CON","Biolight","EMS Module",""
"MONITORS CON","Biolight","NMT Module",""
"MONITORS CON","Biolight","TS P12",""
"VENT CON","TECME","GRAPHNET TS",""
"VENT CON","TECME","GRAPHNET  NEO",""
"VENT CON","STEPHAN","SOPHIE",""
"VENT CON","STEPHAN","F120",""
"VENT CON","FISHER PAYKEL","MR 810",""
"VENT CON","EKOM","DKDS50",""
"VENT CON","TAURUS","VA11",""
"VENT CON","TECME","GRAPHNET ADV",""
"VENT CON","TECME","GRAPHNET TS With Capno",""
"VENT CON","TECME","AQUILON TS",""
"VENT CON","STEPHAN","DE_SOPHIE",""
"VENT CON","TECME","BRINA",""
"VENT CON","TECME","PN-3000 Air Compressor",""
"VENT CON","Flight Medical","Flight 60T",""
"VENT CON","Flight Medical","Flight 60",""
"VENT CON","Flight Medical","Ventoux VC3",""
"VENT CON","SIERA","Sirio Baby",""
"VENT CON","SHENZHEN COMEN","Aquilon NV8",""
"VENT CON","Compamedic","Ventifact",""
"VENT CON","Guandong Pigeon","PN 3000",""
"VENT CON","Nice Neo Tech","NNT 8050",""
"VENT CON","Nice Neo Tech","NNT 8010",""
"VENT CON","GGM","VH-2600A",""
"VENT CON","GGM","VH-2100A",""
"VENT CON","FISHER PAYKEL","MR 850",""
"VENT CON","BAMC MEDICAL LIMITED","BAMC Air Compressor",""
"VENT CON","Compamedic","CH 330",""
"VENT CON","Compamedic","CH 340",""
"VENT CON","Compamedic","CH 580",""
"VENT CON","TAURUS","T-7",""
"VENT CON","TAURUS","T-3",""
"VENT CON","Flight Medical","AQUILON",""
"VENT CON","Guandong Pigeon","MEDICAL AIR COMPRESSOR EOS-PN30",""`;

function parseCSVLine(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.replace(/\u00a0/g, ' ').trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.replace(/\u00a0/g, ' ').trim());
  return result;
}

function buildDivisionsFromCSV(csvText) {
  const lines = csvText.split(/\r?\n/).filter(l => l.trim().length > 0);
  const grouped = new Map();

  for (let i = 1; i < lines.length; i++) {
    const [divisionName, supplier, modelName, modelDesc] = parseCSVLine(lines[i]);
    if (!divisionName || !modelName) continue;

    if (!grouped.has(divisionName)) {
      grouped.set(divisionName, []);
    }
    const models = grouped.get(divisionName);
    const exists = models.some(
      m => m.supplier === supplier && m.model === modelName && m.desc === (modelDesc || '')
    );
    if (!exists) {
      models.push({
        supplier: supplier || '',
        model: modelName,
        desc: modelDesc || '',
      });
    }
  }

  return Array.from(grouped.entries()).map(([name, models]) => ({
    name,
    models,
  }));
}

async function seedDivisions() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGO_URI is missing in environment');
  }

  await mongoose.connect(mongoUri);
  console.log(`Connected to MongoDB (${mongoose.connection.name})`);

  const divisionsData = buildDivisionsFromCSV(RAW_CSV);
  let createdCount = 0;
  let updatedCount = 0;

  for (const item of divisionsData) {
    const existing = await Division.findOne({ name: item.name });
    if (!existing) {
      await Division.create({
        name: item.name,
        displayName: '',
        models: item.models,
      });
      createdCount++;
    } else {
      const merged = [...(existing.models || [])];
      for (const m of item.models) {
        const dup = merged.some(
          em => em.supplier === m.supplier && em.model === m.model && em.desc === m.desc
        );
        if (!dup) merged.push(m);
      }
      existing.models = merged;
      await existing.save();
      updatedCount++;
    }
  }

  const totalDivs = await Division.countDocuments();
  const allDivs = await Division.find({}).sort({ createdAt: 1 }).lean();
  const totalModels = allDivs.reduce((sum, d) => sum + (d.models || []).length, 0);

  console.log(`Seed complete: created=${createdCount}, updated=${updatedCount}`);
  console.log(`Total divisions in DB: ${totalDivs}, total models: ${totalModels}`);
  allDivs.forEach(d => {
    console.log(`  - ${d.name}: ${(d.models || []).length} models`);
  });

  await mongoose.disconnect();
}

seedDivisions()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
