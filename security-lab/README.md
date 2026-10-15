# Nexus Hybrid — Secure Programming Lab

## Objective
Compare unsafe string concatenation with validated, parameterized SQL, without running a vulnerable endpoint or changing the live Nexus database.

## Requirements
Node.js. No packages or database credentials needed for these two examples.

## Run (from the project root after copying this folder)
```powershell
node .\security-lab\vulnerable-example.cjs
node .\security-lab\secure-example.cjs
```

## Vulnerable vs secure
- **Vulnerable:** Interpolating user input inside SQL syntax allows quotes and operators in the input to change the meaning of a query. This file **prints** the resulting SQL but never executes it.
- **Secure:** Input validation rejects malformed emails. The SQL template uses a `?` placeholder, and the user value is kept separately in `params`. In a real mysql2 backend, `await pool.execute(sql, params)` binds the value rather than treating it as SQL code.
- **Defense in depth:** Parameterization is the main SQL-injection mitigation; validation also enforces expected input format. Database accounts should have least-privilege permissions and credentials should be stored outside source control.

## Connection to existing Nexus backend
The inspected `server/index.cjs` uses `pool.execute('SELECT * FROM nexus_hybrid_users WHERE email=?', [email])` for login and validates several API inputs. `server/db.cjs` creates a mysql2 promise pool using environment variables. These are examples of existing secure patterns. Do not put the vulnerable demonstration into `server/index.cjs` or expose it as an API endpoint.

## Questions and observations
1. Why is the interpolated SQL unsafe? The input can alter the SQL statement's structure.
2. What does the secure example do? It validates the email and separates query text from data.
3. Does validation alone prevent SQL injection? No. Parameterization is still required.
4. Was the live database attacked or modified? No. Both demonstrations only print text and/or validate input.

## Evidence to capture
Screenshots of both terminal runs, relevant `pool.execute` statements from `server/index.cjs`, and a short written comparison.
