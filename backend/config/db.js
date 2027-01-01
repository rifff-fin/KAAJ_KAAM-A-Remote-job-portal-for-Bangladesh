// backend/config/db.js
const mongoose = require('mongoose');

// MONGO_DB_NAME lets the CSE447 version use its own database (e.g. kaajkaam_cse447)
// on the same cluster, so encrypted and old plain-text data never mix.
const connectDB = async () => {
  try {
    if (!process.env.MONGO_CONN) {
      throw new Error('MONGO_CONN environment variable is not set');
    }
    const options = process.env.MONGO_DB_NAME ? { dbName: process.env.MONGO_DB_NAME } : {};
    await mongoose.connect(process.env.MONGO_CONN, options);
    console.log(`✓ MongoDB connected${options.dbName ? ` (database: ${options.dbName})` : ''}`);
  } catch (err) {
    console.error('✗ DB Connection Error:', err.message);
    process.exit(1);
  }
};

module.exports = connectDB;
