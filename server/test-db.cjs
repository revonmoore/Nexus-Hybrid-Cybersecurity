
const pool = require("./db.cjs");

async function testDatabase() {
  try {
    const [rows] = await pool.query("SHOW TABLES");

    console.log("MySQL connection successful!");
    console.table(rows);

  } catch (error) {
    console.error("MySQL connection failed!");
    console.error(error.message);

  } finally {
    await pool.end();
  }
}

testDatabase();
