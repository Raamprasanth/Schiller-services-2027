const path = require('path');
const dns = require('dns');
try { dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']); } catch (e) {}

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const mongoose = require('mongoose');
const Engineer = require('../models/engineerModel');

const RAW_CSV = `"Emp ID","Name","Location","Branch","Division","Role","Active"
"3e97d","Ashok Kumar","InHouse","Puducherry SC","MONITORS; MONITORS CON; SHIPL","Engineer","Yes"
"3e981","Binod Kumar","InHouse","Puducherry SC","ANESTHESIA; VENT CON; VENTILATOR","Engineer","Yes"
"3e984","Theodore Dhansitan","InHouse","Puducherry FQC","","Engineer","Yes"
"7aaf0","Kaviyarasan M","InHouse","Puducherry SC","GANSHORN; RADIOLOGY; SCHILLER AG","Engineer","Yes"
"c6b66","Abdul Qadir","Field","SHIPL Delhi","","Engineer","Yes"
"c6b68","Abhay Kumar","Field","SHIPL Delhi","","Engineer","Yes"
"c6b6c","Rinku","Field","SHIPL Delhi","","Engineer","Yes"
"c6b6e","Amritanshu Raj","Field","SHIPL Delhi","","Engineer","Yes"
"c6b70","Anmol Pandey","Field","SHIPL Lucknow","","Engineer","Yes"
"c6b72","Ankit Kumar Gupta","Field","SHIPL Lucknow","","Engineer","Yes"
"c6b74","Anuj Kumar","Field","SHIPL Delhi","","Engineer","Yes"
"c6b76","Bhuvaneshwar Prasad Yadav","Field","SHIPL Lucknow","","Engineer","Yes"
"c6b78","Gaurav Jain","Field","SHIPL Delhi","","Engineer","Yes"
"c6b7a","Ghanshyam Purviya","Field","SHIPL Jaipur","","Engineer","Yes"
"c6b7c","Himanshu Gupta","Field","SHIPL Lucknow","","Engineer","Yes"
"c6b7e","Jaidesh Sharma","Field","SHIPL Chandigar","","Engineer","Yes"
"c6b80","Kishan Kumar","Field","SHIPL Delhi","","Engineer","Yes"
"c6b82","Om Prakash","Field","SHIPL Delhi","","Engineer","Yes"
"c6b84","Pravesh Kumar Yadava","Field","SHIPL Lucknow","","Engineer","Yes"
"c6b86","Rajesh Kumar","Field","SHIPL Delhi","","Engineer","Yes"
"c6b88","Shankar Kumar","Field","SHIPL Delhi","","Engineer","Yes"
"c6b8a","Sonu","Field","SHIPL Delhi","","Engineer","Yes"
"c6b8c","Sourav Raj Singh","Field","SHIPL Jodhpur","","Engineer","Yes"
"c6b92","Gurprempal","Field","SHIPL Chandigar","","Engineer","Yes"
"c6b94","Yogesh Sharma","Field","SHIPL Jaipur","","Engineer","Yes"
"c6b96","Aquib Nazeer","Field","SHIPL Ranchi","","Engineer","Yes"
"c6b98","Dibyendu Roy","Field","SHIPL Siliguri","","Engineer","Yes"
"c6b9a","Dilip Kumar Nandi","Field","SHIPL Bhubaneshwar","","Engineer","Yes"
"c6b9c","Ganesh Poudel","Field","SHIPL Nepal","","Engineer","Yes"
"c6b9e","Gopal Krishna Patwa","Field","SHIPL Patna","","Engineer","Yes"
"c6ba0","Prasanta Kumar Behera","Field","SHIPL Bhubaneshwar","","Engineer","Yes"
"c6ba2","Rajesh Kumar Das","Field","SHIPL Guwahati","","Engineer","Yes"
"c6ba4","Rohit Raman","Field","SHIPL Patna","","Engineer","Yes"
"c6ba6","S.V.Hari","Field","SHIPL Kolkata","","Engineer","Yes"
"c6ba8","Sandipan Dutta","Field","SHIPL Kolkata","","Engineer","Yes"
"c6baa","Sayandip Das","Field","SHIPL Kolkata","","Engineer","Yes"
"c6bac","Subranka Ghosh","Field","SHIPL Kolkata","","Engineer","Yes"
"c6bae","Surajit Barman","Field","SHIPL Guwahati","","Engineer","Yes"
"c6bb0","Surajit Mukherjee","Field","SHIPL Agartala","","Engineer","Yes"
"c6bb4","Laxman Rajurkar","Field","SHIPL Raipur","","Engineer","Yes"
"c6bb8","Santosh Niwalkar","Field","SHIPL Raipur","","Engineer","Yes"
"c6bba","Navnath","Field","SHIPL Pune","","Engineer","Yes"
"c6bbc","Ashok Patel","Field","SHIPL Mumbai","","Engineer","Yes"
"c6bbe","Govind Mahato","Field","SHIPL Mumbai","","Engineer","Yes"
"c6bc0","Mahesh Mane","Field","SHIPL Pune","","Engineer","Yes"
"c6bc2","Maqsood Sayed","Field","SHIPL Mumbai","","Engineer","Yes"
"c6bc4","Mariappan","Field","SHIPL Mumbai","","Engineer","Yes"
"c6bc6","Anil","Field","SHIPL Mumbai","","Engineer","Yes"
"c6bc8","Padmnabh Bhake","Field","SHIPL Nagpur","","Engineer","Yes"
"c6bca","Palash","Field","SHIPL Nagpur","","Engineer","Yes"
"c6bcc","Prashant Bhat","Field","SHIPL Mumbai","","Engineer","Yes"
"c6bce","Pravin Burute","Field","SHIPL Pune","","Engineer","Yes"
"c6bd0","Sagar Koli","Field","SHIPL Kolhapur","","Engineer","Yes"
"c6bd2","Sudhir Waghmare","Field","SHIPL Aurangabad","","Engineer","Yes"
"c6bd4","Pravin Wayal","Field","SHIPL Pune","","Engineer","Yes"
"c6bd6","Shubam Jhadav","Field","SHIPL Pune","","Engineer","Yes"
"c6bd8","Achal Gandhi","Field","SHIPL Ahmedabad","","Engineer","Yes"
"c6bda","Kanal Pandya","Field","SHIPL Surat","","Engineer","Yes"
"c6bdc","Meet Rashikbhai Patel","Field","SHIPL Ahmedabad","","Engineer","Yes"
"c6bde","Narendra Medatwal","Field","SHIPL Bhopal","","Engineer","Yes"
"c6be0","Yash Patel","Field","SHIPL Ahmedabad","","Engineer","Yes"
"c6be2","Harsh Prajapati","Field","SHIPL Ahmedabad","","Engineer","Yes"
"c6be4","Pranav Kumar Choudhary","Field","SHIPL Indore","","Engineer","Yes"
"c6be6","Rohit Patidar","Field","SHIPL Bhopal","","Engineer","Yes"
"c6be8","Hemanth","Field","SHIPL Chennai","","Engineer","Yes"
"c6bea","G. Sivaraja","Field","SHIPL Nagercoil","","Engineer","Yes"
"c6bec","Jeison G","Field","SHIPL Kochi","","Engineer","Yes"
"c6bee","Kishore Kumar M.V.","Field","SHIPL Kochi","","Engineer","Yes"
"c6bf0","P. Sathiyanarayanan","Field","SHIPL salem","","Engineer","Yes"
"c6bf2","Rangaraj Subramani","Field","SHIPL Chennai","","Engineer","Yes"
"c6bf4","Sabarikannan D","Field","SHIPL Madurai","","Engineer","Yes"
"c6bf6","Senthil Kumar R","Field","SHIPL Coimbatore","","Engineer","Yes"
"c6bf8","Kalaivanan","Field","SHIPL Trichy","","Engineer","Yes"
"c6bfa","Vishnupriyan","Field","SHIPL Trichy","","Engineer","Yes"
"c6bfc","S Manikandan","Field","SHIPL Villupuram","","Engineer","Yes"
"c6bfe","Siva Balan P","Field","SHIPL Chennai","","Engineer","Yes"
"c6c00","Hariharan","Field","SHIPL Kochi","","Engineer","Yes"
"c6c02","Arun Kumar","Field","SHIPL Hubli","","Engineer","Yes"
"c6c04","Kummara Sumanth","Field","SHIPL Hyderabad","","Engineer","Yes"
"c6c06","Kunuru Nagaraju","Field","SHIPL Kurnool","","Engineer","Yes"
"c6c08","Abhishek","Field","SHIPL Bengaluru","","Engineer","Yes"
"c6c0a","Sai Siva Ramakrishna","Field","SHIPL Vijayawada","","Engineer","Yes"
"c6c0c","Parsiboina Pradeep Kumar","Field","SHIPL Hyderabad","","Engineer","Yes"
"c6c0e","Tamilmani","Field","SHIPL Bengaluru","","Engineer","Yes"
"c6c10","Surendran","Field","SHIPL Bengaluru","","Engineer","Yes"
"c6c12","Virupaksha H P","Field","SHIPL Bengaluru","","Engineer","Yes"
"c6c1d","Jeeva Prakash N","InHouse","Puducherry SC","MONITORS CON; SHIPL","Engineer","Yes"
"c6c1f","Natarajan A","InHouse","Puducherry SC","MONITORS CON; SHIPL","Engineer","Yes"
"c6c21","Hemachandran","InHouse","Puducherry SC","VENT CON; VENTILATOR","Engineer","Yes"
"c6c25","Ranjith R","InHouse","Puducherry SC","VENT CON; VENTILATOR","Engineer","Yes"
"c6c27","G Manikandan","InHouse","Puducherry SC","VENT CON; VENTILATOR","Engineer","Yes"
"c6c2b","Thilipan Siva Hari","InHouse","Puducherry SC","","Repair Team","Yes"
"c6c2e","Pradap","InHouse","Puducherry SC","","Repair Team","Yes"
"c6c31","Gokul Thirumaran","InHouse","Puducherry SC","VENT CON; VENTILATOR","Engineer","Yes"
"c6c33","Sudharsan S","InHouse","Puducherry SC","GANSHORN; SCHILLER AG","Engineer","Yes"
"c6c35","Vinoth Kumar","InHouse","Puducherry SC","INJECTOR","Engineer","Yes"
"64d57","Nandhakumar","InHouse","Puducherry SC","GANSHORN; RADIOLOGY; SCHILLER AG","Engineer","Yes"
"e1250","Daneshwar","Field","SHIPL Raipur","","Engineer","Yes"
"e1272","Gurinder Singh","Field","SHIPL Chandigar","","Engineer","Yes"
"e1286","Jayaprakash","Field","SHIPL Bengaluru","","Engineer","Yes"
"e1296","Manikanta","Field","SHIPL Warangal","","Engineer","Yes"
"e12aa","Jaswanth","Field","SHIPL Vijayawada","","Engineer","Yes"
"e12af","Pranith","Field","SHIPL Hyderabad","","Engineer","Yes"
"e12b1","Jagath","Field","SHIPL Chennai","","Engineer","Yes"
"e12c1","Dinesh L","Field","SHIPL Chennai","","Engineer","Yes"
"a92ac","Aravind","InHouse","Puducherry SC","ANESTHESIA; VENT CON; VENTILATOR","Engineer","Yes"
"a92bc","Prakash","InHouse","Puducherry SC","GANSHORN; SCHILLER AG","Engineer","Yes"
"a92c1","Preetha","InHouse","Puducherry SC","MONITORS; MONITORS CON","Engineer","No"
"a92c3","Gopesh Anand","InHouse","Puducherry SC","MONITORS; MONITORS CON; SHIPL","Engineer","Yes"
"a92d0","Vassougui","InHouse","Puducherry SC","","Repair Team","Yes"
"a92da","Gajenthiran","InHouse","Puducherry SC","","Repair Team","Yes"
"a92df","Keerthana M","InHouse","Puducherry PS","","Product Team","Yes"
"a92ec","Sathiyavathi","InHouse","Puducherry PS","","Product Team","Yes"
"a92ee","Adithya Moorthy","InHouse","Puducherry PS","","Product Team","No"
"f4840","Harish SP","InHouse","Puducherry SC","MONITORS; MONITORS CON; SCHILLER AG","Engineer","Yes"
"0f094","Nitin Kumar","Field","SHIPL Delhi","","Engineer","Yes"
"c7055","Prasanna","Field","SHIPL Chennai","","Engineer","Yes"
"23348","Manoj Kunte","Field","SHIPL Mumbai","RADIOLOGY","Engineer","Yes"
"235c1","Prashant Kamble","Field","SHIPL Mumbai","RADIOLOGY","Engineer","Yes"
"3651a","Santhosh S","InHouse","Puducherry SC","MONITORS; MONITORS CON","Engineer","Yes"
"748f4","Senthil Kumar J","InHouse","Puducherry SC","","Engineer","Yes"
"b94bc","Vinayak Gudekar","InHouse","SHIPL Mumbai","ANESTHESIA; GANSHORN; INJECTOR; MONITORS; MONITORS CON; RADIOLOGY; SCHILLER AG; SHIPL; VENT CON; VENTILATOR","Engineer","Yes"
"bb76d","Kishore Kumar H","InHouse","Puducherry SC","MONITORS; MONITORS CON","Engineer","Yes"
"bc476","Rahul R","InHouse","Puducherry SC","MONITORS; MONITORS CON","Engineer","Yes"
"bd214","Selvakumar N","InHouse","Puducherry SC","VENT CON; VENTILATOR","Engineer","Yes"
"22e8d","Monu patel","Field","SHIPL Chandigar","","Engineer","Yes"
"2314e","Ashwin Kumar","Field","SHIPL Kurnool","","Engineer","Yes"
"231e6","Sharavana","Field","SHIPL Bengaluru","","Engineer","Yes"
"23310","NB Sivakumar","Field","SHIPL Kurnool","","Engineer","Yes"
"2372b","Harikrishna","Field","SHIPL Kochi","","Engineer","Yes"`;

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

function buildEngineersFromCSV(csvText) {
  const lines = csvText.split(/\r?\n/).filter(l => l.trim().length > 0);
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const [empId, name, location, branch, divisionStr, role, active] = parseCSVLine(lines[i]);
    if (!name || !location || !branch || !role) continue;

    const divisions = [...new Set(
      String(divisionStr || '')
        .split(';')
        .map(d => d.trim())
        .filter(Boolean)
    )];

    rows.push({
      empId: empId || '',
      name,
      location,
      branch,
      division: divisions[0] || '',
      divisions,
      role,
      active: active === 'No' ? 'No' : 'Yes',
    });
  }
  return rows;
}

async function seedEngineers() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGO_URI is missing in environment');
  }

  await mongoose.connect(mongoUri);
  console.log(`Connected to MongoDB (${mongoose.connection.name})`);

  const entries = buildEngineersFromCSV(RAW_CSV);
  let createdCount = 0;
  let skippedCount = 0;

  for (const item of entries) {
    const query = item.empId
      ? { empId: { $regex: new RegExp(`^${escapeRegex(item.empId)}$`, 'i') } }
      : {
          name: { $regex: new RegExp(`^${escapeRegex(item.name)}$`, 'i') },
          branch: item.branch,
        };

    const existing = await Engineer.findOne(query);
    if (!existing) {
      await Engineer.create(item);
      createdCount++;
    } else {
      skippedCount++;
    }
  }

  const totalEngineers = await Engineer.countDocuments();
  const activeCount = await Engineer.countDocuments({ active: 'Yes' });
  const inactiveCount = await Engineer.countDocuments({ active: 'No' });

  console.log(`Seed complete: created=${createdCount}, skipped=${skippedCount}`);
  console.log(`Total engineers in DB: ${totalEngineers} (active=${activeCount}, inactive=${inactiveCount})`);

  await mongoose.disconnect();
}

seedEngineers()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
