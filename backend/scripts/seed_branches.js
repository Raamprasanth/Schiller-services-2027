const path = require('path');
const dns = require('dns');
try { dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']); } catch (e) {}

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const mongoose = require('mongoose');
const Company = require('../models/Company');

const RAW_CSV = `"Branch ID","Company","Branch Name","Location","Region"
"6a1ff1270809daed096e3f8d","Schiller India Healthcare pvt ltd","SHIPL Agartala","Agartala","East"
"6a1ff1270809daed096e3f8e","Schiller India Healthcare pvt ltd","SHIPL Bhubaneshwar","Bhubaneshwar","East"
"6a1ff1270809daed096e3f8f","Schiller India Healthcare pvt ltd","SHIPL Guwahati","Guwahati","East"
"6a1ff1270809daed096e3f90","Schiller India Healthcare pvt ltd","SHIPL Kolkata","Kolkata","East"
"6a1ff1270809daed096e3f91","Schiller India Healthcare pvt ltd","SHIPL Patna","Patna","East"
"6a1ff1270809daed096e3f92","Schiller India Healthcare pvt ltd","SHIPL Ranchi","Ranchi","East"
"6a1ff1270809daed096e3f93","Schiller India Healthcare pvt ltd","SHIPL Siliguri","Siliguri","East"
"6a1ff1270809daed096e3f94","Schiller India Healthcare pvt ltd","SHIPL Chandigarh","Chandigarh","North"
"6a1ff1270809daed096e3f95","Schiller India Healthcare pvt ltd","SHIPL Jaipur","Jaipur","North"
"6a1ff1270809daed096e3f96","Schiller India Healthcare pvt ltd","SHIPL Jodhpur","Jodhpur","North"
"6a1ff1270809daed096e3f97","Schiller India Healthcare pvt ltd","SHIPL Lucknow","Lucknow","North"
"6a1ff1270809daed096e3f98","Schiller India Healthcare pvt ltd","SHIPL  Delhi","New Delhi","North"
"6a1ff1270809daed096e3f99","Schiller India Healthcare pvt ltd","SHIPL Chennai","Chennai","South 1 TN"
"6a1ff1270809daed096e3f9a","Schiller India Healthcare pvt ltd","SHIPL Coimbatore","Coimbatore","South 1 TN"
"6a1ff1270809daed096e3f9b","Schiller India Healthcare pvt ltd","SHIPL Madurai","Madurai","South 1 TN"
"6a1ff1270809daed096e3f9c","Schiller India Healthcare pvt ltd","SHIPL Kochi","Kochi","South 1 KL"
"6a1ff1270809daed096e3f9d","Schiller India Healthcare pvt ltd","SHIPL Trivandram","Trivandrum","South 1 KL"
"6a1ff1270809daed096e3f9e","Schiller India Healthcare pvt ltd","SHIPL Banglore","Banglore","South 2 KA"
"6a1ff1270809daed096e3fa0","Schiller India Healthcare pvt ltd","SHIPL Hyderabad","Hyderabad","South 2 AP/TL"
"6a1ff1270809daed096e3fa1","Schiller India Healthcare pvt ltd","SHIPL Vijayawada","Vijayawada","South 2 AP/TL"
"6a1ff1270809daed096e3fa2","Schiller India Healthcare pvt ltd","SHIPL Warangal","Warangal","South 2 AP/TL"
"6a1ff1270809daed096e3fa3","Schiller India Healthcare pvt ltd","Puducherry SC","Puducherry","Puducherry"
"6a1ff1270809daed096e3fa4","Schiller India Healthcare pvt ltd","Puducherry FQC","Puducherry","Puducherry"
"6a1ff1270809daed096e3fa5","Schiller India Healthcare pvt ltd","Puducherry SP","Puducherry","Puducherry"
"6a1ff1270809daed096e3fa6","Schiller India Healthcare pvt ltd","SHIPL Nepal","Nepal","East"
"6a1ff1270809daed096e3fa7","Schiller India Healthcare pvt ltd","SHIPL Trichy","Trichy","South 1 TN"
"6a1ff1270809daed096e3fa8","Schiller India Healthcare pvt ltd","SHIPL Nagercoil","Nagercoil","South 1 TN"
"6a1ff1270809daed096e3fa9","Schiller India Healthcare pvt ltd","SHIPL Salem","Salem","South 1 TN"
"6a1ff1270809daed096e3faa","Schiller India Healthcare pvt ltd","SHIPL Mumbai","Mumbai","West 1"
"6a1ff1270809daed096e3fab","Schiller India Healthcare pvt ltd","SHIPL Pune","Pune","West 1"
"6a1ff1270809daed096e3fac","Schiller India Healthcare pvt ltd","SHIPL Aurangabad","Aurangabad","West 1"
"6a1ff1270809daed096e3fad","Schiller India Healthcare pvt ltd","SHIPL Nagpur","Nagpur","West 1"
"6a1ff1270809daed096e3fae","Schiller India Healthcare pvt ltd","SHIPL Kolhapur","Kolhapur","West 1"
"6a1ff1270809daed096e3faf","Schiller India Healthcare pvt ltd","SHIPL Ahmedabad","Ahmedabad","West 2"
"6a1ff1270809daed096e3fb0","Schiller India Healthcare pvt ltd","SHIPL Bhopal","Bhopal","West 2"
"6a1ff1270809daed096e3fb1","Schiller India Healthcare pvt ltd","SHIPL Surat","Surat","West 2"
"6a1ff1270809daed096e3fb2","Schiller India Healthcare pvt ltd","SHIPL Raipur","Raipur","CG"
"6a1ff1270809daed096e3fb3","Schiller India Healthcare pvt ltd","SHIPL Villupuram","Villupuram","South 1 TN"
"6a1ff1270809daed096e3fb4","Schiller India Healthcare pvt ltd","SHIPL Kurnool","Kurnool","South 2 AP/TL"
"6a1ff1270809daed096e3fb5","Schiller India Healthcare pvt ltd","SHIPL Indore","Indore","West 2"
"6a1ff13e0809daed096e3fcc","Schiller India Healthcare pvt ltd","SHIPL Hubli","Hubli","South 2 KA"`;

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

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildCompaniesFromCSV(csvText) {
  const lines = csvText.split(/\r?\n/).filter(l => l.trim().length > 0);
  const grouped = new Map();

  for (let i = 1; i < lines.length; i++) {
    const [branchId, companyName, branchName, location, region] = parseCSVLine(lines[i]);
    if (!companyName || !branchName || !location) continue;

    if (!grouped.has(companyName)) {
      grouped.set(companyName, []);
    }

    const branchObj = {
      name: branchName,
      location,
      region: region || '',
    };
    if (branchId && mongoose.Types.ObjectId.isValid(branchId)) {
      branchObj._id = new mongoose.Types.ObjectId(branchId);
    }

    grouped.get(companyName).push(branchObj);
  }

  return Array.from(grouped.entries()).map(([name, branches]) => ({ name, branches }));
}

async function seedBranches() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGO_URI is missing in environment');
  }

  await mongoose.connect(mongoUri);
  console.log(`Connected to MongoDB (${mongoose.connection.name})`);

  const companyGroups = buildCompaniesFromCSV(RAW_CSV);
  let createdCompanies = 0;
  let updatedCompanies = 0;
  let addedBranches = 0;
  let skippedBranches = 0;

  for (const group of companyGroups) {
    let company = await Company.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(group.name)}$`, 'i') },
    });

    if (!company) {
      company = await Company.create({
        name: group.name,
        address: 'India',
        email: 'support@schillerindia.com',
        mobile: '9876543210',
        website: 'www.schillerindia.com',
        gst: '',
        status: 'active',
        branches: group.branches,
      });
      createdCompanies++;
      addedBranches += group.branches.length;
    } else {
      const existing = company.branches || [];
      for (const b of group.branches) {
        const dup = existing.some(
          eb =>
            (b._id && String(eb._id) === String(b._id)) ||
            eb.name.trim().toLowerCase() === b.name.trim().toLowerCase()
        );
        if (!dup) {
          existing.push(b);
          addedBranches++;
        } else {
          skippedBranches++;
        }
      }
      company.branches = existing;
      await company.save();
      updatedCompanies++;
    }
  }

  const allCompanies = await Company.find({}).lean();
  const totalBranches = allCompanies.reduce((sum, c) => sum + (c.branches || []).length, 0);

  console.log(
    `Seed complete: createdCompanies=${createdCompanies}, updatedCompanies=${updatedCompanies}, addedBranches=${addedBranches}, skippedBranches=${skippedBranches}`
  );
  console.log(`Total companies in DB: ${allCompanies.length}, total branches: ${totalBranches}`);
  allCompanies.forEach(c => {
    console.log(`  - ${c.name}: ${(c.branches || []).length} branches`);
  });

  await mongoose.disconnect();
}

seedBranches()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
