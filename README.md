# Distributor Order Management API

A RESTful API built with Node.js and Express.js for managing distributor operations.

# Technologies

- Node.js, Express.js, JavaScript
- PostgreSQL, pg
- dotenv, Nodemon
- Zod, ESLint, Prettier
- JWT, bcrypt

# Setup

```bash
npm install
```

Create a `.env` file using `.env.example`, then run:

```bash
npm run dev
```

---

# Task 1 – Project Foundation

## Implementation

- Set up Express application and project structure.
- Separated `app.js` and `server.js`.
- Configured dotenv and request logging.
- Added 404 and centralized error handling.
- Created custom AppError class.
- Configured development scripts.

## API Endpoint

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Check API status |

Response:

```json
{
  "status": "ok",
  "service": "distributor-api"
}
```

## Bug Log

1. Error Handler Position

- Symptom: Route errors were not caught.
- Cause: Error handler registered before routes.
- Fix: Moved it below routes.
- Lesson: Middleware order matters.

2. Missing .env

- Symptom: Server used a default port.
- Cause: Missing PORT validation.
- Fix: Added startup validation.
- Lesson: Validate required environment variables.

3. Async Route Error

- Symptom: Async route errors needed verification.
- Cause: Express 5 handles rejected promises automatically.
- Fix: Verified centralized error handling.
- Lesson: Understand framework behavior before adding unnecessary code.

---

# Task 2 – Customer API

## Implementation

- Implemented Customer CRUD using layered architecture.
- Added routes, controllers, services and repositories.
- Added Zod validation.
- Prevented duplicate emails.
- Implemented centralized error handling.

## API Endpoints

Base URL: `http://localhost:5000/api/customers`

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/customers` | Create customer |
| GET | `/api/customers` | Get all customers |
| GET | `/api/customers/:id` | Get customer by ID |
| PUT | `/api/customers/:id` | Update customer |
| DELETE | `/api/customers/:id` | Delete customer |

## Validation Rules

- Name and company are required.
- Email must be valid.
- Phone is optional.
- Status must match an allowed enum.

## Bug Log & Security Testing

1. Invalid Customer Data

- Symptom: Invalid input caused unexpected errors.
- Cause: Missing request validation.
- Fix: Added Zod validation and JSON error handling.
- Lesson: Validate input before processing.

2. Duplicate Emails

- Symptom: Emails with different casing could be treated differently.
- Cause: Case-sensitive comparison.
- Fix: Normalized emails and returned `409 Conflict`.
- Lesson: Normalize data before uniqueness checks.

3. Deleted Customer Retrieval

- Symptom: Deleted customers could remain accessible.
- Cause: Incomplete deletion handling.
- Fix: Implemented repository deletion and not-found handling.
- Lesson: Deleted records should not be retrievable.

4. Mass Assignment Vulnerability

- Symptom: Unauthorized fields such as role could be modified.
- Cause: Unrestricted request data assignment.
- Fix: Restricted updates to permitted fields.
- Lesson: Never trust client-provided sensitive properties.

## Testing

Tested using Thunder Client:

- CRUD operations.
- Invalid input and malformed JSON.
- Duplicate emails.
- Deleted customer retrieval.
- Unauthorized update fields.

Status: Completed.

---

# Task 3 – PostgreSQL Persistence

## Implementation

- Integrated PostgreSQL using `pg` and connection pooling.
- Configured database environment variables.
- Created customers table.
- Replaced in-memory storage with database operations.
- Implemented parameterized SQL queries.
- Added database error handling.

## Bug Log & Testing

1. Database Connection Failure

- Symptom: Requests failed when database was unavailable.
- Cause: Database connection interruption.
- Fix: Added clean database error handling.
- Lesson: Handle database failures gracefully.

2. SQL Injection

- Symptom: Unsafe input could affect SQL queries.
- Cause: Unsafe query construction.
- Fix: Used parameterized queries.
- Lesson: Never concatenate user input into SQL.

3. Concurrent Duplicate Emails

- Symptom: Simultaneous requests attempted duplicate customer creation.
- Cause: Application checks alone cannot prevent race conditions.
- Fix: Used database unique constraints and error handling.
- Lesson: Enforce data integrity at database level.

4. Missing Await

- Symptom: Customer retrieval returned an error.
- Cause: Repository Promise was not awaited.
- Fix: Added `await` before `pool.query()`.
- Lesson: Await asynchronous database operations.

5. Response Field Mapping

- Symptom: Database fields appeared in snake_case.
- Cause: Different database and API naming conventions.
- Fix: Mapped fields to camelCase.
- Lesson: Keep API responses consistent.

## Testing

- Database connection and CRUD operations.
- Database failure handling.
- SQL injection protection.
- Concurrent duplicate email requests.
- Repository operations.
- Response field naming.

Status: Completed.

---

# Task 4 – Inventory & API Improvements

## Implementation

- Updated schema.sql and seed.sql.
- Added warehouse-level inventory endpoint.
- Implemented pagination and category filtering.
- Improved validation and error handling.
- Standardized price formatting.

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/products` | Get products with filters and pagination |
| GET | `/api/products/:id/inventory` | Get warehouse inventory |

## Bug Log

1. Invalid Pagination

- Symptom: Invalid page and limit values.
- Cause: Missing validation.
- Fix: Added pagination validation and maximum limit.
- Lesson: Validate query parameters.

2. Non-existing Category

- Symptom: No matching products.
- Cause: Category does not exist.
- Fix: Returned an empty list (200 OK).
- Lesson: Empty results are not errors.

3. Invalid Inventory Product ID

- Symptom: Invalid product reference.
- Cause: Product does not exist.
- Fix: Added foreign key constraint.
- Lesson: Maintain referential integrity.

4. Inconsistent Price Formatting

- Symptom: Different price formats.
- Cause: Inconsistent response formatting.
- Fix: Standardized price formatting.
- Lesson: Keep responses consistent.

5. Empty Category Filter

- Symptom: Empty category caused unexpected filtering.
- Cause: Missing empty-value handling.
- Fix: Normalized empty values.
- Lesson: Handle optional parameters.

## Testing

- Pagination and category filtering.
- Invalid inventory references.
- Price formatting.
- Empty category values.
- Warehouse inventory and 404 handling.

Status: Completed.

---

# Task 5 – Authentication & Authorization

## Implementation

- Created users table.
- Implemented registration and login.
- Used bcrypt for password hashing.
- Added JWT token generation and verification.
- Implemented authentication and role-based authorization middleware.
- Restricted protected routes by user role.
- Prevented self-registration as ADMIN.
- Excluded passwords and hashes from API responses.

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register user |
| POST | `/api/auth/login` | Login and generate JWT |

## Users Table

| Field | Description |
|---|---|
| id | Unique user ID |
| email | Login email |
| password_hash | Hashed password |
| role | Assigned user role |
| customer_id | Optional customer association |
| created_at | Account creation time |
| updated_at | Last update time |

## JWT Token Flow

1. Registration
- User submits email and password.
- Password is hashed using bcrypt.
- Default DISTRIBUTOR role is assigned.

2. Login
- Server verifies credentials.
- bcrypt compares password hashes.
- JWT access token is generated.

3. Token Generation

JWT contains:

- `userId`
- `role`
- `iat`
- `exp`

Token is signed using the JWT secret.

4. Protected Routes

Client sends:

```http
Authorization: Bearer <access_token>
```

Authentication middleware verifies the token and attaches user information to the request.

5. Role-Based Authorization

- ADMIN: Can access admin-protected routes.
- DISTRIBUTOR: Cannot access admin-only routes.
- Unauthorized role returns `403 Forbidden`.

## Bug Log & Security Testing

1. Unauthorized Admin Access

- Symptom: Distributors could attempt admin-only routes.
- Cause: Authentication alone does not verify permissions.
- Fix: Added role-based authorization.
- Testing: Accessed admin route as distributor.
- Result: Returned `403 Forbidden`.
- Lesson: Authentication verifies identity; authorization controls permissions.

2. Self-Registration as ADMIN

- Symptom: User could submit an ADMIN role.
- Cause: Trusting client-provided roles.
- Fix: Server assigns DISTRIBUTOR by default.
- Testing: Registered with `"role": "ADMIN"`.
- Result: Account received DISTRIBUTOR role.
- Lesson: Sensitive permissions must be server-controlled.

3. Password Exposure

- Symptom: Passwords or hashes could appear in responses or logs.
- Cause: Returning complete user records.
- Fix: Excluded password-related fields.
- Testing: Checked responses and logs.
- Result: Passwords and hashes were not exposed.
- Lesson: Never expose credentials.

4. User Enumeration

- Symptom: Login errors could reveal existing emails.
- Cause: Different error messages for invalid credentials.
- Fix: Used a generic `401 Unauthorized` response.
- Testing: Compared unknown email and incorrect password.
- Result: Both returned `Invalid email or password`.
- Lesson: Use generic login errors.

5. JWT Expiration

- Symptom: Token expired too quickly.
- Cause: Initial expiration was five seconds.
- Fix: Increased validity to fifteen minutes.
- Testing: Generated a new token and accessed protected routes.
- Result: Valid token accepted; distributor received `403` on admin route.
- Lesson: Balance token security and usability.

## Testing

- Registration and login.
- bcrypt password verification.
- JWT generation and validation.
- Protected routes.
- Role-based access.
- ADMIN self-registration prevention.
- Password exposure checks.
- User enumeration protection.
- Expired token handling.

Status: Completed.

---

# Task 7 – Transactional Inventory Reservation

## Implementation

- Added reusable transaction helper (BEGIN, COMMIT, ROLLBACK).
- Used `SELECT ... FOR UPDATE` for inventory locking.
- Implemented multi-warehouse stock deduction.
- Ensured order creation and inventory updates succeed or fail together.

## Bug Log & Testing

1. Multi-Warehouse Stock

- Issue: Stock was available across multiple warehouses.
- Fix: Locked inventory rows and deducted stock across warehouses.
- Test: Ordered 7 units with Lahore stock 6 and Karachi stock 4.
- Result: Lahore = 0, Karachi = 3.

2. Transaction Safety

- Issue: Failed operations could leave partial changes.
- Fix: Added rollback and ensured database client release.
- Lesson: Transactions maintain database consistency.

Status: Transaction helper, row locking and multi-warehouse stock deduction implemented and tested.

---

# Task 8 – External ERP Integration

## Implementation

- Created separate Mock ERP Express app in `/mock-erp`.
- Integrated external product and inventory APIs.
- Added 5-second timeout and 3 retries for network errors and 5xx.
- Implemented Zod validation and ERP field mapping.
- Added product and inventory upserts.
- Preserved `reserved_quantity` during inventory sync.
- Added ADMIN-only endpoints and ERP-specific 502 handling.
- Implemented `sync_runs` logging.

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/external/products` | Fetch ERP products |
| GET | `/external/inventory` | Fetch ERP inventory |
| POST | `/api/sync/products` | Sync products |
| POST | `/api/sync/inventory` | Sync inventory |

## Bug Log & Testing

1. ERP Failures and Retries

- Symptom: ERP requests failed or took too long.
- Cause: External service errors and slow responses.
- Fix: Added timeout and retry with backoff.
- Testing: Triggered `?fail=500`, tested 4xx and 10-second delay.
- Result: 3 retries, no retry on 4xx and 5-second timeout verified.
- Lesson: Retry temporary failures only.

2. Invalid ERP Records

- Symptom: Invalid records could interrupt synchronization.
- Cause: Invalid external data.
- Fix: Added per-record Zod validation.
- Testing: Included invalid product price.
- Result: 4 fetched, 3 saved, 1 skipped; PARTIAL status.
- Lesson: Validate external data before saving.

3. Duplicate Records

- Symptom: Repeated sync could create duplicates.
- Cause: Insert-only database operations.
- Fix: Implemented PostgreSQL upserts.
- Testing: Ran product and inventory sync twice.
- Result: No duplicate records; counts remained consistent.
- Lesson: Upserts make repeated sync safe.

4. Reserved Quantity Reset

- Symptom: Inventory sync could overwrite reserved stock.
- Cause: Updating locally managed reserved quantities.
- Fix: Excluded `reserved_quantity` from inventory updates.
- Testing: Verified repository upsert query.
- Result: Existing reserved quantities are preserved.
- Lesson: Protect locally managed data.

5. ERP Error Handling and Sync Logging

- Symptom: ERP failures could be reported as database errors.
- Cause: Missing ERP-specific error handling and sync tracking.
- Fix: Added 502 handling and `sync_runs` logging.
- Testing: Triggered ERP failures and checked database logs.
- Result: SUCCESS, PARTIAL and FAILED statuses verified.
- Lesson: Handle external failures separately and log every sync.

## Testing

- Product and inventory synchronization.
- Invalid record handling.
- Retry and timeout behavior.
- 4xx and 5xx handling.
- ERP failure response.
- Repeated sync and duplicate checks.
- Sync run logging.

Status: Completed.

---

# Research Notes

- Middleware: Runs during the request-response cycle.
- Layered Architecture: Separates application responsibilities.
- Zod: Provides schema-based validation.
- PostgreSQL: Relational database for persistent storage.
- Parameterized Queries: Protect against SQL injection.
- Connection Pooling: Manages database connections.
- Unique Constraints: Enforce data integrity.
- bcrypt: Hashes passwords.
- JWT: Provides signed authentication tokens.
- Authentication: Verifies user identity.
- Authorization: Controls user permissions.
- Transactions: Maintain database consistency.
- Row Locking: Prevents conflicting concurrent updates.
- HTTP Timeout: Limits how long a request waits.
- Retry with Backoff: Retries temporary failures with increasing delays.
- Upsert: Inserts or updates existing records.
- Mapper: Converts external data into internal formats.
- Idempotency: Repeated operations do not create duplicates.
- Source of Truth: Identifies which system owns particular data.

---

# Project Progress

| Task | Status |
|---|---|
| Task 1 – Project Foundation | Completed |
| Task 2 – Customer API | Completed |
| Task 3 – PostgreSQL Persistence | Completed |
| Task 4 – Inventory & API Improvements | Completed |
| Task 5 – Authentication & Authorization | Completed |
| Task 7 – Transactional Inventory Reservation | Completed |
| Task 8 – External ERP Integration | Completed |