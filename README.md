# Distributor Order Management API

A RESTful API built with Node.js and Express.js for managing distributor operations, orders, inventory and ERP integration.

## Technologies

- Node.js, Express.js, JavaScript
- PostgreSQL, pg
- Redis, BullMQ
- Docker and Docker Compose
- Zod, ESLint, Prettier
- JWT, bcrypt
- Axios, Supertest
- Node.js built-in test runner

## Project Setup

Clone the repository and install dependencies:

```bash
npm install
```

Create a `.env` file using `.env.example` and configure the required environment variables.

Start the development server:

```bash
npm run dev
```

## Task 1 – Project Foundation

### Implementation

- Set up Express application and project structure.
- Separated `app.js` and `server.js`.
- Configured dotenv and request logging.
- Added 404 and centralized error handling.
- Created custom AppError class.
- Configured development scripts.

### API Endpoint

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Check API status |

### Bug Log

1. Error Handler Position

- Symptom: Route errors were not caught.
- Cause: Error handler registered before routes.
- Fix: Moved it below routes.
- Lesson: Middleware order matters.

2. Missing Environment Configuration

- Symptom: Server used a default port.
- Cause: Missing environment configuration.
- Fix: Configured dotenv and environment variables.
- Lesson: Validate required environment variables.

3. Async Route Error

- Symptom: Async route errors needed verification.
- Cause: Express 5 handles rejected promises automatically.
- Fix: Verified centralized error handling.
- Lesson: Understand framework behavior before adding unnecessary code.

Status: Completed.

---

## Task 2 – Customer API

### Implementation

- Implemented Customer CRUD using layered architecture.
- Added routes, controllers, services and repositories.
- Added Zod validation.
- Prevented duplicate emails.
- Implemented centralized error handling.

### API Endpoints

Base URL: `http://localhost:5000/api/customers`

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/customers` | Create customer |
| GET | `/api/customers` | Get all customers |
| GET | `/api/customers/:id` | Get customer by ID |
| PUT | `/api/customers/:id` | Update customer |
| DELETE | `/api/customers/:id` | Delete customer |

### Validation Rules

- Name and company are required.
- Email must be valid.
- Phone is optional.
- Status must be ACTIVE or INACTIVE.

### Bug Log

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

### Testing

- Customer CRUD operations.
- Invalid input and malformed JSON.
- Duplicate emails.
- Deleted customer retrieval.
- Unauthorized update fields.

Status: Completed.

---

## Task 3 – PostgreSQL Persistence

### Implementation

- Integrated PostgreSQL using `pg` and connection pooling.
- Configured database environment variables.
- Created customers table.
- Replaced in-memory storage with database operations.
- Implemented parameterized SQL queries.
- Added database error handling.

### Bug Log

1. Database Connection Failure

- Symptom: Requests failed when the database was unavailable.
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
- Fix: Added `await` before database queries.
- Lesson: Await asynchronous database operations.

5. Response Field Mapping

- Symptom: Database fields appeared in snake_case.
- Cause: Different database and API naming conventions.
- Fix: Mapped fields to camelCase.
- Lesson: Keep API responses consistent.

### Testing

- Database connection and CRUD operations.
- Database failure handling.
- SQL injection protection.
- Concurrent duplicate email requests.
- Repository operations.
- Response field naming.

Status: Completed.

---

## Task 4 – Inventory & API Improvements

### Implementation

- Updated schema.sql and seed.sql.
- Added warehouse-level inventory endpoint.
- Implemented pagination and category filtering.
- Improved validation and error handling.
- Standardized price formatting.

### API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/products` | Get products with filters and pagination |
| GET | `/api/products/:id/inventory` | Get warehouse inventory |

### Bug Log

1. Invalid Pagination

- Symptom: Invalid page and limit values.
- Cause: Missing validation.
- Fix: Added pagination validation and maximum limit.
- Lesson: Validate query parameters.

2. Non-existing Category

- Symptom: No matching products.
- Cause: Category does not exist.
- Fix: Returned an empty list with `200 OK`.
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

### Testing

- Pagination and category filtering.
- Invalid inventory references.
- Price formatting.
- Empty category values.
- Warehouse inventory and 404 handling.

Status: Completed.

---

## Task 5 – Authentication & Authorization

### Implementation

- Created users table.
- Implemented registration and login.
- Used bcrypt for password hashing.
- Added JWT token generation and verification.
- Implemented authentication and role-based authorization middleware.
- Restricted protected routes by user role.
- Prevented self-registration as ADMIN.
- Excluded passwords and hashes from API responses.

### API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register user |
| POST | `/api/auth/login` | Login and generate JWT |
| GET | `/api/auth/me` | Get authenticated user |

### JWT Token Flow

1. Registration

- User submits email and password.
- Password is hashed using bcrypt.
- Default DISTRIBUTOR role is assigned.

2. Login

- Server verifies credentials.
- bcrypt compares password hashes.
- JWT access token is generated.

3. Protected Routes

The client sends:

```http
Authorization: Bearer <access_token>
```

Authentication middleware verifies the token and attaches user information to the request.

4. Role-Based Authorization

- ADMIN: Can access admin-protected routes.
- DISTRIBUTOR: Cannot access admin-only routes.
- Unauthorized role returns `403 Forbidden`.

### Bug Log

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
- Testing: Registered with ADMIN role.
- Result: Account received DISTRIBUTOR role.
- Lesson: Sensitive permissions must be server-controlled.

3. Password Exposure

- Symptom: Passwords or hashes could appear in responses.
- Cause: Returning complete user records.
- Fix: Excluded password-related fields.
- Testing: Checked responses.
- Result: Passwords and hashes were not exposed.
- Lesson: Never expose credentials.

4. User Enumeration

- Symptom: Login errors could reveal existing emails.
- Cause: Different error messages for invalid credentials.
- Fix: Used a generic `401 Unauthorized` response.
- Testing: Compared unknown email and incorrect password.
- Result: Both returned the same authentication error.
- Lesson: Use generic login errors.

5. JWT Expiration

- Symptom: Token expired too quickly.
- Cause: Initial expiration was too short.
- Fix: Configured a longer token validity period.
- Testing: Generated a new token and accessed protected routes.
- Result: Valid token accepted.
- Lesson: Balance token security and usability.

### Testing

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

## Task 6 – Order Management and Business Rules

### Implementation

- Implemented order management using layered architecture.
- Added order routes, controllers, services and repositories.
- Created orders and order_items tables.
- Added Zod validation for order requests.
- Used authenticated user's customer ID instead of accepting customer ID from the client.
- Retrieved product prices from PostgreSQL.
- Stored unit_price as a price snapshot on each order item.
- Calculated item totals and order totals on the server.
- Added product status and inventory availability checks.
- Implemented order status transitions using a single transition object.
- Restricted order status updates to ADMIN users.

### API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/orders` | Create an order |
| GET | `/api/orders` | Get orders based on user role |
| GET | `/api/orders/:id` | Get order details with items |
| PATCH | `/api/orders/:id/status` | Update order status (ADMIN only) |

### Request Body

```json
{
  "items": [
    {
      "productId": "product-uuid",
      "quantity": 5
    }
  ]
}
```

The client does not send prices, totals or customer IDs. These values are handled by the server.

### Database Tables

#### orders

- id: UUID primary key
- customer_id: Customer reference
- status: Order status
- total_amount: Server-calculated order total
- created_at
- updated_at

#### order_items

- id: UUID primary key
- order_id: Order reference
- product_id: Product reference
- quantity: Ordered quantity
- unit_price: Product price at order time
- total_price: Server-calculated item total

### Business Rules

| Rule | Expected Result |
|---|---|
| Order must contain at least one item | 400 |
| Product must exist | 404 PRODUCT_NOT_FOUND |
| Product must be ACTIVE | 409 PRODUCT_INACTIVE |
| Quantity must be a positive whole number | 400 |
| Available inventory must cover the quantity | 409 INSUFFICIENT_INVENTORY |
| Product price must come from the database | Client price ignored |
| Item and order totals must be calculated by the server | Server calculated |

### Order Status Transitions

Allowed transitions:

- PENDING → CONFIRMED
- CONFIRMED → SHIPPED
- SHIPPED → DELIVERED
- PENDING → CANCELLED
- CONFIRMED → CANCELLED

Any unsupported transition returns:

`409 INVALID_STATE_TRANSITION`

### Bug Log

1. Client-Supplied Price

- Symptom: Client could include a price in the order request.
- Cause: Client-provided values cannot be trusted for financial calculations.
- Fix: Retrieved product prices from the database.
- Testing: Sent a price of zero with an order item.
- Result: Server used the database price.
- Lesson: The server must always control pricing and totals.

2. Invalid Quantities

- Symptom: Fractional, string, zero, negative and very large quantities could cause invalid orders.
- Cause: Missing or incomplete quantity validation.
- Fix: Added request validation and inventory checks.
- Testing: Tested quantities 1.5, "5", -2, 0 and 99999999.
- Result: Invalid quantities were rejected or insufficient stock was reported.
- Lesson: Validate quantities before processing orders.

3. Price Snapshot

- Symptom: An old order could display an updated product price.
- Cause: Using the current product price when reading historical orders.
- Fix: Stored unit_price on order_items.
- Testing: Changed a product price and fetched an existing order.
- Result: The original order price remained unchanged.
- Lesson: Historical transactions must preserve their original prices.

4. Order Ownership

- Symptom: A distributor could attempt to access another distributor's order.
- Cause: Missing ownership verification.
- Fix: Restricted order retrieval according to the authenticated user's customer ID.
- Testing: Requested another distributor's order.
- Result: Returned `404 Not Found`.
- Lesson: Always enforce resource ownership.

5. Invalid Order Status

- Symptom: An order could be moved to an unsupported status.
- Cause: Missing transition rules.
- Fix: Implemented allowed transitions in one object.
- Testing: Attempted to move a DELIVERED order back to PENDING.
- Result: Returned `409 INVALID_STATE_TRANSITION`.
- Lesson: Model order status as a controlled state machine.

### Testing

Tested using Thunder Client:

- Order creation.
- Server-side price calculation.
- Customer association from JWT.
- Product existence and active status.
- Quantity validation.
- Insufficient inventory.
- Price snapshot verification.
- Order retrieval and item details.
- Distributor ownership restrictions.
- ADMIN-only status updates.
- Invalid state transitions.

Status: Completed.

---

## Task 7 – Transactional Inventory Reservation

### Implementation

- Added reusable transaction helper with BEGIN, COMMIT and ROLLBACK.
- Used `SELECT ... FOR UPDATE` for inventory locking.
- Implemented multi-warehouse stock deduction.
- Ensured order creation and inventory updates succeed or fail together.
- Prevented concurrent requests from reserving the same stock.

### Bug Log

1. Multi-Warehouse Stock

- Symptom: Stock was available across multiple warehouses.
- Cause: Inventory needed to be deducted from more than one warehouse.
- Fix: Locked inventory rows and deducted stock across warehouses.
- Testing: Ordered 7 units with Lahore stock 6 and Karachi stock 4.
- Result: Lahore = 0 and Karachi = 3.
- Lesson: Inventory must be managed consistently across warehouses.

2. Transaction Safety

- Symptom: Failed operations could leave partial changes.
- Cause: Database operations were not handled as one transaction.
- Fix: Added rollback and ensured database client release.
- Lesson: Transactions maintain database consistency.

3. Concurrent Orders

- Symptom: Multiple requests could attempt to reserve the same stock.
- Cause: Concurrent transactions could read the same available quantity.
- Fix: Added row-level locking.
- Testing: Sent 20 parallel order requests against stock of 5.
- Result: 5 successful requests and 15 rejected with `409 Conflict`.
- Lesson: Lock shared inventory rows during reservation.

### Testing

- Multi-warehouse reservation.
- Transaction commit and rollback.
- Concurrent order requests.
- Inventory consistency after failed orders.

Status: Completed.

---

## Task 8 – External ERP Integration

### Implementation

- Created separate Mock ERP Express app in `/mock-erp`.
- Integrated external product and inventory APIs.
- Added 5-second timeout and retries for network errors and 5xx responses.
- Implemented Zod validation and ERP field mapping.
- Added product and inventory upserts.
- Preserved reserved_quantity during inventory sync.
- Added ADMIN-only sync endpoints.
- Added ERP-specific 502 handling.
- Implemented sync_runs logging.

### API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/external/products` | Fetch ERP products |
| GET | `/external/inventory` | Fetch ERP inventory |
| POST | `/api/sync/products` | Sync products |
| POST | `/api/sync/inventory` | Sync inventory |

### Bug Log

1. ERP Failures and Retries

- Symptom: ERP requests failed or took too long.
- Cause: External service errors and slow responses.
- Fix: Added timeout and retry with backoff.
- Testing: Triggered `?fail=500`, tested 4xx and 10-second delay.
- Result: Retries, no retry on 4xx and 5-second timeout verified.
- Lesson: Retry temporary failures only.

2. Invalid ERP Records

- Symptom: Invalid records could interrupt synchronization.
- Cause: Invalid external data.
- Fix: Added per-record Zod validation.
- Testing: Included invalid product price.
- Result: 4 fetched, 3 saved, 1 skipped.
- Lesson: Validate external data before saving.

3. Duplicate Records

- Symptom: Repeated sync could create duplicates.
- Cause: Insert-only database operations.
- Fix: Implemented PostgreSQL upserts.
- Testing: Ran product and inventory sync repeatedly.
- Result: No duplicate records.
- Lesson: Upserts make repeated sync safe.

4. Reserved Quantity Reset

- Symptom: Inventory sync could overwrite reserved stock.
- Cause: Updating locally managed reserved quantities.
- Fix: Excluded reserved_quantity from inventory updates.
- Testing: Verified repository upsert query.
- Result: Existing reserved quantities are preserved.
- Lesson: Protect locally managed data.

5. ERP Error Handling and Sync Logging

- Symptom: ERP failures could be reported as database errors.
- Cause: Missing ERP-specific error handling and sync tracking.
- Fix: Added 502 handling and sync_runs logging.
- Testing: Triggered ERP failures and checked database logs.
- Result: SUCCESS, PARTIAL and FAILED statuses verified.
- Lesson: Handle external failures separately and log every sync.

### Testing

- Product and inventory synchronization.
- Invalid record handling.
- Retry and timeout behavior.
- 4xx and 5xx handling.
- ERP failure responses.
- Repeated sync and duplicate checks.
- Sync run logging.

Status: Completed.

---

## Task 9 – Redis Queue and Background Worker

### Implementation

- Integrated Redis for background job processing.
- Added BullMQ for reliable order event handling.
- Created a dedicated order-events queue.
- Added an Order Worker to process queued orders.
- Implemented ERP order notifications from the worker.
- Configured automatic retry attempts.
- Added exponential backoff for failed jobs.
- Retained completed and failed jobs for inspection.
- Added audit_logs table for tracking important operations.
- Kept order processing separate from the main API request.

### Queue Configuration

- Queue name: `order-events`
- Retry attempts: 3
- Backoff strategy: Exponential
- Initial backoff delay: 2000 milliseconds
- Completed jobs: Retained
- Failed jobs: Retained

### Bug Log

1. Redis Connection Failure

- Symptom: Worker could not connect to Redis.
- Cause: Redis service was unavailable or not running.
- Fix: Configured Redis connection through environment variables and Docker.
- Testing: Started Redis and verified worker connection.
- Result: Worker connected successfully.
- Lesson: Background workers depend on their queue service.

2. Failed Job Handling

- Symptom: Temporary ERP failures could interrupt order notifications.
- Cause: External service failures.
- Fix: Added BullMQ retries with exponential backoff.
- Testing: Simulated ERP failures and inspected failed jobs.
- Result: Retry behavior was verified.
- Lesson: Background jobs should handle temporary failures safely.

3. Background Processing

- Symptom: Order notifications needed to run independently of API requests.
- Cause: External ERP communication should not block the main request.
- Fix: Moved notification processing to a dedicated worker.
- Testing: Created orders and checked worker processing.
- Result: Worker processed order events and communicated with Mock ERP.
- Lesson: Separate background processing from request handling.

4. Audit Logging

- Symptom: Important background operations needed to be traceable.
- Cause: Missing audit records.
- Fix: Added audit_logs table and logging in the worker flow.
- Testing: Checked audit records after processing.
- Result: Audit logging verified.
- Lesson: Keep a record of important system operations.

### Testing

- Redis connection.
- Queue creation and job processing.
- Worker execution.
- ERP order notification.
- Retry and exponential backoff.
- Failed job inspection.
- Audit logging.

Status: Completed.

---

## Task 10 – Automated Testing, Documentation and Docker

### Implementation

- Added Node.js built-in test runner.
- Integrated Supertest for API testing.
- Created a separate PostgreSQL test database.
- Added `.env.test` for isolated test configuration.
- Added a database safety guard.
- Created automated health and customer API tests.
- Configured PostgreSQL, Redis, API, Mock ERP and Worker using Docker Compose.
- Created Dockerfile and `.dockerignore`.
- Added health checks for PostgreSQL, Redis and API.
- Configured persistent Docker volumes.
- Verified communication between API and Mock ERP.

### Test Environment

The test environment uses a separate database:

`distributor_test_db`

The `.env.test` file contains test-specific database credentials and is ignored by Git.

Tests can be executed using:

```bash
npm test
```

### Automated Tests

1. Health API

- Sends a GET request to `/health`.
- Verifies HTTP 200.
- Checks the expected JSON response.

2. Customer API Integration

- Admin login and JWT generation.
- Customer creation.
- Customer listing.
- Customer retrieval by ID.
- Invalid customer data.
- Duplicate email handling.
- Test customer deletion.

### Test Results

| Test | Result |
|---|---|
| Health API | Passed |
| Customer API integration | Passed |
| Total tests | 2 |
| Passed | 2 |
| Failed | 0 |

### Docker Configuration

The project uses five services:

| Service | Purpose | Port |
|---|---|---|
| PostgreSQL | Database | 5432 |
| Redis | Queue processing | 6379 |
| Distributor API | Main application | 5000 |
| Mock ERP | External ERP simulation | 5001 |
| Order Worker | Background processing | Internal |

### Docker Commands

Build the images:

```bash
docker compose build
```

Start all services:

```bash
docker compose up -d
```

Check container status:

```bash
docker compose ps
```

Check API health:

```bash
curl http://localhost:5000/health
```

Check Mock ERP:

```bash
curl http://localhost:5001/
```

### Bug Log

1. Test Database Isolation

- Symptom: Automated tests could accidentally use the development database.
- Cause: Both environments used the same database configuration mechanism.
- Fix: Added `.env.test`, a separate test database and a database safety guard.
- Testing: Verified that test environment variables point to distributor_test_db.
- Result: Test database configuration verified.
- Lesson: Automated tests should never modify development data.

2. Open Connections After Testing

- Symptom: Node.js test process did not exit after tests.
- Cause: PostgreSQL pool and Redis queue connections remained open.
- Fix: Added cleanup using the Node.js after hook.
- Testing: Ran npm test again.
- Result: Test process exited and displayed the final test summary.
- Lesson: Always close external connections after testing.

3. Docker Port Conflicts

- Symptom: Docker services could not bind to ports 5000 and 5001.
- Cause: Local Node.js servers were already using those ports.
- Fix: Stopped the conflicting local processes and started the Docker services.
- Testing: Ran Docker Compose and checked service status.
- Result: All five services started successfully.
- Lesson: Check port usage before starting containers.

4. Docker Networking

- Symptom: Containers needed to communicate using Docker network addresses.
- Cause: Localhost inside a container refers to that container.
- Fix: Configured service names such as postgres, redis and mock-erp as internal hosts.
- Testing: Sent a request from the API container to Mock ERP.
- Result: Internal ERP connectivity returned HTTP 200.
- Lesson: Use service names for communication between Compose containers.

### Testing

- Automated health endpoint test.
- Customer API integration test.
- Separate test database verification.
- Database and Redis connection cleanup.
- Docker image build.
- Container health checks.
- API health endpoint.
- Mock ERP endpoint.
- Internal Docker networking.

Status: Completed.

---

## Research Notes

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
- Service Layer: Keeps business rules in one place.
- Price Snapshot: Preserves the product price at order time.
- SQL JOIN: Retrieves related records from multiple tables.
- State Machine: Controls allowed order status changes.
- Transactions: Maintain database consistency.
- Row Locking: Prevents conflicting concurrent updates.
- HTTP Timeout: Limits how long a request waits.
- Retry with Backoff: Retries temporary failures with increasing delays.
- BullMQ: Handles background jobs using Redis.
- Worker: Processes queued jobs independently of API requests.
- Upsert: Inserts or updates existing records.
- Mapper: Converts external data into internal formats.
- Idempotency: Repeated operations do not create duplicates.
- Source of Truth: Identifies which system owns particular data.
- Supertest: Sends HTTP requests to test Express applications.
- Docker Compose: Runs multiple services together.

---

## Project Progress

| Task | Status |
|---|---|
| Task 1 – Project Foundation | Completed |
| Task 2 – Customer API | Completed |
| Task 3 – PostgreSQL Persistence | Completed |
| Task 4 – Inventory and API Improvements | Completed |
| Task 5 – Authentication and Authorization | Completed |
| Task 6 – Order Management and Business Rules | Completed |
| Task 7 – Transactional Inventory Reservation | Completed |
| Task 8 – External ERP Integration | Completed |
| Task 9 – Redis Queue and Background Worker | Completed |
| Task 10 – Automated Testing, Documentation and Docker | Completed |